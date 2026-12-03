import type { RollRecord, SheetBlock, SheetDoc } from '@shared/types'
import { evaluate, FormulaError, foldName, formatNumber, hasDice, parseFormula, type EvalResult } from '@renderer/lib/formula'

/*
 * Reactive sheet values. Every named value of a sheet becomes a symbol; formulas are evaluated lazily with
 * memoization, so the dependency graph is walked on demand and circular references are detected by the stack.
 *
 *   attributes  @{Nome}  @{Nome.mod}       (mod = block "modFormula" with @{valor})
 *   skills      @{Nome}
 *   resources   @{Nome} (current)  @{Nome.max}
 *   values      @{Nome}
 *   counters    @{Nome}  @{Nome.max}
 *   tags        @{Nome}  (degree)
 *   inventory   @{Título do bloco.total} (total weight of a list inventory)
 */

type SymbolDef = { kind: 'number'; value: number; label: string } | { kind: 'formula'; formula: string; label: string; /** attribute whose value is @{valor} */ attr?: string }

export interface SheetEval {
  /** Value of a symbol, or an error message. */
  get: (name: string, prop?: string) => { value?: number; error?: string }
  /** Evaluates any formula against this sheet (no dice). */
  calc: (formula: string, locals?: Record<string, number>) => { value?: number; error?: string }
  /** Names offered by the @{ autocomplete. */
  names: string[]
  /** Duplicated names, reported in edit mode. */
  duplicates: string[]
  /** Reference resolver for rolls (locals such as @{valor} take precedence). */
  resolver: (locals?: Record<string, number>) => (name: string, prop: string) => number
}

const symKey = (name: string, prop = ''): string => `${foldName(name)}${prop ? '.' + prop : ''}`

function collect(blocks: SheetBlock[]): { defs: Map<string, SymbolDef>; names: string[]; duplicates: string[] } {
  const defs = new Map<string, SymbolDef>()
  const names: string[] = []
  const duplicates = new Set<string>()
  const put = (name: string, prop: string, def: SymbolDef): void => {
    const k = symKey(name, prop)
    if (!foldName(name)) return
    if (defs.has(k)) {
      duplicates.add(prop ? `${name}.${prop}` : name)
      return
    }
    defs.set(k, def)
    names.push(prop ? `${name}.${prop}` : name)
  }
  for (const b of blocks) {
    switch (b.type) {
      case 'attributes':
        for (const it of b.items) {
          put(it.name, '', { kind: 'formula', formula: it.value, label: it.name })
          if (b.modFormula) put(it.name, 'mod', { kind: 'formula', formula: b.modFormula, attr: it.name, label: `${it.name}.mod` })
        }
        break
      case 'skills':
      case 'values':
        for (const it of b.items) put(it.name, '', { kind: 'formula', formula: it.value, label: it.name })
        break
      case 'resources':
        for (const it of b.items) {
          put(it.name, '', { kind: 'number', value: it.current, label: it.name })
          put(it.name, 'max', { kind: 'formula', formula: it.max, label: `${it.name}.max` })
        }
        break
      case 'counters':
        for (const it of b.items) {
          put(it.name, '', { kind: 'number', value: it.value, label: it.name })
          put(it.name, 'max', { kind: 'number', value: it.max, label: `${it.name}.max` })
        }
        break
      case 'tags':
        for (const it of b.items) put(it.name, '', { kind: 'number', value: it.degree, label: it.name })
        break
      case 'inventoryList':
        if (b.title) put(b.title, 'total', { kind: 'number', value: b.items.reduce((s, i) => s + i.qty * i.weight, 0), label: `${b.title}.total` })
        break
    }
  }
  return { defs, names, duplicates: [...duplicates] }
}

/** Builds the evaluator of one sheet. Cheap: values are computed only when asked and memoized. */
export function evaluateSheet(doc: Pick<SheetDoc, 'blocks'>): SheetEval {
  const { defs, names, duplicates } = collect(doc.blocks)
  const memo = new Map<string, { value?: number; error?: string }>()
  const stack: string[] = []

  const resolveIn =
    (locals?: Record<string, number>) =>
    (name: string, prop: string): number => {
      const local = locals && !prop ? locals[foldName(name)] : undefined
      if (local !== undefined) return local
      const r = get(name, prop)
      if (r.error !== undefined) throw new FormulaError(r.error)
      return r.value!
    }

  function get(name: string, prop = ''): { value?: number; error?: string } {
    const k = symKey(name, prop)
    const cached = memo.get(k)
    if (cached) return cached
    const def = defs.get(k)
    const label = prop ? `${name}.${prop}` : name
    if (!def) {
      const base = defs.get(symKey(name))
      return {
        error: base
          ? prop === 'mod'
            ? `"${name}" não tem .mod (defina a fórmula de modificador no bloco de atributos).`
            : `"${name}" não tem .${prop}.`
          : `Referência desconhecida: @{${label}}.`
      }
    }
    if (stack.includes(k)) {
      const cycle = [...stack.slice(stack.indexOf(k)), k].map((x) => defs.get(x)?.label ?? x)
      return { error: `Referência circular: ${cycle.join(' → ')}.` }
    }
    let result: { value?: number; error?: string }
    if (def.kind === 'number') result = { value: def.value }
    else {
      stack.push(k)
      try {
        const ast = parseFormula(def.formula)
        if (hasDice(ast)) throw new FormulaError('Dados só valem em rolagens. Aqui o valor precisa ser fixo.')
        let locals: Record<string, number> | undefined
        if (def.attr) {
          const base = get(def.attr)
          if (base.error !== undefined) throw new FormulaError(base.error)
          locals = { valor: base.value! }
        }
        result = { value: evaluate(ast, { resolve: resolveIn(locals), allowDice: false }).value }
      } catch (e) {
        result = { error: e instanceof FormulaError ? e.message : 'Fórmula inválida.' }
      } finally {
        stack.pop()
      }
    }
    // results computed while inside a cycle are not cached (they depend on the path)
    if (stack.length === 0 || result.error === undefined) memo.set(k, result)
    return result
  }

  function calc(formula: string, locals?: Record<string, number>): { value?: number; error?: string } {
    try {
      const ast = parseFormula(formula)
      if (hasDice(ast)) throw new FormulaError('Dados só valem em rolagens. Aqui o valor precisa ser fixo.')
      return { value: evaluate(ast, { resolve: resolveIn(locals), allowDice: false }).value }
    } catch (e) {
      return { error: e instanceof FormulaError ? e.message : 'Fórmula inválida.' }
    }
  }

  return { get, calc, names, duplicates, resolver: resolveIn }
}

export const EMPTY_EVAL: SheetEval = evaluateSheet({ blocks: [] })

export interface RollRequest {
  notation: string
  label: string
  sheet?: SheetEval | null
  locals?: Record<string, number>
  /** Roll-under: success when the total is at or below this target. */
  under?: number
}

/** Rolls a notation against an optional sheet. Throws FormulaError with a pt-BR message. */
export function performRoll(req: RollRequest): Omit<RollRecord, 'id' | 'at' | 'sheetId' | 'sheetName'> {
  const ast = parseFormula(req.notation)
  const sheet = req.sheet ?? null
  const resolve =
    sheet?.resolver(req.locals) ??
    ((name: string, prop: string): number => {
      const local = req.locals && !prop ? req.locals[foldName(name)] : undefined
      if (local !== undefined) return local
      throw new FormulaError(`@{${prop ? `${name}.${prop}` : name}} precisa de uma ficha. Escolha uma ficha para rolar com referências.`)
    })
  const res: EvalResult = evaluate(ast, { resolve, allowDice: true })
  let tone: RollRecord['tone'] = 'neutral'
  let outcome: string | undefined
  const single = res.dice.length === 1 ? res.dice[0] : null
  if (req.under !== undefined) {
    const target = req.under
    if (res.value <= target) {
      tone = 'good'
      outcome = res.value <= Math.floor(target / 5) ? 'Sucesso extremo' : res.value <= Math.floor(target / 2) ? 'Sucesso bom' : 'Sucesso'
    } else {
      tone = 'bad'
      outcome = 'Falha'
    }
    outcome += ` (alvo ${formatNumber(target)})`
  } else if (single && single.successes !== undefined) {
    tone = single.successes > 0 ? 'good' : 'bad'
    outcome = single.successes === 1 ? '1 sucesso' : `${single.successes} sucessos`
  } else if (single && single.sides === 20) {
    const kept = single.rolls.filter((r) => r.kept && !r.exploded)
    if (kept.length === 1 && kept[0].value === 20) {
      tone = 'good'
      outcome = '20 natural!'
    } else if (kept.length === 1 && kept[0].value === 1) {
      tone = 'bad'
      outcome = '1 natural'
    }
  }
  return { label: req.label, notation: req.notation, total: res.value, segments: res.segments, tone, ...(outcome ? { outcome } : {}) }
}

/** Value + error for a formula field, for display. */
export function show(r: { value?: number; error?: string }): string {
  return r.error !== undefined ? '!' : formatNumber(r.value!)
}
