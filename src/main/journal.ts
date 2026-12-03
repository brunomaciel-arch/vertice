import { randomUUID } from 'node:crypto'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import type {
  ConvertIdeaInput,
  Entity,
  IdeaStatus,
  JournalCreateInput,
  JournalDoc,
  JournalKind,
  JournalMeta,
  JournalPatch
} from '@shared/types'
import { UserError, pathExists, writeFileAtomic } from './fs-utils'
import { buildDocument, parseDocument } from './frontmatter'
import { createEntity } from './entities'
import { indexJournalBody, plainText, removeFromIndex, updateJournalTitle } from './search-index'
import { moveToTrash } from './trash'
import { isWorldId, worldDir } from './worlds'

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const STATUSES: IdeaStatus[] = ['open', 'converted', 'discarded']

const journalDir = (worldId: string): string => path.join(worldDir(worldId), 'journal')

function docPath(worldId: string, id: string): string {
  if (!isWorldId(id)) throw new UserError('Identificador de documento inválido.')
  return path.join(journalDir(worldId), `${id}.md`)
}

/* One lock per world keeps meta edits and body saves of the same file from interleaving. */
const locks = new Map<string, Promise<unknown>>()
function withLock<T>(worldId: string, fn: () => Promise<T>): Promise<T> {
  const previous = locks.get(worldId) ?? Promise.resolve()
  const run = previous.catch(() => undefined).then(fn)
  locks.set(worldId, run)
  return run
}

function metaFrom(id: string, fields: Record<string, unknown>, body: string): JournalMeta {
  const now = new Date().toISOString()
  const kind: JournalKind = fields.kind === 'idea' ? 'idea' : 'session'
  const meta: JournalMeta = {
    id,
    kind,
    title: typeof fields.title === 'string' && fields.title.trim() ? fields.title : 'Sem título',
    createdAt: typeof fields.createdAt === 'string' ? fields.createdAt : now,
    updatedAt: typeof fields.updatedAt === 'string' ? fields.updatedAt : now,
    tags: Array.isArray(fields.tags) ? fields.tags.filter((t): t is string => typeof t === 'string') : [],
    preview: plainText(body).slice(0, 160)
  }
  if (kind === 'idea') {
    meta.status = STATUSES.includes(fields.status as IdeaStatus) ? (fields.status as IdeaStatus) : 'open'
    if (typeof fields.convertedToEntityId === 'string') meta.convertedToEntityId = fields.convertedToEntityId
  } else {
    if (typeof fields.sessionNumber === 'number') meta.sessionNumber = fields.sessionNumber
    if (typeof fields.sessionDate === 'string' && DATE_RE.test(fields.sessionDate)) meta.sessionDate = fields.sessionDate
  }
  return meta
}

function fieldsFrom(meta: JournalMeta): Record<string, unknown> {
  return {
    id: meta.id,
    kind: meta.kind,
    title: meta.title,
    createdAt: meta.createdAt,
    updatedAt: meta.updatedAt,
    tags: meta.tags,
    status: meta.status,
    convertedToEntityId: meta.convertedToEntityId,
    sessionNumber: meta.sessionNumber,
    sessionDate: meta.sessionDate
  }
}

async function readDoc(worldId: string, id: string): Promise<JournalDoc> {
  const file = docPath(worldId, id)
  if (!(await pathExists(file))) throw new UserError('Este documento não existe mais.')
  const { fields, body } = parseDocument(await fs.readFile(file, 'utf8'))
  return { meta: metaFrom(id, fields, body), body }
}

async function writeDoc(worldId: string, doc: JournalDoc): Promise<void> {
  await writeFileAtomic(docPath(worldId, doc.meta.id), buildDocument(fieldsFrom(doc.meta), doc.body))
}

function cleanTitle(value: unknown, fallback: string): string {
  const title = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : ''
  return (title || fallback).slice(0, 160)
}

/* Listing cache keyed by file stamp: only changed files are re-read. */
const listCache = new Map<string, { stamp: string; meta: JournalMeta }>()

export async function listJournal(worldId: string): Promise<JournalMeta[]> {
  const dir = journalDir(worldId)
  let files: string[] = []
  try {
    files = (await fs.readdir(dir)).filter((f) => f.endsWith('.md'))
  } catch {
    return []
  }
  const out: JournalMeta[] = []
  for (const file of files) {
    const id = file.slice(0, -3)
    if (!isWorldId(id)) continue
    const abs = path.join(dir, file)
    try {
      const stat = await fs.stat(abs)
      const cacheKey = `${worldId}:${id}`
      const stamp = `${stat.mtimeMs}:${stat.size}`
      const cached = listCache.get(cacheKey)
      if (cached && cached.stamp === stamp) {
        out.push(cached.meta)
        continue
      }
      const { fields, body } = parseDocument(await fs.readFile(abs, 'utf8'))
      const meta = metaFrom(id, fields, body)
      listCache.set(cacheKey, { stamp, meta })
      out.push(meta)
    } catch {
      /* unreadable files are skipped */
    }
  }
  return out
}

export function createJournal(worldId: string, input: JournalCreateInput): Promise<JournalDoc> {
  return withLock(worldId, async () => {
    if (input.kind !== 'idea' && input.kind !== 'session') throw new UserError('Tipo de documento inválido.')
    const now = new Date().toISOString()
    const body = typeof input.body === 'string' ? input.body : ''
    const meta: JournalMeta = {
      id: randomUUID(),
      kind: input.kind,
      title: cleanTitle(input.title, input.kind === 'idea' ? 'Ideia sem título' : 'Nova sessão'),
      createdAt: now,
      updatedAt: now,
      tags: [],
      preview: plainText(body).slice(0, 160)
    }
    if (input.kind === 'idea') meta.status = 'open'
    else {
      if (typeof input.sessionNumber === 'number' && input.sessionNumber > 0) meta.sessionNumber = Math.floor(input.sessionNumber)
      meta.sessionDate = typeof input.sessionDate === 'string' && DATE_RE.test(input.sessionDate) ? input.sessionDate : now.slice(0, 10)
    }
    const doc = { meta, body }
    await writeDoc(worldId, doc)
    await indexJournalBody(worldId, meta.id, meta.title, meta.kind, body)
    return doc
  })
}

export async function readJournal(worldId: string, id: string): Promise<JournalDoc> {
  return readDoc(worldId, id)
}

export function updateJournal(worldId: string, id: string, patch: JournalPatch): Promise<JournalMeta> {
  return withLock(worldId, async () => {
    const doc = await readDoc(worldId, id)
    const meta = doc.meta
    if (patch.title !== undefined) meta.title = cleanTitle(patch.title, meta.title)
    if (patch.tags !== undefined && Array.isArray(patch.tags)) {
      meta.tags = patch.tags.filter((t) => typeof t === 'string').map((t) => t.trim().slice(0, 40)).filter(Boolean).slice(0, 40)
    }
    if (patch.status !== undefined && meta.kind === 'idea' && STATUSES.includes(patch.status)) meta.status = patch.status
    if (meta.kind === 'session') {
      if (patch.sessionNumber !== undefined && Number.isFinite(patch.sessionNumber) && patch.sessionNumber > 0) {
        meta.sessionNumber = Math.floor(patch.sessionNumber)
      }
      if (patch.sessionDate !== undefined && DATE_RE.test(patch.sessionDate)) meta.sessionDate = patch.sessionDate
    }
    meta.updatedAt = new Date().toISOString()
    await writeDoc(worldId, doc)
    await updateJournalTitle(worldId, id, meta.title, meta.kind)
    return meta
  })
}

export function writeJournalBody(worldId: string, id: string, markdown: string): Promise<void> {
  return withLock(worldId, async () => {
    const doc = await readDoc(worldId, id)
    doc.body = markdown
    doc.meta.updatedAt = new Date().toISOString()
    await writeDoc(worldId, doc)
    await indexJournalBody(worldId, id, doc.meta.title, doc.meta.kind, markdown)
  })
}

export function deleteJournal(worldId: string, id: string): Promise<void> {
  return withLock(worldId, async () => {
    const file = docPath(worldId, id)
    if (await pathExists(file)) await moveToTrash(worldDir(worldId), file)
    listCache.delete(`${worldId}:${id}`)
    await removeFromIndex(worldId, 'journal', id)
  })
}

export async function convertIdeaToEntity(worldId: string, id: string, input: ConvertIdeaInput): Promise<Entity> {
  const doc = await readDoc(worldId, id)
  if (doc.meta.kind !== 'idea') throw new UserError('Só ideias podem ser convertidas em entidades.')
  const firstLine = plainText(doc.body).slice(0, 200)
  const entity = await createEntity(worldId, {
    type: input.type,
    name: input.name?.trim() || doc.meta.title,
    summary: firstLine,
    body: doc.body
  })
  await withLock(worldId, async () => {
    const fresh = await readDoc(worldId, id)
    fresh.meta.status = 'converted'
    fresh.meta.convertedToEntityId = entity.id
    fresh.meta.updatedAt = new Date().toISOString()
    await writeDoc(worldId, fresh)
  })
  return entity
}

export async function journalMarkdownPath(worldId: string, id: string): Promise<{ file: string; title: string }> {
  const doc = await readDoc(worldId, id)
  return { file: docPath(worldId, id), title: doc.meta.title }
}
