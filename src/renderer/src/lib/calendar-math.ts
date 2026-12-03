import type { CalendarConfig, WorldDate } from '@shared/types'

/* Pure date arithmetic for fictional calendars. Absolute day 0 = first day of year 1. */

export const yearLength = (c: CalendarConfig): number => c.months.reduce((sum, m) => sum + m.days, 0)

const mod = (n: number, m: number): number => ((n % m) + m) % m

/** Clamps month/day into the calendar (handles months removed or shortened after a date was saved). */
export function clampDate(c: CalendarConfig, d: WorldDate): WorldDate {
  const month = Math.min(Math.max(0, Math.round(d.month)), c.months.length - 1)
  const day = Math.min(Math.max(1, Math.round(d.day)), c.months[month].days)
  return { year: Math.round(d.year), month, day }
}

export function toAbsolute(c: CalendarConfig, date: WorldDate): number {
  const d = clampDate(c, date)
  let before = 0
  for (let i = 0; i < d.month; i++) before += c.months[i].days
  return (d.year - 1) * yearLength(c) + before + (d.day - 1)
}

export function fromAbsolute(c: CalendarConfig, abs: number): WorldDate {
  const len = yearLength(c)
  const day0 = Math.floor(abs)
  const year = Math.floor(day0 / len) + 1
  let rest = mod(day0, len)
  for (let m = 0; m < c.months.length; m++) {
    if (rest < c.months[m].days) return { year, month: m, day: rest + 1 }
    rest -= c.months[m].days
  }
  return { year, month: c.months.length - 1, day: c.months[c.months.length - 1].days }
}

export const addDays = (c: CalendarConfig, d: WorldDate, n: number): WorldDate => fromAbsolute(c, toAbsolute(c, d) + n)

export function weekdayOf(c: CalendarConfig, d: WorldDate): number {
  return mod(toAbsolute(c, d) + c.epochWeekday, c.weekdays.length)
}

export const sameDate = (a: WorldDate, b: WorldDate): boolean => a.year === b.year && a.month === b.month && a.day === b.day

export function formatYear(c: CalendarConfig, year: number): string {
  return c.yearSuffix ? `${year} ${c.yearSuffix}` : `Ano ${year}`
}

export function formatDate(c: CalendarConfig, date: WorldDate, withYear = true): string {
  const d = clampDate(c, date)
  const base = `${d.day} de ${c.months[d.month].name}`
  return withYear ? `${base}, ${formatYear(c, d.year)}` : base
}

/* --------------------------------- moons --------------------------------- */

export const MOON_PHASES = ['Nova', 'Crescente', 'Quarto crescente', 'Gibosa crescente', 'Cheia', 'Gibosa minguante', 'Quarto minguante', 'Minguante']

/** 0 = new moon, 0.5 = full moon. */
export function moonFraction(cycleDays: number, offsetDays: number, abs: number): number {
  return mod(abs + offsetDays, cycleDays) / cycleDays
}

export const phaseIndex = (fraction: number): number => Math.floor(fraction * 8 + 0.5) % 8

/* -------------------------------- seasons -------------------------------- */

/** The season in force on a date: the last season that started on or before it (wrapping around the year). */
export function seasonOf(c: CalendarConfig, d: WorldDate): CalendarConfig['seasons'][number] | null {
  if (c.seasons.length === 0) return null
  const dayOfYear = (m: number, day: number): number => toAbsolute(c, { year: 1, month: m, day })
  const today = dayOfYear(d.month, d.day)
  const sorted = [...c.seasons].sort((a, b) => dayOfYear(a.month, a.day) - dayOfYear(b.month, b.day))
  let current = sorted[sorted.length - 1]
  for (const s of sorted) if (dayOfYear(s.month, s.day) <= today) current = s
  return current
}
