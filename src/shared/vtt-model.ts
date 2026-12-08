import { normalizeFraming } from './image-framing'
import type { FogOp, InitiativeEntry, Soundboard, SoundTrack, TheaterLayout, TokenBar, VttDrawing, VttLight, VttObjectIcon, VttPortrait, VttScene, VttTemplate, VttTemplateKind, VttToken, VttView, VttWall } from './types'

/* Shape of VTT files on disk. Shared by main (validation before writing) and renderer. */

export const TOKEN_COLORS = ['#b385ff', '#ef476f', '#06d6a0', '#4cc9f0', '#ffd166', '#f4a261', '#8d99ae', '#f78fb3']
export const MAX_TOKENS = 500
export const MAX_WALLS = 3000
export const MAX_FOG_OPS = 4000

const HEX = /^#[0-9a-fA-F]{6}$/
const uid = (): string => globalThis.crypto.randomUUID()
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {})
const arr = (v: unknown, max: number): Array<Record<string, unknown>> => (Array.isArray(v) ? v.slice(0, max).filter((x) => x && typeof x === 'object').map(obj) : [])
const str = (v: unknown, max: number, fallback = ''): string => (typeof v === 'string' ? v.slice(0, max) : fallback)
const num = (v: unknown, fallback: number, min = -1e7, max = 1e7): number => {
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback
}
const color = (v: unknown, fallback: string): string => (typeof v === 'string' && HEX.test(v) ? v : fallback)
const id = (v: unknown): string => (typeof v === 'string' && /^[A-Za-z0-9-]{1,64}$/.test(v) ? v : uid())
const asset = (v: unknown): string | undefined => (typeof v === 'string' && /^assets\/[^\\]+$/.test(v) && !v.includes('..') ? v : undefined)
const optId = (v: unknown): string | undefined => (typeof v === 'string' && /^[A-Za-z0-9-]{1,64}$/.test(v) ? v : undefined)

function bars(v: unknown): TokenBar[] {
  return arr(v, 4).map((b, i) => ({
    name: str(b.name, 40) || 'PV',
    current: num(b.current, 0, -1e6, 1e6),
    max: num(b.max, 10, 0, 1e6),
    color: color(b.color, TOKEN_COLORS[(i + 1) % TOKEN_COLORS.length]),
    inverted: b.inverted === true
  }))
}

function token(t: Record<string, unknown>, i: number): VttToken {
  const f = normalizeFraming(t.framing)
  const entityId = optId(t.entityId)
  const imagePath = asset(t.imagePath)
  return {
    id: id(t.id),
    name: str(t.name, 80) || 'Token',
    ...(entityId ? { entityId } : {}),
    linkMode: t.linkMode === 'instance' ? 'instance' : 'linked',
    x: num(t.x, 0),
    y: num(t.y, 0),
    size: num(t.size, 1, 0.25, 12),
    ...(imagePath ? { imagePath } : {}),
    ...(f ? { framing: f } : {}),
    color: color(t.color, TOKEN_COLORS[i % TOKEN_COLORS.length]),
    hidden: t.hidden === true,
    light: num(t.light, 0, 0, 100),
    bars: bars(t.bars),
    conditions: (Array.isArray(t.conditions) ? t.conditions : []).filter((c): c is string => typeof c === 'string').map((c) => c.trim().slice(0, 40)).filter(Boolean).slice(0, 20),
    showBars: t.showBars !== false,
    ...(typeof t.object === 'string' && (OBJECT_ICONS as readonly string[]).includes(t.object) ? { object: t.object as VttObjectIcon } : {})
  }
}

export const OBJECT_ICONS = ['sword', 'axe', 'bow', 'gun', 'shield', 'potion', 'key', 'chest', 'coins', 'scroll', 'gem', 'skull', 'box'] as const

const TEMPLATE_KINDS: VttTemplateKind[] = ['cone', 'burst', 'emanation', 'line']

function template(t: Record<string, unknown>, tokenIds: Set<string>): VttTemplate {
  const kind = TEMPLATE_KINDS.find((k) => k === t.kind) ?? 'burst'
  const tokenId = optId(t.tokenId)
  return {
    id: id(t.id),
    kind,
    x: num(t.x, 0),
    y: num(t.y, 0),
    size: num(t.size, 1, 0.25, 500),
    angle: num(t.angle, 0, -3600, 3600),
    spread: num(t.spread, 53, 5, 360),
    width: num(t.width, 1, 0.25, 50),
    color: color(t.color, '#ef476f'),
    hidden: t.hidden === true,
    ...(kind === 'emanation' && tokenId && tokenIds.has(tokenId) ? { tokenId } : {}),
    ...(typeof t.label === 'string' && t.label.trim() ? { label: t.label.trim().slice(0, 40) } : {})
  }
}

function drawing(d: Record<string, unknown>): VttDrawing | null {
  const points = (Array.isArray(d.points) ? d.points.slice(0, 20000) : []).map((n) => Math.round(num(n, NaN) * 10) / 10).filter(Number.isFinite)
  if (points.length < 4 || points.length % 2 !== 0) return null
  return { id: id(d.id), points, color: color(d.color, '#ffd166'), width: num(d.width, 6, 1, 200), hidden: d.hidden === true }
}

function wall(w: Record<string, unknown>): VttWall | null {
  const c = Array.isArray(w.c) ? w.c.slice(0, 4).map((n) => num(n, NaN)) : []
  if (c.length !== 4 || c.some((n) => !Number.isFinite(n))) return null
  if (c[0] === c[2] && c[1] === c[3]) return null
  return { id: id(w.id), c: c as [number, number, number, number], door: w.door === true, open: w.door === true && w.open === true }
}

function fogOp(o: Record<string, unknown>): FogOp | null {
  const points = (Array.isArray(o.points) ? o.points.slice(0, 20000) : []).map((n) => Math.round(num(n, NaN) * 10) / 10).filter(Number.isFinite)
  const shape = o.shape === 'rect' ? 'rect' : 'brush'
  if (points.length < 2 || points.length % 2 !== 0 || (shape === 'rect' && points.length !== 4)) return null
  return { id: id(o.id), op: o.op === 'hide' ? 'hide' : 'reveal', shape, points, radius: num(o.radius, 40, 1, 5000) }
}

function view(v: unknown): VttView | undefined {
  const o = obj(v)
  const r = { x: num(o.x, NaN), y: num(o.y, NaN), w: num(o.w, NaN, 1), h: num(o.h, NaN, 1) }
  return Object.values(r).every(Number.isFinite) ? r : undefined
}

export const MAX_LAYOUTS = 30

export function newLayout(name: string): TheaterLayout {
  return { id: uid(), name, fit: 'cover', portraits: [], caption: '' }
}

function portrait(p: Record<string, unknown>): VttPortrait {
  const f = normalizeFraming(p.framing)
  const e = optId(p.entityId)
  const img = asset(p.imagePath)
  return { id: id(p.id), name: str(p.name, 80) || 'Retrato', ...(e ? { entityId: e } : {}), ...(img ? { imagePath: img } : {}), ...(f ? { framing: f } : {}), ...(p.hidden === true ? { hidden: true } : {}) }
}

function layout(l: Record<string, unknown>, i: number): TheaterLayout {
  const portraits = arr(l.portraits, 12).map(portrait)
  const spotlightId = optId(l.spotlightId)
  const bg = asset(l.backgroundPath)
  const f = normalizeFraming(l.framing)
  return {
    id: id(l.id),
    name: str(l.name, 60).trim() || `Quadro ${i + 1}`,
    ...(bg ? { backgroundPath: bg } : {}),
    ...(f ? { framing: f } : {}),
    fit: l.fit === 'contain' ? 'contain' : 'cover',
    portraits,
    ...(spotlightId && portraits.some((p) => p.id === spotlightId) ? { spotlightId } : {}),
    caption: str(l.caption, 2000)
  }
}

/** The "quadro" the GM is working on. */
export const activeLayout = (s: VttScene): TheaterLayout => s.theater.layouts.find((l) => l.id === s.theater.activeLayoutId) ?? s.theater.layouts[0]

/** Changes one "quadro" (the active one by default). */
export function withLayout(s: VttScene, fn: (l: TheaterLayout) => TheaterLayout, layoutId?: string): VttScene {
  const target = layoutId ?? activeLayout(s).id
  return { ...s, theater: { ...s.theater, layouts: s.theater.layouts.map((l) => (l.id === target ? fn(l) : l)) } }
}

export function normalizeScene(raw: unknown, sceneId: string): VttScene {
  const r = obj(raw)
  const now = new Date().toISOString()
  const g = obj(r.grid)
  const fog = obj(r.fog)
  const lighting = obj(r.lighting)
  const th = obj(r.theater)
  const ini = obj(r.initiative)
  const mapPath = asset(r.mapPath)
  const tokens = arr(r.tokens, MAX_TOKENS).map(token)
  const seen = new Set<string>()
  for (const t of tokens) {
    if (seen.has(t.id)) t.id = uid()
    seen.add(t.id)
  }
  // scenes saved before 1.4 had one stage: it becomes the first "quadro"
  const layouts = (Array.isArray(th.layouts) ? arr(th.layouts, MAX_LAYOUTS) : [{ ...th, name: 'Quadro 1' }]).map(layout)
  const seenLayouts = new Set<string>()
  for (const l of layouts) {
    if (seenLayouts.has(l.id)) l.id = uid()
    seenLayouts.add(l.id)
  }
  if (layouts.length === 0) layouts.push(newLayout('Quadro 1'))
  const activeLayoutId = typeof th.activeLayoutId === 'string' && layouts.some((l) => l.id === th.activeLayoutId) ? th.activeLayoutId : layouts[0].id
  const entries: InitiativeEntry[] = arr(ini.entries, 100).map((e) => {
    const t = optId(e.tokenId)
    const en = optId(e.entityId)
    return { id: id(e.id), name: str(e.name, 80) || 'Combatente', ...(t ? { tokenId: t } : {}), ...(en ? { entityId: en } : {}), value: num(e.value, 0, -999, 999), hidden: e.hidden === true }
  })
  const lights: VttLight[] = arr(r.lights, 300).map((l) => {
    const tokenId = optId(l.tokenId)
    return {
      id: id(l.id),
      x: num(l.x, 0),
      y: num(l.y, 0),
      radius: num(l.radius, 4, 0.5, 200),
      color: color(l.color, '#ffd166'),
      intensity: num(l.intensity, 0.5, 0, 1),
      ...(tokenId ? { tokenId } : {})
    }
  })
  // v0.6.0 token light radius → attached light (deterministic id, so normalizing twice is harmless)
  for (const t of tokens) {
    if (t.light > 0) {
      if (!lights.some((l) => l.tokenId === t.id)) lights.push({ id: `light-${t.id}`, x: t.x, y: t.y, radius: Math.max(0.5, t.light), color: '#ffd166', tokenId: t.id })
      t.light = 0
    }
  }
  // attachments to tokens that no longer exist become free lights
  const tokenIds = new Set(tokens.map((t) => t.id))
  for (const l of lights) if (l.tokenId && !tokenIds.has(l.tokenId)) delete l.tokenId
  const pv = view(r.playersView)
  return {
    schemaVersion: 1,
    id: sceneId,
    name: str(r.name, 120).trim() || 'Cena sem nome',
    mode: r.mode === 'theater' ? 'theater' : 'tactical',
    ...(mapPath ? { mapPath } : {}),
    mapWidth: num(r.mapWidth, 0, 0, 100000),
    mapHeight: num(r.mapHeight, 0, 0, 100000),
    grid: {
      type: g.type === 'hex' || g.type === 'none' ? g.type : 'square',
      size: num(g.size, 70, 8, 1000),
      offsetX: num(g.offsetX, 0, -1000, 1000),
      offsetY: num(g.offsetY, 0, -1000, 1000),
      color: color(g.color, '#000000'),
      opacity: num(g.opacity, 0.35, 0, 1),
      unitsPerCell: num(g.unitsPerCell, 1.5, 0.01, 1e6),
      unit: str(g.unit, 12).trim() || 'm'
    },
    tokens,
    walls: arr(r.walls, MAX_WALLS)
      .map(wall)
      .filter((w): w is VttWall => w !== null),
    lights,
    templates: arr(r.templates, 300).map((t) => template(t, new Set(tokens.map((x) => x.id)))),
    drawings: arr(r.drawings, 1000)
      .map(drawing)
      .filter((d): d is VttDrawing => d !== null),
    fog: {
      enabled: fog.enabled === true,
      ops: arr(fog.ops, MAX_FOG_OPS)
        .map(fogOp)
        .filter((o): o is FogOp => o !== null)
    },
    lighting: { enabled: lighting.enabled === true, darkness: num(lighting.darkness, 0.85, 0, 1) },
    theater: { layouts, activeLayoutId },
    initiative: { round: Math.round(num(ini.round, 1, 1, 9999)), turn: Math.round(num(ini.turn, 0, 0, 99)), entries, visible: ini.visible !== false, formula: str(ini.formula, 200).trim() || '1d20 + @{Iniciativa}' },
    ...(pv ? { playersView: pv } : {}),
    createdAt: typeof r.createdAt === 'string' ? r.createdAt : now,
    updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : now
  }
}

export function sceneMeta(s: VttScene): { id: string; name: string; mode: VttScene['mode']; mapPath?: string; tokenCount: number; updatedAt: string } {
  return { id: s.id, name: s.name, mode: s.mode, ...(s.mapPath ? { mapPath: s.mapPath } : {}), tokenCount: s.tokens.length, updatedAt: s.updatedAt }
}

export function normalizeSoundboard(raw: unknown): Soundboard {
  const r = obj(raw)
  const tracks: SoundTrack[] = []
  for (const t of arr(r.tracks, 200)) {
    const path = asset(t.path)
    if (!path) continue
    tracks.push({
      id: id(t.id),
      name: str(t.name, 80) || 'Faixa',
      path,
      kind: t.kind === 'music' || t.kind === 'effect' ? t.kind : 'ambience',
      loop: typeof t.loop === 'boolean' ? t.loop : t.kind !== 'effect',
      volume: num(t.volume, 0.8, 0, 1)
    })
  }
  return { schemaVersion: 1, tracks }
}
