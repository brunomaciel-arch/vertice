import { createElement } from 'react'
import { toast } from 'sonner'
import { create } from 'zustand'
import type { RollRecord } from '@shared/types'
import { FormulaError } from '@renderer/lib/formula'
import { performRoll, type RollRequest } from '@renderer/lib/sheet-eval'
import { RollResultView } from '@renderer/components/sheet/RollResult'

interface RollState {
  worldId: string | null
  history: RollRecord[]
  loaded: boolean
  load: (worldId: string) => Promise<void>
  reset: () => void
  /** Rolls, shows the result and stores it in the world's history. Returns null (with a message) on a bad formula. */
  roll: (req: RollRequest & { sheetId?: string; sheetName?: string; silent?: boolean }) => RollRecord | null
  /** Clears the whole history, or only the rolls of one sheet. */
  clear: (sheetId?: string) => Promise<void>
}

export const useRolls = create<RollState>()((set, get) => ({
  worldId: null,
  history: [],
  loaded: false,

  load: async (worldId) => {
    set({ worldId, history: [], loaded: false })
    try {
      const history = await window.api.rolls.list(worldId)
      if (get().worldId === worldId) set({ history, loaded: true })
    } catch {
      set({ loaded: true })
    }
  },
  reset: () => set({ worldId: null, history: [], loaded: false }),

  roll: (req) => {
    const worldId = get().worldId
    let rec: RollRecord
    try {
      const r = performRoll(req)
      rec = {
        ...r,
        id: globalThis.crypto.randomUUID(),
        at: new Date().toISOString(),
        ...(req.sheetId ? { sheetId: req.sheetId } : {}),
        ...(req.sheetName ? { sheetName: req.sheetName } : {})
      }
    } catch (e) {
      toast.error(`Não deu para rolar "${req.label || req.notation}"`, { description: e instanceof FormulaError ? e.message : 'Fórmula inválida.' })
      return null
    }
    set((s) => ({ history: [rec, ...s.history].slice(0, 500) }))
    if (worldId) void window.api.rolls.append(worldId, [rec]).catch(() => toast.error('Não foi possível gravar o histórico de rolagens.'))
    if (!req.silent) toast(createElement(RollResultView, { record: rec, compact: true }), { duration: 6000 })
    return rec
  },

  clear: async (sheetId) => {
    const worldId = get().worldId
    if (!worldId) return
    await window.api.rolls.clear(worldId, sheetId)
    set((s) => ({ history: sheetId ? s.history.filter((r) => r.sheetId !== sheetId) : [] }))
  }
}))
