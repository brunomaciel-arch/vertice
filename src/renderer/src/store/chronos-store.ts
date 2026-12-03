import { toast } from 'sonner'
import { create } from 'zustand'
import type { ChronosDoc, ChronosEra, ChronosEvent, ChronosTrack } from '@shared/types'
import { saveQueue } from '@renderer/lib/save-queue'

const empty = (): ChronosDoc => ({ schemaVersion: 1, tracks: [{ id: 'trilha-principal', name: 'História principal', color: '#b385ff' }], eras: [], events: [] })
export const newId = (): string => crypto.randomUUID()

interface ChronosState {
  worldId: string | null
  doc: ChronosDoc
  loaded: boolean
  selectedEventId: string | null
  selectedEraId: string | null
  /** Event the timeline should scroll to (consumed by the view). */
  focusEventId: string | null
  load: (worldId: string) => Promise<void>
  reset: () => void
  update: (mutate: (doc: ChronosDoc) => ChronosDoc) => void
  addEvent: (event: Omit<ChronosEvent, 'id'>) => string
  patchEvent: (id: string, patch: Partial<ChronosEvent>) => void
  deleteEvent: (id: string) => void
  addTrack: (name: string, color: string) => void
  patchTrack: (id: string, patch: Partial<ChronosTrack>) => void
  deleteTrack: (id: string) => void
  addEra: (era: Omit<ChronosEra, 'id'>) => string
  patchEra: (id: string, patch: Partial<ChronosEra>) => void
  deleteEra: (id: string) => void
  select: (sel: { eventId?: string | null; eraId?: string | null }) => void
  focusEvent: (id: string) => void
  clearFocus: () => void
}

export const useChronos = create<ChronosState>()((set, get) => {
  function save(): void {
    const worldId = get().worldId
    if (!worldId) return
    saveQueue.schedule(`chronos:${worldId}`, async () => {
      if (get().worldId !== worldId) return
      await window.api.chronos.write(worldId, get().doc)
    })
  }

  return {
    worldId: null,
    doc: empty(),
    loaded: false,
    selectedEventId: null,
    selectedEraId: null,
    focusEventId: null,

    load: async (worldId) => {
      set({ worldId, loaded: false, doc: empty(), selectedEventId: null, selectedEraId: null })
      try {
        const doc = await window.api.chronos.read(worldId)
        if (get().worldId === worldId) set({ doc, loaded: true })
      } catch (e) {
        toast.error(e instanceof Error ? e.message : 'Não foi possível ler a linha do tempo.')
        set({ loaded: true })
      }
    },
    reset: () => set({ worldId: null, doc: empty(), loaded: false, selectedEventId: null, selectedEraId: null }),

    update: (mutate) => {
      set((s) => ({ doc: mutate(s.doc) }))
      save()
    },

    addEvent: (event) => {
      const id = newId()
      get().update((d) => ({ ...d, events: [...d.events, { ...event, id }] }))
      set({ selectedEventId: id, selectedEraId: null })
      return id
    },
    patchEvent: (id, patch) => get().update((d) => ({ ...d, events: d.events.map((e) => (e.id === id ? { ...e, ...patch } : e)) })),
    deleteEvent: (id) => {
      get().update((d) => ({ ...d, events: d.events.filter((e) => e.id !== id) }))
      set((s) => ({ selectedEventId: s.selectedEventId === id ? null : s.selectedEventId }))
    },

    addTrack: (name, color) => get().update((d) => ({ ...d, tracks: [...d.tracks, { id: newId(), name, color }] })),
    patchTrack: (id, patch) => get().update((d) => ({ ...d, tracks: d.tracks.map((t) => (t.id === id ? { ...t, ...patch } : t)) })),
    deleteTrack: (id) =>
      get().update((d) => {
        if (d.tracks.length <= 1) return d
        const tracks = d.tracks.filter((t) => t.id !== id)
        // events of the removed track move to the first remaining track
        return { ...d, tracks, events: d.events.map((e) => (e.trackId === id ? { ...e, trackId: tracks[0].id } : e)) }
      }),

    addEra: (era) => {
      const id = newId()
      get().update((d) => ({ ...d, eras: [...d.eras, { ...era, id }] }))
      set({ selectedEraId: id, selectedEventId: null })
      return id
    },
    patchEra: (id, patch) => get().update((d) => ({ ...d, eras: d.eras.map((e) => (e.id === id ? { ...e, ...patch } : e)) })),
    deleteEra: (id) => {
      get().update((d) => ({ ...d, eras: d.eras.filter((e) => e.id !== id) }))
      set((s) => ({ selectedEraId: s.selectedEraId === id ? null : s.selectedEraId }))
    },

    select: ({ eventId, eraId }) => set({ selectedEventId: eventId ?? null, selectedEraId: eraId ?? null }),
    focusEvent: (id) => set({ selectedEventId: id, selectedEraId: null, focusEventId: id }),
    clearFocus: () => set({ focusEventId: null })
  }
})
