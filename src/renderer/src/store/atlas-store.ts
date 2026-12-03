import { toast } from 'sonner'
import { create } from 'zustand'
import type { MapDoc, MapMeta, MapPoint } from '@shared/types'
import { saveQueue } from '@renderer/lib/save-queue'

export type MapItemKind = 'pin' | 'region' | 'route'
export interface MapSelection {
  kind: MapItemKind
  id: string
}

export type MapTool = 'select' | 'pin' | 'region' | 'route' | 'measure' | 'calibrate'

type Content = Pick<MapDoc, 'layers' | 'pins' | 'regions' | 'routes' | 'scale' | 'name'>

interface AtlasState {
  worldId: string | null
  index: MapMeta[]
  indexLoaded: boolean
  activeMapId: string | null
  doc: MapDoc | null
  loading: boolean
  selection: MapSelection | null
  past: Content[]
  future: Content[]
  /* editing state (not saved) */
  tool: MapTool
  /** Points of the region/route being drawn, the ruler, or the calibration line. */
  draft: MapPoint[]
  activeLayerId: string | null
  drawerEntityId: string | null
  /** Bumped to ask the canvas to fit the whole map; focusPoint centers on one spot. */
  fitRequest: number
  focusPoint: MapPoint | null

  setTool: (tool: MapTool) => void
  setDraft: (draft: MapPoint[]) => void
  setActiveLayer: (id: string) => void
  setDrawerEntity: (id: string | null) => void
  requestFit: () => void
  focusOn: (p: MapPoint | null) => void

  loadIndex: (worldId: string) => Promise<void>
  reset: () => void
  createMap: (name: string, imagePath: string, width: number, height: number) => Promise<void>
  openMap: (id: string) => Promise<void>
  closeMap: () => void
  deleteMap: (id: string) => Promise<void>
  renameMap: (id: string, name: string) => Promise<void>
  duplicateMap: (id: string) => Promise<void>
  /** Applies a change to the open map. Edits with the same coalesceKey in a row (typing, dragging) are one undo step. */
  mutate: (fn: (doc: MapDoc) => MapDoc, coalesceKey?: string) => void
  select: (sel: MapSelection | null) => void
  undo: () => void
  redo: () => void
}

const content = (d: MapDoc): Content => structuredClone({ layers: d.layers, pins: d.pins, regions: d.regions, routes: d.routes, scale: d.scale, name: d.name })

export const useAtlas = create<AtlasState>()((set, get) => {
  let lastKey: string | null = null
  let lastAt = 0

  function save(): void {
    const { worldId, activeMapId } = get()
    if (!worldId || !activeMapId) return
    const mapId = activeMapId
    saveQueue.schedule(`map:${mapId}`, async () => {
      const s = get()
      if (s.worldId !== worldId || s.activeMapId !== mapId || !s.doc) return
      await window.api.maps.write(worldId, mapId, s.doc)
      set((cur) => ({ index: cur.index.map((m) => (m.id === mapId && cur.doc ? { ...m, name: cur.doc.name, pinCount: cur.doc.pins.length } : m)) }))
    })
  }

  async function guard<T>(fn: () => Promise<T>): Promise<T | undefined> {
    try {
      return await fn()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Ocorreu um erro inesperado.')
      return undefined
    }
  }

  return {
    worldId: null,
    index: [],
    indexLoaded: false,
    activeMapId: null,
    doc: null,
    loading: false,
    selection: null,
    past: [],
    future: [],
    tool: 'select',
    draft: [],
    activeLayerId: null,
    drawerEntityId: null,
    fitRequest: 0,
    focusPoint: null,

    setTool: (tool) => set({ tool, draft: [] }),
    setDraft: (draft) => set({ draft }),
    setActiveLayer: (activeLayerId) => set({ activeLayerId }),
    setDrawerEntity: (drawerEntityId) => set({ drawerEntityId }),
    requestFit: () => set((s) => ({ fitRequest: s.fitRequest + 1 })),
    focusOn: (focusPoint) => set({ focusPoint }),

    loadIndex: async (worldId) => {
      set({ worldId, index: [], indexLoaded: false, activeMapId: null, doc: null, selection: null, past: [], future: [] })
      const index = await guard(() => window.api.maps.list(worldId))
      if (get().worldId === worldId) set({ index: index ?? [], indexLoaded: true })
    },
    reset: () => set({ worldId: null, index: [], indexLoaded: false, activeMapId: null, doc: null, selection: null, past: [], future: [] }),

    createMap: async (name, imagePath, width, height) => {
      const worldId = get().worldId
      if (!worldId) return
      const doc = await guard(() => window.api.maps.create(worldId, { name, imagePath, width, height }))
      if (!doc) return
      set((s) => ({ index: [...s.index, { id: doc.id, name: doc.name, imagePath: doc.imagePath, updatedAt: doc.updatedAt, pinCount: 0 }].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')) }))
      await get().openMap(doc.id)
    },

    openMap: async (id) => {
      const { worldId, activeMapId } = get()
      if (!worldId) return
      if (activeMapId) await saveQueue.flush(`map:${activeMapId}`)
      set({ loading: true })
      const doc = await guard(() => window.api.maps.read(worldId, id))
      if (get().worldId !== worldId) return
      lastKey = null
      set({ loading: false, ...(doc ? { activeMapId: id, doc, selection: null, past: [], future: [], tool: 'select' as MapTool, draft: [], activeLayerId: doc.layers[0]?.id ?? null, drawerEntityId: null } : {}) })
    },
    closeMap: () => {
      const id = get().activeMapId
      if (id) void saveQueue.flush(`map:${id}`)
      set({ activeMapId: null, doc: null, selection: null, past: [], future: [] })
    },
    deleteMap: async (id) => {
      const worldId = get().worldId
      if (!worldId) return
      saveQueue.cancel(`map:${id}`)
      const ok = await guard(async () => {
        await window.api.maps.delete(worldId, id)
        return true
      })
      if (!ok) return
      set((s) => ({ index: s.index.filter((m) => m.id !== id), ...(s.activeMapId === id ? { activeMapId: null, doc: null, selection: null } : {}) }))
      toast.success('Mapa movido para a lixeira. A imagem continua em Arquivos.')
    },

    renameMap: async (id, name) => {
      const worldId = get().worldId
      const clean = name.trim()
      if (!worldId || !clean) return
      if (get().activeMapId === id) {
        get().mutate((d) => ({ ...d, name: clean }))
        await saveQueue.flush(`map:${id}`)
        return
      }
      const ok = await guard(async () => {
        const doc = await window.api.maps.read(worldId, id)
        await window.api.maps.write(worldId, id, { ...doc, name: clean })
        return true
      })
      if (ok) set((s) => ({ index: s.index.map((m) => (m.id === id ? { ...m, name: clean } : m)).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')) }))
    },
    duplicateMap: async (id) => {
      const worldId = get().worldId
      if (!worldId) return
      await saveQueue.flush(`map:${id}`)
      const copy = await guard(async () => {
        const src = await window.api.maps.read(worldId, id)
        const created = await window.api.maps.create(worldId, { name: `${src.name} (cópia)`, imagePath: src.imagePath, width: src.width, height: src.height })
        const doc = { ...structuredClone(src), id: created.id, name: created.name, createdAt: created.createdAt }
        await window.api.maps.write(worldId, created.id, doc)
        return doc
      })
      if (!copy) return
      set((s) => ({ index: [...s.index, { id: copy.id, name: copy.name, imagePath: copy.imagePath, updatedAt: copy.updatedAt, pinCount: copy.pins.length }].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')) }))
      toast.success(`"${copy.name}" criado. A imagem é a mesma, sem cópia extra no disco.`)
    },

    mutate: (fn, coalesceKey) => {
      const doc = get().doc
      if (!doc) return
      const now = Date.now()
      const coalesce = coalesceKey && lastKey === coalesceKey && now - lastAt < 1500
      lastKey = coalesceKey ?? null
      lastAt = now
      set((s) => ({ doc: fn(doc), ...(coalesce ? {} : { past: [...s.past, content(doc)].slice(-100), future: [] }) }))
      save()
    },
    select: (selection) => set({ selection }),

    undo: () => {
      const { doc, past, future } = get()
      const prev = past[past.length - 1]
      if (!doc || !prev) return
      lastKey = null
      set({ doc: { ...doc, ...prev }, past: past.slice(0, -1), future: [...future, content(doc)], selection: null })
      save()
    },
    redo: () => {
      const { doc, past, future } = get()
      const next = future[future.length - 1]
      if (!doc || !next) return
      lastKey = null
      set({ doc: { ...doc, ...next }, future: future.slice(0, -1), past: [...past, content(doc)], selection: null })
      save()
    }
  }
})
