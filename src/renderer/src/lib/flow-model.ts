import { normalizeFraming } from '@shared/image-framing'
import type { Edge, Node } from '@xyflow/react'
import { DEFAULT_PALETTE } from '@shared/flow-defaults'
import type {
  CheckData,
  CheckOutputDirection,
  ExecStatus,
  FlowDoc,
  FlowEdgeData,
  FlowEdgeRecord,
  FlowNodeRecord,
  FlowNote,
  FrameData,
  ImageNodeData,
  NoteKind,
  NoteNodeData,
  SceneData,
  ScenePaletteEntry
} from '@shared/types'

type Dict<T> = T & Record<string, unknown>

export type SceneNode = Node<Dict<SceneData>, 'scene'>
export type CheckNode = Node<Dict<CheckData>, 'check'>
export type NoteNodeT = Node<Dict<NoteNodeData>, 'note'>
export type FrameNode = Node<Dict<FrameData>, 'frame'>
export type ImageNodeT = Node<Dict<ImageNodeData>, 'image'>
export type FlowNode = SceneNode | CheckNode | NoteNodeT | FrameNode | ImageNodeT
export type FlowEdge = Edge<Dict<FlowEdgeData>>

export const SCENE_WIDTH = 300
export const NOTE_COLORS = ['#ffd166', '#4cc9f0', '#06d6a0', '#ef476f', '#b385ff', '#f4a261', '#f78fb3', '#8d99ae']

export const STATUS_LABEL: Record<ExecStatus, string> = {
  pending: 'Pendente',
  current: 'Atual',
  done: 'Feita',
  discarded: 'Descartada'
}

export const NOTE_KINDS: Array<{ value: NoteKind; label: string }> = [
  { value: 'note', label: 'Nota' },
  { value: 'clue', label: 'Pista' },
  { value: 'lock', label: 'Tranca' },
  { value: 'trigger', label: 'Gatilho' },
  { value: 'stat', label: 'Estatística' }
]

export const newId = (): string => crypto.randomUUID()

/**
 * Re-points the connections of a check after its Success/Fail ports move.
 * Outgoing edges enter their targets from the side facing the ports; incoming edges arrive on the opposite side
 * (left when the ports point right, top when they point down). Ports of other checks are never changed.
 */
/**
 * Re-routes the edges of a check when Sucesso/Falha move between the bottom and the right side.
 * A check has three entry points: top, left and the free side (right when outputs are at the bottom, bottom when
 * they are at the right).
 *  - outgoing Sucesso/Falha edges enter their target from the matching side (left for →, top for ↓);
 *  - incoming edges on the main entry are re-aimed (main entry + source leaving from the matching side);
 *  - edges on the side now taken by the outputs move to the side that was freed;
 *  - every other edge keeps its points.
 */
export function retargetCheckEdges(checkId: string, direction: CheckOutputDirection, edges: FlowEdge[], nodes: FlowNode[]): FlowEdge[] {
  const typeOf = new Map(nodes.map((n) => [n.id, n.type]))
  const entry = direction === 'right' ? 'left' : 'top'
  const oldEntry = direction === 'right' ? 'top' : 'left'
  const exit = direction === 'right' ? 'right' : 'bottom'
  const taken = direction === 'right' ? 'right' : 'bottom'
  const freed = direction === 'right' ? 'bottom' : 'right'
  return edges.map((e) => {
    if (e.source === checkId && (e.sourceHandle === 'success' || e.sourceHandle === 'fail')) {
      return typeOf.get(e.target) === 'image' || typeOf.get(e.target) === 'frame' ? e : { ...e, targetHandle: entry }
    }
    if (e.target === checkId) {
      const fromCheckOutput = typeOf.get(e.source) === 'check' && (e.sourceHandle === 'success' || e.sourceHandle === 'fail')
      if (!e.targetHandle || e.targetHandle === oldEntry) return { ...e, targetHandle: entry, sourceHandle: fromCheckOutput ? e.sourceHandle : exit }
      if (e.targetHandle === taken) return { ...e, targetHandle: freed }
      return e
    }
    if (e.source === checkId && e.sourceHandle === taken) return { ...e, sourceHandle: freed }
    return e
  })
}

export const isStateful = (n: FlowNode): n is SceneNode | CheckNode => n.type === 'scene' || n.type === 'check'

export function makeNote(kind: NoteKind = 'note'): FlowNote {
  const color = kind === 'clue' ? '#4cc9f0' : kind === 'lock' ? '#ef476f' : kind === 'trigger' ? '#ffd166' : kind === 'stat' ? '#06d6a0' : '#8d99ae'
  return { id: newId(), kind, color, text: '' }
}

export const makeScene = (position: { x: number; y: number }): SceneNode => ({
  id: newId(),
  type: 'scene',
  position,
  data: { title: 'Nova cena', summary: '', colorId: 'exploration', status: 'pending', notesAbove: [], notesBelow: [], linkedEntityIds: [] }
})

export const makeCheck = (position: { x: number; y: number }): CheckNode => ({
  id: newId(),
  type: 'check',
  position,
  data: { title: 'Teste', condition: '', consequence: '', status: 'pending', notesAbove: [], notesBelow: [], linkedEntityIds: [], outputDirection: 'bottom' }
})

export const makeNoteNode = (position: { x: number; y: number }): NoteNodeT => {
  const n = makeNote('note')
  return { id: newId(), type: 'note', position, width: 240, data: { kind: n.kind, color: n.color, text: '' } }
}

export const makeFrame = (position: { x: number; y: number }): FrameNode => ({
  id: newId(),
  type: 'frame',
  position,
  width: 520,
  height: 340,
  data: { title: 'Novo grupo', tint: '#b385ff' }
})

export const makeImageNode = (position: { x: number; y: number }, assetPath: string, width = 320, height = 220): ImageNodeT => ({
  id: newId(),
  type: 'image',
  position,
  width,
  height,
  data: { assetPath, caption: '' }
})

/* ----------------------------- (de)serialize ----------------------------- */

const asString = (v: unknown, d = ''): string => (typeof v === 'string' ? v : d)
const asNotes = (v: unknown): FlowNote[] =>
  Array.isArray(v)
    ? v
        .filter((n) => n && typeof n === 'object')
        .map((n) => ({
          id: asString(n.id) || newId(),
          kind: (['note', 'clue', 'lock', 'trigger', 'stat'].includes(n.kind) ? n.kind : 'note') as NoteKind,
          color: asString(n.color, '#8d99ae'),
          text: asString(n.text)
        }))
    : []
const asStatus = (v: unknown): ExecStatus => (['pending', 'current', 'done', 'discarded'].includes(v as string) ? (v as ExecStatus) : 'pending')
const asIds = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])

function hydrateNode(rec: FlowNodeRecord): FlowNode {
  const d = rec.data
  const base = { id: rec.id, position: rec.position, ...(rec.parentId ? { parentId: rec.parentId } : {}), ...(rec.width ? { width: rec.width } : {}), ...(rec.height ? { height: rec.height } : {}) }
  switch (rec.type) {
    case 'scene':
      return {
        ...base,
        type: 'scene',
        data: {
          title: asString(d.title, 'Cena'),
          summary: asString(d.summary),
          colorId: asString(d.colorId, 'exploration'),
          status: asStatus(d.status),
          notesAbove: asNotes(d.notesAbove),
          notesBelow: asNotes(d.notesBelow),
          linkedEntityIds: asIds(d.linkedEntityIds),
          ...(typeof d.journalDocId === 'string' ? { journalDocId: d.journalDocId } : {}),
          ...(typeof d.vttSceneId === 'string' ? { vttSceneId: d.vttSceneId } : {})
        }
      }
    case 'check':
      return {
        ...base,
        type: 'check',
        data: {
          title: asString(d.title, 'Teste'),
          condition: asString(d.condition),
          consequence: asString(d.consequence),
          status: asStatus(d.status),
          notesAbove: asNotes(d.notesAbove),
          notesBelow: asNotes(d.notesBelow),
          linkedEntityIds: asIds(d.linkedEntityIds),
          outputDirection: d.outputDirection === 'right' ? 'right' : 'bottom'
        }
      }
    case 'note':
      return {
        ...base,
        type: 'note',
        data: { kind: (['note', 'clue', 'lock', 'trigger', 'stat'].includes(d.kind as string) ? d.kind : 'note') as NoteKind, color: asString(d.color, '#8d99ae'), text: asString(d.text) }
      }
    case 'frame':
      return { ...base, type: 'frame', data: { title: asString(d.title, 'Grupo'), tint: asString(d.tint, '#b385ff') } }
    default:
      return { ...base, type: 'image', data: { assetPath: asString(d.assetPath), caption: asString(d.caption), framing: normalizeFraming(d.framing) } }
  }
}

/** React Flow needs parents before their children. */
export function hydrateNodes(records: FlowNodeRecord[]): FlowNode[] {
  const nodes = records.map(hydrateNode)
  return [...nodes.filter((n) => n.type === 'frame'), ...nodes.filter((n) => n.type !== 'frame')]
}

export function hydrateEdges(records: FlowEdgeRecord[]): FlowEdge[] {
  return records.map((e) => ({
    id: e.id,
    source: e.source,
    target: e.target,
    sourceHandle: e.sourceHandle ?? null,
    targetHandle: e.targetHandle ?? null,
    ...(e.label ? { label: e.label } : {}),
    data: { lineStyle: e.data.lineStyle, traveled: e.data.traveled, ...(e.data.color ? { color: e.data.color } : {}), ...(e.data.bend ? { bend: { ...e.data.bend } } : {}) }
  }))
}

export function serializeNodes(nodes: FlowNode[]): FlowNodeRecord[] {
  return nodes.map((n) => {
    const rec: FlowNodeRecord = { id: n.id, type: n.type as FlowNodeRecord['type'], position: { x: Math.round(n.position.x), y: Math.round(n.position.y) }, data: n.data }
    if (n.parentId) rec.parentId = n.parentId
    // Only user-sized nodes keep a size; scenes and checks size themselves.
    if (n.type === 'frame' || n.type === 'image' || n.type === 'note') {
      const w = n.width ?? n.measured?.width
      const h = n.height ?? n.measured?.height
      if (w) rec.width = Math.round(w)
      if (h && n.type !== 'note') rec.height = Math.round(h)
    }
    return rec
  })
}

export function serializeEdges(edges: FlowEdge[]): FlowEdgeRecord[] {
  return edges.map((e) => ({
    id: e.id,
    source: e.source,
    target: e.target,
    sourceHandle: e.sourceHandle ?? null,
    targetHandle: e.targetHandle ?? null,
    ...(typeof e.label === 'string' && e.label ? { label: e.label } : {}),
    data: {
      lineStyle: e.data?.lineStyle ?? 'curve',
      traveled: e.data?.traveled === true,
      ...(e.data?.color ? { color: e.data.color } : {}),
      ...(e.data?.bend ? { bend: { dx: Math.round(e.data.bend.dx), dy: Math.round(e.data.bend.dy) } } : {})
    }
  }))
}

export const paletteColor = (palette: ScenePaletteEntry[], id: string): string =>
  palette.find((p) => p.id === id)?.color ?? DEFAULT_PALETTE.find((p) => p.id === id)?.color ?? '#8d99ae'

/** Black or white text, whichever reads better on the given background. */
export function readableOn(hex: string): string {
  const n = parseInt(hex.replace('#', ''), 16)
  const r = (n >> 16) & 255
  const g = (n >> 8) & 255
  const b = n & 255
  return (r * 299 + g * 587 + b * 114) / 1000 > 150 ? '#10131c' : '#ffffff'
}

export type { FlowDoc }
