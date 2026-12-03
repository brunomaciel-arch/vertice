import type { CalendarConfig } from './types'

const id = (prefix: string, i: number): string => `${prefix}-${i + 1}`

const MONTHS: Array<[string, number]> = [
  ['Janeiro', 31],
  ['Fevereiro', 28],
  ['Março', 31],
  ['Abril', 30],
  ['Maio', 31],
  ['Junho', 30],
  ['Julho', 31],
  ['Agosto', 31],
  ['Setembro', 30],
  ['Outubro', 31],
  ['Novembro', 30],
  ['Dezembro', 31]
]

/** Starting point for a new world: a 365-day calendar with one moon. Everything is editable. */
export function defaultCalendar(): CalendarConfig {
  return {
    schemaVersion: 1,
    name: 'Calendário do mundo',
    months: MONTHS.map(([name, days], i) => ({ id: id('mes', i), name, days })),
    weekdays: ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'],
    epochWeekday: 0,
    yearSuffix: '',
    moons: [{ id: 'lua-1', name: 'Lua', cycleDays: 29.5, offsetDays: 0, color: '#e2e8f0' }],
    seasons: [
      { id: 'est-1', name: 'Verão', month: 0, day: 1, color: '#f4a261' },
      { id: 'est-2', name: 'Outono', month: 2, day: 20, color: '#d97706' },
      { id: 'est-3', name: 'Inverno', month: 5, day: 21, color: '#4cc9f0' },
      { id: 'est-4', name: 'Primavera', month: 8, day: 22, color: '#06d6a0' }
    ],
    holidays: [],
    currentDate: { year: 1, month: 0, day: 1 }
  }
}
