import type { SheetBlock, SheetBlockType, SheetCategory, SheetDoc, SheetKind } from './types'

/* Shape of a sheet on disk. Shared by main (validation before writing) and renderer (new blocks). */

export const SHEET_BLOCK_TYPES: SheetBlockType[] = [
  'attributes',
  'skills',
  'resources',
  'values',
  'actions',
  'conditions',
  'counters',
  'inventoryList',
  'inventoryGrid',
  'cards',
  'tags',
  'text',
  'portrait'
]

export const MAX_BLOCKS = 80
export const MAX_ITEMS = 200
export const GRID_MAX = 20

const HEX = /^#[0-9a-fA-F]{6}$/
const uid = (): string => globalThis.crypto.randomUUID()
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {})
const list = (v: unknown): Array<Record<string, unknown>> => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object').slice(0, MAX_ITEMS).map(obj) : [])
const str = (v: unknown, max: number, fallback = ''): string => (typeof v === 'string' ? v.slice(0, max) : typeof v === 'number' ? String(v) : fallback)
const num = (v: unknown, fallback = 0, min = -1e9, max = 1e9): number => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback
}
const int = (v: unknown, fallback: number, min: number, max: number): number => Math.round(num(v, fallback, min, max))
const bool = (v: unknown): boolean => v === true
const color = (v: unknown, fallback: string): string => (typeof v === 'string' && HEX.test(v) ? v : fallback)
const itemId = (v: unknown): string => (typeof v === 'string' && /^[A-Za-z0-9-]{1,64}$/.test(v) ? v : uid())
const formula = (v: unknown): string => str(v, 400).trim()
const name = (v: unknown, fallback: string): string => str(v, 80).trim() || fallback

export const RESOURCE_COLORS = ['#ef476f', '#06d6a0', '#4cc9f0', '#b385ff', '#ffd166', '#f4a261', '#8d99ae', '#f78fb3']

/** Every field of a block is repaired so the UI never meets a missing value. */
export function normalizeBlock(raw: unknown): SheetBlock | null {
  const r = obj(raw)
  const type = r.type as SheetBlockType
  if (!SHEET_BLOCK_TYPES.includes(type)) return null
  const base = { id: itemId(r.id), title: str(r.title, 80).trim(), span: int(r.span, 1, 1, 3) as 1 | 2 | 3 }
  const ids = new Set<string>()
  const uniq = <T extends { id: string }>(items: T[]): T[] =>
    items.map((it) => {
      if (ids.has(it.id)) it = { ...it, id: uid() }
      ids.add(it.id)
      return it
    })
  switch (type) {
    case 'attributes':
      return {
        ...base,
        type,
        modFormula: formula(r.modFormula),
        rollFormula: formula(r.rollFormula),
        items: uniq(list(r.items).map((i) => ({ id: itemId(i.id), name: name(i.name, 'Atributo'), value: formula(i.value) || '0' })))
      }
    case 'skills': {
      const mode = r.mode === 'pool' || r.mode === 'rollUnder' ? r.mode : 'sum'
      return {
        ...base,
        type,
        mode,
        die: int(r.die, mode === 'pool' ? 6 : mode === 'rollUnder' ? 100 : 20, 2, 1000),
        target: int(r.target, 5, 1, 1000),
        items: uniq(list(r.items).map((i) => ({ id: itemId(i.id), name: name(i.name, 'Perícia'), value: formula(i.value) || '0' })))
      }
    }
    case 'resources':
      return {
        ...base,
        type,
        items: uniq(
          list(r.items).map((i, n) => ({
            id: itemId(i.id),
            name: name(i.name, 'Recurso'),
            current: num(i.current, 0, -1e6, 1e6),
            max: formula(i.max) || '10',
            color: color(i.color, RESOURCE_COLORS[n % RESOURCE_COLORS.length]),
            inverted: bool(i.inverted)
          }))
        )
      }
    case 'values':
      return { ...base, type, items: uniq(list(r.items).map((i) => ({ id: itemId(i.id), name: name(i.name, 'Valor'), value: formula(i.value) || '0' }))) }
    case 'actions':
      return {
        ...base,
        type,
        items: uniq(list(r.items).map((i) => ({ id: itemId(i.id), name: name(i.name, 'Ação'), attack: formula(i.attack), damage: formula(i.damage), notes: str(i.notes, 500) })))
      }
    case 'conditions':
      return { ...base, type, items: uniq(list(r.items).map((i) => ({ id: itemId(i.id), name: name(i.name, 'Condição'), description: str(i.description, 500), active: bool(i.active) }))) }
    case 'counters':
      return {
        ...base,
        type,
        items: uniq(
          list(r.items).map((i) => {
            const max = int(i.max, i.kind === 'clock' ? 4 : 10, 1, i.kind === 'clock' ? 24 : 1e6)
            return { id: itemId(i.id), name: name(i.name, 'Contador'), kind: i.kind === 'clock' ? ('clock' as const) : ('counter' as const), max, value: int(i.value, 0, i.kind === 'clock' ? 0 : -1e6, max) }
          })
        )
      }
    case 'inventoryList':
      return {
        ...base,
        type,
        capacity: formula(r.capacity),
        items: uniq(
          list(r.items).map((i) => ({ id: itemId(i.id), name: name(i.name, 'Item'), qty: num(i.qty, 1, 0, 1e6), weight: num(i.weight, 0, 0, 1e6), notes: str(i.notes, 500), equipped: bool(i.equipped) }))
        )
      }
    case 'inventoryGrid': {
      const cols = int(r.cols, 8, 1, GRID_MAX)
      const rows = int(r.rows, 5, 1, GRID_MAX)
      const items = uniq(
        list(r.items).map((i, n) => {
          const w = int(i.w, 1, 1, cols)
          const h = int(i.h, 1, 1, rows)
          const x = int(i.x, 0, 0, cols - w)
          const y = int(i.y, 0, 0, rows - h)
          return { id: itemId(i.id), name: name(i.name, 'Item'), x, y, w, h, color: color(i.color, RESOURCE_COLORS[n % RESOURCE_COLORS.length]), notes: str(i.notes, 500), placed: i.placed !== false }
        })
      )
      // overlapping placed items are moved out of the grid instead of being lost
      const taken: boolean[] = new Array(cols * rows).fill(false)
      for (const it of items) {
        if (!it.placed) continue
        let free = true
        for (let yy = it.y; yy < it.y + it.h && free; yy++) for (let xx = it.x; xx < it.x + it.w; xx++) if (taken[yy * cols + xx]) free = false
        if (!free) {
          it.placed = false
          continue
        }
        for (let yy = it.y; yy < it.y + it.h; yy++) for (let xx = it.x; xx < it.x + it.w; xx++) taken[yy * cols + xx] = true
      }
      return { ...base, type, cols, rows, items }
    }
    case 'cards':
      return {
        ...base,
        type,
        items: uniq(
          list(r.items).map((i) => {
            const maxUses = int(i.maxUses, 0, 0, 99)
            return {
              id: itemId(i.id),
              name: name(i.name, 'Habilidade'),
              cost: str(i.cost, 40),
              tags: (Array.isArray(i.tags) ? i.tags : []).filter((t): t is string => typeof t === 'string').map((t) => t.trim().slice(0, 30)).filter(Boolean).slice(0, 12),
              description: str(i.description, 4000),
              maxUses,
              uses: int(i.uses, maxUses, 0, maxUses),
              roll: formula(i.roll)
            }
          })
        )
      }
    case 'tags':
      return { ...base, type, items: uniq(list(r.items).map((i) => ({ id: itemId(i.id), name: name(i.name, 'Tag'), degree: int(i.degree, 1, -99, 99) }))) }
    case 'text':
      return { ...base, type, text: str(r.text, 200_000) }
    case 'portrait': {
      const p = typeof r.imagePath === 'string' && /^assets\/[^\\]+$/.test(r.imagePath) && !r.imagePath.includes('..') ? r.imagePath : undefined
      return { ...base, type, caption: str(r.caption, 200), zoom: num(r.zoom, 1, 1, 5), focusX: num(r.focusX, 50, 0, 100), focusY: num(r.focusY, 50, 0, 100), aspect: r.aspect === 'tall' || r.aspect === 'wide' ? r.aspect : 'square', ...(p ? { imagePath: p } : {}) }
    }
  }
}

export function normalizeSheetDoc(raw: unknown, id: string): SheetDoc {
  const r = obj(raw)
  const now = new Date().toISOString()
  const seen = new Set<string>()
  const blocks: SheetBlock[] = []
  for (const b of Array.isArray(r.blocks) ? r.blocks.slice(0, MAX_BLOCKS) : []) {
    const block = normalizeBlock(b)
    if (!block) continue
    if (seen.has(block.id)) block.id = uid()
    seen.add(block.id)
    blocks.push(block)
  }
  return {
    schemaVersion: 1,
    id,
    name: str(r.name, 120).trim() || 'Ficha sem nome',
    kind: (r.kind === 'template' ? 'template' : 'sheet') as SheetKind,
    category: (r.category === 'creature' ? 'creature' : 'character') as SheetCategory,
    columns: int(r.columns, 2, 1, 3) as 1 | 2 | 3,
    blocks,
    origin: str(r.origin, 120),
    createdAt: typeof r.createdAt === 'string' ? r.createdAt : now,
    updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : now
  }
}

/** A fresh, empty block of the given type (ids are new). */
export function newBlock(type: SheetBlockType, title = ''): SheetBlock {
  const block = normalizeBlock({ type, title, span: type === 'inventoryGrid' || type === 'actions' || type === 'cards' ? 2 : 1 })!
  return block
}

/** Same blocks with new ids, for duplicating a sheet or creating from a template. */
export function cloneBlocks(blocks: SheetBlock[]): SheetBlock[] {
  return blocks.map((b) => {
    const copy = JSON.parse(JSON.stringify(b)) as SheetBlock & { items?: Array<{ id: string }> }
    copy.id = uid()
    if (Array.isArray(copy.items)) for (const it of copy.items) it.id = uid()
    return copy
  })
}
