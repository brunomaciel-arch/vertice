import { normalizeFraming } from '@shared/image-framing'
import { randomUUID } from 'node:crypto'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import type {
  Entity,
  EntityCreateInput,
  EntityPatch,
  EntityRelation,
  EntityType,
  PropertyValue,
  RelationCategory
} from '@shared/types'
import { UserError, pathExists, readJson, writeFileAtomic, writeJsonAtomic } from './fs-utils'
import { buildDocument, parseDocument } from './frontmatter'
import { indexEntityBody, invalidateIndex, removeFromIndex } from './search-index'
import { moveToTrash } from './trash'
import { isWorldId, worldDir } from './worlds'

const TYPES: EntityType[] = ['character', 'creature', 'location', 'faction', 'item', 'concept', 'custom']
const CATEGORIES: RelationCategory[] = ['social', 'family', 'spatial', 'causal']
const ASSET_PATH_RE = /^assets\/[^\\]+$/
const COLOR_RE = /^#[0-9a-fA-F]{6}$/
const BODY_TOUCH_INTERVAL_MS = 30_000

/* One writer at a time per world: entities.json is read-modify-write. */
const locks = new Map<string, Promise<unknown>>()
function withLock<T>(worldId: string, fn: () => Promise<T>): Promise<T> {
  const previous = locks.get(worldId) ?? Promise.resolve()
  const run = previous.catch(() => undefined).then(fn)
  locks.set(worldId, run)
  return run
}

const entitiesFile = (worldId: string): string => path.join(worldDir(worldId), 'entities.json')

function wikiPath(worldId: string, id: string): string {
  if (!isWorldId(id)) throw new UserError('Identificador de entidade inválido.')
  return path.join(worldDir(worldId), 'wiki', `${id}.md`)
}

async function readAll(worldId: string): Promise<Entity[]> {
  const file = entitiesFile(worldId)
  if (!(await pathExists(file))) return []
  const data = await readJson<{ entities?: Entity[] }>(file)
  return Array.isArray(data.entities) ? data.entities : []
}

async function writeAll(worldId: string, entities: Entity[]): Promise<void> {
  await writeJsonAtomic(entitiesFile(worldId), { schemaVersion: 1, entities })
}

/* ----------------------------- sanitizing ----------------------------- */

function cleanName(value: unknown): string {
  const name = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : ''
  if (!name) throw new UserError('Dê um nome à entidade.')
  return name.slice(0, 120)
}

function cleanStrings(value: unknown, maxItems: number, maxLength: number): string[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of value) {
    if (typeof item !== 'string') continue
    const text = item.trim().replace(/\s+/g, ' ').slice(0, maxLength)
    const k = text.toLowerCase()
    if (!text || seen.has(k)) continue
    seen.add(k)
    out.push(text)
    if (out.length >= maxItems) break
  }
  return out
}

function cleanProperties(value: unknown): Record<string, PropertyValue> {
  const out: Record<string, PropertyValue> = {}
  if (!value || typeof value !== 'object') return out
  for (const [rawKey, rawValue] of Object.entries(value as Record<string, unknown>)) {
    const k = rawKey.trim().slice(0, 60)
    if (!k || k in out) continue
    if (typeof rawValue === 'string') out[k] = rawValue.slice(0, 2000)
    else if (typeof rawValue === 'number' && Number.isFinite(rawValue)) out[k] = rawValue
    else if (typeof rawValue === 'boolean') out[k] = rawValue
  }
  return out
}

function cleanRelations(value: unknown, validIds: Set<string>, selfId: string): EntityRelation[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  const out: EntityRelation[] = []
  for (const r of value as Array<Partial<EntityRelation>>) {
    const label = typeof r?.label === 'string' ? r.label.trim().slice(0, 60) : ''
    const target = r?.targetEntityId
    if (!label || typeof target !== 'string' || target === selfId || !validIds.has(target)) continue
    const category = CATEGORIES.includes(r.category as RelationCategory) ? (r.category as RelationCategory) : 'social'
    const k = `${target}|${label.toLowerCase()}|${category}`
    if (seen.has(k)) continue
    seen.add(k)
    out.push({ targetEntityId: target, label, category })
  }
  return out
}

function applyPatch(entity: Entity, patch: EntityPatch, validIds: Set<string>): void {
  if (patch.type !== undefined) {
    if (!TYPES.includes(patch.type)) throw new UserError('Tipo de entidade inválido.')
    entity.type = patch.type
  }
  if (patch.name !== undefined) entity.name = cleanName(patch.name)
  if (patch.aliases !== undefined) entity.aliases = cleanStrings(patch.aliases, 30, 120)
  if (patch.tags !== undefined) entity.tags = cleanStrings(patch.tags, 40, 40)
  if (patch.summary !== undefined) entity.summary = String(patch.summary).trim().slice(0, 400)
  if (patch.properties !== undefined) entity.properties = cleanProperties(patch.properties)
  if (patch.relations !== undefined) entity.relations = cleanRelations(patch.relations, validIds, entity.id)

  if (patch.avatarAssetPath !== undefined) {
    const before = entity.avatarAssetPath
    if (patch.avatarAssetPath === null) delete entity.avatarAssetPath
    else if (ASSET_PATH_RE.test(patch.avatarAssetPath) && !patch.avatarAssetPath.includes('..')) {
      entity.avatarAssetPath = patch.avatarAssetPath
    } else throw new UserError('Caminho de imagem inválido.')
    // a new picture starts centered
    if (entity.avatarAssetPath !== before) delete entity.avatarFraming
  }
  if (patch.avatarFraming !== undefined) {
    const f = normalizeFraming(patch.avatarFraming)
    if (f && entity.avatarAssetPath) entity.avatarFraming = f
    else delete entity.avatarFraming
  }
  if (patch.color !== undefined) {
    if (patch.color === null) delete entity.color
    else if (COLOR_RE.test(patch.color)) entity.color = patch.color.toLowerCase()
    else throw new UserError('Cor inválida.')
  }
  if (patch.linkedSheetId !== undefined) {
    if (patch.linkedSheetId === null) delete entity.linkedSheetId
    else entity.linkedSheetId = String(patch.linkedSheetId).slice(0, 100)
  }
}

/* ------------------------------ markdown ------------------------------ */

function frontmatterOf(e: Entity): Record<string, unknown> {
  // Derived snapshot for external tools; entities.json stays the source of truth.
  return { id: e.id, type: e.type, title: e.name, aliases: e.aliases, tags: e.tags }
}

async function readBodyFile(worldId: string, id: string): Promise<string> {
  const file = wikiPath(worldId, id)
  if (!(await pathExists(file))) return ''
  return parseDocument(await fs.readFile(file, 'utf8')).body
}

async function writeDocument(worldId: string, entity: Entity, body: string): Promise<void> {
  await writeFileAtomic(wikiPath(worldId, entity.id), buildDocument(frontmatterOf(entity), body))
}

/* -------------------------------- API --------------------------------- */

export async function listEntities(worldId: string): Promise<Entity[]> {
  invalidateIndex(worldId) // the world was just opened (or refreshed): files may have changed via sync
  const entities = await readAll(worldId)
  return entities.map((e) => ({ ...e, worldId }))
}

export function createEntity(worldId: string, input: EntityCreateInput): Promise<Entity> {
  return withLock(worldId, async () => {
    if (!TYPES.includes(input.type)) throw new UserError('Tipo de entidade inválido.')
    const now = new Date().toISOString()
    const entity: Entity = {
      id: randomUUID(),
      worldId,
      type: input.type,
      name: cleanName(input.name),
      aliases: [],
      summary: typeof input.summary === 'string' ? input.summary.trim().slice(0, 400) : '',
      tags: [],
      properties: {},
      relations: [],
      createdAt: now,
      updatedAt: now
    }
    const body = typeof input.body === 'string' ? input.body : ''
    await writeDocument(worldId, entity, body)
    try {
      const all = await readAll(worldId)
      await writeAll(worldId, [...all, entity])
    } catch (e) {
      await fs.rm(wikiPath(worldId, entity.id), { force: true }).catch(() => undefined)
      throw e
    }
    await indexEntityBody(worldId, entity.id, body)
    return entity
  })
}

export function updateEntity(worldId: string, id: string, patch: EntityPatch): Promise<Entity> {
  return withLock(worldId, async () => {
    const all = await readAll(worldId)
    const entity = all.find((e) => e.id === id)
    if (!entity) throw new UserError('Esta entidade não existe mais.')
    const before = JSON.stringify([entity.name, entity.type, entity.aliases, entity.tags])
    applyPatch(entity, patch, new Set(all.map((e) => e.id)))
    entity.worldId = worldId
    entity.updatedAt = new Date().toISOString()
    await writeAll(worldId, all)

    if (before !== JSON.stringify([entity.name, entity.type, entity.aliases, entity.tags])) {
      await writeDocument(worldId, entity, await readBodyFile(worldId, id))
    }
    return entity
  })
}

export function deleteEntity(worldId: string, id: string): Promise<void> {
  return withLock(worldId, async () => {
    const all = await readAll(worldId)
    if (!all.some((e) => e.id === id)) return
    const remaining = all
      .filter((e) => e.id !== id)
      .map((e) => ({ ...e, relations: e.relations.filter((r) => r.targetEntityId !== id) }))
    const file = wikiPath(worldId, id)
    if (await pathExists(file)) await moveToTrash(worldDir(worldId), file)
    await writeAll(worldId, remaining)
    await removeFromIndex(worldId, 'entity', id)
  })
}

export async function readEntityBody(worldId: string, id: string): Promise<string> {
  return readBodyFile(worldId, id)
}

export function writeEntityBody(worldId: string, id: string, markdown: string): Promise<void> {
  return withLock(worldId, async () => {
    const all = await readAll(worldId)
    const entity = all.find((e) => e.id === id)
    if (!entity) throw new UserError('Esta entidade não existe mais.')
    await writeDocument(worldId, entity, markdown)
    await indexEntityBody(worldId, id, markdown)
    // Avoid rewriting the index on every autosave: only touch updatedAt once in a while.
    if (Date.now() - new Date(entity.updatedAt).getTime() > BODY_TOUCH_INTERVAL_MS) {
      entity.updatedAt = new Date().toISOString()
      await writeAll(worldId, all)
    }
  })
}

export async function getEntityName(worldId: string, id: string): Promise<string | null> {
  return (await readAll(worldId)).find((e) => e.id === id)?.name ?? null
}
