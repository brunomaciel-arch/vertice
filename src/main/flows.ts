import { randomUUID } from 'node:crypto'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { DEFAULT_PALETTE } from '@shared/flow-defaults'
import type {
  FlowDoc,
  FlowEdgeRecord,
  FlowFolder,
  FlowIndex,
  FlowMeta,
  FlowMetaPatch,
  FlowNodeRecord,
  FlowNodeType
} from '@shared/types'
import { UserError, pathExists, readJson, writeJsonAtomic } from './fs-utils'
import { indexFlow, removeFromIndex } from './search-index'
import { moveToTrash } from './trash'
import { isWorldId, worldDir } from './worlds'

const NODE_TYPES: FlowNodeType[] = ['scene', 'check', 'note', 'frame', 'image']
const MAX_NODES = 5000
const MAX_EDGES = 10000
const FOLDERS_FILE = '_folders.json'

const flowsDir = (worldId: string): string => path.join(worldDir(worldId), 'flows')

function flowPath(worldId: string, id: string): string {
  if (!isWorldId(id)) throw new UserError('Identificador de fluxo inválido.')
  return path.join(flowsDir(worldId), `${id}.json`)
}

const locks = new Map<string, Promise<unknown>>()
function withLock<T>(worldId: string, fn: () => Promise<T>): Promise<T> {
  const previous = locks.get(worldId) ?? Promise.resolve()
  const run = previous.catch(() => undefined).then(fn)
  locks.set(worldId, run)
  return run
}

/* ------------------------------ sanitizing ----------------------------- */

const finite = (n: unknown, fallback = 0): number => (typeof n === 'number' && Number.isFinite(n) ? n : fallback)

function cleanNode(raw: Partial<FlowNodeRecord>): FlowNodeRecord | null {
  if (!raw || typeof raw.id !== 'string' || !raw.id || !NODE_TYPES.includes(raw.type as FlowNodeType)) return null
  const node: FlowNodeRecord = {
    id: raw.id,
    type: raw.type as FlowNodeType,
    position: { x: finite(raw.position?.x), y: finite(raw.position?.y) },
    data: raw.data && typeof raw.data === 'object' ? raw.data : {}
  }
  if (typeof raw.parentId === 'string' && raw.parentId) node.parentId = raw.parentId
  if (typeof raw.width === 'number' && Number.isFinite(raw.width)) node.width = Math.max(40, raw.width)
  if (typeof raw.height === 'number' && Number.isFinite(raw.height)) node.height = Math.max(40, raw.height)
  return node
}

const isFiniteBend = (b: unknown): b is { dx: number; dy: number } =>
  !!b && typeof b === 'object' && Number.isFinite((b as { dx: unknown }).dx) && Number.isFinite((b as { dy: unknown }).dy) && Math.abs((b as { dx: number }).dx) < 1e6 && Math.abs((b as { dy: number }).dy) < 1e6

function cleanEdge(raw: Partial<FlowEdgeRecord>, nodeIds: Set<string>): FlowEdgeRecord | null {
  if (!raw || typeof raw.id !== 'string' || typeof raw.source !== 'string' || typeof raw.target !== 'string') return null
  if (!nodeIds.has(raw.source) || !nodeIds.has(raw.target)) return null
  const edge: FlowEdgeRecord = {
    id: raw.id,
    source: raw.source,
    target: raw.target,
    data: {
      lineStyle: (['orthogonal', 'straight', 'step'] as const).find((s) => s === raw.data?.lineStyle) ?? 'curve',
      traveled: raw.data?.traveled === true,
      ...(typeof raw.data?.color === 'string' ? { color: raw.data.color } : {}),
      ...(isFiniteBend(raw.data?.bend) ? { bend: { dx: Math.round(raw.data!.bend!.dx), dy: Math.round(raw.data!.bend!.dy) } } : {})
    }
  }
  if (typeof raw.sourceHandle === 'string') edge.sourceHandle = raw.sourceHandle
  if (typeof raw.targetHandle === 'string') edge.targetHandle = raw.targetHandle
  if (typeof raw.label === 'string' && raw.label) edge.label = raw.label.slice(0, 120)
  return edge
}

function normalize(raw: Partial<FlowDoc>, id: string): FlowDoc {
  const now = new Date().toISOString()
  const nodes = (Array.isArray(raw.nodes) ? raw.nodes : []).slice(0, MAX_NODES).map(cleanNode).filter((n): n is FlowNodeRecord => n !== null)
  const ids = new Set(nodes.map((n) => n.id))
  // a parent that does not exist anymore must not leave an orphaned child
  for (const n of nodes) if (n.parentId && !ids.has(n.parentId)) delete n.parentId
  const edges = (Array.isArray(raw.edges) ? raw.edges : []).slice(0, MAX_EDGES).map((e) => cleanEdge(e, ids)).filter((e): e is FlowEdgeRecord => e !== null)
  const palette =
    Array.isArray(raw.palette) && raw.palette.length === 8
      ? raw.palette.map((p, i) => ({
          id: typeof p?.id === 'string' ? p.id : DEFAULT_PALETTE[i].id,
          label: typeof p?.label === 'string' && p.label.trim() ? p.label.trim().slice(0, 30) : DEFAULT_PALETTE[i].label,
          color: typeof p?.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(p.color) ? p.color : DEFAULT_PALETTE[i].color
        }))
      : DEFAULT_PALETTE.map((p) => ({ ...p }))
  const doc: FlowDoc = {
    schemaVersion: 1,
    id,
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 100) : 'Fluxo sem nome',
    folderId: typeof raw.folderId === 'string' ? raw.folderId : null,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : now,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : now,
    palette,
    nodes,
    edges
  }
  const v = raw.viewport
  if (v && Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.zoom)) doc.viewport = { x: v.x, y: v.y, zoom: v.zoom }
  return doc
}

function metaOf(doc: FlowDoc): FlowMeta {
  const states = doc.nodes.filter((n) => n.type === 'scene' || n.type === 'check')
  return {
    id: doc.id,
    name: doc.name,
    folderId: doc.folderId,
    updatedAt: doc.updatedAt,
    sceneCount: states.length,
    doneCount: states.filter((n) => n.data.status === 'done').length
  }
}

/* -------------------------------- folders ------------------------------- */

async function readFolders(worldId: string): Promise<FlowFolder[]> {
  const file = path.join(flowsDir(worldId), FOLDERS_FILE)
  if (!(await pathExists(file))) return []
  try {
    const data = await readJson<{ folders?: FlowFolder[] }>(file)
    return (Array.isArray(data.folders) ? data.folders : [])
      .filter((f) => typeof f?.id === 'string' && typeof f?.name === 'string')
      .map((f) => ({ id: f.id, name: f.name.trim().slice(0, 60) || 'Pasta' }))
  } catch {
    return []
  }
}

export function saveFolders(worldId: string, folders: FlowFolder[]): Promise<FlowFolder[]> {
  return withLock(worldId, async () => {
    const clean = (Array.isArray(folders) ? folders : [])
      .filter((f) => typeof f?.id === 'string' && f.id)
      .map((f) => ({ id: f.id, name: String(f.name ?? '').trim().slice(0, 60) || 'Pasta' }))
      .slice(0, 200)
    await writeJsonAtomic(path.join(flowsDir(worldId), FOLDERS_FILE), { schemaVersion: 1, folders: clean })
    // flows pointing to a folder that no longer exists go back to the root
    const known = new Set(clean.map((f) => f.id))
    for (const file of await listFlowFiles(worldId)) {
      const abs = path.join(flowsDir(worldId), file)
      try {
        const doc = await readJson<FlowDoc>(abs)
        if (doc.folderId && !known.has(doc.folderId)) {
          doc.folderId = null
          await writeJsonAtomic(abs, doc)
        }
      } catch {
        /* skipped */
      }
    }
    return clean
  })
}

/* ---------------------------------- API --------------------------------- */

async function listFlowFiles(worldId: string): Promise<string[]> {
  try {
    return (await fs.readdir(flowsDir(worldId))).filter((f) => f.endsWith('.json') && f !== FOLDERS_FILE && isWorldId(f.slice(0, -5)))
  } catch {
    return []
  }
}

export async function flowIndex(worldId: string): Promise<FlowIndex> {
  const flows: FlowMeta[] = []
  for (const file of await listFlowFiles(worldId)) {
    const id = file.slice(0, -5)
    try {
      flows.push(metaOf(normalize(await readJson<Partial<FlowDoc>>(path.join(flowsDir(worldId), file)), id)))
    } catch {
      /* unreadable files are skipped */
    }
  }
  flows.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
  return { folders: await readFolders(worldId), flows }
}

export function createFlow(worldId: string, input: { name: string; folderId?: string | null }): Promise<FlowDoc> {
  return withLock(worldId, async () => {
    const now = new Date().toISOString()
    const doc = normalize(
      {
        name: String(input?.name ?? '').trim() || 'Novo fluxo',
        folderId: input?.folderId ?? null,
        createdAt: now,
        updatedAt: now,
        nodes: [],
        edges: []
      },
      randomUUID()
    )
    await writeJsonAtomic(flowPath(worldId, doc.id), doc)
    await indexFlow(worldId, doc)
    return doc
  })
}

export async function readFlow(worldId: string, id: string): Promise<FlowDoc> {
  const file = flowPath(worldId, id)
  if (!(await pathExists(file))) throw new UserError('Este fluxo não existe mais.')
  return normalize(await readJson<Partial<FlowDoc>>(file), id)
}

export function writeFlow(worldId: string, id: string, incoming: FlowDoc): Promise<void> {
  return withLock(worldId, async () => {
    const file = flowPath(worldId, id)
    const existing = (await pathExists(file)) ? await readJson<Partial<FlowDoc>>(file).catch(() => ({}) as Partial<FlowDoc>) : {}
    const doc = normalize({ ...incoming, createdAt: existing.createdAt ?? incoming.createdAt }, id)
    doc.updatedAt = new Date().toISOString()
    await writeJsonAtomic(file, doc)
    await indexFlow(worldId, doc)
  })
}

export function patchFlowMeta(worldId: string, id: string, patch: FlowMetaPatch): Promise<FlowMeta> {
  return withLock(worldId, async () => {
    const doc = await readFlow(worldId, id)
    if (typeof patch.name === 'string' && patch.name.trim()) doc.name = patch.name.trim().slice(0, 100)
    if (patch.folderId !== undefined) {
      const folders = await readFolders(worldId)
      doc.folderId = patch.folderId && folders.some((f) => f.id === patch.folderId) ? patch.folderId : null
    }
    doc.updatedAt = new Date().toISOString()
    await writeJsonAtomic(flowPath(worldId, id), doc)
    await indexFlow(worldId, doc)
    return metaOf(doc)
  })
}

export function deleteFlow(worldId: string, id: string): Promise<void> {
  return withLock(worldId, async () => {
    const file = flowPath(worldId, id)
    if (await pathExists(file)) await moveToTrash(worldDir(worldId), file)
    await removeFromIndex(worldId, 'flow', id)
  })
}
