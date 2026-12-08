import { memo } from 'react'
import type { TrailStroke, VttDrawing, VttScene, VttTemplate, VttToken } from '@shared/types'
import { formatUnits } from '@renderer/lib/vtt-geometry'
import { templateHandle, templateOrigin, templatePath, templateReach } from '@renderer/lib/vtt-shapes'

/** Areas of effect and freehand marks, drawn in map coordinates (inside the world-transformed layer). */
export const MarksLayer = memo(function MarksLayer({
  scene,
  tokens,
  cell,
  gm,
  selectedTemplates,
  selectedDrawings,
  draftTemplate,
  draftDrawing
}: {
  scene: VttScene
  tokens: Map<string, VttToken>
  cell: number
  gm: boolean
  selectedTemplates?: string[]
  selectedDrawings?: string[]
  draftTemplate?: VttTemplate | null
  draftDrawing?: VttDrawing | null
}): JSX.Element | null {
  if (scene.templates.length === 0 && scene.drawings.length === 0 && !draftTemplate && !draftDrawing) return null
  return (
    <svg className="pointer-events-none absolute left-0 top-0 overflow-visible" width={1} height={1} aria-hidden="true">
      <TemplatesLayer templates={scene.templates} tokens={tokens} cell={cell} selected={selectedTemplates} draft={draftTemplate} />
      <DrawingsLayer drawings={scene.drawings} gm={gm} selected={selectedDrawings} draft={draftDrawing} />
    </svg>
  )
})

// split so that moving a token (a new token map) does not redraw the strokes, and a stroke being drawn does not
// redraw the areas

const TemplatesLayer = memo(function TemplatesLayer({ templates, tokens, cell, selected, draft }: { templates: VttTemplate[]; tokens: Map<string, VttToken>; cell: number; selected?: string[]; draft?: VttTemplate | null }): JSX.Element {
  const sel = new Set(selected ?? [])
  const list = draft ? [...templates, draft] : templates
  return (
    <g>
      {list.map((t) => {
        const d = templatePath(t, cell, tokens)
        if (!d) return null
        const on = sel.has(t.id)
        return (
          <g key={t.id} data-template={t.id} data-kind={t.kind} data-selected={on || undefined} opacity={t.hidden ? 0.55 : 1}>
            <path d={d} fill={t.color} fillOpacity={0.22} stroke={on ? '#ffffff' : t.color} strokeWidth={on ? 3 : 2} strokeDasharray={t.hidden ? '8 6' : undefined} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
          </g>
        )
      })}
    </g>
  )
})

const DrawingsLayer = memo(function DrawingsLayer({ drawings, gm, selected, draft }: { drawings: VttDrawing[]; gm: boolean; selected?: string[]; draft?: VttDrawing | null }): JSX.Element {
  const sel = new Set(selected ?? [])
  return (
    <g>
      {drawings.map((d) => (
        <DrawingPath key={d.id} d={d} gm={gm} on={sel.has(d.id)} />
      ))}
      {draft && <DrawingPath d={draft} gm={gm} on={false} />}
    </g>
  )
})

const DrawingPath = memo(function DrawingPath({ d, gm, on }: { d: VttDrawing; gm: boolean; on: boolean }): JSX.Element {
  const pts = d.points.join(' ')
  return (
    <g data-drawing={d.id} data-selected={on || undefined} opacity={d.hidden ? (gm ? 0.45 : 0) : 1}>
      {on && <polyline points={pts} fill="none" stroke="#ffffff" strokeWidth={d.width + 6} strokeLinecap="round" strokeLinejoin="round" strokeOpacity={0.85} />}
      <polyline points={pts} fill="none" stroke={d.color} strokeWidth={d.width} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={d.hidden ? `${d.width * 2} ${d.width * 1.5}` : undefined} />
    </g>
  )
})

/** Screen-space extras: size labels and, for the selected template, the aim/resize handle. */
export function TemplateLabels({
  scene,
  tokens,
  cell,
  toScreen,
  selectedTemplates,
  draftTemplate
}: {
  scene: VttScene
  tokens: Map<string, VttToken>
  cell: number
  toScreen: (x: number, y: number) => [number, number]
  selectedTemplates?: string[]
  draftTemplate?: VttTemplate | null
}): JSX.Element {
  const list = draftTemplate ? [...scene.templates, draftTemplate] : scene.templates
  const sel = new Set(selectedTemplates ?? [])
  const units = (cells: number): string => formatUnits(cells * scene.grid.unitsPerCell, scene.grid.unit)
  return (
    <g>
      {list.map((t) => {
        const isSel = sel.has(t.id) || t === draftTemplate
        // only selected areas, the one being drawn and named ranges have something on screen
        if (!isSel && !t.label) return null
        const o = templateOrigin(t, tokens)
        const h = templateHandle(t, cell, tokens)
        if (!o || !h) return null
        const [hx, hy] = toScreen(h[0], h[1])
        const [ox, oy] = toScreen(o[0], o[1])
        const label = isSel ? (t.label ? `${t.label} · ` : '') + (t.kind === 'line' ? `${units(t.size)} × ${units(t.width)}` : units(t.size)) : ''
        // label beside the tip (cone, line) or at the center (circles)
        const [lx, ly] = t.kind === 'burst' || t.kind === 'emanation' ? [ox, oy] : [hx, hy]
        return (
          <g key={t.id}>
            {(isSel || t === draftTemplate) && (
              <text data-template-label x={lx} y={ly - 10} textAnchor="middle" className="fill-white font-bold" style={{ fontSize: 13, paintOrder: 'stroke', stroke: '#000', strokeWidth: 4 }}>
                {label}
              </text>
            )}
            {t.label && (t.kind === 'burst' || t.kind === 'emanation') && !isSel && (
              <text data-template-name={t.label} x={ox} y={toScreen(o[0], o[1] - templateReach(t, cell, tokens))[1] - 4} textAnchor="middle" className="font-semibold" style={{ fontSize: 11, fill: t.color, paintOrder: 'stroke', stroke: '#000', strokeWidth: 3 }}>
                {t.label}
              </text>
            )}
            {sel.has(t.id) && <circle data-template-handle={t.id} cx={hx} cy={hy} r={7} fill="#ffffff" stroke={t.color} strokeWidth={3} />}
          </g>
        )
      })}
    </g>
  )
}

const TRAIL_LIFE = 900

/** Laser-pointer strokes: each segment fades with the age of its newer point. */
export function TrailLayer({ trails, toScreen }: { trails: TrailStroke[]; toScreen: (x: number, y: number) => [number, number] }): JSX.Element {
  return (
    <g data-trail-layer>
      {trails.map((tr) => {
        const segs: JSX.Element[] = []
        const p = tr.points
        for (let i = 3; i < p.length; i += 3) {
          const age = p[i + 2]
          const k = Math.max(0, 1 - age / TRAIL_LIFE)
          if (k <= 0) continue
          const [ax, ay] = toScreen(p[i - 3], p[i - 2])
          const [bx, by] = toScreen(p[i], p[i + 1])
          segs.push(
            <g key={i}>
              <line x1={ax} y1={ay} x2={bx} y2={by} stroke={tr.color} strokeWidth={tr.width * 3 * (0.5 + k / 2)} strokeOpacity={0.25 * k} strokeLinecap="round" />
              <line x1={ax} y1={ay} x2={bx} y2={by} stroke={tr.color} strokeWidth={tr.width * (0.4 + 0.6 * k)} strokeOpacity={k} strokeLinecap="round" />
            </g>
          )
        }
        const n = p.length
        const head = n >= 3 && p[n - 1] < 120 ? toScreen(p[n - 3], p[n - 2]) : null
        return (
          <g key={tr.id} data-trail={tr.id}>
            {segs}
            {head && <circle cx={head[0]} cy={head[1]} r={tr.width * 1.4} fill="#ffffff" stroke={tr.color} strokeWidth={tr.width} style={{ filter: `drop-shadow(0 0 ${tr.width * 2}px ${tr.color})` }} />}
          </g>
        )
      })}
    </g>
  )
}

export { TRAIL_LIFE }
