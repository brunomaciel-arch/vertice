import { toast } from 'sonner'
import { create } from 'zustand'
import { defaultCalendar } from '@shared/calendar-default'
import type { CalendarConfig, WorldDate } from '@shared/types'
import { addDays, clampDate } from '@renderer/lib/calendar-math'
import { saveQueue } from '@renderer/lib/save-queue'

interface CalendarState {
  worldId: string | null
  config: CalendarConfig
  loaded: boolean
  load: (worldId: string) => Promise<void>
  reset: () => void
  /** Replaces the calendar and schedules a debounced save. */
  setConfig: (config: CalendarConfig) => void
  setCurrentDate: (date: WorldDate) => void
  advance: (days: number) => void
}

export const useCalendar = create<CalendarState>()((set, get) => {
  function save(): void {
    const worldId = get().worldId
    if (!worldId) return
    saveQueue.schedule(`calendar:${worldId}`, async () => {
      if (get().worldId !== worldId) return
      await window.api.calendar.write(worldId, get().config)
    })
  }

  return {
    worldId: null,
    config: defaultCalendar(),
    loaded: false,

    load: async (worldId) => {
      set({ worldId, loaded: false, config: defaultCalendar() })
      try {
        const config = await window.api.calendar.read(worldId)
        if (get().worldId === worldId) set({ config, loaded: true })
      } catch (e) {
        toast.error(e instanceof Error ? e.message : 'Não foi possível ler o calendário.')
        set({ loaded: true })
      }
    },
    reset: () => set({ worldId: null, loaded: false, config: defaultCalendar() }),

    setConfig: (config) => {
      // keep the campaign date valid when months are removed or shortened
      set({ config: { ...config, currentDate: clampDate(config, config.currentDate) } })
      save()
    },
    setCurrentDate: (date) => {
      set((s) => ({ config: { ...s.config, currentDate: clampDate(s.config, date) } }))
      save()
    },
    advance: (days) => {
      set((s) => ({ config: { ...s.config, currentDate: addDays(s.config, s.config.currentDate, days) } }))
      save()
    }
  }
})
