import type { MapPoint, MapScale } from '@shared/types'

export const pathLength = (pts: MapPoint[]): number => pts.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]), 0)

/** Shoelace formula, in squared image pixels. */
export function polygonArea(pts: MapPoint[]): number {
  let a = 0
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i]
    const [x2, y2] = pts[(i + 1) % pts.length]
    a += x1 * y2 - x2 * y1
  }
  return Math.abs(a) / 2
}

export function centroid(pts: MapPoint[]): MapPoint {
  const n = Math.max(1, pts.length)
  return [pts.reduce((s, p) => s + p[0], 0) / n, pts.reduce((s, p) => s + p[1], 0) / n]
}

/** The point halfway along a polyline. */
export function midpoint(pts: MapPoint[]): MapPoint {
  const total = pathLength(pts)
  let walked = 0
  for (let i = 1; i < pts.length; i++) {
    const seg = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])
    if (walked + seg >= total / 2 && seg > 0) {
      const t = (total / 2 - walked) / seg
      return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t]
    }
    walked += seg
  }
  return pts[0] ?? [0, 0]
}

const nf = (max: number): Intl.NumberFormat => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: max })

export function formatDistance(px: number, scale: MapScale): string {
  if (!scale.unitsPerPixel) return `${nf(0).format(px)} px`
  const v = px * scale.unitsPerPixel
  return `${nf(v < 10 ? 2 : v < 100 ? 1 : 0).format(v)} ${scale.unit}`
}

export function formatArea(px2: number, scale: MapScale): string {
  if (!scale.unitsPerPixel) return `${nf(0).format(px2)} px²`
  const v = px2 * scale.unitsPerPixel * scale.unitsPerPixel
  return `${nf(v < 10 ? 2 : v < 100 ? 1 : 0).format(v)} ${scale.unit}²`
}
