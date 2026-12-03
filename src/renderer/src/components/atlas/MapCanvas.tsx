import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { MapPin as PinIcon } from 'lucide-react'
import type { MapDoc, MapPin, MapPoint, MapShape } from '@shared/types'
import { centroid, formatArea, formatDistance, midpoint, pathLength, polygonArea } from '@renderer/lib/geometry'
import { assetUrl, cn } from '@renderer/lib/utils'
import { useAtlas, type MapItemKind } from '@renderer/store/atlas-store'
import { useWorld } from '@renderer/store/world-store'

interface Transform {
  x: number
  y: number
  z: number
}

const MIN_Z = 0.02
const MAX_Z = 12

const newId = (): string => crypto.randomUUID()

/** Interactive map: pan/zoom over a large image with pins, regions, routes, ruler and calibration. */
export function MapCanvas({ doc, onCalibrated }: { doc: MapDoc; onCalibrated: (pxLength: number) => void }): JSX.Element {
  const worldId = useWorld((s) => s.worldId)
  const entities = useWorld((s) => s.entities)
  const tool = useAtlas((s) => s.tool)
  const draft = useAtlas((s) => s.draft)
  const selection = useAtlas((s) => s.selection)
  const activeLayerId = useAtlas((s) => s.activeLayerId)
  const fitRequest = useAtlas((s) => s.fitRequest)
  const focusPoint = useAtlas((s) => s.focusPoint)
  const act = useAtlas.getState

  const boxRef = useRef<HTMLDivElement>(null)
  const [t, setT] = useState<Transform>({ x: 0, y: 0, z: 1 })
  const [hover, setHover] = useState<MapPoint | null>(null)
  const [spaceDown, setSpaceDown] = useState(false)
  const tRef = useRef(t)
  tRef.current = t

  const nameOf = useCallback((id?: string) => (id ? entities.find((e) => e.id === id)?.name : undefined), [entities])
  const visible = new Set(doc.layers.filter((l) => l.visible).map((l) => l.id))

  const fit = useCallback((): void => {
    const box = boxRef.current
    if (!box) return
    const z = Math.min(MAX_Z, Math.max(MIN_Z, Math.min(box.clientWidth / doc.width, box.clientHeight / doc.height) * 0.95))
    setT({ z, x: (box.clientWidth - doc.width * z) / 2, y: (box.clientHeight - doc.height * z) / 2 })
  }, [doc.width, doc.height])

  useLayoutEffect(() => fit(), [doc.id, fit])
  useEffect(() => {
    if (fitRequest > 0) fit()
  }, [fitRequest, fit])
  useEffect(() => {
    const box = boxRef.current
    if (!focusPoint || !box) return
    setT((cur) => {
      const z = Math.max(cur.z, 1)
      return { z, x: box.clientWidth / 2 - focusPoint[0] * z, y: box.clientHeight / 2 - focusPoint[1] * z }
    })
    act().focusOn(null)
  }, [focusPoint, act])

  // wheel zooms around the pointer
  useEffect(() => {
    const box = boxRef.current
    if (!box) return
    function onWheel(e: WheelEvent): void {
      e.preventDefault()
      const rect = box!.getBoundingClientRect()
      const sx = e.clientX - rect.left
      const sy = e.clientY - rect.top
      setT((cur) => {
        const z = Math.min(MAX_Z, Math.max(MIN_Z, cur.z * Math.exp(-e.deltaY * 0.0015)))
        return { z, x: sx - ((sx - cur.x) / cur.z) * z, y: sy - ((sy - cur.y) / cur.z) * z }
      })
    }
    box.addEventListener('wheel', onWheel, { passive: false })
    return () => box.removeEventListener('wheel', onWheel)
  }, [])

  // Space + drag pans with any tool
  useEffect(() => {
    const down = (e: KeyboardEvent): void => {
      const el = e.target instanceof HTMLElement ? e.target : null
      if (e.code === 'Space' && !el?.closest('input, textarea, button, select, [contenteditable="true"]')) {
        e.preventDefault()
        setSpaceDown(true)
      }
    }
    const up = (e: KeyboardEvent): void => {
      if (e.code === 'Space') setSpaceDown(false)
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
    }
  }, [])

  const toImage = (clientX: number, clientY: number): MapPoint => {
    const rect = boxRef.current!.getBoundingClientRect()
    const cur = tRef.current
    return [Math.round(((clientX - rect.left - cur.x) / cur.z) * 10) / 10, Math.round(((clientY - rect.top - cur.y) / cur.z) * 10) / 10]
  }
  const inside = (p: MapPoint): MapPoint => [Math.min(doc.width, Math.max(0, p[0])), Math.min(doc.height, Math.max(0, p[1]))]

  /** Starts a pointer gesture: drags call onMove with image-space deltas; a click (no movement) calls onClick. */
  function gesture(e: React.PointerEvent, handlers: { onMove?: (p: MapPoint, start: MapPoint) => void; onClick?: (p: MapPoint) => void; pan?: boolean }): void {
    const box = boxRef.current!
    box.setPointerCapture(e.pointerId)
    const sx = e.clientX
    const sy = e.clientY
    const start = toImage(sx, sy)
    const t0 = tRef.current
    let moved = false
    const move = (ev: PointerEvent): void => {
      if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 4) return
      moved = true
      if (handlers.pan) setT({ ...t0, x: t0.x + ev.clientX - sx, y: t0.y + ev.clientY - sy })
      else handlers.onMove?.(toImage(ev.clientX, ev.clientY), start)
    }
    const up = (ev: PointerEvent): void => {
      box.removeEventListener('pointermove', move)
      box.removeEventListener('pointerup', up)
      if (!moved) handlers.onClick?.(toImage(ev.clientX, ev.clientY))
    }
    box.addEventListener('pointermove', move)
    box.addEventListener('pointerup', up)
  }

  function onPointerDown(e: React.PointerEvent): void {
    if ((e.target as HTMLElement).closest('[data-overlay-ui]')) return
    if (e.button === 1 || spaceDown) {
      e.preventDefault()
      return gesture(e, { pan: true })
    }
    if (e.button !== 0) return
    const target = e.target as Element
    const layerId = activeLayerId && doc.layers.some((l) => l.id === activeLayerId) ? activeLayerId : doc.layers[0].id

    if (tool === 'select') {
      const pinEl = target.closest('[data-pin-id]')
      const vertexEl = target.closest('[data-vertex]')
      const shapeEl = target.closest('[data-shape-id]')
      if (pinEl) {
        const id = pinEl.getAttribute('data-pin-id')!
        const pin = doc.pins.find((p) => p.id === id)
        if (!pin) return
        return gesture(e, {
          onMove: (p, start) => {
            const [nx, ny] = inside([pin.x + p[0] - start[0], pin.y + p[1] - start[1]])
            act().mutate((d) => ({ ...d, pins: d.pins.map((x) => (x.id === id ? { ...x, x: nx, y: ny } : x)) }), `pin-move:${id}:${e.timeStamp}`)
          },
          onClick: () => act().select({ kind: 'pin', id })
        })
      }
      if (vertexEl && selection && selection.kind !== 'pin') {
        const index = Number(vertexEl.getAttribute('data-vertex'))
        const key = selection.kind === 'region' ? 'regions' : 'routes'
        const sid = selection.id
        return gesture(e, {
          onMove: (p) => act().mutate((d) => ({ ...d, [key]: d[key].map((s) => (s.id === sid ? { ...s, points: s.points.map((pt, i) => (i === index ? inside(p) : pt)) } : s)) }), `vertex:${sid}:${index}:${e.timeStamp}`)
        })
      }
      if (shapeEl) {
        const kind = shapeEl.getAttribute('data-shape-kind') as MapItemKind
        const id = shapeEl.getAttribute('data-shape-id')!
        return gesture(e, { pan: true, onClick: () => act().select({ kind, id }) })
      }
      return gesture(e, { pan: true, onClick: () => act().select(null) }) // drag pans; a plain click clears the selection
    }

    if (tool === 'pin') {
      return gesture(e, {
        pan: true,
        onClick: (p) => {
          const pin: MapPin = { id: newId(), layerId, x: inside(p)[0], y: inside(p)[1], label: 'Novo local', color: '#ef476f' }
          act().mutate((d) => ({ ...d, pins: [...d.pins, pin] }))
          act().select({ kind: 'pin', id: pin.id })
        }
      })
    }

    // region, route, measure, calibrate: clicks add points, drags pan
    return gesture(e, {
      pan: true,
      onClick: (p) => {
        const next = [...act().draft, inside(p)]
        if (tool === 'calibrate' && next.length === 2) {
          act().setDraft(next)
          onCalibrated(pathLength(next))
          return
        }
        act().setDraft(next)
      }
    })
  }

  function finishDraft(): void {
    const pts = dedupe(act().draft)
    if (tool === 'region' && pts.length >= 3) {
      const shape: MapShape = { id: newId(), layerId: activeLayerId ?? doc.layers[0].id, name: '', points: pts, color: '#4cc9f0' }
      act().mutate((d) => ({ ...d, regions: [...d.regions, shape] }))
      act().setDraft([])
      act().select({ kind: 'region', id: shape.id })
    } else if (tool === 'route' && pts.length >= 2) {
      const shape: MapShape = { id: newId(), layerId: activeLayerId ?? doc.layers[0].id, name: '', points: pts, color: '#ffd166' }
      act().mutate((d) => ({ ...d, routes: [...d.routes, shape] }))
      act().setDraft([])
      act().select({ kind: 'route', id: shape.id })
    }
  }
  // Enter finishes the shape; registered here so it sees the current tool
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const el = e.target instanceof HTMLElement ? e.target : null
      if (e.key === 'Enter' && (tool === 'region' || tool === 'route') && !el?.closest('input, textarea, [contenteditable="true"]')) {
        e.preventDefault()
        finishDraft()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const z = t.z
  const inv = 1 / z
  const drawing = tool === 'region' || tool === 'route' || tool === 'measure' || tool === 'calibrate'
  const previewPts = drawing && hover && draft.length > 0 && !(tool === 'calibrate' && draft.length >= 2) ? [...draft, hover] : draft
  const selectedShape: MapShape | undefined = selection?.kind === 'region' ? doc.regions.find((r) => r.id === selection.id) : selection?.kind === 'route' ? doc.routes.find((r) => r.id === selection.id) : undefined
  const cursor = spaceDown ? 'grab' : tool === 'select' ? 'default' : 'crosshair'

  return (
    <div
      ref={boxRef}
      className="relative h-full w-full touch-none select-none overflow-hidden bg-[hsl(var(--muted))]"
      style={{ cursor }}
      onPointerDown={onPointerDown}
      onPointerMove={(e) => drawing && setHover(toImage(e.clientX, e.clientY))}
      onPointerLeave={() => setHover(null)}
      onDoubleClick={(e) => {
        if (tool === 'region' || tool === 'route') {
          e.preventDefault()
          finishDraft()
        }
      }}
      aria-label="Mapa"
      role="application"
    >
      <div className="absolute left-0 top-0 origin-top-left" style={{ transform: `translate(${t.x}px, ${t.y}px) scale(${z})`, width: doc.width, height: doc.height }}>
        {worldId && doc.imagePath && <img src={assetUrl(worldId, doc.imagePath)} alt="" draggable={false} decoding="async" className="pointer-events-none absolute inset-0 h-full w-full max-w-none" />}

        <svg width={doc.width} height={doc.height} viewBox={`0 0 ${doc.width} ${doc.height}`} className="pointer-events-none absolute inset-0 overflow-visible">
          {doc.regions
            .filter((r) => visible.has(r.layerId))
            .map((r) => (
              <polygon
                key={r.id}
                data-shape-id={r.id}
                data-shape-kind="region"
                points={r.points.map((p) => p.join(',')).join(' ')}
                fill={r.color}
                fillOpacity={selection?.id === r.id ? 0.35 : 0.2}
                stroke={r.color}
                strokeWidth={selection?.id === r.id ? 3 : 2}
                vectorEffect="non-scaling-stroke"
                style={{ pointerEvents: tool === 'select' ? 'visiblePainted' : 'none', cursor: 'pointer' }}
              />
            ))}
          {doc.routes
            .filter((r) => visible.has(r.layerId))
            .map((r) => (
              <g key={r.id} data-shape-id={r.id} data-shape-kind="route" style={{ pointerEvents: tool === 'select' ? 'visibleStroke' : 'none', cursor: 'pointer' }}>
                <polyline points={r.points.map((p) => p.join(',')).join(' ')} fill="none" stroke="transparent" strokeWidth={14} vectorEffect="non-scaling-stroke" />
                <polyline points={r.points.map((p) => p.join(',')).join(' ')} fill="none" stroke={r.color} strokeWidth={selection?.id === r.id ? 4 : 3} strokeDasharray="10 6" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
              </g>
            ))}

          {/* shape being drawn, ruler and calibration line */}
          {previewPts.length > 0 && (
            <g className="pointer-events-none">
              {tool === 'region' && previewPts.length >= 3 && <polygon points={previewPts.map((p) => p.join(',')).join(' ')} fill="#4cc9f0" fillOpacity={0.15} stroke="none" />}
              <polyline
                points={previewPts.map((p) => p.join(',')).join(' ')}
                fill="none"
                stroke={tool === 'measure' ? '#ffd166' : tool === 'calibrate' ? '#f78fb3' : '#4cc9f0'}
                strokeWidth={2.5}
                strokeDasharray={tool === 'measure' || tool === 'calibrate' ? '6 5' : undefined}
                vectorEffect="non-scaling-stroke"
              />
              {draft.map((p, i) => (
                <circle key={i} cx={p[0]} cy={p[1]} r={4.5 * inv} fill="hsl(var(--card))" stroke="#ffffff" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
              ))}
            </g>
          )}

          {/* vertex handles of the selected shape */}
          {tool === 'select' &&
            selectedShape &&
            selectedShape.points.map((p, i) => (
              <circle
                key={i}
                data-vertex={i}
                cx={p[0]}
                cy={p[1]}
                r={6 * inv}
                fill="hsl(var(--primary))"
                stroke="hsl(var(--card))"
                strokeWidth={2}
                vectorEffect="non-scaling-stroke"
                style={{ pointerEvents: 'all', cursor: 'move' }}
              />
            ))}
        </svg>

        {/* labels of regions and routes, constant size on screen */}
        {doc.regions
          .filter((r) => visible.has(r.layerId) && (r.name || r.entityId))
          .map((r) => {
            const [cx, cy] = centroid(r.points)
            return (
              <span key={r.id} className="pointer-events-none absolute whitespace-nowrap rounded bg-background/80 px-1.5 text-xs font-semibold" style={{ left: cx, top: cy, transform: `translate(-50%, -50%) scale(${inv})`, color: r.color }}>
                {nameOf(r.entityId) ?? r.name}
              </span>
            )
          })}
        {doc.routes
          .filter((r) => visible.has(r.layerId))
          .map((r) => {
            const [mx, my] = midpoint(r.points)
            return (
              <span key={r.id} className="pointer-events-none absolute whitespace-nowrap rounded bg-background/85 px-1.5 text-[11px] font-semibold" style={{ left: mx, top: my, transform: `translate(-50%, -130%) scale(${inv})`, transformOrigin: '50% 100%', color: r.color }}>
                {(nameOf(r.entityId) ?? r.name) ? `${nameOf(r.entityId) ?? r.name} · ` : ''}
                {formatDistance(pathLength(r.points), doc.scale)}
              </span>
            )
          })}

        {/* pins */}
        {doc.pins
          .filter((p) => visible.has(p.layerId))
          .map((p) => {
            const name = nameOf(p.entityId) ?? p.label
            const isSel = selection?.kind === 'pin' && selection.id === p.id
            return (
              <div
                key={p.id}
                data-pin-id={p.id}
                role="button"
                aria-label={`Pino: ${name}`}
                className={cn('absolute flex flex-col items-center', tool === 'select' ? 'cursor-pointer' : 'pointer-events-none')}
                style={{ left: p.x, top: p.y, transform: `translate(-50%, -100%) scale(${inv})`, transformOrigin: '50% 100%' }}
              >
                <span className={cn('order-2 mt-0.5 max-w-[180px] truncate rounded bg-background/90 px-1.5 text-xs font-semibold shadow', isSel && 'ring-2 ring-ring')}>{name}</span>
                <PinIcon className={cn('order-1 size-7 drop-shadow-[0_1px_2px_rgba(0,0,0,0.7)]', isSel && 'scale-110')} style={{ color: p.color }} fill={p.color} fillOpacity={0.35} strokeWidth={2.2} />
              </div>
            )
          })}

        {/* live total of the ruler / drawing */}
        {previewPts.length >= 2 && (tool === 'measure' || tool === 'route' || tool === 'calibrate') && (
          <span
            className="pointer-events-none absolute whitespace-nowrap rounded bg-background/90 px-2 py-0.5 text-xs font-bold shadow"
            style={{ left: previewPts[previewPts.length - 1][0], top: previewPts[previewPts.length - 1][1], transform: `translate(10px, -130%) scale(${inv})`, transformOrigin: '0 100%' }}
          >
            {formatDistance(pathLength(previewPts), doc.scale)}
          </span>
        )}
        {tool === 'region' && previewPts.length >= 3 && (
          <span className="pointer-events-none absolute whitespace-nowrap rounded bg-background/90 px-2 py-0.5 text-xs font-bold shadow" style={{ left: centroid(previewPts)[0], top: centroid(previewPts)[1], transform: `translate(-50%, -50%) scale(${inv})` }}>
            {formatArea(polygonArea(previewPts), doc.scale)}
          </span>
        )}
      </div>

      <div data-overlay-ui className="pointer-events-none absolute bottom-3 left-3 rounded bg-background/85 px-2 py-1 text-xs text-muted-foreground shadow">
        {Math.round(z * 100)}% · {hint(tool, draft.length)}
      </div>
    </div>
  )
}

function dedupe(pts: MapPoint[]): MapPoint[] {
  return pts.filter((p, i) => i === 0 || Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) > 0.5)
}

function hint(tool: string, n: number): string {
  switch (tool) {
    case 'pin':
      return 'Clique para colocar um pino'
    case 'region':
      return n < 3 ? 'Clique para marcar os cantos da região' : 'Duplo clique ou Enter para fechar · Backspace desfaz o ponto'
    case 'route':
      return n < 2 ? 'Clique para traçar a rota' : 'Duplo clique ou Enter para terminar · Backspace desfaz o ponto'
    case 'measure':
      return 'Clique para medir · Esc limpa'
    case 'calibrate':
      return 'Clique no início e no fim de uma distância conhecida'
    default:
      return 'Arraste para mover · roda do mouse para zoom · Espaço + arrastar com qualquer ferramenta'
  }
}
