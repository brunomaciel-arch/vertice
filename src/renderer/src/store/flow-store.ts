import { applyEdgeChanges, applyNodeChanges, type Connection, type EdgeChange, type NodeChange, type Viewport } from '@xyflow/react'
import { toast } from 'sonner'
import { create } from 'zustand'
import { DEFAULT_PALETTE } from '@shared/flow-defaults'
import type { CheckOutputDirection, ExecStatus, FlowDoc, FlowEdgeData, FlowFolder, FlowIndex, FlowNote, ScenePaletteEntry } from '@shared/types'
import { autoLayout as runAutoLayout, type LayoutDirection } from '@renderer/lib/flow-layout'
import {
  hydrateEdges,
  hydrateNodes,
  isStateful,
  makeCheck,
  makeFrame,
  makeImageNode,
  makeNote,
  makeNoteNode,
  makeScene,
  newId,
  retargetCheckEdges,
  serializeEdges,
  serializeNodes,
  type FlowEdge,
  type FlowNode
} from '@renderer/lib/flow-model'
import { saveQueue } from '@renderer/lib/save-queue'

type Slot = 'notesAbove' | 'notesBelow'
type Pos = { x: number; y: number }
export type AlignMode = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom' | 'spread-h' | 'spread-v'

/*
 * Docked notes above a card grow the card upward. React Flow anchors a node by its top-left corner, so after a
 * note edit the node is moved up by exactly the height the notes gained (see useAnchorAbove in nodes.tsx).
 * Only edits made by the user arm this; undo, redo and loading restore positions that already account for it.
 */
const anchorArmed = new Map<string, number>()
const ANCHOR_WINDOW_MS = 1500
const armAnchor = (nodeId: string): void => void anchorArmed.set(nodeId, Date.now())
export const isAnchorArmed = (nodeId: string): boolean => Date.now() - (anchorArmed.get(nodeId) ?? 0) < ANCHOR_WINDOW_MS

interface Snapshot {
  nodes: FlowNode[]
  edges: FlowEdge[]
  palette: ScenePaletteEntry[]
}

interface FlowState {
  worldId: string | null
  index: FlowIndex
  indexLoaded: boolean
  activeFlowId: string | null
  loading: boolean
  name: string
  palette: ScenePaletteEntry[]
  nodes: FlowNode[]
  edges: FlowEdge[]
  viewport: Viewport | null
  past: Snapshot[]
  future: Snapshot[]
  executionMode: boolean
  drawerEntityId: string | null
  /** Node the canvas should center on (consumed by the canvas). */
  focusNodeId: string | null

  loadIndex: (worldId: string) => Promise<void>
  reset: () => void
  createFolder: (name: string) => Promise<void>
  renameFolder: (id: string, name: string) => Promise<void>
  deleteFolder: (id: string) => Promise<void>
  createFlow: (name: string, folderId: string | null) => Promise<void>
  openFlow: (id: string) => Promise<void>
  closeFlow: () => void
  renameFlow: (id: string, name: string) => Promise<void>
  moveFlow: (id: string, folderId: string | null) => Promise<void>
  deleteFlow: (id: string) => Promise<void>
  duplicateFlow: (id: string) => Promise<void>

  onNodesChange: (changes: NodeChange<FlowNode>[]) => void
  onEdgesChange: (changes: EdgeChange<FlowEdge>[]) => void
  onConnect: (connection: Connection) => void
  beginInteraction: () => void
  setViewport: (viewport: Viewport) => void
  reparentAfterDrag: (nodeId: string) => void

  addNode: (kind: 'scene' | 'check' | 'note' | 'frame', position: Pos) => string
  addImage: (assetPath: string, position: Pos, width: number, height: number) => void
  updateNodeData: (id: string, patch: Record<string, unknown>, coalesceKey?: string) => void
  setStatus: (id: string, status: ExecStatus) => void
  setCheckDirection: (id: string, direction: CheckOutputDirection) => void
  addDockedNote: (nodeId: string, slot: Slot, kind?: FlowNote['kind']) => void
  updateDockedNote: (nodeId: string, slot: Slot, noteId: string, patch: Partial<FlowNote>, coalesceKey?: string) => void
  removeDockedNote: (nodeId: string, slot: Slot, noteId: string) => void
  detachNote: (nodeId: string, slot: Slot, noteId: string) => void
  attachNote: (noteNodeId: string, targetId: string, slot: Slot) => void
  linkEntity: (nodeId: string, entityId: string) => void
  unlinkEntity: (nodeId: string, entityId: string) => void
  moveDockedNote: (nodeId: string, from: Slot, noteId: string, to: Slot, index: number) => void
  /** Moves a node without an undo step (keeps a card's header in place while its top notes change). */
  shiftNodeSilently: (id: string, dy: number) => void
  alignSelection: (mode: AlignMode) => void
  /** Edge data change without an undo step (the caller already called beginInteraction). */
  updateEdgeSilently: (id: string, data: Partial<FlowEdgeData>) => void
  updateEdge: (id: string, patch: { label?: string; data?: Partial<FlowEdgeData> }, coalesceKey?: string) => void
  deleteSelection: () => void
  deleteNodes: (ids: string[]) => void
  deleteEdges: (ids: string[]) => void
  selectOnly: (nodeId: string) => void
  setPalette: (palette: ScenePaletteEntry[]) => void
  autoLayout: (direction: LayoutDirection, adjustHandles: boolean) => void
  undo: () => void
  redo: () => void
  resetExecution: (clearChecklists: boolean) => void
  setExecutionMode: (on: boolean) => void
  setDrawerEntity: (id: string | null) => void
  clearFocus: () => void
  /** Adds a scene built from an idea to a flow (open or not) and returns its node id. */
  appendScene: (flowId: string, title: string, summary: string) => Promise<string | undefined>
}

const errorMessage = (e: unknown): string => (e instanceof Error ? e.message : 'Ocorreu um erro inesperado.')
const MAX_HISTORY = 100

const sortFramesFirst = (nodes: FlowNode[]): FlowNode[] => [...nodes.filter((n) => n.type === 'frame'), ...nodes.filter((n) => n.type !== 'frame')]

/** Persistable view of the nodes (no selection, measurement or drag flags). */
function strip(nodes: FlowNode[]): FlowNode[] {
  return nodes.map((n) => ({
    id: n.id,
    type: n.type,
    position: { ...n.position },
    ...(n.parentId ? { parentId: n.parentId } : {}),
    ...(n.width ? { width: n.width } : {}),
    ...(n.height ? { height: n.height } : {}),
    data: structuredClone(n.data)
  })) as FlowNode[]
}

const stripEdges = (edges: FlowEdge[]): FlowEdge[] =>
  edges.map((e) => ({ id: e.id, source: e.source, target: e.target, sourceHandle: e.sourceHandle, targetHandle: e.targetHandle, ...(e.label ? { label: e.label } : {}), data: { ...(e.data as FlowEdgeData) } })) as FlowEdge[]

function absolutePosition(node: FlowNode, nodes: FlowNode[]): Pos {
  const parent = node.parentId ? nodes.find((n) => n.id === node.parentId) : undefined
  return parent ? { x: parent.position.x + node.position.x, y: parent.position.y + node.position.y } : { ...node.position }
}

const emptyIndex: FlowIndex = { folders: [], flows: [] }

export const useFlow = create<FlowState>()((set, get) => {
  let lastCoalesceKey: string | null = null
  let lastCoalesceAt = 0

  /** Pushes the current state onto the undo stack. Call before every user-visible change. */
  function commit(): void {
    const s = get()
    lastCoalesceKey = null
    set({
      past: [...s.past, { nodes: strip(s.nodes), edges: stripEdges(s.edges), palette: s.palette.map((p) => ({ ...p })) }].slice(-MAX_HISTORY),
      future: []
    })
  }

  /** Like commit(), but consecutive edits with the same key (typing) become one undo step. */
  function commitCoalesced(key?: string): void {
    if (!key) return commit()
    const now = Date.now()
    if (lastCoalesceKey === key && now - lastCoalesceAt < 1500) {
      lastCoalesceAt = now
      return
    }
    commit()
    lastCoalesceKey = key
    lastCoalesceAt = now
  }

  /** Debounced write of the whole flow. The job reads the state when it runs. */
  function touch(): void {
    const { activeFlowId, worldId } = get()
    if (!activeFlowId || !worldId) return
    const flowId = activeFlowId
    saveQueue.schedule(`flow:${flowId}`, async () => {
      const s = get()
      if (s.activeFlowId !== flowId || s.worldId !== worldId) return
      const meta = s.index.flows.find((f) => f.id === flowId)
      const doc: FlowDoc = {
        schemaVersion: 1,
        id: flowId,
        name: s.name,
        folderId: meta?.folderId ?? null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        palette: s.palette,
        nodes: serializeNodes(s.nodes),
        edges: serializeEdges(s.edges),
        ...(s.viewport ? { viewport: s.viewport } : {})
      }
      await window.api.flows.write(worldId, flowId, doc)
      const states = s.nodes.filter(isStateful)
      set((cur) => ({
        index: {
          ...cur.index,
          flows: cur.index.flows.map((f) =>
            f.id === flowId ? { ...f, sceneCount: states.length, doneCount: states.filter((n) => n.data.status === 'done').length, updatedAt: new Date().toISOString() } : f
          )
        }
      }))
    })
  }

  const mapNode = (id: string, fn: (n: FlowNode) => FlowNode): void => set((s) => ({ nodes: s.nodes.map((n) => (n.id === id ? fn(n) : n)) }))

  async function guard<T>(fn: () => Promise<T>): Promise<T | undefined> {
    try {
      return await fn()
    } catch (e) {
      toast.error(errorMessage(e))
      return undefined
    }
  }

  return {
    worldId: null,
    index: emptyIndex,
    indexLoaded: false,
    activeFlowId: null,
    loading: false,
    name: '',
    palette: DEFAULT_PALETTE.map((p) => ({ ...p })),
    nodes: [],
    edges: [],
    viewport: null,
    past: [],
    future: [],
    executionMode: false,
    drawerEntityId: null,
    focusNodeId: null,

    loadIndex: async (worldId) => {
      await saveQueue.flushAll()
      set({ worldId, index: emptyIndex, indexLoaded: false, activeFlowId: null, nodes: [], edges: [], past: [], future: [], drawerEntityId: null })
      const index = await guard(() => window.api.flows.index(worldId))
      if (get().worldId !== worldId) return
      set({ index: index ?? emptyIndex, indexLoaded: true })
    },

    reset: () =>
      set({ worldId: null, index: emptyIndex, indexLoaded: false, activeFlowId: null, nodes: [], edges: [], past: [], future: [], drawerEntityId: null, executionMode: false }),

    createFolder: async (name) => {
      const { worldId, index } = get()
      if (!worldId) return
      const folder: FlowFolder = { id: newId(), name: name.trim().slice(0, 60) || 'Nova pasta' }
      const folders = await guard(() => window.api.flows.saveFolders(worldId, [...index.folders, folder]))
      if (folders) set((s) => ({ index: { ...s.index, folders } }))
    },
    renameFolder: async (id, name) => {
      const { worldId, index } = get()
      if (!worldId || !name.trim()) return
      const folders = await guard(() => window.api.flows.saveFolders(worldId, index.folders.map((f) => (f.id === id ? { ...f, name: name.trim() } : f))))
      if (folders) set((s) => ({ index: { ...s.index, folders } }))
    },
    deleteFolder: async (id) => {
      const { worldId, index } = get()
      if (!worldId) return
      const folders = await guard(() => window.api.flows.saveFolders(worldId, index.folders.filter((f) => f.id !== id)))
      if (folders) set((s) => ({ index: { folders, flows: s.index.flows.map((f) => (f.folderId === id ? { ...f, folderId: null } : f)) } }))
    },

    createFlow: async (name, folderId) => {
      const worldId = get().worldId
      if (!worldId) return
      const doc = await guard(() => window.api.flows.create(worldId, { name, folderId }))
      if (!doc) return
      set((s) => ({
        index: { ...s.index, flows: [...s.index.flows, { id: doc.id, name: doc.name, folderId: doc.folderId, updatedAt: doc.updatedAt, sceneCount: 0, doneCount: 0 }] }
      }))
      await get().openFlow(doc.id)
    },

    openFlow: async (id) => {
      const { worldId, activeFlowId } = get()
      if (!worldId) return
      if (activeFlowId) await saveQueue.flush(`flow:${activeFlowId}`)
      set({ loading: true })
      const doc = await guard(() => window.api.flows.read(worldId, id))
      if (!doc || get().worldId !== worldId) return set({ loading: false })
      lastCoalesceKey = null
      set({
        loading: false,
        activeFlowId: id,
        name: doc.name,
        palette: doc.palette,
        nodes: hydrateNodes(doc.nodes),
        edges: hydrateEdges(doc.edges),
        viewport: doc.viewport ?? null,
        past: [],
        future: [],
        drawerEntityId: null
      })
    },

    closeFlow: () => {
      const id = get().activeFlowId
      if (id) void saveQueue.flush(`flow:${id}`)
      set({ activeFlowId: null, nodes: [], edges: [], past: [], future: [], drawerEntityId: null })
    },

    renameFlow: async (id, name) => {
      const worldId = get().worldId
      if (!worldId || !name.trim()) return
      if (get().activeFlowId === id) await saveQueue.flush(`flow:${id}`)
      const meta = await guard(() => window.api.flows.patchMeta(worldId, id, { name }))
      if (!meta) return
      set((s) => ({ index: { ...s.index, flows: s.index.flows.map((f) => (f.id === id ? { ...f, name: meta.name } : f)) }, ...(s.activeFlowId === id ? { name: meta.name } : {}) }))
    },
    moveFlow: async (id, folderId) => {
      const worldId = get().worldId
      if (!worldId) return
      if (get().activeFlowId === id) await saveQueue.flush(`flow:${id}`)
      const meta = await guard(() => window.api.flows.patchMeta(worldId, id, { folderId }))
      if (meta) set((s) => ({ index: { ...s.index, flows: s.index.flows.map((f) => (f.id === id ? { ...f, folderId: meta.folderId } : f)) } }))
    },
    duplicateFlow: async (id) => {
      const worldId = get().worldId
      if (!worldId) return
      await saveQueue.flush(`flow:${id}`)
      const meta = get().index.flows.find((f) => f.id === id)
      const copy = await guard(async () => {
        const src = await window.api.flows.read(worldId, id)
        const created = await window.api.flows.create(worldId, { name: `${src.name} (cópia)`, folderId: src.folderId })
        await window.api.flows.write(worldId, created.id, { ...structuredClone(src), id: created.id, name: created.name, folderId: created.folderId, createdAt: created.createdAt })
        return created
      })
      if (!copy) return
      set((s) => ({
        index: { ...s.index, flows: [...s.index.flows, { id: copy.id, name: copy.name, folderId: copy.folderId, updatedAt: copy.updatedAt, sceneCount: meta?.sceneCount ?? 0, doneCount: meta?.doneCount ?? 0 }] }
      }))
      toast.success(`"${copy.name}" criado.`)
    },
    deleteFlow: async (id) => {
      const worldId = get().worldId
      if (!worldId) return
      saveQueue.cancel(`flow:${id}`)
      const done = await guard(async () => {
        await window.api.flows.delete(worldId, id)
        return true
      })
      if (!done) return
      set((s) => ({
        index: { ...s.index, flows: s.index.flows.filter((f) => f.id !== id) },
        ...(s.activeFlowId === id ? { activeFlowId: null, nodes: [], edges: [], past: [], future: [] } : {})
      }))
      toast.success('Fluxo movido para a lixeira.')
    },

    onNodesChange: (changes) => {
      const kept = changes.filter((c) => c.type !== 'remove') // deletions go through deleteSelection (frames, history)
      if (kept.length === 0) return
      set((s) => ({ nodes: applyNodeChanges(kept, s.nodes) }))
      if (kept.some((c) => c.type === 'position' || (c.type === 'dimensions' && c.resizing !== undefined))) touch()
    },
    onEdgesChange: (changes) => {
      const kept = changes.filter((c) => c.type !== 'remove')
      if (kept.length > 0) set((s) => ({ edges: applyEdgeChanges(kept, s.edges) }))
    },
    onConnect: (c) => {
      const { nodes, edges } = get()
      if (!c.source || !c.target || c.source === c.target) return
      if (!nodes.some((n) => n.id === c.source) || !nodes.some((n) => n.id === c.target)) return
      if (edges.some((e) => e.source === c.source && e.target === c.target && e.sourceHandle === c.sourceHandle && e.targetHandle === c.targetHandle)) return
      commit()
      const outcome = c.sourceHandle === 'success' ? { label: 'Sucesso', color: '#06d6a0' } : c.sourceHandle === 'fail' ? { label: 'Falha', color: '#ef476f' } : null
      const edge: FlowEdge = {
        id: newId(),
        source: c.source,
        target: c.target,
        sourceHandle: c.sourceHandle,
        targetHandle: c.targetHandle,
        ...(outcome ? { label: outcome.label } : {}),
        data: { lineStyle: 'curve', traveled: false, ...(outcome ? { color: outcome.color } : {}) }
      }
      set({ edges: [...edges, edge] })
      touch()
    },
    beginInteraction: () => commit(),
    setViewport: (viewport) => {
      set({ viewport })
      touch()
    },

    reparentAfterDrag: (nodeId) => {
      const { nodes } = get()
      const node = nodes.find((n) => n.id === nodeId)
      if (!node || node.type === 'frame') return
      const abs = absolutePosition(node, nodes)
      const w = node.measured?.width ?? node.width ?? 200
      const h = node.measured?.height ?? node.height ?? 100
      const center = { x: abs.x + w / 2, y: abs.y + h / 2 }
      const frame = [...nodes]
        .reverse()
        .find(
          (f) =>
            f.type === 'frame' &&
            f.id !== nodeId &&
            center.x >= f.position.x &&
            center.x <= f.position.x + (f.width ?? f.measured?.width ?? 0) &&
            center.y >= f.position.y &&
            center.y <= f.position.y + (f.height ?? f.measured?.height ?? 0)
        )
      const newParent = frame?.id
      if (newParent === node.parentId) return
      const relative = frame ? { x: abs.x - frame.position.x, y: abs.y - frame.position.y } : abs
      set({
        nodes: sortFramesFirst(
          nodes.map((n) => {
            if (n.id !== nodeId) return n
            const copy = { ...n, position: relative } as FlowNode
            if (newParent) copy.parentId = newParent
            else delete copy.parentId
            return copy
          })
        )
      })
      touch()
    },

    addNode: (kind, position) => {
      commit()
      const node = kind === 'scene' ? makeScene(position) : kind === 'check' ? makeCheck(position) : kind === 'note' ? makeNoteNode(position) : makeFrame(position)
      set((s) => ({
        nodes: sortFramesFirst([...s.nodes.map((n) => ({ ...n, selected: false }) as FlowNode), { ...node, selected: true } as FlowNode]),
        edges: s.edges.map((e) => ({ ...e, selected: false }))
      }))
      touch()
      return node.id
    },
    addImage: (assetPath, position, width, height) => {
      commit()
      set((s) => ({ nodes: [...s.nodes.map((n) => ({ ...n, selected: false }) as FlowNode), { ...makeImageNode(position, assetPath, width, height), selected: true }] }))
      touch()
    },

    updateNodeData: (id, patch, coalesceKey) => {
      commitCoalesced(coalesceKey)
      mapNode(id, (n) => ({ ...n, data: { ...n.data, ...patch } }) as FlowNode)
      touch()
    },

    setStatus: (id, status) => {
      const { nodes, edges } = get()
      const target = nodes.find((n) => n.id === id)
      if (!target || !isStateful(target)) return
      commit()
      const previous = status === 'current' ? nodes.filter((n) => isStateful(n) && n.id !== id && n.data.status === 'current').map((n) => n.id) : []
      set({
        nodes: nodes.map((n) => {
          if (n.id === id) return { ...n, data: { ...n.data, status } } as FlowNode
          if (previous.includes(n.id)) return { ...n, data: { ...n.data, status: 'done' } } as FlowNode
          return n
        }),
        // the path the group just took is recorded automatically
        edges: edges.map((e) => (previous.includes(e.source) && e.target === id ? ({ ...e, data: { ...(e.data as FlowEdgeData), traveled: true } } as FlowEdge) : e))
      })
      touch()
    },

    setCheckDirection: (id, direction) => {
      const { nodes, edges } = get()
      const node = nodes.find((n) => n.id === id)
      if (!node || node.type !== 'check' || node.data.outputDirection === direction) return
      commit()
      set({
        nodes: nodes.map((n) => (n.id === id ? ({ ...n, data: { ...n.data, outputDirection: direction } } as FlowNode) : n)),
        edges: retargetCheckEdges(id, direction, edges, nodes)
      })
      touch()
    },

    addDockedNote: (nodeId, slot, kind = 'note') => {
      commit()
      armAnchor(nodeId)
      mapNode(nodeId, (n) => (isStateful(n) ? ({ ...n, data: { ...n.data, [slot]: [...n.data[slot], makeNote(kind)] } } as FlowNode) : n))
      touch()
    },
    updateDockedNote: (nodeId, slot, noteId, patch, coalesceKey) => {
      commitCoalesced(coalesceKey)
      armAnchor(nodeId)
      mapNode(nodeId, (n) => (isStateful(n) ? ({ ...n, data: { ...n.data, [slot]: n.data[slot].map((x) => (x.id === noteId ? { ...x, ...patch } : x)) } } as FlowNode) : n))
      touch()
    },
    removeDockedNote: (nodeId, slot, noteId) => {
      commit()
      armAnchor(nodeId)
      mapNode(nodeId, (n) => (isStateful(n) ? ({ ...n, data: { ...n.data, [slot]: n.data[slot].filter((x) => x.id !== noteId) } } as FlowNode) : n))
      touch()
    },
    detachNote: (nodeId, slot, noteId) => {
      const { nodes } = get()
      const owner = nodes.find((n) => n.id === nodeId)
      if (!owner || !isStateful(owner)) return
      const note = owner.data[slot].find((x) => x.id === noteId)
      if (!note) return
      commit()
      armAnchor(nodeId)
      const free = makeNoteNode({ x: owner.position.x + 330, y: owner.position.y + (slot === 'notesAbove' ? -20 : 40) })
      free.data = { kind: note.kind, color: note.color, text: note.text }
      if (owner.parentId) free.parentId = owner.parentId
      set({
        nodes: [
          ...nodes.map((n) => (n.id === nodeId ? ({ ...n, data: { ...n.data, [slot]: owner.data[slot].filter((x) => x.id !== noteId) } } as FlowNode) : n)),
          free as FlowNode
        ]
      })
      touch()
    },
    attachNote: (noteNodeId, targetId, slot) => {
      const { nodes, edges } = get()
      const note = nodes.find((n) => n.id === noteNodeId)
      const target = nodes.find((n) => n.id === targetId)
      if (!note || note.type !== 'note' || !target || !isStateful(target)) return
      commit()
      armAnchor(targetId)
      const docked: FlowNote = { id: newId(), kind: note.data.kind, color: note.data.color, text: note.data.text }
      set({
        nodes: nodes.filter((n) => n.id !== noteNodeId).map((n) => (n.id === targetId ? ({ ...n, data: { ...n.data, [slot]: [...target.data[slot], docked] } } as FlowNode) : n)),
        edges: edges.filter((e) => e.source !== noteNodeId && e.target !== noteNodeId)
      })
      touch()
    },

    moveDockedNote: (nodeId, from, noteId, to, index) => {
      const owner = get().nodes.find((n) => n.id === nodeId)
      if (!owner || !isStateful(owner)) return
      const note = owner.data[from].find((x) => x.id === noteId)
      if (!note) return
      const without = { notesAbove: owner.data.notesAbove.filter((x) => x.id !== noteId), notesBelow: owner.data.notesBelow.filter((x) => x.id !== noteId) }
      const at = Math.max(0, Math.min(index, without[to].length))
      const list = [...without[to].slice(0, at), note, ...without[to].slice(at)]
      if (from === to && owner.data[to].map((x) => x.id).join() === list.map((x) => x.id).join()) return
      commit()
      armAnchor(nodeId)
      mapNode(nodeId, (n) => ({ ...n, data: { ...n.data, ...without, [to]: list } }) as FlowNode)
      touch()
    },
    shiftNodeSilently: (id, dy) => {
      if (!dy) return
      mapNode(id, (n) => ({ ...n, position: { x: n.position.x, y: n.position.y + dy } }) as FlowNode)
      touch()
    },
    alignSelection: (mode) => {
      const { nodes } = get()
      const selectedIds = new Set(nodes.filter((n) => n.selected).map((n) => n.id))
      // a node inside a selected frame already moves with it
      const picked = nodes.filter((n) => n.selected && !(n.parentId && selectedIds.has(n.parentId)))
      if (picked.length < (mode.startsWith('spread') ? 3 : 2)) return
      const box = picked.map((n) => {
        const abs = absolutePosition(n, nodes)
        return { id: n.id, x: abs.x, y: abs.y, w: n.measured?.width ?? n.width ?? 0, h: n.measured?.height ?? n.height ?? 0 }
      })
      const minX = Math.min(...box.map((b) => b.x))
      const maxX = Math.max(...box.map((b) => b.x + b.w))
      const minY = Math.min(...box.map((b) => b.y))
      const maxY = Math.max(...box.map((b) => b.y + b.h))
      const target = new Map<string, Pos>()
      if (mode === 'spread-h' || mode === 'spread-v') {
        // equal gaps between neighbours, keeping the two outer nodes where they are
        const horizontal = mode === 'spread-h'
        const sorted = [...box].sort((a, b) => (horizontal ? a.x + a.w / 2 - (b.x + b.w / 2) : a.y + a.h / 2 - (b.y + b.h / 2)))
        const span = horizontal ? maxX - minX : maxY - minY
        const used = sorted.reduce((sum, b) => sum + (horizontal ? b.w : b.h), 0)
        // overlapping nodes (e.g. just stacked in one column) get a comfortable gap instead of a negative one
        const fitted = (span - used) / (sorted.length - 1)
        const gap = fitted < 24 ? 48 : fitted
        let cursor = horizontal ? minX : minY
        for (const b of sorted) {
          target.set(b.id, horizontal ? { x: cursor, y: b.y } : { x: b.x, y: cursor })
          cursor += (horizontal ? b.w : b.h) + gap
        }
      } else {
        for (const b of box) {
          const x = mode === 'left' ? minX : mode === 'right' ? maxX - b.w : mode === 'center' ? (minX + maxX) / 2 - b.w / 2 : b.x
          const y = mode === 'top' ? minY : mode === 'bottom' ? maxY - b.h : mode === 'middle' ? (minY + maxY) / 2 - b.h / 2 : b.y
          target.set(b.id, { x, y })
        }
      }
      const moved = box.filter((b) => {
        const t = target.get(b.id)!
        return Math.abs(t.x - b.x) > 0.5 || Math.abs(t.y - b.y) > 0.5
      })
      if (moved.length === 0) return
      commit()
      const byId = new Map(box.map((b) => [b.id, b]))
      set({
        nodes: nodes.map((n) => {
          const t = target.get(n.id)
          const b = byId.get(n.id)
          if (!t || !b) return n
          return { ...n, position: { x: Math.round(n.position.x + t.x - b.x), y: Math.round(n.position.y + t.y - b.y) } } as FlowNode
        })
      })
      touch()
    },

    updateEdgeSilently: (id, data) => {
      set((s) => ({ edges: s.edges.map((e) => (e.id === id ? ({ ...e, data: { ...(e.data as FlowEdgeData), ...data } } as FlowEdge) : e)) }))
      touch()
    },

    linkEntity: (nodeId, entityId) => {
      commit()
      mapNode(nodeId, (n) => (isStateful(n) && !n.data.linkedEntityIds.includes(entityId) ? ({ ...n, data: { ...n.data, linkedEntityIds: [...n.data.linkedEntityIds, entityId] } } as FlowNode) : n))
      touch()
    },
    unlinkEntity: (nodeId, entityId) => {
      commit()
      mapNode(nodeId, (n) => (isStateful(n) ? ({ ...n, data: { ...n.data, linkedEntityIds: n.data.linkedEntityIds.filter((x) => x !== entityId) } } as FlowNode) : n))
      touch()
    },

    updateEdge: (id, patch, coalesceKey) => {
      commitCoalesced(coalesceKey)
      set((s) => ({
        edges: s.edges.map((e) => {
          if (e.id !== id) return e
          const next = { ...e, ...(patch.label !== undefined ? { label: patch.label } : {}), data: { ...(e.data as FlowEdgeData), ...patch.data } } as FlowEdge
          if (patch.label === '') delete next.label
          return next
        })
      }))
      touch()
    },

    deleteSelection: () => {
      const { nodes, edges } = get()
      const nodeIds = nodes.filter((n) => n.selected).map((n) => n.id)
      const edgeIds = edges.filter((e) => e.selected).map((e) => e.id)
      if (nodeIds.length > 0) get().deleteNodes(nodeIds)
      else if (edgeIds.length > 0) get().deleteEdges(edgeIds)
    },
    deleteNodes: (ids) => {
      const { nodes, edges } = get()
      const gone = new Set(ids)
      if (gone.size === 0) return
      commit()
      const frames = new Map(nodes.filter((n) => n.type === 'frame' && gone.has(n.id)).map((f) => [f.id, f]))
      set({
        // deleting a frame keeps what was inside it
        nodes: nodes
          .filter((n) => !gone.has(n.id))
          .map((n) => {
            const frame = n.parentId ? frames.get(n.parentId) : undefined
            if (!frame) return n
            const copy = { ...n, position: { x: n.position.x + frame.position.x, y: n.position.y + frame.position.y } } as FlowNode
            delete copy.parentId
            return copy
          }),
        edges: edges.filter((e) => !gone.has(e.source) && !gone.has(e.target))
      })
      touch()
    },
    deleteEdges: (ids) => {
      const gone = new Set(ids)
      commit()
      set((s) => ({ edges: s.edges.filter((e) => !gone.has(e.id)) }))
      touch()
    },
    selectOnly: (nodeId) =>
      set((s) => ({
        nodes: s.nodes.map((n) => ({ ...n, selected: n.id === nodeId }) as FlowNode),
        edges: s.edges.map((e) => ({ ...e, selected: false })),
        focusNodeId: nodeId
      })),

    setPalette: (palette) => {
      commitCoalesced('palette')
      set({ palette })
      touch()
    },

    autoLayout: (direction, adjustHandles) => {
      const { nodes, edges } = get()
      if (nodes.length === 0) return
      commit()
      const result = runAutoLayout(nodes, edges, direction, adjustHandles)
      set({ nodes: result.nodes, edges: result.edges })
      touch()
    },

    undo: () => {
      const s = get()
      const prev = s.past[s.past.length - 1]
      if (!prev) return
      lastCoalesceKey = null
      anchorArmed.clear()
      set({
        past: s.past.slice(0, -1),
        future: [...s.future, { nodes: strip(s.nodes), edges: stripEdges(s.edges), palette: s.palette }],
        nodes: sortFramesFirst(prev.nodes),
        edges: prev.edges,
        palette: prev.palette
      })
      touch()
    },
    redo: () => {
      const s = get()
      const next = s.future[s.future.length - 1]
      if (!next) return
      lastCoalesceKey = null
      anchorArmed.clear()
      set({
        future: s.future.slice(0, -1),
        past: [...s.past, { nodes: strip(s.nodes), edges: stripEdges(s.edges), palette: s.palette }],
        nodes: sortFramesFirst(next.nodes),
        edges: next.edges,
        palette: next.palette
      })
      touch()
    },

    resetExecution: (clearChecklists) => {
      commit()
      const unchecked = (t: string): string => (clearChecklists ? t.replace(/\[[xX]\]/g, '[ ]') : t)
      const clearNotes = (notes: FlowNote[]): FlowNote[] => notes.map((n) => ({ ...n, text: unchecked(n.text) }))
      set((s) => ({
        nodes: s.nodes.map((n) => {
          if (isStateful(n)) {
            return {
              ...n,
              data: {
                ...n.data,
                status: 'pending',
                ...(n.type === 'scene' ? { summary: unchecked(n.data.summary) } : { condition: unchecked(n.data.condition), consequence: unchecked(n.data.consequence) }),
                notesAbove: clearNotes(n.data.notesAbove),
                notesBelow: clearNotes(n.data.notesBelow)
              }
            } as FlowNode
          }
          if (n.type === 'note') return { ...n, data: { ...n.data, text: unchecked(n.data.text) } } as FlowNode
          return n
        }),
        edges: s.edges.map((e) => ({ ...e, data: { ...(e.data as FlowEdgeData), traveled: false } }) as FlowEdge)
      }))
      touch()
    },

    setExecutionMode: (on) => set({ executionMode: on }),
    setDrawerEntity: (id) => set({ drawerEntityId: id }),
    clearFocus: () => set({ focusNodeId: null }),

    appendScene: async (flowId, title, summary) => {
      const worldId = get().worldId
      if (!worldId) return undefined
      // the flow on disk must be current before it is read and rewritten
      await saveQueue.flush(`flow:${flowId}`)
      const doc = await guard(() => window.api.flows.read(worldId, flowId))
      if (!doc) return undefined
      const top = doc.nodes.filter((n) => !n.parentId)
      const lowest = top.reduce((max, n) => Math.max(max, n.position.y + (n.height ?? 200)), -Infinity)
      const left = top.length > 0 ? Math.min(...top.map((n) => n.position.x)) : 0
      const scene = makeScene({ x: left, y: Number.isFinite(lowest) ? lowest + 80 : 0 })
      scene.data = { ...scene.data, title: title.trim().slice(0, 120) || 'Nova cena', summary }
      const next: FlowDoc = { ...doc, nodes: [...doc.nodes, ...serializeNodes([scene])] }
      const written = await guard(async () => {
        await window.api.flows.write(worldId, flowId, next)
        return true
      })
      if (!written) return undefined
      set((s) => ({ index: { ...s.index, flows: s.index.flows.map((f) => (f.id === flowId ? { ...f, sceneCount: f.sceneCount + 1 } : f)) } }))
      if (get().activeFlowId === flowId) set({ activeFlowId: null }) // force a reload from disk on open
      return scene.id
    }
  }
})
