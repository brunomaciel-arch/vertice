import { randomUUID } from 'node:crypto'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import type {
  ChronosDoc,
  ChronosEvent,
  GenealogyMeta,
  GenealogyTree,
  MapCreateInput,
  MapDoc,
  MapLayer,
  MapMeta,
  MapPin,
  MapPoint,
  MapShape,
  WorldDate
} from '@shared/types'
import { UserError, pathExists, readJson, writeJsonAtomic } from './fs-utils'
import { indexChronos, indexMap, indexTree, removeFromIndex } from './search-index'
import { moveToTrash } from './trash'
import { isWorldId, worldDir } from './worlds'

/* Persistence: chronos.json, maps/<id>.json and genealogy/<id>.json. */

const HEX = /^#[0-9a-fA-F]{6}$/
const ASSET_RE = /^assets\/[^\\]+$/
const str = (v: unknown, max: number, fallback = ''): string => (typeof v === 'string' ? v.trim().slice(0, max) : fallback)
const finite = (v: unknown, fallback = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback)
const color = (v: unknown, fallback: string): string => (typeof v === 'string' && HEX.test(v) ? v : fallback)
const arr = (v: unknown): Array<Record<string, unknown>> => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : [])
const id = (v: unknown): string => (typeof v === 'string' && v.length > 0 && v.length <= 64 ? v : randomUUID())
const ids = (v: unknown): string[] => [...new Set((Array.isArray(v) ? v : []).filter((x): x is string => typeof x === 'string' && isWorldId(x)))]

const locks = new Map<string, Promise<unknown>>()
function withLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const previous = locks.get(key) ?? Promise.resolve()
  const run = previous.catch(() => undefined).then(fn)
  locks.set(key, run)
  return run
}

/* ================================ Cronos ================================ */

function date(v: unknown): WorldDate {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  return {
    year: Math.round(Math.min(1e7, Math.max(-1e7, finite(o.year, 1)))),
    month: Math.max(0, Math.round(finite(o.month, 0))),
    day: Math.max(1, Math.round(finite(o.day, 1)))
  }
}

export function normalizeChronos(raw: unknown): ChronosDoc {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const tracks = arr(r.tracks)
    .slice(0, 50)
    .map((t) => ({ id: id(t.id), name: str(t.name, 60) || 'Trilha', color: color(t.color, '#b385ff') }))
  if (tracks.length === 0) tracks.push({ id: 'trilha-principal', name: 'História principal', color: '#b385ff' })
  const trackIds = new Set(tracks.map((t) => t.id))
  const events: ChronosEvent[] = arr(r.events)
    .slice(0, 20_000)
    .map((e) => {
      const ev: ChronosEvent = {
        id: id(e.id),
        trackId: typeof e.trackId === 'string' && trackIds.has(e.trackId) ? e.trackId : tracks[0].id,
        title: str(e.title, 160) || 'Evento',
        start: date(e.start),
        description: typeof e.description === 'string' ? e.description.slice(0, 100_000) : '',
        entityIds: ids(e.entityIds)
      }
      if (e.end) ev.end = date(e.end)
      if (typeof e.color === 'string' && HEX.test(e.color)) ev.color = e.color
      return ev
    })
  return {
    schemaVersion: 1,
    tracks,
    eras: arr(r.eras)
      .slice(0, 200)
      .map((e) => ({ id: id(e.id), name: str(e.name, 80) || 'Era', start: date(e.start), end: date(e.end), color: color(e.color, '#4cc9f0') })),
    events
  }
}

const chronosFile = (worldId: string): string => path.join(worldDir(worldId), 'chronos.json')

export async function readChronos(worldId: string): Promise<ChronosDoc> {
  const file = chronosFile(worldId)
  if (!(await pathExists(file))) return normalizeChronos({})
  try {
    return normalizeChronos(await readJson(file))
  } catch {
    throw new UserError('O arquivo chronos.json está corrompido. Restaure um backup ou apague o arquivo para começar de novo.')
  }
}

export function writeChronos(worldId: string, doc: ChronosDoc): Promise<void> {
  return withLock(`chronos:${worldId}`, async () => {
    const clean = normalizeChronos(doc)
    await writeJsonAtomic(chronosFile(worldId), clean)
    await indexChronos(worldId, clean)
  })
}

/* ================================== Maps ================================= */

function point(v: unknown): MapPoint | null {
  if (!Array.isArray(v) || v.length < 2) return null
  const [x, y] = v
  return typeof x === 'number' && typeof y === 'number' && Number.isFinite(x) && Number.isFinite(y) ? [Math.round(x * 10) / 10, Math.round(y * 10) / 10] : null
}

function shape(s: Record<string, unknown>, layerIds: Set<string>, firstLayer: string, minPoints: number): MapShape | null {
  const points = (Array.isArray(s.points) ? s.points : []).map(point).filter((p): p is MapPoint => p !== null).slice(0, 5000)
  if (points.length < minPoints) return null
  const out: MapShape = {
    id: id(s.id),
    layerId: typeof s.layerId === 'string' && layerIds.has(s.layerId) ? s.layerId : firstLayer,
    name: str(s.name, 120),
    points,
    color: color(s.color, '#4cc9f0')
  }
  if (typeof s.entityId === 'string' && isWorldId(s.entityId)) out.entityId = s.entityId
  return out
}

function normalizeMap(raw: unknown, mapId: string): MapDoc {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const now = new Date().toISOString()
  const layers: MapLayer[] = arr(r.layers)
    .slice(0, 50)
    .map((l) => ({ id: id(l.id), name: str(l.name, 60) || 'Camada', visible: l.visible !== false }))
  if (layers.length === 0) layers.push({ id: 'camada-geral', name: 'Geral', visible: true })
  const layerIds = new Set(layers.map((l) => l.id))
  const first = layers[0].id
  const scaleRaw = (r.scale && typeof r.scale === 'object' ? r.scale : {}) as Record<string, unknown>
  const upp = finite(scaleRaw.unitsPerPixel, NaN)
  const pins: MapPin[] = arr(r.pins)
    .slice(0, 10_000)
    .map((p) => {
      const pin: MapPin = {
        id: id(p.id),
        layerId: typeof p.layerId === 'string' && layerIds.has(p.layerId) ? p.layerId : first,
        x: finite(p.x),
        y: finite(p.y),
        label: str(p.label, 120),
        color: color(p.color, '#ef476f')
      }
      if (typeof p.entityId === 'string' && isWorldId(p.entityId)) pin.entityId = p.entityId
      return pin
    })
  const imagePath = typeof r.imagePath === 'string' && ASSET_RE.test(r.imagePath) && !r.imagePath.includes('..') ? r.imagePath : ''
  return {
    schemaVersion: 1,
    id: mapId,
    name: str(r.name, 100) || 'Mapa sem nome',
    imagePath,
    width: Math.max(1, Math.round(finite(r.width, 1000))),
    height: Math.max(1, Math.round(finite(r.height, 1000))),
    scale: { unitsPerPixel: Number.isFinite(upp) && upp > 0 ? upp : null, unit: str(scaleRaw.unit, 20) || 'km' },
    layers,
    pins,
    regions: arr(r.regions).map((s) => shape(s, layerIds, first, 3)).filter((s): s is MapShape => s !== null).slice(0, 5000),
    routes: arr(r.routes).map((s) => shape(s, layerIds, first, 2)).filter((s): s is MapShape => s !== null).slice(0, 5000),
    createdAt: typeof r.createdAt === 'string' ? r.createdAt : now,
    updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : now
  }
}

const mapsDir = (worldId: string): string => path.join(worldDir(worldId), 'maps')
function mapPath(worldId: string, mapId: string): string {
  if (!isWorldId(mapId)) throw new UserError('Identificador de mapa inválido.')
  return path.join(mapsDir(worldId), `${mapId}.json`)
}

async function jsonIds(dir: string): Promise<string[]> {
  try {
    return (await fs.readdir(dir)).filter((f) => f.endsWith('.json') && isWorldId(f.slice(0, -5))).map((f) => f.slice(0, -5))
  } catch {
    return []
  }
}

export async function listMaps(worldId: string): Promise<MapMeta[]> {
  const out: MapMeta[] = []
  for (const mid of await jsonIds(mapsDir(worldId))) {
    try {
      const doc = normalizeMap(await readJson(mapPath(worldId, mid)), mid)
      out.push({ id: mid, name: doc.name, imagePath: doc.imagePath, updatedAt: doc.updatedAt, pinCount: doc.pins.length })
    } catch {
      /* skipped */
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
}

export async function createMap(worldId: string, input: MapCreateInput): Promise<MapDoc> {
  if (!input || typeof input.imagePath !== 'string' || !input.imagePath.startsWith('assets/')) throw new UserError('Escolha a imagem do mapa.')
  const mid = randomUUID()
  const doc = normalizeMap({ name: input.name, imagePath: input.imagePath, width: input.width, height: input.height }, mid)
  if (!doc.imagePath) throw new UserError('Caminho de imagem inválido.')
  await writeJsonAtomic(mapPath(worldId, mid), doc)
  await indexMap(worldId, doc)
  return doc
}

export async function readMap(worldId: string, mapId: string): Promise<MapDoc> {
  const file = mapPath(worldId, mapId)
  if (!(await pathExists(file))) throw new UserError('Este mapa não existe mais.')
  return normalizeMap(await readJson(file), mapId)
}

export function writeMap(worldId: string, mapId: string, doc: MapDoc): Promise<void> {
  return withLock(`map:${worldId}:${mapId}`, async () => {
    const file = mapPath(worldId, mapId)
    const existing = (await pathExists(file)) ? await readJson<Partial<MapDoc>>(file).catch(() => ({}) as Partial<MapDoc>) : {}
    const clean = normalizeMap({ ...doc, imagePath: existing.imagePath ?? doc.imagePath, createdAt: existing.createdAt }, mapId)
    clean.updatedAt = new Date().toISOString()
    await writeJsonAtomic(file, clean)
    await indexMap(worldId, clean)
  })
}

export function deleteMap(worldId: string, mapId: string): Promise<void> {
  return withLock(`map:${worldId}:${mapId}`, async () => {
    const file = mapPath(worldId, mapId)
    if (await pathExists(file)) await moveToTrash(worldDir(worldId), file)
    await removeFromIndex(worldId, 'map', mapId)
  })
}

/* =============================== Genealogy =============================== */

function normalizeTree(raw: unknown, treeId: string): GenealogyTree {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const now = new Date().toISOString()
  const memberIds = ids(r.memberIds).slice(0, 5000)
  const members = new Set(memberIds)
  const positions: GenealogyTree['positions'] = {}
  if (r.positions && typeof r.positions === 'object') {
    for (const [k, v] of Object.entries(r.positions as Record<string, unknown>)) {
      const p = v as Record<string, unknown>
      if (members.has(k) && p && Number.isFinite(p.x) && Number.isFinite(p.y)) positions[k] = { x: Math.round(p.x as number), y: Math.round(p.y as number) }
    }
  }
  return {
    schemaVersion: 1,
    id: treeId,
    name: str(r.name, 100) || 'Árvore sem nome',
    memberIds,
    positions,
    createdAt: typeof r.createdAt === 'string' ? r.createdAt : now,
    updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : now
  }
}

const treesDir = (worldId: string): string => path.join(worldDir(worldId), 'genealogy')
function treePath(worldId: string, treeId: string): string {
  if (!isWorldId(treeId)) throw new UserError('Identificador de árvore inválido.')
  return path.join(treesDir(worldId), `${treeId}.json`)
}

export async function listTrees(worldId: string): Promise<GenealogyMeta[]> {
  const out: GenealogyMeta[] = []
  for (const tid of await jsonIds(treesDir(worldId))) {
    try {
      const t = normalizeTree(await readJson(treePath(worldId, tid)), tid)
      out.push({ id: tid, name: t.name, memberCount: t.memberIds.length, updatedAt: t.updatedAt })
    } catch {
      /* skipped */
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
}

export async function createTree(worldId: string, name: string, memberIds: string[] = []): Promise<GenealogyTree> {
  const tid = randomUUID()
  const tree = normalizeTree({ name, memberIds }, tid)
  await writeJsonAtomic(treePath(worldId, tid), tree)
  await indexTree(worldId, tree)
  return tree
}

export async function readTree(worldId: string, treeId: string): Promise<GenealogyTree> {
  const file = treePath(worldId, treeId)
  if (!(await pathExists(file))) throw new UserError('Esta árvore não existe mais.')
  return normalizeTree(await readJson(file), treeId)
}

export function writeTree(worldId: string, treeId: string, tree: GenealogyTree): Promise<void> {
  return withLock(`tree:${worldId}:${treeId}`, async () => {
    const file = treePath(worldId, treeId)
    const existing = (await pathExists(file)) ? await readJson<Partial<GenealogyTree>>(file).catch(() => ({}) as Partial<GenealogyTree>) : {}
    const clean = normalizeTree({ ...tree, createdAt: existing.createdAt }, treeId)
    clean.updatedAt = new Date().toISOString()
    await writeJsonAtomic(file, clean)
    await indexTree(worldId, clean)
  })
}

export function deleteTree(worldId: string, treeId: string): Promise<void> {
  return withLock(`tree:${worldId}:${treeId}`, async () => {
    const file = treePath(worldId, treeId)
    if (await pathExists(file)) await moveToTrash(worldDir(worldId), file)
    await removeFromIndex(worldId, 'tree', treeId)
  })
}
