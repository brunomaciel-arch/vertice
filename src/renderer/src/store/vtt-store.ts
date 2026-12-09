import { toast } from 'sonner'
import { create } from 'zustand'
import type { PlayersLive, Soundboard, TableEntryKind, VttScene, VttSceneMeta, VttTemplateKind } from '@shared/types'
import { sceneMeta } from '@shared/vtt-model'
import { saveQueue } from '@renderer/lib/save-queue'

export type VttTool = 'select' | 'ruler' | 'fog' | 'wall' | 'door' | 'light' | 'ping' | 'aoe' | 'trail' | 'draw' | 'calibrate'

/** Mixed selection (the select tool picks and box-selects tokens, walls/doors and free lights together). */
export interface VttSelection {
  tokens: string[]
  walls: string[]
  lights: string[]
  /** Fog areas (picked with the fog tool). */
  fog: string[]
  templates: string[]
  drawings: string[]
}

/** UI preferences of this computer (never world data): may be unavailable, so always with a fallback. */
function readPref(key: string, fallback: boolean): boolean {
  try {
    const v = localStorage.getItem(key)
    return v === null ? fallback : v === '1'
  } catch {
    return fallback
  }
}
function writePref(key: string, on: boolean): void {
  try {
    localStorage.setItem(key, on ? '1' : '0')
  } catch {
    // preference only
  }
}

/** Scene, mode and quadro of a scene as the GM has it open now. */
export const liveOf = (sc: VttScene): PlayersLive => ({ sceneId: sc.id, mode: sc.mode, ...(sc.mode === 'theater' ? { layoutId: sc.theater.activeLayoutId } : {}) })

export const sameLive = (a: PlayersLive | null, b: PlayersLive | null): boolean => !!a && !!b && a.sceneId === b.sceneId && a.mode === b.mode && (a.mode !== 'theater' || a.layoutId === b.layoutId)

export const NO_SELECTION: VttSelection = { tokens: [], walls: [], lights: [], fog: [], templates: [], drawings: [] }

export const selectionSize = (s: VttSelection): number => s.tokens.length + s.walls.length + s.lights.length + s.fog.length + s.templates.length + s.drawings.length

interface VttState {
  worldId: string | null
  index: VttSceneMeta[]
  indexLoaded: boolean
  activeSceneId: string | null
  scene: VttScene | null
  loading: boolean
  past: VttScene[]
  future: VttScene[]
  selection: VttSelection
  /** The configuration card of the selection is open (only a right click on something opens it). */
  popupOpen: boolean
  tool: VttTool
  fogBrush: { mode: 'reveal' | 'hide'; shape: 'brush' | 'rect'; radius: number }
  /** Area-of-effect tool: shape and colour of the next template. */
  aoeBrush: { kind: VttTemplateKind; color: string }
  /** Laser pointer and freehand marks: colour and thickness (screen px for the trail, map px for marks). */
  trailBrush: { color: string; width: number }
  drawBrush: { color: string; width: number }
  setAoeBrush: (p: Partial<VttState['aoeBrush']>) => void
  setTrailBrush: (p: Partial<VttState['trailBrush']>) => void
  setDrawBrush: (p: Partial<VttState['drawBrush']>) => void
  /** Players window */
  playersOpen: boolean
  /** "Seguir minha tela": the players follow the GM's scene, mode, quadro and camera. */
  followCamera: boolean
  blackout: boolean
  /** What the players see when not following (scene, mode and quadro), and the last copy of that scene. */
  live: PlayersLive | null
  liveScene: VttScene | null
  /** "Mostrar aos jogadores": the scene, mode and quadro open now become what the players see. */
  showToPlayers: () => void
  /** "Smart ruler": dragging a token shows the distance it travels (a per-computer preference). */
  measureOnDrag: boolean
  setMeasureOnDrag: (on: boolean) => void
  soundboard: Soundboard
  soundLoaded: boolean
  /** GM screen layout (per-computer preferences): scene list on the left, tabbed panel on the right. */
  listOpen: boolean
  rightOpen: boolean
  setListOpen: (open: boolean) => void
  /** The campaign flow floating over the table (F). */
  flowOpen: boolean
  setFlowOpen: (open: boolean) => void
  setRightOpen: (open: boolean) => void
  /** "Configurações de Mesa" floating panel. */
  tablePanel: { open: boolean; tab: 'reference' | 'trackers'; filter: TableEntryKind | 'all' }
  setTablePanel: (p: Partial<VttState['tablePanel']>) => void

  loadIndex: (worldId: string) => Promise<void>
  reset: () => void
  createScene: (input: Partial<VttScene>) => Promise<VttScene | undefined>
  openScene: (id: string | null) => Promise<void>
  renameScene: (id: string, name: string) => Promise<void>
  duplicateScene: (id: string) => Promise<void>
  deleteScene: (id: string) => Promise<void>
  /** Change to the open scene. Edits with the same coalesceKey in a row (dragging, typing) are one undo step. */
  mutate: (fn: (s: VttScene) => VttScene, coalesceKey?: string) => void
  undo: () => void
  redo: () => void
  /** Missing kinds are treated as empty. */
  select: (sel: Partial<VttSelection>) => void
  setPopup: (open: boolean) => void
  setTool: (tool: VttTool) => void
  setFogBrush: (p: Partial<VttState['fogBrush']>) => void
  setPlayers: (p: Partial<Pick<VttState, 'playersOpen' | 'followCamera' | 'blackout'>>) => void
  loadSoundboard: () => Promise<void>
  updateSoundboard: (fn: (b: Soundboard) => Soundboard) => void
}

const errorMessage = (e: unknown): string => (e instanceof Error ? e.message : 'Ocorreu um erro inesperado.')
const byName = (a: { name: string }, b: { name: string }): number => a.name.localeCompare(b.name, 'pt-BR')

export const useVtt = create<VttState>()((set, get) => {
  let lastKey: string | null = null
  let lastAt = 0

  function save(): void {
    const { worldId, activeSceneId } = get()
    if (!worldId || !activeSceneId) return
    const sceneId = activeSceneId
    saveQueue.schedule(`vtt:${sceneId}`, async () => {
      const s = get()
      if (s.worldId !== worldId || s.activeSceneId !== sceneId || !s.scene) return
      const meta = await window.api.vtt.write(worldId, sceneId, s.scene)
      if (get().worldId === worldId) set((cur) => ({ index: cur.index.map((m) => (m.id === sceneId ? meta : m)).sort(byName) }))
    })
  }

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
    index: [],
    indexLoaded: false,
    activeSceneId: null,
    scene: null,
    loading: false,
    past: [],
    future: [],
    selection: NO_SELECTION,
    popupOpen: false,
    tool: 'select',
    fogBrush: { mode: 'reveal', shape: 'brush', radius: 60 },
    aoeBrush: { kind: 'burst', color: '#ef476f' },
    trailBrush: { color: '#ffd166', width: 6 },
    drawBrush: { color: '#ffd166', width: 6 },
    setAoeBrush: (p) => set((s) => ({ aoeBrush: { ...s.aoeBrush, ...p } })),
    setTrailBrush: (p) => set((s) => ({ trailBrush: { ...s.trailBrush, ...p } })),
    setDrawBrush: (p) => set((s) => ({ drawBrush: { ...s.drawBrush, ...p } })),
    playersOpen: false,
    followCamera: true,
    blackout: false,
    live: null,
    liveScene: null,
    showToPlayers: () => {
      const sc = get().scene
      if (!sc) return
      set({ live: liveOf(sc), liveScene: sc })
    },
    measureOnDrag: readPref('vertice.vtt.measureOnDrag', true),
    setMeasureOnDrag: (on) => {
      writePref('vertice.vtt.measureOnDrag', on)
      set({ measureOnDrag: on })
    },
    soundboard: { schemaVersion: 1, tracks: [] },
    soundLoaded: false,
    listOpen: readPref('vertice.vtt.listOpen', true),
    rightOpen: readPref('vertice.vtt.rightOpen', true),
    flowOpen: readPref('vertice.vtt.flowOpen', false),
    setFlowOpen: (open) => {
      writePref('vertice.vtt.flowOpen', open)
      set({ flowOpen: open })
    },
    setListOpen: (open) => {
      writePref('vertice.vtt.listOpen', open)
      set({ listOpen: open })
    },
    setRightOpen: (open) => {
      writePref('vertice.vtt.rightOpen', open)
      set({ rightOpen: open })
    },
    tablePanel: { open: false, tab: 'reference', filter: 'all' },
    setTablePanel: (p) => set((s) => ({ tablePanel: { ...s.tablePanel, ...p } })),

    loadIndex: async (worldId) => {
      // the soundboard belongs to the world: reopening the table of the same world keeps it (it was being wiped
      // while the "Sons" tab was already open, and the next added track then overwrote the saved list)
      const sameWorld = get().worldId === worldId
      set({ worldId, index: [], indexLoaded: false, activeSceneId: null, scene: null, past: [], future: [], selection: NO_SELECTION, ...(sameWorld ? {} : { soundLoaded: false, soundboard: { schemaVersion: 1, tracks: [] } }) })
      const index = await guard(() => window.api.vtt.list(worldId))
      if (get().worldId === worldId) set({ index: index ?? [], indexLoaded: true })
      void window.api.vtt.isPlayersOpen().then((open) => get().worldId === worldId && set({ playersOpen: open }))
    },
    reset: () => set({ worldId: null, index: [], indexLoaded: false, activeSceneId: null, scene: null, past: [], future: [], selection: NO_SELECTION, soundLoaded: false, soundboard: { schemaVersion: 1, tracks: [] }, blackout: false, live: null, liveScene: null }),

    createScene: async (input) => {
      const worldId = get().worldId
      if (!worldId) return undefined
      const scene = await guard(() => window.api.vtt.create(worldId, input))
      if (!scene || get().worldId !== worldId) return undefined
      set((s) => ({ index: [...s.index, sceneMeta(scene)].sort(byName) }))
      await get().openScene(scene.id)
      return scene
    },

    openScene: async (id) => {
      const { worldId, activeSceneId } = get()
      if (!worldId) return
      if (activeSceneId) await saveQueue.flush(`vtt:${activeSceneId}`)
      if (!id) {
        set({ activeSceneId: null, scene: null, past: [], future: [], selection: NO_SELECTION })
        return
      }
      if (id === activeSceneId && get().scene) return
      set({ loading: true })
      const scene = await guard(() => window.api.vtt.read(worldId, id))
      if (get().worldId !== worldId) return
      lastKey = null
      set({ loading: false, ...(scene ? { activeSceneId: id, scene, past: [], future: [], selection: NO_SELECTION } : {}) })
    },

    renameScene: async (id, name) => {
      const clean = name.trim()
      const worldId = get().worldId
      if (!worldId || !clean) return
      if (get().activeSceneId === id) {
        get().mutate((s) => ({ ...s, name: clean }))
        await saveQueue.flush(`vtt:${id}`)
        return
      }
      const ok = await guard(async () => {
        const scene = await window.api.vtt.read(worldId, id)
        await window.api.vtt.write(worldId, id, { ...scene, name: clean })
        return true
      })
      if (ok) set((s) => ({ index: s.index.map((m) => (m.id === id ? { ...m, name: clean } : m)).sort(byName) }))
    },

    duplicateScene: async (id) => {
      const worldId = get().worldId
      if (!worldId) return
      await saveQueue.flush(`vtt:${id}`)
      const copy = await guard(async () => {
        const src = await window.api.vtt.read(worldId, id)
        return window.api.vtt.create(worldId, { ...structuredClone(src), name: `${src.name} (cópia)` })
      })
      if (!copy) return
      set((s) => ({ index: [...s.index, sceneMeta(copy)].sort(byName) }))
      toast.success(`"${copy.name}" criada.`)
    },

    deleteScene: async (id) => {
      const worldId = get().worldId
      if (!worldId) return
      saveQueue.cancel(`vtt:${id}`)
      const ok = await guard(async () => {
        await window.api.vtt.delete(worldId, id)
        return true
      })
      if (!ok) return
      set((s) => ({
        index: s.index.filter((m) => m.id !== id),
        ...(s.activeSceneId === id ? { activeSceneId: null, scene: null, past: [], future: [], selection: NO_SELECTION } : {}),
        // the players were looking at it: their window goes dark until the GM shows another scene
        ...(s.live?.sceneId === id ? { live: null, liveScene: null } : {})
      }))
    },

    mutate: (fn, coalesceKey) => {
      const scene = get().scene
      if (!scene) return
      const next = fn(scene)
      if (next === scene) return
      const now = Date.now()
      const coalesce = !!coalesceKey && lastKey === coalesceKey && now - lastAt < 1500
      lastKey = coalesceKey ?? null
      lastAt = now
      set((s) => ({ scene: next, ...(coalesce ? {} : { past: [...s.past, scene].slice(-80), future: [] }) }))
      save()
    },
    undo: () => {
      const { scene, past, future } = get()
      const prev = past[past.length - 1]
      if (!scene || !prev) return
      lastKey = null
      set({ scene: prev, past: past.slice(0, -1), future: [...future, scene], selection: NO_SELECTION })
      save()
    },
    redo: () => {
      const { scene, past, future } = get()
      const next = future[future.length - 1]
      if (!scene || !next) return
      lastKey = null
      set({ scene: next, future: future.slice(0, -1), past: [...past, scene], selection: NO_SELECTION })
      save()
    },
    select: (sel) => set({ selection: { tokens: sel.tokens ?? [], walls: sel.walls ?? [], lights: sel.lights ?? [], fog: sel.fog ?? [], templates: sel.templates ?? [], drawings: sel.drawings ?? [] } }),
    setPopup: (open) => set({ popupOpen: open && selectionSize(get().selection) > 0 }),
    setTool: (tool) => set({ tool }),
    setFogBrush: (p) => set((s) => ({ fogBrush: { ...s.fogBrush, ...p } })),
    setPlayers: (p) => set(p),

    loadSoundboard: async () => {
      const worldId = get().worldId
      if (!worldId || get().soundLoaded) return
      const board = await guard(() => window.api.vtt.readSoundboard(worldId))
      if (board && get().worldId === worldId) set({ soundboard: board, soundLoaded: true })
    },
    updateSoundboard: (fn) => {
      const worldId = get().worldId
      if (!worldId) return
      // never save a list that was not read from disk first: it would replace the saved tracks
      if (!get().soundLoaded) {
        void get()
          .loadSoundboard()
          .then(() => {
            if (get().worldId === worldId && get().soundLoaded) get().updateSoundboard(fn)
          })
        return
      }
      set((s) => ({ soundboard: fn(s.soundboard) }))
      saveQueue.schedule(`sound:${worldId}`, async () => {
        if (get().worldId === worldId) await window.api.vtt.writeSoundboard(worldId, get().soundboard)
      })
    }
  }
})

// nothing selected (deleted, undone, another scene...): the card closes, so the next left click does not reopen it
useVtt.subscribe((s) => {
  if (s.popupOpen && selectionSize(s.selection) === 0) useVtt.setState({ popupOpen: false })
})
