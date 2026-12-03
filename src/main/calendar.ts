import { defaultCalendar } from '@shared/calendar-default'
import type { CalendarConfig, WorldDate } from '@shared/types'
import { UserError } from './fs-utils'
import { readWorld, writeWorldMeta } from './worlds'

const HEX = /^#[0-9a-fA-F]{6}$/
const str = (v: unknown, max: number, fallback = ''): string => (typeof v === 'string' ? v.trim().slice(0, max) : fallback)
const int = (v: unknown, min: number, max: number, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : fallback
const num = (v: unknown, min: number, max: number, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback
const color = (v: unknown, fallback: string): string => (typeof v === 'string' && HEX.test(v) ? v : fallback)
const arr = (v: unknown): Array<Record<string, unknown>> => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : [])

function clampDate(d: unknown, months: CalendarConfig['months']): WorldDate {
  const o = (d && typeof d === 'object' ? d : {}) as Record<string, unknown>
  const month = int(o.month, 0, months.length - 1, 0)
  return { year: int(o.year, -1_000_000, 1_000_000, 1), month, day: int(o.day, 1, months[month].days, 1) }
}

/** Validates everything that comes from disk or from the renderer; never throws on bad data, it repairs it. */
export function normalizeCalendar(raw: unknown): CalendarConfig {
  const fallback = defaultCalendar()
  if (!raw || typeof raw !== 'object') return fallback
  const r = raw as Record<string, unknown>

  const months = arr(r.months)
    .slice(0, 100)
    .map((m, i) => ({ id: str(m.id, 40) || `mes-${i + 1}`, name: str(m.name, 40) || `Mês ${i + 1}`, days: int(m.days, 1, 1000, 30) }))
  if (months.length === 0) return fallback
  const weekdays = (Array.isArray(r.weekdays) ? r.weekdays : [])
    .filter((w): w is string => typeof w === 'string')
    .map((w, i) => w.trim().slice(0, 30) || `Dia ${i + 1}`)
    .slice(0, 30)
  const safeWeekdays = weekdays.length > 0 ? weekdays : fallback.weekdays

  const dayIn = (m: number, d: unknown): number => int(d, 1, months[m].days, 1)
  return {
    schemaVersion: 1,
    name: str(r.name, 80) || fallback.name,
    months,
    weekdays: safeWeekdays,
    epochWeekday: int(r.epochWeekday, 0, safeWeekdays.length - 1, 0),
    yearSuffix: str(r.yearSuffix, 20),
    moons: arr(r.moons)
      .slice(0, 12)
      .map((m, i) => ({
        id: str(m.id, 40) || `lua-${i + 1}`,
        name: str(m.name, 40) || `Lua ${i + 1}`,
        cycleDays: num(m.cycleDays, 1, 100_000, 29.5),
        offsetDays: num(m.offsetDays, -100_000, 100_000, 0),
        color: color(m.color, '#e2e8f0')
      })),
    seasons: arr(r.seasons)
      .slice(0, 24)
      .map((s, i) => {
        const month = int(s.month, 0, months.length - 1, 0)
        return { id: str(s.id, 40) || `est-${i + 1}`, name: str(s.name, 40) || `Estação ${i + 1}`, month, day: dayIn(month, s.day), color: color(s.color, '#06d6a0') }
      }),
    holidays: arr(r.holidays)
      .slice(0, 500)
      .map((h, i) => {
        const month = int(h.month, 0, months.length - 1, 0)
        return {
          id: str(h.id, 40) || `fer-${i + 1}`,
          name: str(h.name, 60) || 'Feriado',
          month,
          day: dayIn(month, h.day),
          color: color(h.color, '#ffd166'),
          description: str(h.description, 500)
        }
      }),
    currentDate: clampDate(r.currentDate, months)
  }
}

export async function readCalendar(worldId: string): Promise<CalendarConfig> {
  const meta = await readWorld(worldId)
  return normalizeCalendar(meta.settings.calendar)
}

export async function writeCalendar(worldId: string, config: CalendarConfig): Promise<CalendarConfig> {
  if (!config || typeof config !== 'object') throw new UserError('Calendário inválido.')
  const clean = normalizeCalendar(config)
  await writeWorldMeta(worldId, (meta) => {
    meta.settings = { ...meta.settings, calendar: clean }
  })
  return clean
}
