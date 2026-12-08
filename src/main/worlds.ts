import { normalizeFraming } from '@shared/image-framing'
import { shell } from 'electron'
import { randomUUID } from 'node:crypto'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import type { WorldInput, WorldMeta } from '@shared/types'
import { IMAGE_FILTER_EXTENSIONS, importAssetFile, registerPick, resolveAssetRequest, resolvePick } from './assets'
import { UserError, pathExists, readJson, withRetry, writeJsonAtomic } from './fs-utils'
import { worldsRoot } from './vault'

const ID_RE = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/
const WORLD_SUBDIRS = ['wiki', 'flows', 'sheets', 'journal', 'vtt', 'maps', 'genealogy', 'assets', 'assets/covers']

export const isWorldId = (id: unknown): id is string => typeof id === 'string' && ID_RE.test(id)

export function worldDir(id: string): string {
  if (!isWorldId(id)) throw new UserError('Identificador de mundo inválido.')
  return path.join(worldsRoot(), id)
}

export async function ensureWorldDirs(dir: string): Promise<void> {
  for (const sub of WORLD_SUBDIRS) await fs.mkdir(path.join(dir, sub), { recursive: true })
}

function cleanName(name: unknown): string {
  const value = typeof name === 'string' ? name.trim() : ''
  if (!value) throw new UserError('Dê um nome ao mundo.')
  return value.slice(0, 80)
}

const cleanSummary = (summary: unknown): string => (typeof summary === 'string' ? summary.trim().slice(0, 600) : '')

function normalize(raw: Partial<WorldMeta>, fallbackId: string): WorldMeta {
  const now = new Date().toISOString()
  return {
    schemaVersion: 1,
    id: fallbackId,
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name : 'Mundo sem nome',
    summary: typeof raw.summary === 'string' ? raw.summary : '',
    coverAssetPath: typeof raw.coverAssetPath === 'string' ? raw.coverAssetPath : null,
    coverFraming: typeof raw.coverAssetPath === 'string' ? normalizeFraming(raw.coverFraming) : null,
    archived: raw.archived === true,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : now,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : now,
    settings: raw.settings && typeof raw.settings === 'object' ? raw.settings : {}
  }
}

export async function readWorld(id: string): Promise<WorldMeta> {
  const file = path.join(worldDir(id), 'world.json')
  if (!(await pathExists(file))) throw new UserError('Este mundo não foi encontrado no Vault.')
  // The folder name is the source of truth for the id.
  return normalize(await readJson<Partial<WorldMeta>>(file), id)
}

async function writeWorld(meta: WorldMeta): Promise<void> {
  await writeJsonAtomic(path.join(worldDir(meta.id), 'world.json'), meta)
}

const metaLocks = new Map<string, Promise<unknown>>()

/** Read-modify-write of world.json, one at a time per world. */
export function writeWorldMeta(id: string, mutate: (meta: WorldMeta) => void): Promise<WorldMeta> {
  const previous = metaLocks.get(id) ?? Promise.resolve()
  const run = previous
    .catch(() => undefined)
    .then(async () => {
      const meta = await readWorld(id)
      mutate(meta)
      meta.updatedAt = new Date().toISOString()
      await writeWorld(meta)
      return meta
    })
  metaLocks.set(id, run)
  return run
}

export async function listWorlds(): Promise<WorldMeta[]> {
  const entries = await fs.readdir(worldsRoot(), { withFileTypes: true })
  const worlds = await Promise.all(
    entries
      .filter((e) => e.isDirectory() && ID_RE.test(e.name))
      .map(async (e) => {
        try {
          return await readWorld(e.name)
        } catch (err) {
          console.warn(`[worlds] ignorando pasta ${e.name}:`, err)
          return null
        }
      })
  )
  return worlds.filter((w): w is WorldMeta => w !== null).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

export async function createWorld(input: WorldInput): Promise<WorldMeta> {
  const name = cleanName(input.name)
  const id = randomUUID()
  const dir = worldDir(id)
  const now = new Date().toISOString()

  await ensureWorldDirs(dir)
  const meta: WorldMeta = {
    schemaVersion: 1,
    id,
    name,
    summary: cleanSummary(input.summary),
    coverAssetPath: null,
    archived: false,
    createdAt: now,
    updatedAt: now,
    settings: {}
  }
  try {
    if (input.coverToken) {
      const src = resolvePick(input.coverToken)
      if (!src) throw new UserError('A imagem escolhida expirou. Selecione-a novamente.')
      meta.coverAssetPath = await importAssetFile(id, src, 'covers', { ask: null })
      meta.coverFraming = normalizeFraming(input.coverFraming)
    }
    await writeJsonAtomic(path.join(dir, 'entities.json'), { schemaVersion: 1, entities: [] })
    await writeWorld(meta)
  } catch (e) {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined)
    throw e
  }
  return meta
}

export async function updateWorld(id: string, input: WorldInput): Promise<WorldMeta> {
  const name = cleanName(input.name)
  const summary = cleanSummary(input.summary)
  let newCover: string | null | undefined
  if (input.removeCover) newCover = null
  else if (input.coverToken) {
    const src = resolvePick(input.coverToken)
    if (!src) throw new UserError('A imagem escolhida expirou. Selecione-a novamente.')
    newCover = await importAssetFile(id, src, 'covers', { ask: null })
  }
  else if (typeof input.coverFromAsset === 'string' && input.coverFromAsset) {
    let src: string
    try {
      // keeps the path inside this world's assets/ (no traversal)
      src = resolveAssetRequest(id, input.coverFromAsset)
    } catch {
      throw new UserError('Essa imagem não está nos Arquivos deste mundo.')
    }
    newCover = await importAssetFile(id, src, 'covers', { ask: null })
  }
  const previous: { cover: string | null } = { cover: null }
  const meta = await writeWorldMeta(id, (m) => {
    previous.cover = m.coverAssetPath
    m.name = name
    m.summary = summary
    if (newCover !== undefined) {
      if (newCover !== m.coverAssetPath) m.coverFraming = null
      m.coverAssetPath = newCover
    }
    if (input.coverFraming !== undefined) m.coverFraming = m.coverAssetPath ? normalizeFraming(input.coverFraming) : null
  })

  // The replaced cover is only ever referenced by world.json, so it can go to the recycle bin.
  const previousCover = previous.cover
  if (previousCover && previousCover !== meta.coverAssetPath && previousCover.startsWith('assets/covers/')) {
    const old = path.resolve(worldDir(id), previousCover)
    await shell.trashItem(old).catch(() => undefined)
  }
  return meta
}

export async function setArchived(id: string, archived: boolean): Promise<WorldMeta> {
  return writeWorldMeta(id, (m) => {
    m.archived = archived
  })
}

/** Rewrites the world id inside world.json and (when present) entities.json after a copy/import. */
export async function reassignWorldId(dir: string, newId: string, patch: Partial<WorldMeta> = {}): Promise<WorldMeta> {
  const worldFile = path.join(dir, 'world.json')
  const meta = normalize(await readJson<Partial<WorldMeta>>(worldFile), newId)
  Object.assign(meta, patch, { id: newId })
  await writeJsonAtomic(worldFile, meta)

  const entitiesFile = path.join(dir, 'entities.json')
  if (await pathExists(entitiesFile)) {
    try {
      const data = await readJson<{ entities?: Array<Record<string, unknown>> }>(entitiesFile)
      if (Array.isArray(data.entities)) {
        data.entities = data.entities.map((e) => ({ ...e, worldId: newId }))
        await writeJsonAtomic(entitiesFile, data)
      }
    } catch {
      /* an unreadable entities.json is left untouched */
    }
  }
  return meta
}

export async function duplicateWorld(id: string): Promise<WorldMeta> {
  const source = worldDir(id)
  if (!(await pathExists(source))) throw new UserError('Este mundo não foi encontrado no Vault.')
  const original = await readWorld(id)
  const newId = randomUUID()
  const staging = path.join(worldsRoot(), `.tmp-dup-${newId}`)
  try {
    await fs.cp(source, staging, { recursive: true, filter: (src) => !src.endsWith('.tmp') })
    const now = new Date().toISOString()
    const meta = await reassignWorldId(staging, newId, {
      name: `${original.name} (cópia)`.slice(0, 80),
      archived: false,
      createdAt: now,
      updatedAt: now
    })
    await withRetry(() => fs.rename(staging, worldDir(newId)))
    return meta
  } catch (e) {
    await fs.rm(staging, { recursive: true, force: true }).catch(() => undefined)
    throw e
  }
}

export async function trashWorld(id: string): Promise<void> {
  const dir = worldDir(id)
  if (!(await pathExists(dir))) throw new UserError('Este mundo não foi encontrado no Vault.')
  try {
    await shell.trashItem(dir)
  } catch {
    throw new UserError('Não foi possível mover o mundo para a lixeira. Nada foi apagado.')
  }
}

export async function revealWorld(id: string): Promise<void> {
  const dir = worldDir(id)
  if (!(await pathExists(dir))) throw new UserError('Este mundo não foi encontrado no Vault.')
  const error = await shell.openPath(dir)
  if (error) throw new UserError('Não foi possível abrir a pasta do mundo.')
}

export { IMAGE_FILTER_EXTENSIONS, registerPick }
