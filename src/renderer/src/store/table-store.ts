import { toast } from 'sonner'
import { create } from 'zustand'
import type { TableProfile, TableSettings } from '@shared/types'
import { activeProfile, newTable } from '@shared/table-model'
import { saveQueue } from '@renderer/lib/save-queue'

/** "Configurações de Mesa" of the open world (vtt/_table.json), saved a moment after each change. */
interface TableState {
  worldId: string | null
  table: TableSettings
  loaded: boolean
  load: (worldId: string) => Promise<void>
  reset: () => void
  update: (fn: (t: TableSettings) => TableSettings) => void
  /** Changes the active profile. */
  updateProfile: (fn: (p: TableProfile) => TableProfile) => void
}

export const useTable = create<TableState>()((set, get) => ({
  worldId: null,
  table: newTable(),
  loaded: false,

  load: async (worldId) => {
    set({ worldId, loaded: false })
    try {
      const table = await window.api.vtt.readTable(worldId)
      if (get().worldId === worldId) set({ table, loaded: true })
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não foi possível ler as Configurações de Mesa.')
    }
  },
  reset: () => set({ worldId: null, table: newTable(), loaded: false }),

  update: (fn) => {
    const worldId = get().worldId
    if (!worldId || !get().loaded) return
    const next = fn(get().table)
    if (next === get().table) return
    set({ table: next })
    saveQueue.schedule(`table:${worldId}`, async () => {
      if (get().worldId === worldId) await window.api.vtt.writeTable(worldId, get().table)
    })
  },
  updateProfile: (fn) =>
    get().update((t) => {
      const cur = activeProfile(t)
      const next = fn(cur)
      return next === cur ? t : { ...t, profiles: t.profiles.map((p) => (p.id === cur.id ? next : p)) }
    })
}))
