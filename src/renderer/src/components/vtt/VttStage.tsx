import { forwardRef, memo, useEffect, useMemo, useRef } from 'react'
import type { FogOp, ImageFraming, TrailStroke, VttDrawing, VttScene, VttTemplate, VttToken } from '@shared/types'
import { activeLayout } from '@shared/vtt-model'
import { EyeOff } from 'lucide-react'
import { framedImgStyle } from '@renderer/lib/framing'
import { hexAt, hexCenter, hexHeight, lightPosition, visibilityPolygon } from '@renderer/lib/vtt-geometry'
import { assetUrl, cn } from '@renderer/lib/utils'
import { MarksLayer, TemplateLabels, TrailLayer } from './MarksLayer'
import { ObjectGlyph } from './object-icons'

/*
 * Tactical stage shared by the GM window and the players window. Layers, bottom to top:
 *   map image (world transform) → grid (canvas) → tokens (world transform) → darkness + fog (canvas) → SVG overlay
 * The GM sees fog and darkness translucent; the players see them opaque.
 */

export interface Camera {
  x: number
  y: number
  z: number
}

export interface Ping {
  id: string
  x: number
  y: number
  color: string
}

interface Props {
  worldId: string
  scene: VttScene
  viewer: 'gm' | 'players'
  cam: Camera
  size: { w: number; h: number }
  selectedTokens?: string[]
  currentTokenId?: string | null
  /** Condition name → icon (from the active table profile). */
  conditionIcons?: Record<string, string>
  draftFog?: FogOp | null
  ruler?: { points: number[]; label: string } | null
  pings?: Ping[]
  /** GM: show walls, doors and light sources. */
  showEditing?: boolean
  selectedWalls?: string[]
  selectedLights?: string[]
  /** Fog areas to outline (GM). */
  selectedFog?: string[]
  selectedTemplates?: string[]
  selectedDrawings?: string[]
  /** Area of effect / stroke being drawn right now (GM). */
  draftTemplate?: VttTemplate | null
  draftDrawing?: VttDrawing | null
  /** Laser-pointer strokes. */
  trails?: TrailStroke[]
  /** Box selection in map pixels: x0, y0, x1, y1. */
  selectionBox?: number[] | null
  draftWall?: number[] | null
  onTokenPointerDown?: (e: React.PointerEvent, token: VttToken) => void
  onTokenDoubleClick?: (token: VttToken) => void
  children?: React.ReactNode
}

const FOG_COLOR = '#05070c'

function drawFog(ctx: CanvasRenderingContext2D, ops: FogOp[], extra: FogOp | null | undefined, cam: Camera, w: number, h: number): void {
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.globalCompositeOperation = 'source-over'
  ctx.clearRect(0, 0, w, h)
  ctx.fillStyle = FOG_COLOR
  ctx.fillRect(0, 0, w, h)
  ctx.setTransform(cam.z, 0, 0, cam.z, cam.x, cam.y)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const op of extra ? [...ops, extra] : ops) {
    ctx.globalCompositeOperation = op.op === 'reveal' ? 'destination-out' : 'source-over'
    ctx.fillStyle = FOG_COLOR
    ctx.strokeStyle = FOG_COLOR
    if (op.shape === 'rect') {
      const [x0, y0, x1, y1] = op.points
      ctx.fillRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0))
    } else {
      ctx.lineWidth = op.radius * 2
      ctx.beginPath()
      ctx.moveTo(op.points[0], op.points[1])
      if (op.points.length === 2) ctx.lineTo(op.points[0] + 0.01, op.points[1])
      for (let i = 2; i < op.points.length; i += 2) ctx.lineTo(op.points[i], op.points[i + 1])
      ctx.stroke()
    }
  }
  ctx.globalCompositeOperation = 'source-over'
  ctx.setTransform(1, 0, 0, 1, 0, 0)
}

function drawDarkness(ctx: CanvasRenderingContext2D, darkness: number, lights: LitArea[], cam: Camera, w: number, h: number): void {
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.globalCompositeOperation = 'source-over'
  ctx.clearRect(0, 0, w, h)
  ctx.fillStyle = `rgba(0,0,0,${darkness})`
  ctx.fillRect(0, 0, w, h)
  ctx.setTransform(cam.z, 0, 0, cam.z, cam.x, cam.y)
  ctx.globalCompositeOperation = 'destination-out'
  for (const l of lights) {
    if (l.poly.length < 6) continue
    const g = ctx.createRadialGradient(l.x, l.y, 0, l.x, l.y, l.r)
    g.addColorStop(0, 'rgba(0,0,0,1)')
    g.addColorStop(0.6, 'rgba(0,0,0,0.95)')
    g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.moveTo(l.poly[0], l.poly[1])
    for (let i = 2; i < l.poly.length; i += 2) ctx.lineTo(l.poly[i], l.poly[i + 1])
    ctx.closePath()
    ctx.fill()
  }
  ctx.globalCompositeOperation = 'source-over'
  ctx.setTransform(1, 0, 0, 1, 0, 0)
}

/** "#ffd166" → [255, 209, 102]. */
function rgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex)
  const n = m ? parseInt(m[1], 16) : 0xffffff
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

type LitArea = { x: number; y: number; r: number; poly: number[]; color: string; intensity: number }

/**
 * Coloured light: each light paints its colour inside its visibility polygon, strongest at the centre. This layer is
 * composited over the map with mix-blend-mode "overlay", so the map keeps its detail and takes the light's hue.
 */
function drawTint(ctx: CanvasRenderingContext2D, lights: LitArea[], cam: Camera, w: number, h: number): void {
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.globalCompositeOperation = 'source-over'
  ctx.clearRect(0, 0, w, h)
  ctx.setTransform(cam.z, 0, 0, cam.z, cam.x, cam.y)
  // overlapping lights add up (a red and a blue light make purple)
  ctx.globalCompositeOperation = 'lighter'
  for (const l of lights) {
    if (l.poly.length < 6 || l.intensity <= 0) continue
    const [r, g, b] = rgb(l.color)
    const a = Math.min(1, l.intensity)
    const grad = ctx.createRadialGradient(l.x, l.y, 0, l.x, l.y, l.r)
    grad.addColorStop(0, `rgba(${r},${g},${b},${a})`)
    grad.addColorStop(0.55, `rgba(${r},${g},${b},${a * 0.7})`)
    grad.addColorStop(1, `rgba(${r},${g},${b},0)`)
    ctx.fillStyle = grad
    ctx.beginPath()
    ctx.moveTo(l.poly[0], l.poly[1])
    for (let i = 2; i < l.poly.length; i += 2) ctx.lineTo(l.poly[i], l.poly[i + 1])
    ctx.closePath()
    ctx.fill()
  }
  ctx.globalCompositeOperation = 'source-over'
  ctx.setTransform(1, 0, 0, 1, 0, 0)
}

function drawGrid(ctx: CanvasRenderingContext2D, scene: VttScene, cam: Camera, w: number, h: number): void {
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, w, h)
  const g = scene.grid
  if (g.type === 'none' || g.size * cam.z < 6) return
  const x0 = -cam.x / cam.z
  const y0 = -cam.y / cam.z
  const x1 = x0 + w / cam.z
  const y1 = y0 + h / cam.z
  // the grid covers the map (or the visible area when there is no map)
  const bx0 = scene.mapWidth > 0 ? Math.max(x0, 0) : x0
  const by0 = scene.mapHeight > 0 ? Math.max(y0, 0) : y0
  const bx1 = scene.mapWidth > 0 ? Math.min(x1, scene.mapWidth) : x1
  const by1 = scene.mapHeight > 0 ? Math.min(y1, scene.mapHeight) : y1
  if (bx1 <= bx0 || by1 <= by0) return
  ctx.save()
  ctx.beginPath()
  ctx.rect(bx0 * cam.z + cam.x, by0 * cam.z + cam.y, (bx1 - bx0) * cam.z, (by1 - by0) * cam.z)
  ctx.clip()
  ctx.setTransform(cam.z, 0, 0, cam.z, cam.x, cam.y)
  ctx.strokeStyle = g.color
  ctx.globalAlpha = g.opacity
  ctx.lineWidth = 1 / cam.z
  ctx.beginPath()
  if (g.type === 'square') {
    const s = g.size
    for (let x = g.offsetX + Math.floor((bx0 - g.offsetX) / s) * s; x <= bx1; x += s) {
      ctx.moveTo(x, by0)
      ctx.lineTo(x, by1)
    }
    for (let y = g.offsetY + Math.floor((by0 - g.offsetY) / s) * s; y <= by1; y += s) {
      ctx.moveTo(bx0, y)
      ctx.lineTo(bx1, y)
    }
  } else {
    const r = g.size / Math.sqrt(3)
    const [c0, r0] = hexAt(g, bx0, by0)
    const [c1, r1] = hexAt(g, bx1, by1)
    if ((c1 - c0 + 3) * (r1 - r0 + 3) < 40000) {
      for (let row = r0 - 1; row <= r1 + 1; row++)
        for (let col = c0 - 1; col <= c1 + 1; col++) {
          const [cx, cy] = hexCenter(g, col, row)
          for (let k = 0; k < 6; k++) {
            const a = (Math.PI / 180) * (60 * k - 90)
            const px = cx + r * Math.cos(a)
            const py = cy + r * Math.sin(a)
            if (k === 0) ctx.moveTo(px, py)
            else ctx.lineTo(px, py)
          }
          ctx.closePath()
        }
    }
    void hexHeight
  }
  ctx.stroke()
  ctx.restore()
}

const TokenView = memo(function TokenView({
  worldId,
  t,
  cell,
  role,
  selected,
  current,
  icons,
  onPointerDown,
  onDoubleClick
}: {
  worldId: string
  t: VttToken
  cell: number
  role: 'gm' | 'players'
  selected: boolean
  current: boolean
  icons?: Record<string, string>
  onPointerDown?: (e: React.PointerEvent, token: VttToken) => void
  onDoubleClick?: (token: VttToken) => void
}): JSX.Element {
  const d = t.size * cell
  const initials = t.name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0] ?? '')
    .join('')
    .toUpperCase()
  return (
    <div
      data-token={t.id}
      aria-label={`Token ${t.name}`}
      onPointerDown={onPointerDown ? (e) => onPointerDown(e, t) : undefined}
      onDoubleClick={onDoubleClick ? () => onDoubleClick(t) : undefined}
      className={cn('absolute', role === 'gm' && 'cursor-grab active:cursor-grabbing', t.hidden && 'opacity-50')}
      style={{ left: t.x - d / 2, top: t.y - d / 2, width: d, height: d }}
    >
      {t.object ? (
        // object marker (dropped weapon, chest, key…): rounded square, icon in the token colour or a picture
        <div
          data-object={t.object}
          className={cn('relative h-full w-full overflow-hidden rounded-[24%] shadow-[0_2px_8px_rgba(0,0,0,0.6)]', t.hidden && 'outline-dashed')}
          style={{ border: `${Math.max(1.5, d * 0.07)}px solid ${t.color}`, background: 'rgba(14,16,24,0.88)', outlineColor: t.hidden ? '#fff' : undefined }}
        >
          {t.imagePath ? (
            <img src={assetUrl(worldId, t.imagePath)} alt="" draggable={false} className="pointer-events-none block" style={framedImgStyle(t.framing)} />
          ) : (
            <span className="flex h-full w-full items-center justify-center" style={{ color: t.color }}>
              <ObjectGlyph icon={t.object} size={d * 0.62} strokeWidth={2.2} />
            </span>
          )}
        </div>
      ) : (
      <div
        className={cn('relative h-full w-full overflow-hidden rounded-full shadow-[0_2px_8px_rgba(0,0,0,0.6)]', t.hidden && 'outline-dashed')}
        style={{ border: `${Math.max(2, d * 0.06)}px solid ${t.color}`, background: t.color, outlineColor: t.hidden ? '#fff' : undefined }}
      >
        {t.imagePath ? (
          <img src={assetUrl(worldId, t.imagePath)} alt="" draggable={false} className="pointer-events-none block" style={framedImgStyle(t.framing)} />
        ) : (
          <span className="flex h-full w-full items-center justify-center font-bold text-white" style={{ fontSize: d * 0.36, textShadow: '0 1px 2px rgba(0,0,0,0.7)' }}>
            {initials}
          </span>
        )}
      </div>
      )}
      {(selected || current) && (
        <div className={cn('pointer-events-none absolute', t.object ? 'rounded-[24%]' : 'rounded-full', current ? 'animate-pulse' : '')} style={{ inset: -d * 0.08, border: `${Math.max(2, d * 0.05)}px solid ${current ? '#ffd166' : 'hsl(var(--primary))'}` }} />
      )}
      {!t.object && t.showBars && t.bars.length > 0 && (
        <div className="pointer-events-none absolute left-[5%] right-[5%] grid" style={{ top: -d * 0.16 * t.bars.length - 2, gap: d * 0.02 }}>
          {t.bars.map((b, i) => {
            const pct = b.max > 0 ? Math.min(100, Math.max(0, (b.current / b.max) * 100)) : 0
            return (
              <div key={i} className="overflow-hidden rounded-full bg-black/70" style={{ height: d * 0.12 }} title={`${b.name}: ${b.current}/${b.max}`}>
                <div className="h-full" style={{ width: `${pct}%`, background: b.color }} />
              </div>
            )
          })}
        </div>
      )}
      {t.conditions.length > 0 && (
        <div data-conditions className="pointer-events-none absolute flex flex-wrap justify-end" style={{ right: -d * 0.1, bottom: -d * 0.05, maxWidth: d * 1.2, gap: d * 0.02 }}>
          {t.conditions.slice(0, t.conditions.length > 4 ? 3 : 4).map((c) =>
            icons?.[c] ? (
              <span key={c} data-condition={c} className="flex items-center justify-center rounded-full bg-black/80 leading-none ring-1 ring-amber-400/80" style={{ fontSize: Math.max(6, d * 0.15), width: Math.max(9, d * 0.24), height: Math.max(9, d * 0.24) }} title={c}>
                {icons[c]}
              </span>
            ) : (
              <span key={c} data-condition={c} className="rounded bg-amber-500 px-[0.3em] font-bold leading-tight text-black" style={{ fontSize: Math.max(5, d * 0.14) }} title={c}>
                {c.slice(0, 3)}
              </span>
            )
          )}
          {t.conditions.length > 4 && (
            <span className="rounded bg-black/80 px-[0.3em] font-bold leading-tight text-amber-300" style={{ fontSize: Math.max(5, d * 0.14) }} title={t.conditions.slice(3).join(', ')}>
              +{t.conditions.length - 3}
            </span>
          )}
        </div>
      )}
      <span
        className="pointer-events-none absolute left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-black/70 px-[0.4em] text-white"
        style={{ top: d + 2, fontSize: Math.max(6, d * 0.18) }}
      >
        {t.name}
      </span>
    </div>
  )
})

export const VttStage = forwardRef<HTMLDivElement, Props & React.HTMLAttributes<HTMLDivElement>>(function VttStage(
  {
    worldId,
    scene,
    viewer: role,
    cam,
    size,
    selectedTokens,
    currentTokenId,
    conditionIcons,
    draftFog,
    ruler,
    pings,
    showEditing,
    selectedWalls,
    selectedLights,
    selectedFog,
    selectedTemplates,
    selectedDrawings,
    draftTemplate,
    draftDrawing,
    trails,
    selectionBox,
    draftWall,
    onTokenPointerDown,
    onTokenDoubleClick,
    children,
    className,
    ...rest
  },
  ref
) {
  const gridRef = useRef<HTMLCanvasElement>(null)
  const tintRef = useRef<HTMLCanvasElement>(null)
  const overlayRef = useRef<HTMLCanvasElement>(null)
  const fogBuf = useRef<HTMLCanvasElement | null>(null)
  const darkBuf = useRef<HTMLCanvasElement | null>(null)
  const cell = scene.grid.size
  const sel = useMemo(() => new Set(selectedTokens ?? []), [selectedTokens])
  const selWalls = useMemo(() => new Set(selectedWalls ?? []), [selectedWalls])
  const selLights = useMemo(() => new Set(selectedLights ?? []), [selectedLights])
  const tokenMap = useMemo(() => new Map(scene.tokens.map((t) => [t.id, t])), [scene.tokens])

  // light sources (attached lights follow their token); visibility polygons only change with walls/lights/tokens
  const lights = useMemo(() => {
    if (!scene.lighting.enabled) return []
    const out: LitArea[] = []
    for (const l of scene.lights) {
      const p = lightPosition(l, tokenMap)
      if (!p) continue
      const r = l.radius * cell
      out.push({ x: p[0], y: p[1], r, poly: visibilityPolygon(p[0], p[1], r, scene.walls), color: l.color, intensity: l.intensity ?? 0.5 })
    }
    return out
  }, [scene.lighting.enabled, scene.lights, tokenMap, scene.walls, cell])

  useEffect(() => {
    const dpr = window.devicePixelRatio || 1
    const w = Math.max(1, Math.round(size.w * dpr))
    const h = Math.max(1, Math.round(size.h * dpr))
    const dcam = { x: cam.x * dpr, y: cam.y * dpr, z: cam.z * dpr }
    const grid = gridRef.current
    if (grid) {
      if (grid.width !== w || grid.height !== h) {
        grid.width = w
        grid.height = h
      }
      const ctx = grid.getContext('2d')
      if (ctx) drawGrid(ctx, scene, dcam, w, h)
    }
    const tint = tintRef.current
    if (tint) {
      if (tint.width !== w || tint.height !== h) {
        tint.width = w
        tint.height = h
      }
      const tctx = tint.getContext('2d')
      if (tctx) {
        if (scene.lighting.enabled) drawTint(tctx, lights, dcam, w, h)
        else tctx.clearRect(0, 0, w, h)
      }
    }
    const over = overlayRef.current
    if (!over) return
    if (over.width !== w || over.height !== h) {
      over.width = w
      over.height = h
    }
    const ctx = over.getContext('2d')
    if (!ctx) return
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, w, h)
    const buf = (r: React.MutableRefObject<HTMLCanvasElement | null>): CanvasRenderingContext2D | null => {
      if (!r.current) r.current = document.createElement('canvas')
      if (r.current.width !== w || r.current.height !== h) {
        r.current.width = w
        r.current.height = h
      }
      return r.current.getContext('2d')
    }
    if (scene.lighting.enabled) {
      const dctx = buf(darkBuf)
      if (dctx) {
        drawDarkness(dctx, scene.lighting.darkness, lights, dcam, w, h)
        ctx.globalAlpha = role === 'gm' ? 0.5 : 1
        ctx.drawImage(darkBuf.current!, 0, 0)
      }
    }
    if (scene.fog.enabled) {
      const fctx = buf(fogBuf)
      if (fctx) {
        drawFog(fctx, scene.fog.ops, draftFog, dcam, w, h)
        ctx.globalAlpha = role === 'gm' ? 0.55 : 1
        ctx.drawImage(fogBuf.current!, 0, 0)
      }
    }
    ctx.globalAlpha = 1
  }, [scene, cam, size, role, lights, draftFog])

  const world = { transform: `translate(${cam.x}px, ${cam.y}px) scale(${cam.z})`, transformOrigin: '0 0' }
  const toScreen = (x: number, y: number): [number, number] => [x * cam.z + cam.x, y * cam.z + cam.y]

  return (
    <div ref={ref} className={cn('relative h-full w-full touch-none select-none overflow-hidden bg-[#0b0d12]', className)} {...rest}>
      <div className="pointer-events-none absolute left-0 top-0" style={world}>
        {scene.mapPath && scene.mapWidth > 0 && <img src={assetUrl(worldId, scene.mapPath)} alt="" draggable={false} className="block max-w-none" style={{ width: scene.mapWidth, height: scene.mapHeight }} />}
      </div>
      <canvas ref={gridRef} className="pointer-events-none absolute inset-0 h-full w-full" />
      <div className="pointer-events-none absolute left-0 top-0" style={world}>
        <MarksLayer scene={scene} tokens={tokenMap} cell={cell} gm={role === 'gm'} selectedTemplates={selectedTemplates} selectedDrawings={selectedDrawings} draftTemplate={draftTemplate} draftDrawing={draftDrawing} />
      </div>
      <div className="absolute left-0 top-0" style={world}>
        {scene.tokens.map((t) => (
          <TokenView key={t.id} worldId={worldId} t={t} cell={cell} role={role} selected={sel.has(t.id)} current={t.id === currentTokenId} icons={conditionIcons} onPointerDown={onTokenPointerDown} onDoubleClick={onTokenDoubleClick} />
        ))}
      </div>
      <canvas ref={tintRef} data-light-tint className="pointer-events-none absolute inset-0 h-full w-full" style={{ mixBlendMode: 'overlay' }} />
      <canvas ref={overlayRef} className="pointer-events-none absolute inset-0 h-full w-full" />
      <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
        {showEditing &&
          scene.walls.map((wl) => {
            const [ax, ay] = toScreen(wl.c[0], wl.c[1])
            const [bx, by] = toScreen(wl.c[2], wl.c[3])
            const color = wl.door ? (wl.open ? '#06d6a0' : '#f4a261') : '#ef476f'
            const on = selWalls.has(wl.id)
            return (
              <g key={wl.id} data-wall={wl.id} data-selected={on || undefined}>
                {on && <line x1={ax} y1={ay} x2={bx} y2={by} stroke="#ffffff" strokeWidth={7} strokeLinecap="round" strokeOpacity={0.9} />}
                <line x1={ax} y1={ay} x2={bx} y2={by} stroke={color} strokeWidth={3} strokeDasharray={wl.door && wl.open ? '6 4' : undefined} strokeLinecap="round" />
                {wl.door && <circle cx={(ax + bx) / 2} cy={(ay + by) / 2} r={on ? 9 : 7} fill={color} stroke={on ? '#fff' : '#000'} strokeWidth={on ? 2.5 : 1} data-door={wl.id} />}
              </g>
            )
          })}
        {showEditing &&
          scene.lights.map((l) => {
            const p = lightPosition(l, tokenMap)
            if (!p) return null
            const [x, y] = toScreen(p[0], p[1])
            const on = selLights.has(l.id)
            const ring = <circle cx={x} cy={y} r={l.radius * cell * cam.z} fill={l.color} fillOpacity={0.06} stroke={l.color} strokeOpacity={0.5} strokeDasharray={l.tokenId ? '2 6' : '4 4'} />
            if (l.tokenId) {
              // attached: a small bulb on the token's rim (the token itself is what you click)
              const t = tokenMap.get(l.tokenId)!
              const off = (t.size * cell * cam.z) / 2 * 0.72
              return (
                <g key={l.id} data-light={l.id} data-attached>
                  {ring}
                  <circle cx={x - off} cy={y - off} r={5} fill={l.color} stroke="#000" strokeWidth={1.5} />
                </g>
              )
            }
            // free: a large, clearly clickable handle (hit radius is 16 px in VttCanvas)
            return (
              <g key={l.id} data-light={l.id} data-selected={on || undefined}>
                {ring}
                <circle cx={x} cy={y} r={14} fill={l.color} fillOpacity={on ? 0.35 : 0.2} stroke={on ? '#fff' : l.color} strokeOpacity={on ? 1 : 0.7} strokeWidth={on ? 2.5 : 1.5} />
                <circle cx={x} cy={y} r={6} fill={l.color} stroke="#000" strokeWidth={1.5} />
              </g>
            )
          })}
        {showEditing &&
          selectedFog &&
          selectedFog.length > 0 &&
          scene.fog.ops
            .filter((o) => selectedFog.includes(o.id))
            .map((o) => {
              const color = o.op === 'reveal' ? '#06d6a0' : '#ef476f'
              if (o.shape === 'rect') {
                const [ax, ay] = toScreen(o.points[0], o.points[1])
                const [bx, by] = toScreen(o.points[2], o.points[3])
                return (
                  <rect key={o.id} data-fog-selected={o.id} x={Math.min(ax, bx)} y={Math.min(ay, by)} width={Math.abs(bx - ax)} height={Math.abs(by - ay)} fill={color} fillOpacity={0.12} stroke={color} strokeWidth={2.5} strokeDasharray="8 5" />
                )
              }
              const pts = o.points.length === 2 ? [...o.points, o.points[0] + 0.01, o.points[1]] : o.points
              const line = pts.map((v, i) => (i % 2 === 0 ? v * cam.z + cam.x : v * cam.z + cam.y)).join(' ')
              return (
                <g key={o.id} data-fog-selected={o.id}>
                  <polyline points={line} fill="none" stroke={color} strokeOpacity={0.22} strokeWidth={o.radius * 2 * cam.z} strokeLinecap="round" strokeLinejoin="round" />
                  <polyline points={line} fill="none" stroke={color} strokeWidth={2} strokeDasharray="6 5" strokeLinecap="round" strokeLinejoin="round" />
                </g>
              )
            })}
        {selectionBox && (() => {
          const [ax, ay] = toScreen(selectionBox[0], selectionBox[1])
          const [bx, by] = toScreen(selectionBox[2], selectionBox[3])
          return <rect data-selection-box x={Math.min(ax, bx)} y={Math.min(ay, by)} width={Math.abs(bx - ax)} height={Math.abs(by - ay)} fill="hsl(var(--primary) / 0.12)" stroke="hsl(var(--primary))" strokeWidth={1.5} strokeDasharray="5 3" />
        })()}
        {draftWall && draftWall.length >= 4 && (
          <polyline points={draftWall.map((v, i) => (i % 2 === 0 ? v * cam.z + cam.x : v * cam.z + cam.y)).join(' ')} fill="none" stroke="#ef476f" strokeWidth={3} strokeDasharray="6 4" />
        )}
        {draftFog && draftFog.shape === 'rect' && (() => {
          const [ax, ay] = toScreen(draftFog.points[0], draftFog.points[1])
          const [bx, by] = toScreen(draftFog.points[2], draftFog.points[3])
          return <rect x={Math.min(ax, bx)} y={Math.min(ay, by)} width={Math.abs(bx - ax)} height={Math.abs(by - ay)} fill="none" stroke={draftFog.op === 'reveal' ? '#06d6a0' : '#ef476f'} strokeWidth={2} strokeDasharray="6 4" />
        })()}
        {ruler && ruler.points.length >= 4 && (
          <g>
            <polyline points={ruler.points.map((v, i) => (i % 2 === 0 ? v * cam.z + cam.x : v * cam.z + cam.y)).join(' ')} fill="none" stroke="#ffd166" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
            {/* waypoints */}
            {ruler.points.length > 4 &&
              ruler.points.map((v, idx) => {
                if (idx % 2 !== 0 || idx === 0 || idx >= ruler.points.length - 2) return null
                const [cx, cy] = toScreen(v, ruler.points[idx + 1])
                return <circle key={idx} cx={cx} cy={cy} r={5} fill="#ffd166" stroke="#000" strokeWidth={1.5} data-ruler-waypoint />
              })}
            {(() => {
              const [cx, cy] = toScreen(ruler.points[0], ruler.points[1])
              return <circle cx={cx} cy={cy} r={4} fill="#000" stroke="#ffd166" strokeWidth={2} />
            })()}
            {(() => {
              const n = ruler.points.length
              const [x, y] = toScreen(ruler.points[n - 2], ruler.points[n - 1])
              return (
                <g>
                  <rect x={x + 10} y={y - 30} width={ruler.label.length * 8 + 16} height={24} rx={6} fill="rgba(0,0,0,0.8)" />
                  <text x={x + 18} y={y - 13} fill="#ffd166" fontSize={14} fontWeight={700} data-ruler-label>
                    {ruler.label}
                  </text>
                </g>
              )
            })()}
          </g>
        )}
        <TemplateLabels scene={scene} tokens={tokenMap} cell={cell} toScreen={toScreen} selectedTemplates={selectedTemplates} draftTemplate={draftTemplate} />
        {trails && trails.length > 0 && <TrailLayer trails={trails} toScreen={toScreen} />}
        {pings?.map((p) => {
          const [x, y] = toScreen(p.x, p.y)
          // CSS animations start when the element appears (SVG <animate> would start at page load and look frozen)
          return (
            <g key={p.id} data-ping transform={`translate(${x} ${y})`} style={{ color: p.color }}>
              <circle className="vtt-ping-ring" r={36} fill="none" stroke="currentColor" strokeWidth={4} />
              <circle className="vtt-ping-ring vtt-ping-ring-2" r={36} fill="none" stroke="currentColor" strokeWidth={3} />
              <circle className="vtt-ping-ring vtt-ping-ring-3" r={36} fill="none" stroke="currentColor" strokeWidth={2} />
              <g className="vtt-ping-pin">
                <circle r={9} fill="currentColor" stroke="#000" strokeWidth={2} />
                <circle r={3} fill="#fff" />
              </g>
            </g>
          )
        })}
      </svg>
      {children}
    </div>
  )
})

/** Theater of the mind: backdrop + portraits + caption. */
const clampPct = (v: number): number => Math.min(100, Math.max(0, v))

export function TheaterStage({
  worldId,
  scene,
  viewer: role,
  onPortraitClick,
  onFrame,
  className
}: {
  worldId: string
  scene: VttScene
  viewer: 'gm' | 'players'
  onPortraitClick?: (id: string) => void
  /** GM only: dragging the backdrop pans it, the wheel zooms it (the framing is part of the scene). */
  onFrame?: (f: ImageFraming, done: boolean) => void
  className?: string
}): JSX.Element {
  const th = activeLayout(scene)
  const portraits = role === 'gm' ? th.portraits : th.portraits.filter((p) => !p.hidden)
  const boxRef = useRef<HTMLDivElement>(null)
  const imgRef = useRef<HTMLImageElement>(null)
  const drag = useRef<{ x: number; y: number; f: ImageFraming; id: number } | null>(null)
  const frame: ImageFraming = th.framing ?? { zoom: 1, focusX: 50, focusY: 50 }

  /** How many screen pixels of backdrop can scroll past the stage, per axis (at least a little, so it still moves). */
  const overflow = (zoom: number): [number, number] => {
    const box = boxRef.current
    const img = imgRef.current
    if (!box || !img || !img.naturalWidth) return [400, 300]
    const w = box.clientWidth
    const h = box.clientHeight
    const fit = th.fit === 'contain' ? Math.min(w / img.naturalWidth, h / img.naturalHeight) : Math.max(w / img.naturalWidth, h / img.naturalHeight)
    return [Math.max(60, img.naturalWidth * fit * zoom - w), Math.max(60, img.naturalHeight * fit * zoom - h)]
  }

  return (
    <div
      ref={boxRef}
      data-theater-stage
      className={cn('relative h-full w-full overflow-hidden bg-[#07080c]', onFrame && th.backgroundPath && 'cursor-grab active:cursor-grabbing', className)}
      onPointerDown={(e) => {
        if (!onFrame || !th.backgroundPath || e.button !== 0) return
        e.currentTarget.setPointerCapture(e.pointerId)
        drag.current = { x: e.clientX, y: e.clientY, f: frame, id: e.pointerId }
      }}
      onPointerMove={(e) => {
        const d = drag.current
        if (!d || !onFrame) return
        const [ox, oy] = overflow(d.f.zoom)
        onFrame({ zoom: d.f.zoom, focusX: clampPct(d.f.focusX - ((e.clientX - d.x) / ox) * 100), focusY: clampPct(d.f.focusY - ((e.clientY - d.y) / oy) * 100) }, false)
      }}
      onPointerUp={() => {
        if (drag.current && onFrame) onFrame(th.framing ?? frame, true)
        drag.current = null
      }}
      onPointerCancel={() => {
        drag.current = null
      }}
      onWheel={(e) => {
        if (!onFrame || !th.backgroundPath) return
        const zoom = Math.min(5, Math.max(1, frame.zoom * Math.exp(-e.deltaY * 0.0015)))
        onFrame({ ...frame, zoom: Math.round(zoom * 100) / 100 }, false)
      }}
    >
      {th.backgroundPath ? (
        <img ref={imgRef} src={assetUrl(worldId, th.backgroundPath)} alt="" draggable={false} data-theater-backdrop className="pointer-events-none absolute inset-0 h-full w-full select-none" style={framedImgStyle(th.framing, th.fit)} />
      ) : (
        role === 'gm' && <p className="absolute inset-0 flex items-center justify-center text-sm text-white/50">Escolha um cenário no painel "Cena" e arraste personagens da lista para o palco.</p>
      )}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-2/3 bg-gradient-to-t from-black/85 via-black/40 to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-[12%] flex items-end justify-center gap-[2%] px-[4%]">
        {portraits.map((p) => {
          const spot = th.spotlightId === p.id
          const dim = !!th.spotlightId && !spot
          return (
            <button
              key={p.id}
              type="button"
              data-portrait={p.id}
              data-hidden={p.hidden ? 'true' : undefined}
              disabled={role !== 'gm'}
              title={role === 'gm' ? (p.hidden ? `${p.name} (oculto dos jogadores) · clique para destacar` : 'Clique para destacar') : undefined}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => onPortraitClick?.(p.id)}
              className={cn('pointer-events-auto relative flex flex-col items-center gap-2 transition-all duration-300', dim && 'scale-90 opacity-50 grayscale-[40%]', spot && 'scale-110', p.hidden && 'opacity-40')}
              style={{ width: `${Math.min(22, 80 / Math.max(1, portraits.length))}%` }}
            >
              <div className={cn('aspect-[3/4] w-full overflow-hidden rounded-xl border-2 bg-black shadow-2xl', spot ? 'border-amber-300 shadow-amber-300/30' : 'border-white/30', p.hidden && 'border-dashed')}>
                {p.imagePath ? (
                  <img src={assetUrl(worldId, p.imagePath)} alt={p.name} draggable={false} className="block" style={framedImgStyle(p.framing)} />
                ) : (
                  <span className="flex h-full w-full items-center justify-center text-4xl font-bold text-white/60">{p.name.slice(0, 1)}</span>
                )}
              </div>
              {p.hidden && (
                <span className="absolute right-1 top-1 rounded-full bg-black/80 p-1 text-white" aria-hidden="true">
                  <EyeOff className="size-3.5" />
                </span>
              )}
              <span className={cn('rounded px-2 py-0.5 text-center font-display font-bold text-white', spot ? 'bg-amber-400/90 text-black' : 'bg-black/60')} style={{ fontSize: 'clamp(11px, 1.4vw, 22px)' }}>
                {p.name}
              </span>
            </button>
          )
        })}
      </div>
      {th.caption && (
        <p className="pointer-events-none absolute inset-x-[8%] bottom-[3%] text-center font-display italic text-white/90" style={{ fontSize: 'clamp(12px, 1.6vw, 26px)', textShadow: '0 2px 6px rgba(0,0,0,0.9)' }}>
          {th.caption}
        </p>
      )}
    </div>
  )
}
