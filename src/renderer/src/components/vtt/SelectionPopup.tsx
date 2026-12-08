import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import type { VttScene, VttToken } from '@shared/types'
import { templateOrigin, templateReach } from '@renderer/lib/vtt-shapes'
import { cn } from '@renderer/lib/utils'
import { selectionSize, useVtt, type VttSelection } from '@renderer/store/vtt-store'
import type { Camera } from './VttStage'
import { DrawingPanel, FogPanel, LightPanel, SelectionPanel, TemplatePanel, TokenPanel, WallPanel } from './panels'

/*
 * Settings of what is selected on the map, in a small card next to it (instead of a side panel tab).
 * It follows the camera and the object, flips to the other side near the edges and hides while dragging.
 */

const WIDTH = 300
const GAP = 14
const MARGIN = 8

type Box = [number, number, number, number]

/** Bounding box (map pixels) of everything selected. `shown` is the resolved scene (token sizes, positions). */
export function selectionBounds(scene: VttScene, sel: VttSelection): Box | null {
  let x0 = Infinity
  let y0 = Infinity
  let x1 = -Infinity
  let y1 = -Infinity
  const add = (x: number, y: number, r = 0): void => {
    x0 = Math.min(x0, x - r)
    y0 = Math.min(y0, y - r)
    x1 = Math.max(x1, x + r)
    y1 = Math.max(y1, y + r)
  }
  const cell = scene.grid.size
  const tokens = new Map<string, VttToken>(scene.tokens.map((t) => [t.id, t]))
  for (const id of sel.tokens) {
    const t = tokens.get(id)
    if (t) add(t.x, t.y, (t.size * cell) / 2)
  }
  for (const id of sel.lights) {
    const l = scene.lights.find((x) => x.id === id)
    if (!l) continue
    const owner = l.tokenId ? tokens.get(l.tokenId) : undefined
    add(owner?.x ?? l.x, owner?.y ?? l.y, 12)
  }
  for (const id of sel.walls) {
    const w = scene.walls.find((x) => x.id === id)
    if (w) {
      add(w.c[0], w.c[1])
      add(w.c[2], w.c[3])
    }
  }
  for (const id of sel.templates) {
    const t = scene.templates.find((x) => x.id === id)
    const o = t ? templateOrigin(t, tokens) : null
    if (!t || !o) continue
    const reach = templateReach(t, cell, tokens)
    if (t.kind === 'burst' || t.kind === 'emanation') add(o[0], o[1], reach)
    else {
      const a = (t.angle * Math.PI) / 180
      const half = t.kind === 'cone' ? reach * Math.tan(((Math.min(t.spread, 170) / 2) * Math.PI) / 180) : (t.width * cell) / 2
      const tip = [o[0] + Math.cos(a) * reach, o[1] + Math.sin(a) * reach]
      const nx = -Math.sin(a) * half
      const ny = Math.cos(a) * half
      add(o[0], o[1])
      add(tip[0] + nx, tip[1] + ny)
      add(tip[0] - nx, tip[1] - ny)
      if (t.kind === 'line') {
        add(o[0] + nx, o[1] + ny)
        add(o[0] - nx, o[1] - ny)
      }
    }
  }
  for (const id of sel.drawings) {
    const d = scene.drawings.find((x) => x.id === id)
    if (!d) continue
    for (let i = 0; i + 1 < d.points.length; i += 2) add(d.points[i], d.points[i + 1], d.width / 2)
  }
  for (const id of sel.fog) {
    const f = scene.fog.ops.find((x) => x.id === id)
    if (!f) continue
    for (let i = 0; i + 1 < f.points.length; i += 2) add(f.points[i], f.points[i + 1], f.shape === 'brush' ? f.radius : 0)
  }
  return Number.isFinite(x0) ? [x0, y0, x1, y1] : null
}

/** Where the card goes: right of the selection, else left, else clamped inside the map. */
export function popupPlacement(box: Box, cam: Camera, full: { w: number; h: number }, height: number, reserveRight = 0): { left: number; top: number } {
  // the "Configurações de Mesa" panel takes the right side of the map when open
  const size = { w: Math.max(WIDTH + 2 * MARGIN, full.w - reserveRight), h: full.h }
  const sx0 = box[0] * cam.z + cam.x
  const sy0 = box[1] * cam.z + cam.y
  const sx1 = box[2] * cam.z + cam.x
  const sy1 = box[3] * cam.z + cam.y
  const clampX = (x: number): number => Math.min(Math.max(MARGIN, x), Math.max(MARGIN, size.w - WIDTH - MARGIN))
  const clampY = (y: number): number => Math.min(Math.max(MARGIN, y), Math.max(MARGIN, size.h - height - MARGIN))
  // beside it (right, then left), else below or above, so the card never covers what it edits when there is room
  if (sx1 + GAP + WIDTH <= size.w - MARGIN) return { left: sx1 + GAP, top: clampY(sy0) }
  if (sx0 - GAP - WIDTH >= MARGIN) return { left: sx0 - GAP - WIDTH, top: clampY(sy0) }
  const cx = clampX((sx0 + sx1) / 2 - WIDTH / 2)
  if (sy1 + GAP + height <= size.h - MARGIN) return { left: cx, top: sy1 + GAP }
  if (sy0 - GAP - height >= MARGIN) return { left: cx, top: sy0 - GAP - height }
  // no free side: the roomier one, kept on screen
  return size.w - sx1 > sx0 ? { left: clampX(sx1 + GAP), top: clampY(sy0) } : { left: clampX(sx0 - GAP - WIDTH), top: clampY(sy0) }
}

function title(scene: VttScene, sel: VttSelection): string {
  const n = selectionSize(sel)
  if (sel.fog.length === n) return n === 1 ? 'Área de névoa' : `${n} áreas de névoa`
  if (n > 1) return `Seleção (${n})`
  if (sel.tokens.length) return scene.tokens.find((t) => t.id === sel.tokens[0])?.object ? 'Objeto' : 'Token'
  if (sel.lights.length) return 'Luz'
  if (sel.walls.length) return scene.walls.find((w) => w.id === sel.walls[0])?.door ? 'Porta' : 'Parede'
  if (sel.templates.length) return 'Área de efeito'
  return 'Risco'
}

export function SelectionPopup({ scene, shown, cam, size, hidden, onOpenEntity }: { scene: VttScene; shown: VttScene; cam: Camera; size: { w: number; h: number }; hidden: boolean; onOpenEntity: (id: string) => void }): JSX.Element | null {
  const selection = useVtt((s) => s.selection)
  const open = useVtt((s) => s.popupOpen)
  const tableOpen = useVtt((s) => s.tablePanel.open)
  const ref = useRef<HTMLDivElement>(null)
  const [height, setHeight] = useState(240)
  const n = selectionSize(selection) * (open ? 1 : 0)

  // a press anywhere else outside the card closes it (not inside a dialog or menu opened from it)
  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent): void => {
      const t = e.target as Element | null
      // presses on the map are handled by the map (dragging the card's item keeps it open)
      if (!t || ref.current?.contains(t) || t.closest('[role=application][aria-label="Mesa virtual"]') || t.closest('[role=dialog], [role=alertdialog], [role=menu], [role=listbox], [data-radix-popper-content-wrapper]')) return
      if (document.querySelector('[role=dialog], [role=alertdialog]')) return
      useVtt.getState().setPopup(false)
    }
    document.addEventListener('pointerdown', onDown, true)
    return () => document.removeEventListener('pointerdown', onDown, true)
  }, [open])

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => setHeight(el.offsetHeight))
    ro.observe(el)
    setHeight(el.offsetHeight)
    return () => ro.disconnect()
  }, [n > 0])

  if (n === 0 || size.w === 0) return null
  const box = selectionBounds(shown, selection)
  if (!box) return null
  const { left, top } = popupPlacement(box, cam, size, height, tableOpen ? 352 : 0)
  const body = <PopupBody scene={scene} selection={selection} onOpenEntity={onOpenEntity} />

  return (
    <div
      ref={ref}
      role="region"
      aria-label={`Configurar ${title(scene, selection).toLowerCase()}`}
      data-selection-popup
      className={cn(
        'absolute z-30 overflow-y-auto overscroll-contain rounded-lg border bg-card/95 text-sm shadow-xl backdrop-blur transition-opacity',
        '[&_section:last-child]:border-b-0 [&_section]:gap-1.5 [&_section]:px-2.5 [&_section]:py-2',
        hidden && 'pointer-events-none opacity-0'
      )}
      style={{ left, top, width: WIDTH, maxHeight: Math.max(160, size.h - 2 * MARGIN) }}
    >
      <button type="button" aria-label="Fechar configuração" title="Fechar (Esc)" onClick={() => useVtt.getState().setPopup(false)} className="absolute right-1.5 top-1.5 z-10 rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground">
        <X className="size-3.5" />
      </button>
      {body}
    </div>
  )
}

/** The panel inside the card: memoized, so following the camera (panning) only moves the card. */
const PopupBody = memo(function PopupBody({ scene, selection, onOpenEntity }: { scene: VttScene; selection: VttSelection; onOpenEntity: (id: string) => void }): JSX.Element {
  const n = selectionSize(selection)
  return selection.fog.length > 0 && n === selection.fog.length ? (
    <FogPanel scene={scene} ids={selection.fog} />
  ) : n > 1 ? (
    <SelectionPanel scene={scene} selection={selection} />
  ) : selection.tokens.length === 1 ? (
    <TokenPanel scene={scene} tokenId={selection.tokens[0]} onOpenEntity={onOpenEntity} />
  ) : selection.lights.length === 1 ? (
    <LightPanel scene={scene} lightId={selection.lights[0]} />
  ) : selection.walls.length === 1 ? (
    <WallPanel scene={scene} wallId={selection.walls[0]} />
  ) : selection.templates.length === 1 ? (
    <TemplatePanel scene={scene} templateId={selection.templates[0]} />
  ) : (
    <DrawingPanel scene={scene} drawingId={selection.drawings[0]} />
  )
})
