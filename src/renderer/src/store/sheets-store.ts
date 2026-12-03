import { toast } from 'sonner'
import { create } from 'zustand'
import type { SheetCategory, SheetCreateInput, SheetDoc, SheetMeta } from '@shared/types'
import { saveQueue } from '@renderer/lib/save-queue'
import { useWorld } from '@renderer/store/world-store'

/*
 * Sheets are cached by id, so the Fichas screen, the Bestiário and the side drawer of any canvas all edit the
 * same object: a change made in one place shows everywhere and is written once (debounced per sheet).
 */

interface SheetsState {
  worldId: string | null
  index: SheetMeta[]
  indexLoaded: boolean
  docs: Record<string, SheetDoc>
  /** Selected sheet in Fichas and creature in Bestiário. */
  activeSheetId: string | null
  activeCreatureId: string | null

  loadIndex: (worldId: string) => Promise<void>
  reset: () => void
  /** Loads a sheet into the cache (no-op when already there). */
  ensure: (id: string) => Promise<SheetDoc | undefined>
  create: (input: SheetCreateInput) => Promise<SheetDoc | undefined>
  update: (id: string, fn: (doc: SheetDoc) => SheetDoc) => void
  remove: (id: string) => Promise<void>
  open: (id: string | null, category?: SheetCategory) => void
  /** Points the entity at the sheet (Entity.linkedSheetId is the single source of truth). */
  link: (sheetId: string, entityId: string | null) => void
}

const errorMessage = (e: unknown): string => (e instanceof Error ? e.message : 'Ocorreu um erro inesperado.')

export const useSheets = create<SheetsState>()((set, get) => {
  function save(id: string): void {
    const worldId = get().worldId
    if (!worldId) return
    saveQueue.schedule(`sheet:${id}`, async () => {
      const s = get()
      const doc = s.docs[id]
      if (s.worldId !== worldId || !doc) return
      const meta = await window.api.sheets.write(worldId, id, doc)
      if (get().worldId === worldId) set((cur) => ({ index: cur.index.map((m) => (m.id === id ? meta : m)) }))
    })
  }

  return {
    worldId: null,
    index: [],
    indexLoaded: false,
    docs: {},
    activeSheetId: null,
    activeCreatureId: null,

    loadIndex: async (worldId) => {
      set({ worldId, index: [], indexLoaded: false, docs: {}, activeSheetId: null, activeCreatureId: null })
      try {
        const index = await window.api.sheets.list(worldId)
        if (get().worldId === worldId) set({ index, indexLoaded: true })
      } catch (e) {
        toast.error(errorMessage(e))
        set({ indexLoaded: true })
      }
    },
    reset: () => set({ worldId: null, index: [], indexLoaded: false, docs: {}, activeSheetId: null, activeCreatureId: null }),

    ensure: async (id) => {
      const { worldId, docs } = get()
      if (!worldId) return undefined
      if (docs[id]) return docs[id]
      try {
        const doc = await window.api.sheets.read(worldId, id)
        if (get().worldId !== worldId) return undefined
        if (!get().docs[id]) set((s) => ({ docs: { ...s.docs, [id]: doc } }))
        return get().docs[id]
      } catch (e) {
        toast.error(errorMessage(e))
        return undefined
      }
    },

    create: async (input) => {
      const worldId = get().worldId
      if (!worldId) return undefined
      try {
        const doc = await window.api.sheets.create(worldId, input)
        if (get().worldId !== worldId) return undefined
        set((s) => ({
          docs: { ...s.docs, [doc.id]: doc },
          index: [...s.index, { id: doc.id, name: doc.name, kind: doc.kind, category: doc.category, blockCount: doc.blocks.length, updatedAt: doc.updatedAt }].sort((a, b) =>
            a.name.localeCompare(b.name, 'pt-BR')
          )
        }))
        return doc
      } catch (e) {
        toast.error(errorMessage(e))
        return undefined
      }
    },

    update: (id, fn) => {
      const doc = get().docs[id]
      if (!doc) return
      const next = fn(doc)
      if (next === doc) return
      set((s) => ({
        docs: { ...s.docs, [id]: next },
        index: s.index.map((m) => (m.id === id ? { ...m, name: next.name, kind: next.kind, category: next.category, blockCount: next.blocks.length } : m))
      }))
      save(id)
    },

    remove: async (id) => {
      const worldId = get().worldId
      if (!worldId) return
      saveQueue.cancel(`sheet:${id}`)
      try {
        await window.api.sheets.delete(worldId, id)
      } catch (e) {
        toast.error(errorMessage(e))
        return
      }
      // the entity link would point at nothing
      const w = useWorld.getState()
      for (const e of w.entities) if (e.linkedSheetId === id) w.patchEntity(e.id, { linkedSheetId: null })
      set((s) => {
        const docs = { ...s.docs }
        delete docs[id]
        return {
          docs,
          index: s.index.filter((m) => m.id !== id),
          activeSheetId: s.activeSheetId === id ? null : s.activeSheetId,
          activeCreatureId: s.activeCreatureId === id ? null : s.activeCreatureId
        }
      })
    },

    open: (id, category) => {
      const cat = category ?? get().index.find((m) => m.id === id)?.category ?? 'character'
      if (id) void get().ensure(id)
      set(cat === 'creature' ? { activeCreatureId: id } : { activeSheetId: id })
    },

    link: (sheetId, entityId) => {
      const w = useWorld.getState()
      for (const e of w.entities) if (e.linkedSheetId === sheetId && e.id !== entityId) w.patchEntity(e.id, { linkedSheetId: null })
      if (!entityId) return
      const entity = w.entities.find((e) => e.id === entityId)
      if (!entity) return
      w.patchEntity(entityId, { linkedSheetId: sheetId })
      // keep the file name readable in search; the screen always shows the entity's current name
      get().update(sheetId, (d) => (d.name === entity.name ? d : { ...d, name: entity.name }))
    }
  }
})

/** The entity whose page this sheet belongs to (if any). */
export function useLinkedEntity(sheetId: string | null | undefined) {
  return useWorld((s) => (sheetId ? (s.entities.find((e) => e.linkedSheetId === sheetId) ?? null) : null))
}
