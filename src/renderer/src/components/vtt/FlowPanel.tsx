import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ReactFlowProvider, useReactFlow } from '@xyflow/react'
import { ChevronDown, ChevronUp, Crosshair, ExternalLink, Loader2, Play, Plus, Workflow, X } from 'lucide-react'
import { Button } from '@renderer/components/ui/button'
import { FlowCanvas } from '@renderer/components/flow/FlowCanvas'
import { FlowInspector } from '@renderer/components/flow/FlowInspector'
import { isEditableTarget } from '@renderer/components/flow/flow-actions'
import type { FlowEdge, FlowNode } from '@renderer/lib/flow-model'
import { cn } from '@renderer/lib/utils'
import { useApp } from '@renderer/store/app-store'
import { useFlow } from '@renderer/store/flow-store'
import { useVtt } from '@renderer/store/vtt-store'

/*
 * The campaign flow floating over the virtual table (F): run the session from the flow without leaving the map.
 * The panel can be dragged by its title bar, resized from the corner and folded to the bar; where it sits and its
 * size are preferences of this computer. It edits the same flow as the "Fluxo de Campanha" view.
 */

interface Geometry {
  x: number
  y: number
  w: number
  h: number
  min: boolean
}

const PREF = 'vertice.vtt.flowPanel'
const MIN_W = 380
const MIN_H = 240
const BAR = 40
const GAP = 12

function readGeometry(): Geometry | null {
  try {
    const g = JSON.parse(localStorage.getItem(PREF) ?? 'null') as Partial<Geometry> | null
    if (!g || ![g.x, g.y, g.w, g.h].every((n) => typeof n === 'number' && Number.isFinite(n))) return null
    return { x: g.x!, y: g.y!, w: g.w!, h: g.h!, min: g.min === true }
  } catch {
    return null
  }
}

function writeGeometry(g: Geometry): void {
  try {
    localStorage.setItem(PREF, JSON.stringify(g))
  } catch {
    // preference only
  }
}

/** Keeps the panel inside the table area (it shrinks when the area is smaller than the panel). */
function clampGeometry(g: Geometry, area: { w: number; h: number }): Geometry {
  const w = Math.max(Math.min(MIN_W, area.w), Math.min(g.w, area.w))
  const h = Math.max(Math.min(MIN_H, area.h), Math.min(g.h, area.h))
  const shown = g.min ? BAR : h
  return { ...g, w, h, x: Math.min(Math.max(0, g.x), Math.max(0, area.w - w)), y: Math.min(Math.max(0, g.y), Math.max(0, area.h - shown)) }
}

export function FlowPanel(): JSX.Element | null {
  const open = useVtt((s) => s.flowOpen)
  if (!open) return null
  return (
    <ReactFlowProvider>
      <FlowPanelInner />
    </ReactFlowProvider>
  )
}

function FlowPanelInner(): JSX.Element {
  const ref = useRef<HTMLElement>(null)
  const [geo, setGeo] = useState<Geometry | null>(null)
  const [area, setArea] = useState({ w: 0, h: 0 })
  const flows = useFlow((s) => s.index.flows)
  const indexLoaded = useFlow((s) => s.indexLoaded)
  const activeId = useFlow((s) => s.activeFlowId)
  const loading = useFlow((s) => s.loading)
  const executionMode = useFlow((s) => s.executionMode)

  // the table area: the panel stays inside it, also when the window or the side panels change size
  useLayoutEffect(() => {
    const parent = ref.current?.parentElement
    if (!parent) return
    const measure = (): void => setArea({ w: parent.clientWidth, h: parent.clientHeight })
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(parent)
    return () => ro.disconnect()
  }, [])

  // first time: bottom-left corner of the table
  useLayoutEffect(() => {
    if (geo || area.w === 0) return
    const w = Math.min(760, Math.max(MIN_W, area.w * 0.6))
    const h = Math.min(420, Math.max(MIN_H, area.h * 0.5))
    setGeo(clampGeometry(readGeometry() ?? { x: GAP, y: area.h - h - GAP, w, h, min: false }, area))
  }, [area, geo])

  const shown = geo && area.w > 0 ? clampGeometry(geo, area) : null
  const commit = useCallback((g: Geometry) => {
    setGeo(g)
    writeGeometry(g)
  }, [])

  // with no flow open, open the one used last
  useEffect(() => {
    if (activeId || loading || !indexLoaded || flows.length === 0) return
    const last = [...flows].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0]
    void useFlow.getState().openFlow(last.id)
    // only when the panel opens or the list arrives
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [indexLoaded])

  /** Drags the panel (title bar) or resizes it (corner). */
  const startGesture = (e: React.PointerEvent, kind: 'move' | 'resize'): void => {
    if (e.button !== 0 || !shown) return
    if (kind === 'move' && (e.target as HTMLElement).closest('button, select, input')) return
    e.preventDefault()
    const el = e.currentTarget as HTMLElement
    el.setPointerCapture(e.pointerId)
    const start = { x: e.clientX, y: e.clientY, g: shown }
    let last = shown
    const onMove = (ev: PointerEvent): void => {
      const dx = ev.clientX - start.x
      const dy = ev.clientY - start.y
      last = clampGeometry(kind === 'move' ? { ...start.g, x: start.g.x + dx, y: start.g.y + dy } : { ...start.g, w: Math.max(MIN_W, start.g.w + dx), h: Math.max(MIN_H, start.g.h + dy) }, area)
      setGeo(last)
    }
    const onUp = (): void => {
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerup', onUp)
      el.removeEventListener('pointercancel', onUp)
      commit(last)
    }
    el.addEventListener('pointermove', onMove)
    el.addEventListener('pointerup', onUp)
    el.addEventListener('pointercancel', onUp)
  }

  // flow shortcuts while the panel has the focus (the table's own shortcuts ignore keys typed in here)
  const onKeyDown = (e: React.KeyboardEvent): void => {
    if (isEditableTarget(e.target) || document.querySelector('[role=dialog]')) return
    const flow = useFlow.getState()
    const mod = e.ctrlKey || e.metaKey
    const key = e.key.toLowerCase()
    if (e.key === 'Escape') {
      // the entity page, then the selection (closes the details), then the focus goes back to the table
      if (flow.drawerEntityId) flow.setDrawerEntity(null)
      else if (flow.nodes.some((n) => n.selected) || flow.edges.some((x) => x.selected))
        useFlow.setState((st) => ({ nodes: st.nodes.map((n) => (n.selected ? { ...n, selected: false } : n)), edges: st.edges.map((x) => (x.selected ? { ...x, selected: false } : x)) }))
      else (document.activeElement as HTMLElement | null)?.blur()
    } else if (!flow.activeFlowId) return
    else if (!mod && (e.key === 'Delete' || e.key === 'Backspace')) flow.deleteSelection()
    else if (mod && key === 'z' && !e.shiftKey) flow.undo()
    else if (mod && (key === 'y' || (key === 'z' && e.shiftKey))) flow.redo()
    else return
    e.preventDefault()
    // a deleted node takes the focus with it: keep it in the panel, so the next Ctrl+Z is the flow's
    requestAnimationFrame(() => {
      if (ref.current && !ref.current.contains(document.activeElement)) ref.current.focus({ preventScroll: true })
    })
  }

  const wide = (shown?.w ?? 0) >= 660

  return (
    <section
      ref={ref}
      data-flow-panel
      aria-label="Fluxo da campanha"
      tabIndex={-1}
      onKeyDown={onKeyDown}
      onPointerDownCapture={() => {
        // keys go to the flow while working in it
        if (!ref.current?.contains(document.activeElement)) ref.current?.focus({ preventScroll: true })
      }}
      className={cn('absolute z-[35] flex flex-col overflow-hidden rounded-lg border bg-card/95 text-sm shadow-xl outline-none backdrop-blur', !shown && 'invisible')}
      style={shown ? { left: shown.x, top: shown.y, width: shown.w, height: shown.min ? BAR : shown.h } : { left: 0, top: 0, width: MIN_W, height: MIN_H }}
    >
      <header className="flex h-10 shrink-0 cursor-move select-none items-center gap-1 border-b px-2" onPointerDown={(e) => startGesture(e, 'move')} title="Arraste para mover">
        <Workflow className="size-4 shrink-0 text-primary" aria-hidden="true" />
        <select
          aria-label="Fluxo aberto"
          value={activeId ?? ''}
          onChange={(e) => e.target.value && void useFlow.getState().openFlow(e.target.value)}
          className="h-7 min-w-0 max-w-[45%] cursor-pointer truncate rounded border border-transparent bg-transparent px-1 font-display text-sm font-bold hover:border-input"
        >
          {!activeId && <option value="">{flows.length ? 'Escolha um fluxo…' : 'Nenhum fluxo'}</option>}
          {flows.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </select>
        {loading && <Loader2 className="size-3.5 shrink-0 animate-spin text-muted-foreground" />}
        <span className="ml-auto" />
        {activeId && !shown?.min && <CurrentSceneButton />}
        {activeId && (
          <Button
            size="sm"
            variant={executionMode ? 'default' : 'ghost'}
            aria-pressed={executionMode}
            className={cn('h-7 px-2 text-xs', executionMode && 'bg-warning text-black hover:bg-warning/90')}
            title="Modo execução: trava a edição e mostra os controles de status em todas as cenas"
            onClick={() => useFlow.getState().setExecutionMode(!executionMode)}
          >
            <Play /> {(shown?.w ?? 0) >= 520 && 'Execução'}
          </Button>
        )}
        <Button variant="ghost" size="icon" className="size-7" aria-label="Abrir no Fluxo de Campanha" title="Abrir no Fluxo de Campanha" onClick={() => useApp.getState().go('flow')}>
          <ExternalLink />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="size-7"
          aria-label={shown?.min ? 'Expandir painel do fluxo' : 'Recolher painel do fluxo'}
          title={shown?.min ? 'Expandir' : 'Recolher'}
          onClick={() => shown && commit({ ...shown, min: !shown.min })}
        >
          {shown?.min ? <ChevronDown /> : <ChevronUp />}
        </Button>
        <Button variant="ghost" size="icon" className="size-7" aria-label="Fechar painel do fluxo" title="Fechar (F)" onClick={() => useVtt.getState().setFlowOpen(false)}>
          <X />
        </Button>
      </header>
      {!shown?.min && (
        <div className="relative flex min-h-0 flex-1">
          {activeId ? (
            <>
              <div className="min-w-0 flex-1">
                <FlowCanvas key={activeId} embedded />
              </div>
              {/* narrow panel: the inspector floats over the canvas instead of squeezing it */}
              <div className={cn('flex min-h-0', !wide && 'absolute inset-y-0 right-0 z-10 max-w-[calc(100%-48px)] bg-card shadow-xl [&>aside]:bg-card')}>
                <FlowInspector />
              </div>
            </>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 p-4 text-center text-muted-foreground">
              {loading || !indexLoaded ? (
                <Loader2 className="size-5 animate-spin" />
              ) : flows.length ? (
                <p>Escolha um fluxo na barra acima.</p>
              ) : (
                <>
                  <p className="max-w-xs">Este mundo ainda não tem um fluxo de campanha.</p>
                  <Button size="sm" onClick={() => void useFlow.getState().createFlow('Novo fluxo', null)}>
                    <Plus /> Criar fluxo
                  </Button>
                </>
              )}
            </div>
          )}
          <div
            role="separator"
            aria-label="Redimensionar painel do fluxo"
            title="Arraste para redimensionar"
            data-flow-resize
            className="absolute bottom-0 right-0 z-20 size-4 cursor-nwse-resize"
            style={{ background: 'linear-gradient(135deg, transparent 50%, hsl(var(--muted-foreground) / 0.5) 50%, hsl(var(--muted-foreground) / 0.5) 60%, transparent 60%, transparent 75%, hsl(var(--muted-foreground) / 0.5) 75%, hsl(var(--muted-foreground) / 0.5) 85%, transparent 85%)' }}
            onPointerDown={(e) => startGesture(e, 'resize')}
          />
        </div>
      )}
    </section>
  )
}

/** Centers the panel on the scene marked "current" (where the group is). */
function CurrentSceneButton(): JSX.Element {
  const rf = useReactFlow<FlowNode, FlowEdge>()
  const current = useFlow((s) => s.nodes.find((n) => (n.type === 'scene' || n.type === 'check') && n.data.status === 'current')?.id ?? null)
  return (
    <Button
      variant="ghost"
      size="icon"
      className="size-7"
      disabled={!current}
      aria-label="Ir para a cena atual"
      title={current ? 'Ir para a cena atual' : 'Nenhuma cena marcada como atual'}
      onClick={() => current && void rf.fitView({ nodes: [{ id: current }], duration: 350, maxZoom: 1.1, padding: 0.8 })}
    >
      <Crosshair />
    </Button>
  )
}
