import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CalendarClock, Crosshair, Filter, Flag, Link2, Maximize2, Plus, Rows3, Trash2, X, ZoomIn, ZoomOut } from 'lucide-react'
import type { CalendarConfig, ChronosEra, ChronosEvent, WorldDate } from '@shared/types'
import { Button } from '@renderer/components/ui/button'
import { Input } from '@renderer/components/ui/input'
import { EntityPicker } from '@renderer/components/EntityPicker'
import { ReferenceDrawer } from '@renderer/components/ReferenceDrawer'
import { SyncedEditor } from '@renderer/components/SyncedEditor'
import { DateInput } from '@renderer/components/atlas/DateInput'
import { addDays, formatDate, formatYear, fromAbsolute, toAbsolute, yearLength } from '@renderer/lib/calendar-math'
import { NOTE_COLORS } from '@renderer/lib/flow-model'
import { EntityChip, extractMentionIds } from '@renderer/lib/mini-markdown'
import { cn } from '@renderer/lib/utils'
import { useApp } from '@renderer/store/app-store'
import { useCalendar } from '@renderer/store/calendar-store'
import { useChronos } from '@renderer/store/chronos-store'
import { useWorld } from '@renderer/store/world-store'

const GUTTER = 176
const LANE = 28
const ROW_PAD = 10
const MIN_PX_PER_DAY = 0.00002
const MAX_PX_PER_DAY = 80

interface View {
  start: number
  pxPerDay: number
}

const measureCanvas = document.createElement('canvas').getContext('2d')
function textWidth(text: string): number {
  if (!measureCanvas) return text.length * 7
  measureCanvas.font = '600 12px "Segoe UI", system-ui, sans-serif'
  return measureCanvas.measureText(text).width
}

function span(cal: CalendarConfig, e: { start: WorldDate; end?: WorldDate }): [number, number] {
  const a = toAbsolute(cal, e.start)
  const b = e.end ? toAbsolute(cal, e.end) : a
  return a <= b ? [a, b] : [b, a]
}

/* --------------------------------- axis ticks -------------------------------- */

interface Tick {
  x: number
  label: string
  major: boolean
}

const NICE_YEARS = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000, 10_000, 20_000, 50_000, 100_000, 250_000, 500_000, 1_000_000]

function ticksFor(cal: CalendarConfig, view: View, width: number): Tick[] {
  const { start, pxPerDay } = view
  const end = start + width / pxPerDay
  const yl = yearLength(cal)
  const avgMonth = yl / cal.months.length
  const x = (abs: number): number => (abs - start) * pxPerDay
  const ticks: Tick[] = []

  if (pxPerDay >= 22) {
    for (let d = Math.floor(start); d <= end; d++) {
      const date = fromAbsolute(cal, d)
      ticks.push({ x: x(d), label: date.day === 1 ? `1 ${cal.months[date.month].name} ${date.year}` : String(date.day), major: date.day === 1 })
    }
    return ticks
  }
  if (pxPerDay * avgMonth >= 46) {
    let date = fromAbsolute(cal, Math.floor(start))
    date = { year: date.year, month: date.month, day: 1 }
    for (let guard = 0; guard < 400; guard++) {
      const abs = toAbsolute(cal, date)
      if (abs > end) break
      ticks.push({ x: x(abs), label: date.month === 0 ? `${cal.months[0].name} · ${formatYear(cal, date.year)}` : cal.months[date.month].name, major: date.month === 0 })
      date = date.month + 1 >= cal.months.length ? { year: date.year + 1, month: 0, day: 1 } : { year: date.year, month: date.month + 1, day: 1 }
    }
    return ticks
  }
  const pxPerYear = pxPerDay * yl
  const step = NICE_YEARS.find((s) => s * pxPerYear >= 70) ?? NICE_YEARS[NICE_YEARS.length - 1]
  const firstYear = Math.ceil(fromAbsolute(cal, Math.floor(start)).year / step) * step
  for (let y = firstYear, guard = 0; guard < 400; y += step, guard++) {
    const abs = toAbsolute(cal, { year: y, month: 0, day: 1 })
    if (abs > end) break
    ticks.push({ x: x(abs), label: formatYear(cal, y), major: y % (step * 5) === 0 })
  }
  return ticks
}

/** Indices of the ticks whose labels fit without overlapping; major ticks are placed first. */
function visibleLabels(ticks: Tick[]): Set<number> {
  const placed: Array<[number, number]> = []
  const shown = new Set<number>()
  const fits = (a: number, b: number): boolean => placed.every(([l, r]) => b + 6 <= l || a >= r + 6)
  const order = ticks.map((_, i) => i).sort((i, j) => Number(ticks[j].major) - Number(ticks[i].major))
  for (const i of order) {
    const a = ticks[i].x + 4
    const b = a + ticks[i].label.length * 6.4 + 2
    if (fits(a, b)) {
      placed.push([a, b])
      shown.add(i)
    }
  }
  return shown
}

/* ---------------------------------- inspector -------------------------------- */

function Section({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }): JSX.Element {
  return (
    <section className="grid gap-2 border-b p-4 last:border-b-0">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  )
}

function ColorPick({ value, onPick, allowNone }: { value?: string; onPick: (c: string | undefined) => void; allowNone?: string }): JSX.Element {
  return (
    <div role="radiogroup" aria-label="Cor" className="flex flex-wrap items-center gap-1.5">
      {allowNone && (
        <button role="radio" aria-checked={!value} onClick={() => onPick(undefined)} className={cn('rounded-full border px-2 py-0.5 text-xs', !value && 'border-foreground')}>
          {allowNone}
        </button>
      )}
      {NOTE_COLORS.map((c) => (
        <button key={c} role="radio" aria-checked={value === c} aria-label={c} onClick={() => onPick(c)} className={cn('size-6 rounded-full border-2 border-transparent', value === c && 'border-foreground')} style={{ backgroundColor: c }} />
      ))}
    </div>
  )
}

function EventInspector({ event, onOpenEntity }: { event: ChronosEvent; onOpenEntity: (id: string) => void }): JSX.Element {
  const cal = useCalendar((s) => s.config)
  const tracks = useChronos((s) => s.doc.tracks)
  const patchEvent = useChronos((s) => s.patchEvent)
  const deleteEvent = useChronos((s) => s.deleteEvent)
  const worldId = useWorld((s) => s.worldId)!
  const askConfirm = useApp((s) => s.askConfirm)
  const [a, b] = span(cal, event)
  const mentioned = new Set(extractMentionIds(event.description))

  return (
    <>
      <div className="flex items-center justify-between border-b px-4 py-3">
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">Evento</p>
          <h2 className="truncate font-display text-lg font-bold">{event.title}</h2>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => askConfirm({ title: `Excluir "${event.title}"?`, description: 'O evento sai da linha do tempo e do calendário.', confirmLabel: 'Excluir evento', destructive: true, onConfirm: () => deleteEvent(event.id) })}
        >
          <Trash2 /> Excluir
        </Button>
      </div>
      <Section title="Título e trilha">
        <Input aria-label="Título do evento" value={event.title} maxLength={160} onChange={(e) => patchEvent(event.id, { title: e.target.value })} />
        <select aria-label="Trilha" value={event.trackId} onChange={(e) => patchEvent(event.id, { trackId: e.target.value })} className="h-9 rounded-md border border-input bg-card px-2 text-sm">
          {tracks.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </Section>
      <Section title="Quando">
        <DateInput calendar={cal} label="Início" value={event.start} onChange={(start) => patchEvent(event.id, { start })} />
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="size-4 accent-[hsl(var(--primary))]"
            checked={Boolean(event.end)}
            onChange={(e) => patchEvent(event.id, { end: e.target.checked ? addDays(cal, event.start, 6) : undefined })}
          />
          Dura mais de um dia
        </label>
        {event.end && <DateInput calendar={cal} label="Término" value={event.end} onChange={(end) => patchEvent(event.id, { end })} />}
        <p className="text-xs text-muted-foreground">{event.end ? `${b - a + 1} dias · ${formatDate(cal, fromAbsolute(cal, a))} até ${formatDate(cal, fromAbsolute(cal, b))}` : formatDate(cal, event.start)}</p>
      </Section>
      <Section title="Cor">
        <ColorPick value={event.color} allowNone="Da trilha" onPick={(c) => patchEvent(event.id, { color: c })} />
      </Section>
      <Section
        title="Entidades envolvidas"
        action={
          <EntityPicker excludeIds={event.entityIds} onPick={(id) => patchEvent(event.id, { entityIds: [...event.entityIds, id] })}>
            <Button variant="outline" size="sm">
              <Link2 /> Vincular
            </Button>
          </EntityPicker>
        }
      >
        {event.entityIds.length === 0 && mentioned.size === 0 ? (
          <p className="text-xs text-muted-foreground">Vincule personagens, locais e facções. O evento aparece em "Mencionado em" na página de cada um.</p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {[...new Set([...event.entityIds, ...mentioned])].map((id) => (
              <EntityChip key={id} id={id} onOpen={onOpenEntity} onRemove={event.entityIds.includes(id) ? () => patchEvent(event.id, { entityIds: event.entityIds.filter((x) => x !== id) }) : undefined} />
            ))}
          </div>
        )}
      </Section>
      <Section title="Descrição">
        <SyncedEditor
          key={event.id}
          worldId={worldId}
          value={event.description}
          onChange={(description) => patchEvent(event.id, { description })}
          onOpenEntity={onOpenEntity}
          placeholder="O que aconteceu? Use @ para citar entidades."
          className="h-52"
        />
      </Section>
    </>
  )
}

function EraInspector({ era }: { era: ChronosEra }): JSX.Element {
  const cal = useCalendar((s) => s.config)
  const patchEra = useChronos((s) => s.patchEra)
  const deleteEra = useChronos((s) => s.deleteEra)
  const askConfirm = useApp((s) => s.askConfirm)
  return (
    <>
      <div className="flex items-center justify-between border-b px-4 py-3">
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">Era</p>
          <h2 className="truncate font-display text-lg font-bold">{era.name}</h2>
        </div>
        <Button variant="outline" size="sm" onClick={() => askConfirm({ title: `Excluir a era "${era.name}"?`, description: 'Os eventos dentro dela continuam na linha do tempo.', confirmLabel: 'Excluir era', destructive: true, onConfirm: () => deleteEra(era.id) })}>
          <Trash2 /> Excluir
        </Button>
      </div>
      <Section title="Nome">
        <Input aria-label="Nome da era" value={era.name} maxLength={80} onChange={(e) => patchEra(era.id, { name: e.target.value })} />
      </Section>
      <Section title="Período">
        <DateInput calendar={cal} label="Início da era" value={era.start} onChange={(start) => patchEra(era.id, { start })} />
        <DateInput calendar={cal} label="Fim da era" value={era.end} onChange={(end) => patchEra(era.id, { end })} />
      </Section>
      <Section title="Cor">
        <ColorPick value={era.color} onPick={(c) => c && patchEra(era.id, { color: c })} />
      </Section>
    </>
  )
}

function TracksPanel(): JSX.Element {
  const doc = useChronos((s) => s.doc)
  const cal = useCalendar((s) => s.config)
  const { addTrack, patchTrack, deleteTrack, select } = useChronos.getState()
  const askConfirm = useApp((s) => s.askConfirm)
  return (
    <>
      <Section
        title="Trilhas"
        action={
          <Button variant="outline" size="sm" onClick={() => addTrack(`Trilha ${doc.tracks.length + 1}`, NOTE_COLORS[doc.tracks.length % NOTE_COLORS.length])}>
            <Plus /> Trilha
          </Button>
        }
      >
        <p className="text-xs text-muted-foreground">Histórias paralelas: reinos, personagens, a campanha… Cada trilha é uma linha.</p>
        {doc.tracks.map((t) => (
          <div key={t.id} className="flex items-center gap-1.5">
            <input type="color" aria-label={`Cor de ${t.name}`} value={t.color} onChange={(e) => patchTrack(t.id, { color: e.target.value })} className="h-8 w-9 shrink-0 cursor-pointer rounded border bg-transparent p-0.5" />
            <Input aria-label="Nome da trilha" value={t.name} maxLength={60} className="h-8" onChange={(e) => patchTrack(t.id, { name: e.target.value })} />
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 shrink-0"
              aria-label={`Remover ${t.name}`}
              disabled={doc.tracks.length <= 1}
              onClick={() =>
                askConfirm({
                  title: `Remover a trilha "${t.name}"?`,
                  description: `Os ${doc.events.filter((e) => e.trackId === t.id).length} eventos dela passam para "${doc.tracks.find((x) => x.id !== t.id)?.name}".`,
                  confirmLabel: 'Remover trilha',
                  destructive: true,
                  onConfirm: () => deleteTrack(t.id)
                })
              }
            >
              <Trash2 />
            </Button>
          </div>
        ))}
      </Section>
      <Section title="Eras">
        {doc.eras.length === 0 && <p className="text-xs text-muted-foreground">Nenhuma era. Use "Nova era" para marcar grandes períodos.</p>}
        {doc.eras.map((e) => (
          <button key={e.id} onClick={() => select({ eraId: e.id })} className="flex items-center gap-2 rounded-md border px-2 py-1.5 text-left text-sm hover:bg-accent">
            <span className="size-3 shrink-0 rounded-sm" style={{ backgroundColor: e.color }} />
            <span className="min-w-0 flex-1 truncate">{e.name}</span>
            <span className="shrink-0 text-xs text-muted-foreground">
              {e.start.year}–{e.end.year}
            </span>
          </button>
        ))}
      </Section>
      <Section title="Como usar">
        <ul className="grid gap-1 text-xs text-muted-foreground">
          <li>Duplo clique numa trilha cria um evento naquela data.</li>
          <li>Arraste um evento para mudar a data.</li>
          <li>Arraste o fundo para navegar; Ctrl + roda do mouse (ou a roda sobre a régua) aproxima e afasta.</li>
          <li>A linha "Hoje" é a data atual da campanha, definida no Calendário ({formatDate(cal, cal.currentDate)}).</li>
        </ul>
      </Section>
    </>
  )
}

/* ------------------------------------ view ------------------------------------ */

export function ChronosView(): JSX.Element {
  const cal = useCalendar((s) => s.config)
  const doc = useChronos((s) => s.doc)
  const loaded = useChronos((s) => s.loaded)
  const selectedEventId = useChronos((s) => s.selectedEventId)
  const selectedEraId = useChronos((s) => s.selectedEraId)
  const focusEventId = useChronos((s) => s.focusEventId)
  const entities = useWorld((s) => s.entities)
  const store = useChronos.getState

  const areaRef = useRef<HTMLDivElement>(null)
  const rowsRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(800)
  const [view, setView] = useState<View | null>(null)
  const [drawer, setDrawer] = useState<string | null>(null)
  const [entityFilter, setEntityFilter] = useState<string | null>(null)
  const [drag, setDrag] = useState<{ id: string; dx: number } | null>(null)

  useEffect(() => {
    const el = areaRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setWidth(Math.max(200, el.clientWidth - GUTTER)))
    ro.observe(el)
    setWidth(Math.max(200, el.clientWidth - GUTTER))
    return () => ro.disconnect()
  }, [])

  const fit = useCallback((): void => {
    const points: number[] = [toAbsolute(cal, cal.currentDate)]
    for (const e of doc.events) points.push(...span(cal, e))
    for (const e of doc.eras) points.push(...span(cal, e))
    let lo = Math.min(...points)
    let hi = Math.max(...points) + 1
    if (hi - lo < yearLength(cal)) {
      const mid = (lo + hi) / 2
      lo = mid - yearLength(cal) / 2
      hi = mid + yearLength(cal) / 2
    }
    const pad = (hi - lo) * 0.08
    const pxPerDay = Math.min(MAX_PX_PER_DAY, Math.max(MIN_PX_PER_DAY, width / (hi - lo + pad * 2)))
    setView({ start: lo - pad, pxPerDay })
  }, [cal, doc.events, doc.eras, width])

  // first view: everything in sight
  useEffect(() => {
    if (loaded && view === null && width > 200) fit()
  }, [loaded, view, width, fit])

  // backlinks / calendar asked to show an event
  useEffect(() => {
    if (!focusEventId || !view) return
    const ev = doc.events.find((e) => e.id === focusEventId)
    store().clearFocus()
    if (!ev) return
    const [a, b] = span(cal, ev)
    const pxPerDay = Math.max(view.pxPerDay, Math.min(4, width / Math.max(30, (b - a + 1) * 3)))
    setView({ pxPerDay, start: (a + b + 1) / 2 - width / 2 / pxPerDay })
    rowsRef.current?.querySelector(`[data-event-id="${focusEventId}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [focusEventId, view, doc.events, cal, width, store])

  const zoomAt = useCallback((factor: number, px: number): void => {
    setView((v) => {
      if (!v) return v
      const pxPerDay = Math.min(MAX_PX_PER_DAY, Math.max(MIN_PX_PER_DAY, v.pxPerDay * factor))
      const anchor = v.start + px / v.pxPerDay
      return { pxPerDay, start: anchor - px / pxPerDay }
    })
  }, [])

  // wheel: zoom with Ctrl or over the ruler; otherwise scroll the tracks (or zoom when they do not overflow)
  useEffect(() => {
    const el = areaRef.current
    if (!el) return
    function onWheel(e: WheelEvent): void {
      const rect = el!.getBoundingClientRect()
      const px = e.clientX - rect.left - GUTTER
      if (px < 0) return
      const overRuler = (e.target as HTMLElement).closest('[data-ruler]')
      const rows = rowsRef.current
      const rowsScroll = rows ? rows.scrollHeight > rows.clientHeight + 1 : false
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY) || e.shiftKey) {
        e.preventDefault()
        const d = e.shiftKey ? e.deltaY : e.deltaX
        setView((v) => (v ? { ...v, start: v.start + d / v.pxPerDay } : v))
        return
      }
      if (e.ctrlKey || overRuler || !rowsScroll) {
        e.preventDefault()
        zoomAt(Math.exp(-e.deltaY * 0.0015), px)
      }
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [zoomAt])

  const filterIds = useMemo(() => {
    if (!entityFilter) return null
    return new Set(doc.events.filter((e) => e.entityIds.includes(entityFilter) || extractMentionIds(e.description).includes(entityFilter)).map((e) => e.id))
  }, [entityFilter, doc.events])

  /* layout of the visible events, per track, with lanes so labels never overlap */
  const rows = useMemo(() => {
    if (!view) return []
    const end = view.start + width / view.pxPerDay
    return doc.tracks.map((track) => {
      const laneEnds: number[] = []
      const items = doc.events
        .filter((e) => e.trackId === track.id && (!filterIds || filterIds.has(e.id)))
        .map((e) => {
          const [a, b] = span(cal, e)
          return { e, a, b }
        })
        .filter(({ a, b }) => b + 1 >= view.start - 1 && a <= end + 1)
        .sort((x, y) => x.a - y.a)
        .slice(0, 2000)
        .map(({ e, a, b }) => {
          const x = (a - view.start) * view.pxPerDay
          const w = e.end ? Math.max(4, (b + 1 - a) * view.pxPerDay) : 0
          const extent = Math.max(w, (e.end ? 0 : 16) + textWidth(e.title) + 12)
          let lane = laneEnds.findIndex((le) => le + 6 < x)
          if (lane === -1) {
            lane = laneEnds.length
            laneEnds.push(x + extent)
          } else laneEnds[lane] = x + extent
          return { e, x, w, lane }
        })
      return { track, items, height: Math.max(1, laneEnds.length) * LANE + ROW_PAD * 2 }
    })
  }, [view, width, doc.tracks, doc.events, cal, filterIds])

  if (!view) {
    return (
      <div ref={areaRef} className="flex h-full items-center justify-center text-muted-foreground">
        Carregando linha do tempo…
      </div>
    )
  }

  const ticks = ticksFor(cal, view, width)
  const labelled = visibleLabels(ticks)
  const todayX = (toAbsolute(cal, cal.currentDate) + 0.5 - view.start) * view.pxPerDay
  const dateAt = (px: number): WorldDate => fromAbsolute(cal, Math.floor(view.start + px / view.pxPerDay))
  const trackColor = new Map(doc.tracks.map((t) => [t.id, t.color]))
  const selectedEvent = doc.events.find((e) => e.id === selectedEventId) ?? null
  const selectedEra = doc.eras.find((e) => e.id === selectedEraId) ?? null
  const centerDate = dateAt(width / 2)

  function panStart(e: React.PointerEvent): void {
    if (e.button !== 0 && e.button !== 1) return
    const startX = e.clientX
    const startView = view!.start
    const ppd = view!.pxPerDay
    const target = e.currentTarget as HTMLElement
    target.setPointerCapture(e.pointerId)
    let moved = false
    const move = (ev: PointerEvent): void => {
      if (Math.abs(ev.clientX - startX) > 3) moved = true
      setView((v) => (v ? { ...v, start: startView - (ev.clientX - startX) / ppd } : v))
    }
    const up = (): void => {
      target.removeEventListener('pointermove', move)
      target.removeEventListener('pointerup', up)
      if (!moved) store().select({})
    }
    target.addEventListener('pointermove', move)
    target.addEventListener('pointerup', up)
  }

  function eventPointerDown(e: React.PointerEvent, ev: ChronosEvent): void {
    e.stopPropagation()
    if (e.button !== 0) return
    const startX = e.clientX
    const ppd = view!.pxPerDay
    const target = e.currentTarget as HTMLElement
    target.setPointerCapture(e.pointerId)
    const move = (pe: PointerEvent): void => setDrag({ id: ev.id, dx: pe.clientX - startX })
    const up = (pe: PointerEvent): void => {
      target.removeEventListener('pointermove', move)
      target.removeEventListener('pointerup', up)
      setDrag(null)
      const days = Math.round((pe.clientX - startX) / ppd)
      if (Math.abs(pe.clientX - startX) < 4 || days === 0) {
        store().select({ eventId: ev.id })
        return
      }
      store().patchEvent(ev.id, { start: addDays(cal, ev.start, days), ...(ev.end ? { end: addDays(cal, ev.end, days) } : {}) })
      store().select({ eventId: ev.id })
    }
    target.addEventListener('pointermove', move)
    target.addEventListener('pointerup', up)
  }

  const newEventAt = (trackId: string, date: WorldDate): void => {
    store().addEvent({ trackId, title: 'Novo evento', start: date, description: '', entityIds: [] })
  }

  return (
    <div className="flex h-full flex-col">
      <div role="toolbar" aria-label="Ferramentas do Cronos" className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
        <h1 className="mr-2 text-xl font-bold">Cronos</h1>
        <Button size="sm" onClick={() => newEventAt(doc.tracks[0].id, centerDate)}>
          <Plus /> Novo evento
        </Button>
        <Button variant="outline" size="sm" onClick={() => store().addEra({ name: 'Nova era', start: centerDate, end: addDays(cal, centerDate, yearLength(cal) * 10), color: NOTE_COLORS[doc.eras.length % NOTE_COLORS.length] })}>
          <Flag /> Nova era
        </Button>
        <Button variant="outline" size="sm" onClick={() => store().addTrack(`Trilha ${doc.tracks.length + 1}`, NOTE_COLORS[doc.tracks.length % NOTE_COLORS.length])}>
          <Rows3 /> Nova trilha
        </Button>
        <span className="h-5 w-px bg-border" aria-hidden="true" />
        <Button variant="ghost" size="icon" aria-label="Aproximar" title="Aproximar" onClick={() => zoomAt(1.6, width / 2)}>
          <ZoomIn />
        </Button>
        <Button variant="ghost" size="icon" aria-label="Afastar" title="Afastar" onClick={() => zoomAt(1 / 1.6, width / 2)}>
          <ZoomOut />
        </Button>
        <Button variant="ghost" size="icon" aria-label="Mostrar tudo" title="Mostrar tudo" onClick={fit}>
          <Maximize2 />
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => setView((v) => (v ? { ...v, start: toAbsolute(cal, cal.currentDate) - width / 2 / v.pxPerDay } : v))}
          title={`Data atual da campanha: ${formatDate(cal, cal.currentDate)}`}
        >
          <Crosshair /> Hoje
        </Button>
        <div className="ml-auto flex items-center gap-2">
          {entityFilter ? (
            <span className="flex items-center gap-1 rounded-full border bg-secondary py-0.5 pl-2.5 pr-1 text-xs">
              <Filter className="size-3" /> {entities.find((e) => e.id === entityFilter)?.name ?? 'Entidade'}
              <button aria-label="Limpar filtro" onClick={() => setEntityFilter(null)} className="rounded-full p-0.5 hover:bg-accent">
                <X className="size-3" />
              </button>
            </span>
          ) : (
            <EntityPicker onPick={setEntityFilter} placeholder="Mostrar só eventos de…">
              <Button variant="outline" size="sm">
                <Filter /> Filtrar por entidade
              </Button>
            </EntityPicker>
          )}
        </div>
      </div>

      <div className="flex min-h-0 flex-1">
        <div ref={areaRef} className="relative flex min-w-0 flex-1 select-none flex-col overflow-hidden">
          {/* ruler */}
          <div data-ruler className="flex h-11 shrink-0 border-b bg-card/60">
            <div className="flex shrink-0 items-end border-r px-3 pb-1.5 text-xs text-muted-foreground" style={{ width: GUTTER }}>
              {formatDate(cal, centerDate, false)}, {formatYear(cal, centerDate.year)}
            </div>
            <div className="relative flex-1 cursor-grab overflow-hidden active:cursor-grabbing" onPointerDown={panStart}>
              {ticks.map((t, i) => (
                <div key={i} className="absolute bottom-0 top-0" style={{ left: t.x }}>
                  <div className={cn('absolute bottom-0 w-px', t.major ? 'h-4 bg-foreground/60' : 'h-2.5 bg-border')} />
                  {labelled.has(i) && (
                    <span className={cn('absolute bottom-1 left-1.5 whitespace-nowrap text-[11px]', t.major ? 'font-semibold text-foreground' : 'text-muted-foreground')}>{t.label}</span>
                  )}
                </div>
              ))}
              {todayX > -40 && todayX < width + 40 && (
                <span className="absolute top-0.5 -translate-x-1/2 rounded bg-primary px-1.5 text-[10px] font-bold text-primary-foreground" style={{ left: todayX }}>
                  HOJE
                </span>
              )}
            </div>
          </div>

          {/* eras */}
          <div data-ruler className="flex h-8 shrink-0 border-b">
            <div className="flex shrink-0 items-center border-r px-3 text-xs font-medium text-muted-foreground" style={{ width: GUTTER }}>
              Eras
            </div>
            <div className="relative flex-1 overflow-hidden" onPointerDown={panStart}>
              {doc.eras.map((era) => {
                const [a, b] = span(cal, era)
                const x = (a - view.start) * view.pxPerDay
                const w = Math.max(3, (b + 1 - a) * view.pxPerDay)
                if (x > width || x + w < 0) return null
                return (
                  <button
                    key={era.id}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => store().select({ eraId: era.id })}
                    aria-pressed={era.id === selectedEraId}
                    className={cn('absolute top-1 flex h-6 items-center overflow-hidden rounded px-2 text-xs font-semibold', era.id === selectedEraId && 'ring-2 ring-ring')}
                    style={{ left: Math.max(x, -2), width: x < 0 ? w + x + 2 : w, backgroundColor: `${era.color}40`, color: era.color, borderLeft: x >= 0 ? `3px solid ${era.color}` : undefined }}
                  >
                    <span className="truncate">{era.name}</span>
                  </button>
                )
              })}
            </div>
          </div>

          {/* tracks */}
          <div ref={rowsRef} className="relative min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
            <div className="relative">
              {/* era backgrounds and grid lines behind the rows */}
              <div className="pointer-events-none absolute inset-y-0 right-0" style={{ left: GUTTER }}>
                {doc.eras.map((era) => {
                  const [a, b] = span(cal, era)
                  const x = (a - view.start) * view.pxPerDay
                  const w = (b + 1 - a) * view.pxPerDay
                  if (x > width || x + w < 0) return null
                  return <div key={era.id} className="absolute inset-y-0" style={{ left: x, width: w, backgroundColor: `${era.color}12` }} />
                })}
                {ticks
                  .filter((t) => t.major)
                  .map((t, i) => (
                    <div key={i} className="absolute inset-y-0 w-px bg-border/60" style={{ left: t.x }} />
                  ))}
                {todayX > -2 && todayX < width + 2 && <div className="absolute inset-y-0 w-0.5 bg-primary/80" style={{ left: todayX }} />}
              </div>

              {rows.map(({ track, items, height }) => (
                <div key={track.id} className="relative flex border-b" style={{ height }}>
                  <div className="sticky left-0 z-10 flex shrink-0 items-start gap-2 border-r bg-background/95 px-3 py-2.5" style={{ width: GUTTER }}>
                    <span className="mt-1 size-2.5 shrink-0 rounded-full" style={{ backgroundColor: track.color }} />
                    <span className="text-sm font-medium leading-tight">{track.name}</span>
                  </div>
                  <div
                    className="relative flex-1 cursor-grab overflow-hidden active:cursor-grabbing"
                    onPointerDown={panStart}
                    onDoubleClick={(e) => {
                      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
                      newEventAt(track.id, dateAt(e.clientX - rect.left))
                    }}
                  >
                    {items.map(({ e, x, w, lane }) => {
                      const color = e.color ?? trackColor.get(e.trackId) ?? '#b385ff'
                      const dx = drag?.id === e.id ? drag.dx : 0
                      const selected = e.id === selectedEventId
                      return (
                        <div
                          key={e.id}
                          data-event-id={e.id}
                          role="button"
                          tabIndex={0}
                          aria-pressed={selected}
                          aria-label={`${e.title}, ${formatDate(cal, e.start)}`}
                          title={`${e.title} · ${formatDate(cal, e.start)}${e.end ? ` → ${formatDate(cal, e.end)}` : ''}`}
                          onPointerDown={(pe) => eventPointerDown(pe, e)}
                          onDoubleClick={(de) => de.stopPropagation()}
                          onKeyDown={(ke) => ke.key === 'Enter' && store().select({ eventId: e.id })}
                          className="absolute flex h-[22px] cursor-pointer items-center"
                          style={{ left: x + dx, top: ROW_PAD + lane * LANE }}
                        >
                          {e.end ? (
                            <>
                              <span className={cn('h-full rounded', selected && 'ring-2 ring-ring ring-offset-1 ring-offset-background')} style={{ width: w, backgroundColor: `${color}55`, borderLeft: `3px solid ${color}` }} />
                              <span className={cn('whitespace-nowrap text-xs font-semibold', w > textWidth(e.title) + 14 ? 'absolute left-2' : 'ml-1.5')}>{e.title}</span>
                            </>
                          ) : (
                            <>
                              <span className={cn('ml-[-6px] size-3 rotate-45 rounded-[2px]', selected && 'ring-2 ring-ring ring-offset-1 ring-offset-background')} style={{ backgroundColor: color }} />
                              <span className={cn('ml-1.5 whitespace-nowrap rounded px-1 text-xs font-semibold', selected && 'bg-accent')}>{e.title}</span>
                            </>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </div>
              ))}
            </div>
            {doc.events.length === 0 && (
              <div className="pointer-events-none flex flex-col items-center gap-2 p-10 text-center text-muted-foreground">
                <CalendarClock className="size-9" />
                <p className="max-w-md">Nenhum evento ainda. Use "Novo evento" ou dê um duplo clique numa trilha na data desejada.</p>
              </div>
            )}
          </div>
        </div>

        <aside aria-label="Inspetor do Cronos" className="w-[340px] shrink-0 overflow-y-auto border-l bg-card/60">
          {drawer ? (
            <ReferenceDrawer entityId={drawer} onNavigate={setDrawer} onClose={() => setDrawer(null)} className="h-full w-full border-l-0" />
          ) : selectedEvent ? (
            <EventInspector key={selectedEvent.id} event={selectedEvent} onOpenEntity={setDrawer} />
          ) : selectedEra ? (
            <EraInspector key={selectedEra.id} era={selectedEra} />
          ) : (
            <TracksPanel />
          )}
        </aside>
      </div>
    </div>
  )
}
