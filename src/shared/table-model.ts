import type { TableEntry, TableEntryKind, TableProfile, TableSettings, TableTracker } from './types'

/*
 * "Configurações de Mesa": profiles with the reference of a game (conditions, ranges, damage, rules/notes) and
 * its trackers. Conditions live here, not in the sheets: tokens toggle them by name.
 */

const uid = (): string => globalThis.crypto.randomUUID()
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {})
const arr = (v: unknown, max: number): Array<Record<string, unknown>> => (Array.isArray(v) ? v.slice(0, max).filter((x) => x && typeof x === 'object').map(obj) : [])
const str = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '')
const int = (v: unknown, fallback: number, min: number, max: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : fallback)
const id = (v: unknown): string => (typeof v === 'string' && /^[A-Za-z0-9-]{1,64}$/.test(v) ? v : uid())

export const ENTRY_KINDS: TableEntryKind[] = ['condition', 'range', 'damage', 'rule']
export const ENTRY_KIND_LABEL: Record<TableEntryKind, string> = { condition: 'Condição', range: 'Alcance', damage: 'Dano', rule: 'Regra / nota' }
export const CONDITION_NAME_MAX = 40
export const MAX_PROFILES = 30
export const MAX_ENTRIES = 500
export const MAX_TRACKERS = 50

/** Icons are a short emoji or symbol: at most 2 graphemes, no letters-only words. */
export function cleanIcon(v: unknown): string {
  const s = str(v, 16).trim()
  if (!s) return ''
  const seg = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? [...new Intl.Segmenter('pt-BR', { granularity: 'grapheme' }).segment(s)].map((x) => x.segment) : [...s]
  return seg.slice(0, 2).join('')
}

export function normalizeEntry(raw: unknown): TableEntry | null {
  const r = obj(raw)
  const kind = ENTRY_KINDS.includes(r.kind as TableEntryKind) ? (r.kind as TableEntryKind) : 'rule'
  const name = str(r.name, kind === 'condition' ? CONDITION_NAME_MAX : 80).trim()
  if (!name) return null
  const e: TableEntry = { id: id(r.id), kind, name, icon: cleanIcon(r.icon), description: str(r.description, 4000) }
  if (kind === 'range') e.cells = typeof r.cells === 'number' && Number.isFinite(r.cells) ? Math.min(1000, Math.max(0, Math.round(r.cells * 4) / 4)) : 1
  if (kind === 'damage') e.formula = str(r.formula, 80).trim()
  return e
}

export function normalizeTracker(raw: unknown): TableTracker | null {
  const r = obj(raw)
  const name = str(r.name, 60).trim()
  if (!name) return null
  const kind = r.kind === 'countdown' ? 'countdown' : 'counter'
  const max = kind === 'countdown' ? int(r.max, 6, 1, 99) : int(r.max, 0, 0, 99999)
  const value = kind === 'countdown' ? int(r.value, max, 0, max) : int(r.value, 0, -99999, 99999)
  return { id: id(r.id), kind, name, value, max, showPlayers: r.showPlayers === true }
}

export function normalizeProfile(raw: unknown): TableProfile {
  const r = obj(raw)
  const entries: TableEntry[] = []
  const condNames = new Set<string>()
  for (const x of arr(r.entries, MAX_ENTRIES)) {
    const e = normalizeEntry(x)
    if (!e) continue
    if (e.kind === 'condition') {
      // tokens refer to conditions by name: names are unique in a profile
      const k = e.name.toLocaleLowerCase('pt-BR')
      if (condNames.has(k)) continue
      condNames.add(k)
    }
    entries.push(e)
  }
  const trackers = arr(r.trackers, MAX_TRACKERS)
    .map(normalizeTracker)
    .filter((t): t is TableTracker => !!t)
  return { id: id(r.id), name: str(r.name, 60).trim() || 'Perfil', entries, trackers }
}

export function normalizeTable(raw: unknown): TableSettings {
  const r = obj(raw)
  const seen = new Set<string>()
  const profiles = arr(r.profiles, MAX_PROFILES)
    .map(normalizeProfile)
    .filter((p) => (seen.has(p.id) ? false : (seen.add(p.id), true)))
  if (profiles.length === 0) profiles.push(defaultProfile())
  const activeProfileId = typeof r.activeProfileId === 'string' && profiles.some((p) => p.id === r.activeProfileId) ? r.activeProfileId : profiles[0].id
  const entityConditions: Record<string, string[]> = {}
  const ec = obj(r.entityConditions)
  for (const k of Object.keys(ec).slice(0, 5000)) {
    if (!/^[A-Za-z0-9-]{1,64}$/.test(k) || !Array.isArray(ec[k])) continue
    const names = [...new Set((ec[k] as unknown[]).filter((c): c is string => typeof c === 'string').map((c) => c.trim().slice(0, CONDITION_NAME_MAX)).filter(Boolean))].slice(0, 20)
    if (names.length) entityConditions[k] = names
  }
  return { schemaVersion: 1, activeProfileId, profiles, entityConditions }
}

export const activeProfile = (t: TableSettings): TableProfile => t.profiles.find((p) => p.id === t.activeProfileId) ?? t.profiles[0]

export const profileConditions = (p: TableProfile): TableEntry[] => p.entries.filter((e) => e.kind === 'condition')

const c = (icon: string, name: string, description: string): Omit<TableEntry, 'id'> => ({ kind: 'condition', icon, name, description })

/** Starting point of a new world: generic, meant to be edited for the system in use. */
export function defaultProfile(): TableProfile {
  const entries: Array<Omit<TableEntry, 'id'>> = [
    c('🛌', 'Caído', 'No chão. Levantar-se gasta parte do movimento.'),
    c('✊', 'Agarrado', 'Preso por alguém ou algo: não se desloca enquanto não se soltar.'),
    c('⛓️', 'Contido', 'Não sai do lugar, mas ainda age.'),
    c('💫', 'Atordoado', 'Perde as ações e tem dificuldade para se defender.'),
    c('🧪', 'Envenenado', 'Sofre penalidade em ataques e testes enquanto durar o veneno.'),
    c('🙈', 'Cego', 'Não enxerga: falha no que depende da visão e ataca às cegas.'),
    c('😨', 'Amedrontado', 'Não se aproxima da fonte do medo e sofre penalidade enquanto a vê.'),
    c('👻', 'Invisível', 'Não pode ser visto sem meios especiais.'),
    c('💤', 'Inconsciente', 'Fora de ação até ser despertado ou curado.'),
    c('🔥', 'Em chamas', 'Sofre dano de fogo no começo de cada turno até apagar o fogo.'),
    c('🩸', 'Sangrando', 'Perde vida a cada turno até ser tratado.'),
    c('🎯', 'Marcado', 'Alvo em foco.'),
    { kind: 'range', icon: '', name: 'Adjacente', cells: 1, description: 'Corpo a corpo: a célula ao lado.' },
    { kind: 'range', icon: '', name: 'Curto', cells: 6, description: 'Arremessos e armas leves.' },
    { kind: 'range', icon: '', name: 'Médio', cells: 12, description: 'Arcos curtos e a maioria das magias.' },
    { kind: 'range', icon: '', name: 'Longo', cells: 24, description: 'Arcos longos e armas de fogo.' },
    { kind: 'damage', icon: '', name: 'Leve', formula: '1d6', description: 'Um golpe de raspão, uma queda pequena.' },
    { kind: 'damage', icon: '', name: 'Moderado', formula: '2d6', description: 'Um ataque bem dado, uma armadilha comum.' },
    { kind: 'damage', icon: '', name: 'Grave', formula: '3d6', description: 'Explosões, quedas altas, criaturas grandes.' },
    { kind: 'rule', icon: '', name: 'Cobertura', description: 'Meia cobertura: bônus pequeno na defesa. Cobertura total: não pode ser alvo direto.' },
    { kind: 'rule', icon: '', name: 'Terreno difícil', description: 'Cada célula custa o dobro do movimento.' }
  ]
  return { id: uid(), name: 'Padrão', entries: entries.map((e) => ({ ...e, id: uid() })), trackers: [] }
}

export function newTable(): TableSettings {
  const p = defaultProfile()
  return { schemaVersion: 1, activeProfileId: p.id, profiles: [p], entityConditions: {} }
}
