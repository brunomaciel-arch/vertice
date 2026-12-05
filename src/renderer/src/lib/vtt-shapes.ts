import type { VttDrawing, VttTemplate, VttToken } from '@shared/types'
import { distToSegment } from '@renderer/lib/vtt-geometry'

/*
 * Geometry of areas of effect (templates) and freehand marks, in map pixels.
 * Cone and line start at their origin and point along `angle` (degrees, 0 = right, clockwise on screen);
 * burst is a circle around its center; emanation is a circle around a token, counted from the token's edge.
 */

const rad = (deg: number): number => (deg * Math.PI) / 180

/** Where the template sits: an emanation follows its token (null if that token is not in the list). */
export function templateOrigin(t: VttTemplate, tokens: Map<string, VttToken>): [number, number] | null {
  if (!t.tokenId) return [t.x, t.y]
  const tok = tokens.get(t.tokenId)
  return tok ? [tok.x, tok.y] : null
}

/** Radius (burst, emanation) or length (cone, line) in pixels. */
export function templateReach(t: VttTemplate, cell: number, tokens: Map<string, VttToken>): number {
  const base = t.size * cell
  if (t.kind === 'emanation' && t.tokenId) {
    const tok = tokens.get(t.tokenId)
    if (tok) return base + (tok.size * cell) / 2
  }
  return base
}

/** SVG path of the template's area. */
export function templatePath(t: VttTemplate, cell: number, tokens: Map<string, VttToken>): string | null {
  const o = templateOrigin(t, tokens)
  if (!o) return null
  const [x, y] = o
  const r = templateReach(t, cell, tokens)
  if (t.kind === 'burst' || t.kind === 'emanation') return `M${x - r},${y} a${r},${r} 0 1,0 ${r * 2},0 a${r},${r} 0 1,0 ${-r * 2},0 Z`
  const a = rad(t.angle)
  if (t.kind === 'cone') {
    const half = rad(Math.min(359.9, t.spread) / 2)
    const x1 = x + r * Math.cos(a - half)
    const y1 = y + r * Math.sin(a - half)
    const x2 = x + r * Math.cos(a + half)
    const y2 = y + r * Math.sin(a + half)
    return `M${x},${y} L${x1},${y1} A${r},${r} 0 ${half * 2 > Math.PI ? 1 : 0},1 ${x2},${y2} Z`
  }
  // line: a rectangle `width` cells wide along the direction
  const hw = (t.width * cell) / 2
  const dx = Math.cos(a)
  const dy = Math.sin(a)
  const nx = -dy * hw
  const ny = dx * hw
  return `M${x + nx},${y + ny} L${x + dx * r + nx},${y + dy * r + ny} L${x + dx * r - nx},${y + dy * r - ny} L${x - nx},${y - ny} Z`
}

/** Point the GM drags to aim/resize: the tip of a cone or line, the right edge of a circle. */
export function templateHandle(t: VttTemplate, cell: number, tokens: Map<string, VttToken>): [number, number] | null {
  const o = templateOrigin(t, tokens)
  if (!o) return null
  const r = templateReach(t, cell, tokens)
  if (t.kind === 'burst' || t.kind === 'emanation') return [o[0] + r, o[1]]
  return [o[0] + r * Math.cos(rad(t.angle)), o[1] + r * Math.sin(rad(t.angle))]
}

export function pointInTemplate(t: VttTemplate, px: number, py: number, cell: number, tokens: Map<string, VttToken>): boolean {
  const o = templateOrigin(t, tokens)
  if (!o) return false
  const [x, y] = o
  const r = templateReach(t, cell, tokens)
  const dx = px - x
  const dy = py - y
  const d = Math.hypot(dx, dy)
  if (t.kind === 'burst' || t.kind === 'emanation') return d <= r
  const a = rad(t.angle)
  if (t.kind === 'cone') {
    if (d > r) return false
    if (d === 0) return true
    let diff = Math.atan2(dy, dx) - a
    diff = Math.atan2(Math.sin(diff), Math.cos(diff))
    return Math.abs(diff) <= rad(t.spread) / 2
  }
  const along = dx * Math.cos(a) + dy * Math.sin(a)
  const across = -dx * Math.sin(a) + dy * Math.cos(a)
  return along >= 0 && along <= r && Math.abs(across) <= (t.width * cell) / 2
}

/** Is the point on the stroke (with `tol` extra pixels of slack)? */
export function hitDrawing(d: VttDrawing, x: number, y: number, tol: number): boolean {
  const reach = d.width / 2 + tol
  for (let i = 2; i < d.points.length; i += 2) if (distToSegment(x, y, [d.points[i - 2], d.points[i - 1], d.points[i], d.points[i + 1]]) <= reach) return true
  return false
}

/** Drops points closer than `minDist` to the previous kept one (keeps the stroke light to store). */
export function simplifyStroke(points: number[], minDist: number): number[] {
  if (points.length <= 4) return points
  const out = [points[0], points[1]]
  for (let i = 2; i < points.length - 2; i += 2) {
    if (Math.hypot(points[i] - out[out.length - 2], points[i + 1] - out[out.length - 1]) >= minDist) out.push(points[i], points[i + 1])
  }
  out.push(points[points.length - 2], points[points.length - 1])
  return out
}

export const TEMPLATE_LABEL: Record<VttTemplate['kind'], string> = {
  cone: 'Cone',
  burst: 'Círculo de estouro',
  emanation: 'Emanação',
  line: 'Linha'
}
