import { useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, CalendarCheck, ChevronLeft, ChevronRight, Plus, Settings2, Trash2 } from 'lucide-react'
import type { CalendarConfig, ChronosEvent, WorldDate } from '@shared/types'
import { Button } from '@renderer/components/ui/button'
import { Input, Textarea } from '@renderer/components/ui/input'
import { NumField } from '@renderer/components/sheet/fields'
import { MoonIcon } from '@renderer/components/atlas/MoonIcon'
import { addDays, clampDate, formatDate, formatYear, MOON_PHASES, moonFraction, phaseIndex, sameDate, seasonOf, toAbsolute, weekdayOf } from '@renderer/lib/calendar-math'
import { NOTE_COLORS } from '@renderer/lib/flow-model'
import { cn } from '@renderer/lib/utils'
import { useApp } from '@renderer/store/app-store'
import { useCalendar } from '@renderer/store/calendar-store'
import { newId, useChronos } from '@renderer/store/chronos-store'

type Mode = 'month' | 'year' | 'config'

/** Events overlapping [from, to] (absolute days). */
function eventsBetween(cal: CalendarConfig, events: ChronosEvent[], from: number, to: number): Array<{ e: ChronosEvent; s: number; t: number }> {
  return events
    .map((e) => ({ e, s: toAbsolute(cal, e.start), t: e.end ? toAbsolute(cal, e.end) : toAbsolute(cal, e.start) }))
    .map((x) => (x.t < x.s ? { ...x, s: x.t, t: x.s } : x))
    .filter((x) => x.t >= from && x.s <= to)
}

function Swatches({ value, onPick, label }: { value: string; onPick: (c: string) => void; label: string }): JSX.Element {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1">
      {NOTE_COLORS.map((c) => (
        <button
          key={c}
          role="radio"
          aria-checked={value === c}
          aria-label={c}
          onClick={() => onPick(c)}
          className={cn('size-5 rounded-full border-2 border-transparent', value === c && 'border-foreground')}
          style={{ backgroundColor: c }}
        />
      ))}
    </div>
  )
}

/* =============================== month grid =============================== */

function MonthGrid({ year, month, selected, onSelect }: { year: number; month: number; selected: WorldDate | null; onSelect: (d: WorldDate) => void }): JSX.Element {
  const cal = useCalendar((s) => s.config)
  const events = useChronos((s) => s.doc.events)
  const tracks = useChronos((s) => s.doc.tracks)
  const first = { year, month, day: 1 }
  const days = cal.months[month].days
  const offset = weekdayOf(cal, first)
  const startAbs = toAbsolute(cal, first)
  const monthEvents = useMemo(() => eventsBetween(cal, events, startAbs, startAbs + days - 1), [cal, events, startAbs, days])
  const trackColor = new Map(tracks.map((t) => [t.id, t.color]))
  const cells: Array<number | null> = [...Array(offset).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)]
  while (cells.length % cal.weekdays.length !== 0) cells.push(null)

  return (
    <div className="grid gap-px overflow-hidden rounded-lg border bg-border" style={{ gridTemplateColumns: `repeat(${cal.weekdays.length}, minmax(0, 1fr))` }}>
      {cal.weekdays.map((w) => (
        <div key={w} className="truncate bg-card px-2 py-1.5 text-center text-xs font-semibold text-muted-foreground" title={w}>
          {w}
        </div>
      ))}
      {cells.map((day, i) => {
        if (day === null) return <div key={`empty-${i}`} className="min-h-[96px] bg-background/60" aria-hidden="true" />
        const date = { year, month, day }
        const abs = startAbs + day - 1
        const isToday = sameDate(date, cal.currentDate)
        const isSelected = selected !== null && sameDate(date, selected)
        const holidays = cal.holidays.filter((h) => h.month === month && h.day === day)
        const seasonStart = cal.seasons.filter((s) => s.month === month && s.day === day)
        const dayEvents = monthEvents.filter((x) => x.s <= abs && x.t >= abs)
        const notableMoons = cal.moons.filter((m) => [0, 2, 4, 6].includes(phaseIndex(moonFraction(m.cycleDays, m.offsetDays, abs))) && phaseIndex(moonFraction(m.cycleDays, m.offsetDays, abs - 1)) !== phaseIndex(moonFraction(m.cycleDays, m.offsetDays, abs)))
        return (
          <button
            key={day}
            onClick={() => onSelect(date)}
            aria-pressed={isSelected}
            aria-label={`${formatDate(cal, date)}${isToday ? ' (data atual da campanha)' : ''}`}
            className={cn(
              'flex min-h-[96px] flex-col gap-1 bg-card p-1.5 text-left align-top transition-colors hover:bg-accent/60',
              isSelected && 'bg-accent',
              isToday && 'outline outline-2 -outline-offset-2 outline-primary'
            )}
          >
            <span className="flex items-center gap-1">
              <span className={cn('text-sm font-semibold', isToday && 'rounded bg-primary px-1.5 text-primary-foreground')}>{day}</span>
              {isToday && <span className="text-[10px] font-bold text-primary">HOJE</span>}
              <span className="ml-auto flex gap-0.5">
                {notableMoons.map((m) => (
                  <MoonIcon key={m.id} fraction={moonFraction(m.cycleDays, m.offsetDays, abs)} color={m.color} size={13} name={m.name} />
                ))}
              </span>
            </span>
            {seasonStart.map((s) => (
              <span key={s.id} className="truncate rounded-sm px-1 text-[11px] font-medium" style={{ backgroundColor: `${s.color}26`, color: s.color }}>
                Início: {s.name}
              </span>
            ))}
            {holidays.map((h) => (
              <span key={h.id} className="truncate rounded-sm px-1 text-[11px] font-medium" style={{ backgroundColor: `${h.color}26`, color: h.color }} title={h.description || h.name}>
                {h.name}
              </span>
            ))}
            {dayEvents.slice(0, 3).map(({ e }) => (
              <span key={e.id} className="truncate rounded-sm border-l-2 bg-muted/60 px-1 text-[11px]" style={{ borderColor: e.color ?? trackColor.get(e.trackId) ?? '#b385ff' }}>
                {e.title}
              </span>
            ))}
            {dayEvents.length > 3 && <span className="text-[10px] text-muted-foreground">+{dayEvents.length - 3} eventos</span>}
          </button>
        )
      })}
    </div>
  )
}

/* ================================ day panel ================================ */

function DayPanel({ date }: { date: WorldDate }): JSX.Element {
  const cal = useCalendar((s) => s.config)
  const setCurrentDate = useCalendar((s) => s.setCurrentDate)
  const events = useChronos((s) => s.doc.events)
  const tracks = useChronos((s) => s.doc.tracks)
  const addEvent = useChronos((s) => s.addEvent)
  const focusEvent = useChronos((s) => s.focusEvent)
  const go = useApp((s) => s.go)
  const abs = toAbsolute(cal, date)
  const season = seasonOf(cal, date)
  const holidays = cal.holidays.filter((h) => h.month === date.month && h.day === date.day)
  const dayEvents = eventsBetween(cal, events, abs, abs)
  const isToday = sameDate(date, cal.currentDate)

  return (
    <aside aria-label="Dia selecionado" className="grid content-start gap-4 overflow-y-auto border-l bg-card/50 p-4">
      <div>
        <p className="text-xs text-muted-foreground">{cal.weekdays[weekdayOf(cal, date)]}</p>
        <h2 className="font-display text-xl font-bold">{formatDate(cal, date)}</h2>
        {season && (
          <p className="mt-1 text-sm" style={{ color: season.color }}>
            {season.name}
          </p>
        )}
      </div>
      <Button variant={isToday ? 'secondary' : 'default'} disabled={isToday} onClick={() => setCurrentDate(date)}>
        <CalendarCheck /> {isToday ? 'Esta é a data atual da campanha' : 'Marcar como data atual da campanha'}
      </Button>

      {cal.moons.length > 0 && (
        <section className="grid gap-1.5">
          <h3 className="text-sm font-semibold">Luas</h3>
          {cal.moons.map((m) => {
            const f = moonFraction(m.cycleDays, m.offsetDays, abs)
            return (
              <p key={m.id} className="flex items-center gap-2 text-sm">
                <MoonIcon fraction={f} color={m.color} size={18} name={m.name} />
                <span className="font-medium">{m.name}</span>
                <span className="text-muted-foreground">{MOON_PHASES[phaseIndex(f)]}</span>
              </p>
            )
          })}
        </section>
      )}

      {holidays.length > 0 && (
        <section className="grid gap-1.5">
          <h3 className="text-sm font-semibold">Feriados</h3>
          {holidays.map((h) => (
            <div key={h.id} className="rounded-md border-l-4 bg-muted/50 px-2 py-1.5 text-sm" style={{ borderColor: h.color }}>
              <p className="font-medium">{h.name}</p>
              {h.description && <p className="text-xs text-muted-foreground">{h.description}</p>}
            </div>
          ))}
        </section>
      )}

      <section className="grid gap-1.5">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold">Eventos do Cronos</h3>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              const id = addEvent({ trackId: tracks[0].id, title: 'Novo evento', start: date, description: '', entityIds: [] })
              focusEvent(id)
              go('chronos')
            }}
          >
            <Plus /> Novo evento
          </Button>
        </div>
        {dayEvents.length === 0 && <p className="text-xs text-muted-foreground">Nenhum evento neste dia.</p>}
        {dayEvents.map(({ e }) => (
          <button
            key={e.id}
            onClick={() => {
              focusEvent(e.id)
              go('chronos')
            }}
            className="rounded-md border px-2 py-1.5 text-left text-sm hover:bg-accent"
          >
            <span className="block font-medium">{e.title}</span>
            {e.end && <span className="block text-xs text-muted-foreground">até {formatDate(cal, e.end)}</span>}
          </button>
        ))}
      </section>
    </aside>
  )
}

/* =============================== configuration =============================== */

function ConfigPanel(): JSX.Element {
  const cal = useCalendar((s) => s.config)
  const setConfig = useCalendar((s) => s.setConfig)
  const up = (patch: Partial<CalendarConfig>): void => setConfig({ ...cal, ...patch })
  const move = <T,>(list: T[], i: number, dir: -1 | 1): T[] => {
    const j = i + dir
    if (j < 0 || j >= list.length) return list
    const copy = [...list]
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
    return copy
  }
  const monthSelect = (value: number, onChange: (m: number) => void, label: string): JSX.Element => (
    <select aria-label={label} value={value} onChange={(e) => onChange(Number(e.target.value))} className="h-8 min-w-0 flex-1 rounded-md border border-input bg-card px-2 text-sm">
      {cal.months.map((m, i) => (
        <option key={m.id} value={i}>
          {m.name}
        </option>
      ))}
    </select>
  )
  const yearLen = cal.months.reduce((s, m) => s + m.days, 0)

  return (
    <div className="mx-auto grid max-w-4xl gap-6 p-6">
      <section className="grid gap-3 rounded-lg border bg-card p-4 sm:grid-cols-3">
        <label className="grid gap-1 sm:col-span-2">
          <span className="text-sm font-medium">Nome do calendário</span>
          <Input value={cal.name} maxLength={80} onChange={(e) => up({ name: e.target.value })} />
        </label>
        <label className="grid gap-1">
          <span className="text-sm font-medium">Sufixo do ano</span>
          <Input value={cal.yearSuffix} maxLength={20} placeholder="Ex.: DR, AC" onChange={(e) => up({ yearSuffix: e.target.value })} />
        </label>
        <label className="grid gap-1">
          <span className="text-sm font-medium">1º dia do ano 1 cai em</span>
          <select value={cal.epochWeekday} onChange={(e) => up({ epochWeekday: Number(e.target.value) })} className="h-9 rounded-md border border-input bg-card px-2 text-sm">
            {cal.weekdays.map((w, i) => (
              <option key={i} value={i}>
                {w}
              </option>
            ))}
          </select>
        </label>
        <p className="self-end text-sm text-muted-foreground sm:col-span-2">
          {cal.months.length} meses · {yearLen} dias por ano · semana de {cal.weekdays.length} dias
        </p>
      </section>

      <section className="grid gap-2 rounded-lg border bg-card p-4">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold">Meses</h3>
          <Button variant="outline" size="sm" onClick={() => up({ months: [...cal.months, { id: newId(), name: `Mês ${cal.months.length + 1}`, days: 30 }] })}>
            <Plus /> Mês
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">As datas guardam a posição do mês. Remover ou reordenar meses desloca as datas já salvas.</p>
        <ul className="grid gap-1.5">
          {cal.months.map((m, i) => (
            <li key={m.id} className="flex items-center gap-1.5">
              <span className="w-6 text-right text-xs text-muted-foreground">{i + 1}</span>
              <Input aria-label={`Nome do mês ${i + 1}`} value={m.name} maxLength={40} className="h-8" onChange={(e) => up({ months: cal.months.map((x) => (x.id === m.id ? { ...x, name: e.target.value } : x)) })} />
              <Input
                aria-label={`Dias do mês ${m.name}`}
                type="number"
                min={1}
                max={1000}
                value={m.days}
                className="h-8 w-24"
                onChange={(e) => e.target.value !== '' && up({ months: cal.months.map((x) => (x.id === m.id ? { ...x, days: Math.max(1, Math.min(1000, Math.round(Number(e.target.value)))) } : x)) })}
              />
              <span className="text-xs text-muted-foreground">dias</span>
              <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={`Subir ${m.name}`} disabled={i === 0} onClick={() => up({ months: move(cal.months, i, -1) })}>
                <ArrowUp />
              </Button>
              <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={`Descer ${m.name}`} disabled={i === cal.months.length - 1} onClick={() => up({ months: move(cal.months, i, 1) })}>
                <ArrowDown />
              </Button>
              <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={`Remover ${m.name}`} disabled={cal.months.length <= 1} onClick={() => up({ months: cal.months.filter((x) => x.id !== m.id) })}>
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
      </section>

      <section className="grid gap-2 rounded-lg border bg-card p-4">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold">Dias da semana</h3>
          <Button variant="outline" size="sm" onClick={() => up({ weekdays: [...cal.weekdays, `Dia ${cal.weekdays.length + 1}`] })}>
            <Plus /> Dia
          </Button>
        </div>
        <ul className="grid gap-1.5 sm:grid-cols-2">
          {cal.weekdays.map((w, i) => (
            <li key={i} className="flex items-center gap-1.5">
              <Input aria-label={`Dia da semana ${i + 1}`} value={w} maxLength={30} className="h-8" onChange={(e) => up({ weekdays: cal.weekdays.map((x, j) => (j === i ? e.target.value : x)) })} />
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                aria-label={`Remover ${w}`}
                disabled={cal.weekdays.length <= 1}
                onClick={() => up({ weekdays: cal.weekdays.filter((_, j) => j !== i), epochWeekday: Math.min(cal.epochWeekday, cal.weekdays.length - 2) })}
              >
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
      </section>

      <section className="grid gap-2 rounded-lg border bg-card p-4">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold">Luas</h3>
          <Button variant="outline" size="sm" onClick={() => up({ moons: [...cal.moons, { id: newId(), name: `Lua ${cal.moons.length + 1}`, cycleDays: 28, offsetDays: 0, color: '#e2e8f0' }] })}>
            <Plus /> Lua
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">Ciclo = dias entre duas luas novas. Deslocamento adianta ou atrasa as fases.</p>
        {cal.moons.length === 0 && <p className="text-xs text-muted-foreground">Nenhuma lua.</p>}
        {cal.moons.map((m) => (
          <div key={m.id} className="flex flex-wrap items-center gap-2 rounded-md border p-2">
            <MoonIcon fraction={0.35} color={m.color} size={20} />
            <Input aria-label="Nome da lua" value={m.name} maxLength={40} className="h-8 w-40" onChange={(e) => up({ moons: cal.moons.map((x) => (x.id === m.id ? { ...x, name: e.target.value } : x)) })} />
            <label className="flex items-center gap-1 text-xs">
              Ciclo
              <Input type="number" min={1} step={0.1} value={m.cycleDays} className="h-8 w-20" onChange={(e) => Number(e.target.value) >= 1 && up({ moons: cal.moons.map((x) => (x.id === m.id ? { ...x, cycleDays: Number(e.target.value) } : x)) })} />
              dias
            </label>
            <label className="flex items-center gap-1 text-xs">
              Deslocamento
              <Input type="number" step={0.5} value={m.offsetDays} className="h-8 w-20" onChange={(e) => e.target.value !== '' && up({ moons: cal.moons.map((x) => (x.id === m.id ? { ...x, offsetDays: Number(e.target.value) } : x)) })} />
            </label>
            <input type="color" aria-label="Cor da lua" value={m.color} onChange={(e) => up({ moons: cal.moons.map((x) => (x.id === m.id ? { ...x, color: e.target.value } : x)) })} className="h-8 w-10 cursor-pointer rounded border bg-transparent p-0.5" />
            <Button variant="ghost" size="icon" className="ml-auto h-8 w-8" aria-label={`Remover ${m.name}`} onClick={() => up({ moons: cal.moons.filter((x) => x.id !== m.id) })}>
              <Trash2 />
            </Button>
          </div>
        ))}
      </section>

      <section className="grid gap-2 rounded-lg border bg-card p-4">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold">Estações</h3>
          <Button variant="outline" size="sm" onClick={() => up({ seasons: [...cal.seasons, { id: newId(), name: 'Nova estação', month: 0, day: 1, color: '#06d6a0' }] })}>
            <Plus /> Estação
          </Button>
        </div>
        {cal.seasons.map((s) => (
          <div key={s.id} className="flex flex-wrap items-center gap-2 rounded-md border p-2">
            <Input aria-label="Nome da estação" value={s.name} maxLength={40} className="h-8 w-40" onChange={(e) => up({ seasons: cal.seasons.map((x) => (x.id === s.id ? { ...x, name: e.target.value } : x)) })} />
            <span className="text-xs text-muted-foreground">começa em</span>
            <Input
              aria-label="Dia de início"
              type="number"
              min={1}
              value={s.day}
              className="h-8 w-16"
              onChange={(e) => e.target.value !== '' && up({ seasons: cal.seasons.map((x) => (x.id === s.id ? { ...x, day: clampDate(cal, { year: 1, month: x.month, day: Number(e.target.value) }).day } : x)) })}
            />
            <div className="w-36">{monthSelect(s.month, (m) => up({ seasons: cal.seasons.map((x) => (x.id === s.id ? { ...x, month: m, day: Math.min(x.day, cal.months[m].days) } : x)) }), 'Mês de início')}</div>
            <Swatches value={s.color} label="Cor da estação" onPick={(c) => up({ seasons: cal.seasons.map((x) => (x.id === s.id ? { ...x, color: c } : x)) })} />
            <Button variant="ghost" size="icon" className="ml-auto h-8 w-8" aria-label={`Remover ${s.name}`} onClick={() => up({ seasons: cal.seasons.filter((x) => x.id !== s.id) })}>
              <Trash2 />
            </Button>
          </div>
        ))}
      </section>

      <section className="grid gap-2 rounded-lg border bg-card p-4">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold">Feriados e datas marcantes</h3>
          <Button variant="outline" size="sm" onClick={() => up({ holidays: [...cal.holidays, { id: newId(), name: 'Novo feriado', month: 0, day: 1, color: '#ffd166', description: '' }] })}>
            <Plus /> Feriado
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">Repetem-se todos os anos.</p>
        {cal.holidays.map((h) => (
          <div key={h.id} className="grid gap-2 rounded-md border p-2">
            <div className="flex flex-wrap items-center gap-2">
              <Input aria-label="Nome do feriado" value={h.name} maxLength={60} className="h-8 w-48" onChange={(e) => up({ holidays: cal.holidays.map((x) => (x.id === h.id ? { ...x, name: e.target.value } : x)) })} />
              <Input
                aria-label="Dia do feriado"
                type="number"
                min={1}
                value={h.day}
                className="h-8 w-16"
                onChange={(e) => e.target.value !== '' && up({ holidays: cal.holidays.map((x) => (x.id === h.id ? { ...x, day: clampDate(cal, { year: 1, month: x.month, day: Number(e.target.value) }).day } : x)) })}
              />
              <div className="w-36">{monthSelect(h.month, (m) => up({ holidays: cal.holidays.map((x) => (x.id === h.id ? { ...x, month: m, day: Math.min(x.day, cal.months[m].days) } : x)) }), 'Mês do feriado')}</div>
              <Swatches value={h.color} label="Cor do feriado" onPick={(c) => up({ holidays: cal.holidays.map((x) => (x.id === h.id ? { ...x, color: c } : x)) })} />
              <Button variant="ghost" size="icon" className="ml-auto h-8 w-8" aria-label={`Remover ${h.name}`} onClick={() => up({ holidays: cal.holidays.filter((x) => x.id !== h.id) })}>
                <Trash2 />
              </Button>
            </div>
            <Textarea aria-label="Descrição do feriado" value={h.description} maxLength={500} rows={2} className="min-h-[52px]" placeholder="O que se celebra (opcional)" onChange={(e) => up({ holidays: cal.holidays.map((x) => (x.id === h.id ? { ...x, description: e.target.value } : x)) })} />
          </div>
        ))}
      </section>
    </div>
  )
}

/* ================================ year view ================================ */

function YearView({ year, onOpenMonth }: { year: number; onOpenMonth: (m: number) => void }): JSX.Element {
  const cal = useCalendar((s) => s.config)
  return (
    <div className="grid gap-4 p-6 [grid-template-columns:repeat(auto-fill,minmax(230px,1fr))]">
      {cal.months.map((m, mi) => {
        const offset = weekdayOf(cal, { year, month: mi, day: 1 })
        const cells: Array<number | null> = [...Array(offset).fill(null), ...Array.from({ length: m.days }, (_, i) => i + 1)]
        return (
          <button key={m.id} onClick={() => onOpenMonth(mi)} className="rounded-lg border bg-card p-3 text-left hover:border-primary/60">
            <p className="mb-2 font-semibold">{m.name}</p>
            <div className="grid gap-0.5 text-center text-[10px]" style={{ gridTemplateColumns: `repeat(${cal.weekdays.length}, minmax(0, 1fr))` }}>
              {cells.map((d, i) => {
                if (d === null) return <span key={`e${i}`} />
                const isToday = sameDate({ year, month: mi, day: d }, cal.currentDate)
                const holiday = cal.holidays.find((h) => h.month === mi && h.day === d)
                return (
                  <span key={d} className={cn('rounded-sm py-0.5', isToday && 'bg-primary font-bold text-primary-foreground')} style={holiday && !isToday ? { backgroundColor: `${holiday.color}40` } : undefined}>
                    {d}
                  </span>
                )
              })}
            </div>
          </button>
        )
      })}
    </div>
  )
}

/* ================================== view ================================== */

export function CalendarView(): JSX.Element {
  const cal = useCalendar((s) => s.config)
  const loaded = useCalendar((s) => s.loaded)
  const advance = useCalendar((s) => s.advance)
  const [mode, setMode] = useState<Mode>('month')
  const [view, setView] = useState<{ year: number; month: number }>(() => ({ year: cal.currentDate.year, month: cal.currentDate.month }))
  const [selected, setSelected] = useState<WorldDate | null>(null)
  const [synced, setSynced] = useState(false)

  // once the calendar arrives from disk, start at the campaign date
  if (loaded && !synced) {
    setSynced(true)
    setView({ year: cal.currentDate.year, month: Math.min(cal.currentDate.month, cal.months.length - 1) })
  }
  const month = Math.min(view.month, cal.months.length - 1)

  const step = (dir: -1 | 1): void => {
    if (mode === 'year') return setView((v) => ({ ...v, year: v.year + dir }))
    setView((v) => {
      const m = Math.min(v.month, cal.months.length - 1) + dir
      if (m < 0) return { year: v.year - 1, month: cal.months.length - 1 }
      if (m >= cal.months.length) return { year: v.year + 1, month: 0 }
      return { year: v.year, month: m }
    })
  }
  const goToday = (): void => {
    setMode((m) => (m === 'config' ? 'month' : m))
    setView({ year: cal.currentDate.year, month: cal.currentDate.month })
    setSelected(cal.currentDate)
  }
  const nextFull = cal.moons.length > 0 ? cal.moons[0] : null
  const todayAbs = toAbsolute(cal, cal.currentDate)

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b px-4 py-2">
        <h1 className="mr-2 text-xl font-bold">{cal.name}</h1>
        <div role="tablist" aria-label="Visualização" className="flex rounded-md border p-0.5">
          {(
            [
              ['month', 'Mês'],
              ['year', 'Ano'],
              ['config', 'Configurar']
            ] as const
          ).map(([m, label]) => (
            <button key={m} role="tab" aria-selected={mode === m} onClick={() => setMode(m)} className={cn('flex items-center gap-1 rounded px-2.5 py-1 text-sm', mode === m && 'bg-accent font-medium')}>
              {m === 'config' && <Settings2 className="size-3.5" />}
              {label}
            </button>
          ))}
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2 rounded-md border bg-card px-2 py-1">
          <span className="text-xs text-muted-foreground">Data da campanha</span>
          <span className="text-sm font-semibold">{formatDate(cal, cal.currentDate)}</span>
          {nextFull && <MoonIcon fraction={moonFraction(nextFull.cycleDays, nextFull.offsetDays, todayAbs)} color={nextFull.color} size={16} name={nextFull.name} />}
          <Button variant="ghost" size="sm" className="h-7 px-2" onClick={() => advance(-1)} title="Voltar um dia">
            −1 dia
          </Button>
          <Button variant="ghost" size="sm" className="h-7 px-2" onClick={() => advance(1)} title="Avançar um dia">
            +1 dia
          </Button>
          <Button variant="ghost" size="sm" className="h-7 px-2" onClick={() => advance(cal.weekdays.length)} title="Avançar uma semana">
            +1 semana
          </Button>
        </div>
      </div>

      {mode === 'config' ? (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <ConfigPanel />
        </div>
      ) : (
        <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_300px]">
          <div className="min-h-0 overflow-y-auto">
            <div className="flex items-center gap-2 px-6 pt-4">
              <Button variant="outline" size="icon" aria-label={mode === 'year' ? 'Ano anterior' : 'Mês anterior'} onClick={() => step(-1)}>
                <ChevronLeft />
              </Button>
              <h2 className="sr-only">{mode === 'year' ? formatYear(cal, view.year) : `${cal.months[month].name} · ${formatYear(cal, view.year)}`}</h2>
              {/* month and year can be picked directly (jumping to year 2097 should not take 70 clicks) */}
              <div className="flex min-w-[14rem] items-center justify-center gap-2 font-display text-2xl font-bold">
                {mode === 'month' && (
                  <select
                    aria-label="Mês exibido"
                    value={month}
                    onChange={(e) => setView((v) => ({ ...v, month: Number(e.target.value) }))}
                    className="h-10 max-w-[14rem] cursor-pointer rounded-none border-0 border-b-2 border-dashed border-muted-foreground/40 bg-transparent px-0 hover:border-primary focus:border-primary focus:outline-none"
                  >
                    {cal.months.map((m, i) => (
                      <option key={i} value={i} className="bg-popover text-base font-normal">
                        {m.name}
                      </option>
                    ))}
                  </select>
                )}
                <label className="flex items-center gap-1.5" title="Digite o ano e ele é exibido na hora (setas ↑/↓ mudam de um em um)">
                  {!cal.yearSuffix && <span>Ano</span>}
                  <NumField
                    aria-label="Ano exibido"
                    value={view.year}
                    step={1}
                    onChange={(y) => setView((v) => ({ ...v, year: Math.trunc(y) }))}
                    onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                    onFocus={(e) => e.currentTarget.select()}
                    style={{ width: `${Math.max(2, String(view.year).length) + 1}ch` }}
                    className="h-10 rounded-none border-0 border-b-2 border-dashed border-muted-foreground/40 bg-transparent px-0 text-center font-display text-2xl font-bold shadow-none hover:border-primary focus:border-primary focus-visible:ring-0"
                  />
                  {cal.yearSuffix && <span>{cal.yearSuffix}</span>}
                </label>
              </div>
              <Button variant="outline" size="icon" aria-label={mode === 'year' ? 'Próximo ano' : 'Próximo mês'} onClick={() => step(1)}>
                <ChevronRight />
              </Button>
              <Button variant="outline" size="sm" className="ml-2" onClick={goToday}>
                Ir para a data atual
              </Button>
            </div>
            {mode === 'month' ? (
              <div className="p-6 pt-4">
                <MonthGrid year={view.year} month={month} selected={selected} onSelect={setSelected} />
                {cal.seasons.length > 0 && (
                  <p className="mt-3 text-sm text-muted-foreground">
                    Estação no dia 1: <span style={{ color: seasonOf(cal, { year: view.year, month, day: 1 })?.color }}>{seasonOf(cal, { year: view.year, month, day: 1 })?.name}</span>
                  </p>
                )}
              </div>
            ) : (
              <YearView
                year={view.year}
                onOpenMonth={(m) => {
                  setView((v) => ({ ...v, month: m }))
                  setMode('month')
                }}
              />
            )}
          </div>
          {selected ? (
            <DayPanel date={clampDate(cal, selected)} />
          ) : (
            <aside className="flex flex-col items-start gap-3 border-l bg-card/50 p-4 text-sm text-muted-foreground">
              <p>Clique em um dia para ver as luas, os feriados e os eventos do Cronos, ou para marcá-lo como a data atual da campanha.</p>
              <Button variant="outline" size="sm" onClick={() => setSelected(addDays(cal, cal.currentDate, 0))}>
                Ver a data atual
              </Button>
            </aside>
          )}
        </div>
      )}
    </div>
  )
}
