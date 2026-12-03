import { createContext, useContext } from 'react'
import type { SheetBlock, SheetBlockType } from '@shared/types'
import { FormulaError, foldName, parseFormula, referencesOf } from '@renderer/lib/formula'
import type { SheetEval } from '@renderer/lib/sheet-eval'

export type BlockOf<T extends SheetBlockType> = Extract<SheetBlock, { type: T }>

export interface SheetCtxValue {
  sheetId: string
  worldId: string
  /** Linked entity name or the sheet's own name. */
  displayName: string
  mode: 'edit' | 'play'
  compact: boolean
  ev: SheetEval
  patch: <T extends SheetBlock>(blockId: string, fn: (b: T) => T) => void
  roll: (notation: string, label: string, extra?: { locals?: Record<string, number>; under?: number }) => void
  onOpenEntity: (entityId: string) => void
  /** Avatar of the linked entity (portrait fallback). */
  entityAvatar?: { worldId: string; path: string }
}

export const SheetCtx = createContext<SheetCtxValue | null>(null)

export function useSheetCtx(): SheetCtxValue {
  const v = useContext(SheetCtx)
  if (!v) throw new Error('SheetCtx missing')
  return v
}

/** Checks a roll formula without rolling: syntax + every @{reference} must exist. */
export function checkRoll(formula: string, ev: SheetEval, locals: string[] = []): { error?: string } | null {
  if (!formula.trim()) return null
  try {
    const ast = parseFormula(formula)
    const allowed = new Set(locals.map(foldName))
    for (const r of referencesOf(ast)) {
      if (!r.prop && allowed.has(foldName(r.name))) continue
      const res = ev.get(r.name, r.prop)
      if (res.error !== undefined) return { error: res.error }
    }
    return {}
  } catch (e) {
    return { error: e instanceof FormulaError ? e.message : 'Fórmula inválida.' }
  }
}

/** A reference that is safe to put inside @{…}. */
export const refName = (name: string): string | null => (/[{}@]/.test(name) || !name.trim() ? null : name.trim())
