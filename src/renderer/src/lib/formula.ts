import type { DiceRecord, DieResult, RollSegment } from '@shared/types'

/*
 * Safe formula + dice engine. No eval / new Function: a tokenizer, a recursive-descent parser that builds an AST
 * and a tree-walking evaluator.
 *
 * Grammar (lowest to highest precedence):
 *   expr       := comparison
 *   comparison := additive ((> | < | >= | <= | == | !=) additive)?
 *   additive   := term ((+ | -) term)*
 *   term       := unary ((* | / | %) unary)*
 *   unary      := (- | +) unary | power
 *   power      := postfix (^ unary)?
 *   postfix    := primary DICE?          -- "(@{Força})d6" or "3d6": the primary is the dice count
 *   primary    := NUMBER | REF | IDENT "(" args ")" | "(" expr ")" | DICE
 *
 * DICE is d<sides> (or d%, dF) followed by modifiers: kh N, kl N, dh N, dl N, ! (explode), and a success test
 * (>=N, >N, <=N, <N, =N) that turns the term into a count of successes (pools).
 * REF is @{Name} or @{Name.prop}; names are matched ignoring case and accents.
 */

export class FormulaError extends Error {}

type Cmp = '>' | '<' | '>=' | '<=' | '==' | '!='

interface DiceSpec {
  sides: number
  fudge: boolean
  keep?: { mode: 'kh' | 'kl' | 'dh' | 'dl'; n: number }
  explode: boolean
  success?: { op: Cmp; n: number }
  text: string
}

export type Ast =
  | { t: 'num'; v: number }
  | { t: 'ref'; name: string; prop: string; raw: string }
  | { t: 'call'; fn: string; args: Ast[] }
  | { t: 'neg'; a: Ast }
  | { t: 'bin'; op: '+' | '-' | '*' | '/' | '%' | '^'; a: Ast; b: Ast }
  | { t: 'cmp'; op: Cmp; a: Ast; b: Ast }
  | { t: 'dice'; count: Ast; spec: DiceSpec }
  | { t: 'paren'; a: Ast }

type Token =
  | { k: 'num'; v: number; pos: number }
  | { k: 'ref'; name: string; prop: string; raw: string; pos: number }
  | { k: 'ident'; v: string; pos: number }
  | { k: 'op'; v: string; pos: number }
  | { k: 'dice'; spec: DiceSpec; pos: number; glued: boolean }

const MAX_LEN = 400
const MAX_DICE = 500
const MAX_SIDES = 10_000

/** Length-preserving fold: lowercase without accents. */
export const foldName = (s: string): string =>
  s
    .replace(/[À-ɏ]/g, (ch) => ch.normalize('NFD')[0])
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()

function tokenize(src: string): Token[] {
  if (src.length > MAX_LEN) throw new FormulaError(`Fórmula longa demais (máx. ${MAX_LEN} caracteres).`)
  const out: Token[] = []
  let i = 0
  const at = (re: RegExp): RegExpExecArray | null => {
    re.lastIndex = i
    return re.exec(src)
  }
  while (i < src.length) {
    const ch = src[i]
    if (/\s/.test(ch)) {
      i++
      continue
    }
    if (ch === '@') {
      if (src[i + 1] !== '{') throw new FormulaError('Use @{Nome} para citar um valor da ficha.')
      const end = src.indexOf('}', i + 2)
      if (end < 0) throw new FormulaError('Falta fechar a chave em @{…}.')
      const inner = src.slice(i + 2, end).trim()
      if (!inner) throw new FormulaError('Referência vazia: @{}.')
      const dot = inner.lastIndexOf('.')
      const prop = dot > 0 ? foldName(inner.slice(dot + 1)) : ''
      const knownProp = prop === 'mod' || prop === 'max' || prop === 'atual' || prop === 'total'
      out.push({ k: 'ref', name: knownProp ? inner.slice(0, dot).trim() : inner, prop: knownProp ? prop : '', raw: src.slice(i, end + 1), pos: i })
      i = end + 1
      continue
    }
    // dice: d6, d%, dF, with modifiers glued to it
    const prev = src[i - 1]
    const dm = (ch === 'd' || ch === 'D') && !(prev && /[A-Za-z_]/.test(prev)) ? at(/[dD](\d+|%|[fF](?![A-Za-z]))/y) : null
    if (dm) {
      const sidesText = dm[1]
      const fudge = /^[fF]$/.test(sidesText)
      const sides = sidesText === '%' ? 100 : fudge ? 3 : Number(sidesText)
      if (!fudge && (sides < 2 || sides > MAX_SIDES)) throw new FormulaError(`Dado com ${sides} lados não é válido (2 a ${MAX_SIDES}).`)
      const start = i
      const glued = !!prev && /[0-9)}]/.test(prev)
      i += dm[0].length
      const spec: DiceSpec = { sides, fudge, explode: false, text: '' }
      for (;;) {
        const km = at(/(kh|kl|dh|dl|k)(\d*)/iy)
        if (km) {
          const mode = (km[1].toLowerCase() === 'k' ? 'kh' : km[1].toLowerCase()) as 'kh' | 'kl' | 'dh' | 'dl'
          spec.keep = { mode, n: km[2] ? Number(km[2]) : 1 }
          i += km[0].length
          continue
        }
        if (src[i] === '!') {
          spec.explode = true
          i++
          continue
        }
        const sm = at(/(>=|<=|>|<|=)\s*(\d+)/y)
        if (sm && !spec.success) {
          spec.success = { op: (sm[1] === '=' ? '==' : sm[1]) as Cmp, n: Number(sm[2]) }
          i += sm[0].length
          continue
        }
        break
      }
      spec.text = src.slice(start, i).replace(/\s+/g, '')
      out.push({ k: 'dice', spec, pos: start, glued })
      continue
    }
    const nm = at(/\d+(\.\d+)?|\.\d+/y)
    if (nm) {
      out.push({ k: 'num', v: Number(nm[0]), pos: i })
      i += nm[0].length
      continue
    }
    const im = at(/[A-Za-z_À-ɏ][A-Za-z0-9_À-ɏ]*/y)
    if (im) {
      out.push({ k: 'ident', v: foldName(im[0]), pos: i })
      i += im[0].length
      continue
    }
    const om = at(/>=|<=|==|!=|[+\-*/%^(),;<>×÷−]/y)
    if (om) {
      const v = om[0] === '×' ? '*' : om[0] === '÷' ? '/' : om[0] === '−' ? '-' : om[0]
      out.push({ k: 'op', v, pos: i })
      i += om[0].length
      continue
    }
    throw new FormulaError(`Caractere inesperado "${ch}".`)
  }
  return out
}

const FUNCTIONS: Record<string, { min: number; max: number; fn: (...a: number[]) => number }> = {
  floor: { min: 1, max: 1, fn: Math.floor },
  ceil: { min: 1, max: 1, fn: Math.ceil },
  round: { min: 1, max: 1, fn: Math.round },
  abs: { min: 1, max: 1, fn: Math.abs },
  min: { min: 1, max: 50, fn: (...a) => Math.min(...a) },
  max: { min: 1, max: 50, fn: (...a) => Math.max(...a) },
  clamp: { min: 3, max: 3, fn: (x, a, b) => Math.min(Math.max(x, a), b) },
  if: { min: 3, max: 3, fn: (c, a, b) => (c ? a : b) },
  se: { min: 3, max: 3, fn: (c, a, b) => (c ? a : b) },
  sqrt: { min: 1, max: 1, fn: Math.sqrt }
}
// Portuguese aliases
FUNCTIONS.piso = FUNCTIONS.floor
FUNCTIONS.teto = FUNCTIONS.ceil
FUNCTIONS.arredondar = FUNCTIONS.round

class Parser {
  private p = 0
  constructor(private readonly toks: Token[]) {}
  private peek(): Token | undefined {
    return this.toks[this.p]
  }
  private isOp(v: string): boolean {
    const t = this.peek()
    return !!t && t.k === 'op' && t.v === v
  }
  private expectOp(v: string): void {
    if (!this.isOp(v)) throw new FormulaError(v === ')' ? 'Falta fechar um parêntese.' : `Esperava "${v}".`)
    this.p++
  }
  parse(): Ast {
    if (this.toks.length === 0) throw new FormulaError('Fórmula vazia.')
    const ast = this.comparison()
    if (this.p < this.toks.length) {
      const t = this.toks[this.p]
      throw new FormulaError(t.k === 'op' && t.v === ')' ? 'Parêntese fechado sem abrir.' : 'Sobrou algo no fim da fórmula (falta um operador?).')
    }
    return ast
  }
  private comparison(): Ast {
    const a = this.additive()
    const t = this.peek()
    if (t && t.k === 'op' && ['>', '<', '>=', '<=', '==', '!='].includes(t.v)) {
      this.p++
      return { t: 'cmp', op: t.v as Cmp, a, b: this.additive() }
    }
    return a
  }
  private additive(): Ast {
    let a = this.term()
    for (;;) {
      if (this.isOp('+') || this.isOp('-')) {
        const op = (this.toks[this.p++] as { v: string }).v as '+' | '-'
        a = { t: 'bin', op, a, b: this.term() }
      } else return a
    }
  }
  private term(): Ast {
    let a = this.unary()
    for (;;) {
      if (this.isOp('*') || this.isOp('/') || this.isOp('%')) {
        const op = (this.toks[this.p++] as { v: string }).v as '*' | '/' | '%'
        a = { t: 'bin', op, a, b: this.unary() }
      } else return a
    }
  }
  private unary(): Ast {
    if (this.isOp('-')) {
      this.p++
      return { t: 'neg', a: this.unary() }
    }
    if (this.isOp('+')) {
      this.p++
      return this.unary()
    }
    return this.power()
  }
  private power(): Ast {
    const a = this.postfix()
    if (this.isOp('^')) {
      this.p++
      return { t: 'bin', op: '^', a, b: this.unary() }
    }
    return a
  }
  private postfix(): Ast {
    const a = this.primary()
    const t = this.peek()
    if (t && t.k === 'dice' && t.glued) {
      this.p++
      return { t: 'dice', count: a, spec: t.spec }
    }
    return a
  }
  private primary(): Ast {
    const t = this.peek()
    if (!t) throw new FormulaError('A fórmula termina no meio (falta um número depois do operador?).')
    this.p++
    switch (t.k) {
      case 'num':
        return { t: 'num', v: t.v }
      case 'ref':
        return { t: 'ref', name: t.name, prop: t.prop, raw: t.raw }
      case 'dice':
        return { t: 'dice', count: { t: 'num', v: 1 }, spec: t.spec }
      case 'ident': {
        const f = FUNCTIONS[t.v]
        if (!f) throw new FormulaError(`Função desconhecida "${t.v}". Use floor, ceil, round, min, max, abs, clamp ou if.`)
        this.expectOp('(')
        const args: Ast[] = []
        if (!this.isOp(')')) {
          args.push(this.comparison())
          while (this.isOp(',') || this.isOp(';')) {
            this.p++
            args.push(this.comparison())
          }
        }
        this.expectOp(')')
        if (args.length < f.min || args.length > f.max) throw new FormulaError(`${t.v}() recebe ${f.min === f.max ? f.min : `${f.min} a ${f.max}`} valor(es).`)
        return { t: 'call', fn: t.v, args }
      }
      case 'op':
        if (t.v === '(') {
          const a = this.comparison()
          this.expectOp(')')
          return { t: 'paren', a }
        }
        throw new FormulaError(`"${t.v}" fora do lugar.`)
    }
  }
}

const cache = new Map<string, Ast | FormulaError>()
/** Parses (with a small cache). Throws FormulaError with a pt-BR message. */
export function parseFormula(src: string): Ast {
  const hit = cache.get(src)
  if (hit instanceof FormulaError) throw hit
  if (hit) return hit
  try {
    const ast = new Parser(tokenize(src)).parse()
    if (cache.size > 2000) cache.clear()
    cache.set(src, ast)
    return ast
  } catch (e) {
    const err = e instanceof FormulaError ? e : new FormulaError('Fórmula inválida.')
    cache.set(src, err)
    throw err
  }
}

/** References used by a formula (for dependency listings and autocomplete). */
export function referencesOf(ast: Ast, out: Array<{ name: string; prop: string }> = []): Array<{ name: string; prop: string }> {
  switch (ast.t) {
    case 'ref':
      out.push({ name: ast.name, prop: ast.prop })
      break
    case 'call':
      ast.args.forEach((a) => referencesOf(a, out))
      break
    case 'neg':
    case 'paren':
      referencesOf(ast.a, out)
      break
    case 'bin':
    case 'cmp':
      referencesOf(ast.a, out)
      referencesOf(ast.b, out)
      break
    case 'dice':
      referencesOf(ast.count, out)
  }
  return out
}

export const hasDice = (ast: Ast): boolean => {
  switch (ast.t) {
    case 'dice':
      return true
    case 'call':
      return ast.args.some(hasDice)
    case 'neg':
    case 'paren':
      return hasDice(ast.a)
    case 'bin':
    case 'cmp':
      return hasDice(ast.a) || hasDice(ast.b)
    default:
      return false
  }
}

export interface EvalEnv {
  /** Value of @{name} / @{name.prop}. Throws FormulaError when unknown or circular. */
  resolve: (name: string, prop: string) => number
  /** When false (sheet values), dice are rejected: values must be deterministic. */
  allowDice: boolean
  /** Random integer in [1, sides]. */
  random?: (sides: number) => number
}

export function secureRandom(sides: number): number {
  // rejection sampling: no modulo bias
  const limit = Math.floor(0x1_0000_0000 / sides) * sides
  const buf = new Uint32Array(1)
  for (;;) {
    globalThis.crypto.getRandomValues(buf)
    if (buf[0] < limit) return (buf[0] % sides) + 1
  }
}

const compare = (op: Cmp, a: number, b: number): boolean =>
  op === '>' ? a > b : op === '<' ? a < b : op === '>=' ? a >= b : op === '<=' ? a <= b : op === '==' ? a === b : a !== b

function rollDice(count: number, spec: DiceSpec, random: (s: number) => number): DiceRecord {
  if (!Number.isFinite(count) || count < 0) throw new FormulaError('Quantidade de dados inválida.')
  const n = Math.floor(count)
  if (n > MAX_DICE) throw new FormulaError(`No máximo ${MAX_DICE} dados por rolagem.`)
  const rolls: DieResult[] = []
  const face = (): number => (spec.fudge ? random(3) - 2 : random(spec.sides))
  for (let i = 0; i < n; i++) {
    let v = face()
    rolls.push({ value: v, kept: true })
    let guard = 0
    while (spec.explode && !spec.fudge && v === spec.sides && guard++ < 100 && rolls.length < MAX_DICE * 2) {
      v = face()
      rolls.push({ value: v, kept: true, exploded: true })
    }
  }
  if (spec.keep) {
    const order = rolls.map((r, i) => ({ v: r.value, i })).sort((a, b) => a.v - b.v || a.i - b.i)
    const k = Math.min(spec.keep.n, rolls.length)
    let dropIdx: number[]
    if (spec.keep.mode === 'kh') dropIdx = order.slice(0, rolls.length - k).map((o) => o.i)
    else if (spec.keep.mode === 'kl') dropIdx = order.slice(k).map((o) => o.i)
    else if (spec.keep.mode === 'dh') dropIdx = order.slice(rolls.length - k).map((o) => o.i)
    else dropIdx = order.slice(0, k).map((o) => o.i)
    for (const i of dropIdx) rolls[i].kept = false
  }
  const kept = rolls.filter((r) => r.kept)
  let value: number
  let successes: number | undefined
  if (spec.success) {
    for (const r of kept) r.success = compare(spec.success.op, r.value, spec.success.n)
    successes = kept.filter((r) => r.success).length
    value = successes
  } else value = kept.reduce((s, r) => s + r.value, 0)
  return { notation: `${n}${spec.text}`, sides: spec.fudge ? 0 : spec.sides, rolls, value, ...(successes !== undefined ? { successes } : {}) }
}

export interface EvalResult {
  value: number
  segments: RollSegment[]
  dice: DiceRecord[]
}

const fmt = (n: number): string => (Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100))

/** Evaluates an AST. Also produces the human breakdown: "1d20 [14] + 3 = 17". */
export function evaluate(ast: Ast, env: EvalEnv): EvalResult {
  const segments: RollSegment[] = []
  const dice: DiceRecord[] = []
  const random = env.random ?? secureRandom
  const text = (s: string): void => {
    const last = segments[segments.length - 1]
    if (last && 'text' in last) last.text += s
    else segments.push({ text: s })
  }
  const walk = (n: Ast): number => {
    switch (n.t) {
      case 'num':
        text(fmt(n.v))
        return n.v
      case 'ref': {
        const v = env.resolve(n.name, n.prop)
        text(fmt(v))
        return v
      }
      case 'paren': {
        text('(')
        const v = walk(n.a)
        text(')')
        return v
      }
      case 'neg': {
        text('−')
        return -walk(n.a)
      }
      case 'call': {
        text(`${n.fn}(`)
        const args = n.args.map((a, i) => {
          if (i > 0) text(', ')
          return walk(a)
        })
        text(')')
        return FUNCTIONS[n.fn].fn(...args)
      }
      case 'bin': {
        const a = walk(n.a)
        text(` ${n.op === '-' ? '−' : n.op === '*' ? '×' : n.op === '/' ? '÷' : n.op} `)
        const b = walk(n.b)
        switch (n.op) {
          case '+':
            return a + b
          case '-':
            return a - b
          case '*':
            return a * b
          case '/':
            if (b === 0) throw new FormulaError('Divisão por zero.')
            return a / b
          case '%':
            if (b === 0) throw new FormulaError('Divisão por zero.')
            return a % b
          case '^': {
            const r = Math.pow(a, b)
            if (!Number.isFinite(r)) throw new FormulaError('Resultado grande demais.')
            return r
          }
        }
        return 0
      }
      case 'cmp': {
        const a = walk(n.a)
        text(` ${n.op} `)
        const b = walk(n.b)
        return compare(n.op, a, b) ? 1 : 0
      }
      case 'dice': {
        if (!env.allowDice) throw new FormulaError('Dados só valem em rolagens. Aqui o valor precisa ser fixo.')
        // the count is evaluated silently (it is shown inside the dice notation)
        const countEnv = { ...env }
        const count = evaluate(n.count, countEnv).value
        const rec = rollDice(count, n.spec, random)
        dice.push(rec)
        segments.push({ dice: rec })
        return rec.value
      }
    }
  }
  const value = walk(ast)
  if (!Number.isFinite(value)) throw new FormulaError('Resultado inválido.')
  return { value, segments, dice }
}

export const formatNumber = fmt
