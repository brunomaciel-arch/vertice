import type { VttGrid, VttLight, VttToken, VttWall } from '@shared/types'

/*
 * Grid math and 2D visibility for the VTT. All coordinates are map pixels.
 * Hex grids are "pointy-top": grid.size is the hex width; rows are 3/4 of the hex height apart and odd rows shift
 * half a hex to the right.
 */

const SQRT3 = Math.sqrt(3)
export const hexHeight = (size: number): number => (size * 2) / SQRT3

/** Center of a hex given offset coordinates (col, row). */
export function hexCenter(grid: VttGrid, col: number, row: number): [number, number] {
  const w = grid.size
  const h = hexHeight(w)
  return [grid.offsetX + col * w + (row & 1 ? w / 2 : 0) + w / 2, grid.offsetY + row * h * 0.75 + h / 2]
}

/** Offset coordinates of the hex that contains a point (via cube rounding). */
export function hexAt(grid: VttGrid, x: number, y: number): [number, number] {
  const w = grid.size
  const r = w / SQRT3 // hex radius (center to corner)
  const px = x - grid.offsetX - w / 2
  const py = y - grid.offsetY - r
  const q = ((SQRT3 / 3) * px - (1 / 3) * py) / r
  const rr = ((2 / 3) * py) / r
  let cx = q
  let cz = rr
  let cy = -cx - cz
  let rx = Math.round(cx)
  let ry = Math.round(cy)
  let rz = Math.round(cz)
  const dx = Math.abs(rx - cx)
  const dy = Math.abs(ry - cy)
  const dz = Math.abs(rz - cz)
  if (dx > dy && dx > dz) rx = -ry - rz
  else if (dy > dz) ry = -rx - rz
  else rz = -rx - ry
  void ry
  cx = rx
  cz = rz
  const row = cz
  const col = cx + (row - (row & 1)) / 2
  return [col, row]
}

function hexToCube(col: number, row: number): [number, number, number] {
  const x = col - (row - (row & 1)) / 2
  const z = row
  return [x, -x - z, z]
}

/** Snap a token center: square grids snap to cell centers (odd sizes) or corners (even sizes). */
export function snap(grid: VttGrid, x: number, y: number, sizeCells: number): [number, number] {
  if (grid.type === 'none') return [x, y]
  if (grid.type === 'hex') {
    const [c, r] = hexAt(grid, x, y)
    return hexCenter(grid, c, r)
  }
  const s = grid.size
  const odd = Math.round(sizeCells) % 2 === 1 || sizeCells < 1
  const fx = (x - grid.offsetX) / s
  const fy = (y - grid.offsetY) / s
  if (odd) return [grid.offsetX + (Math.floor(fx) + 0.5) * s, grid.offsetY + (Math.floor(fy) + 0.5) * s]
  return [grid.offsetX + Math.round(fx) * s, grid.offsetY + Math.round(fy) * s]
}

/** Distance along a path, in cells and in real units. Square: diagonal moves count as one cell (cells) and true length (units). */
export function measure(grid: VttGrid, points: number[]): { cells: number; units: number } {
  let cells = 0
  let px = 0
  for (let i = 2; i + 1 < points.length; i += 2) {
    const x0 = points[i - 2]
    const y0 = points[i - 1]
    const x1 = points[i]
    const y1 = points[i + 1]
    px += Math.hypot(x1 - x0, y1 - y0)
    if (grid.type === 'hex') {
      const a = hexToCube(...hexAt(grid, x0, y0))
      const b = hexToCube(...hexAt(grid, x1, y1))
      cells += Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]))
    } else {
      cells += Math.round(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) / grid.size)
    }
  }
  const units = grid.type === 'hex' ? cells * grid.unitsPerCell : (px / grid.size) * grid.unitsPerCell
  return { cells, units }
}

// formatters are costly to create: one of each, reused
const FMT_1 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 })
const FMT_0 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 })

export function formatUnits(n: number, unit: string): string {
  return `${(n < 10 ? FMT_1 : FMT_0).format(n)} ${unit}`
}

/* ------------------------------- visibility ------------------------------- */

type Seg = [number, number, number, number]

/**
 * Polygon visible from (ox, oy) within a square of half-size `radius`, blocked by walls (and closed doors).
 * Classic ray casting at every segment endpoint (± a tiny angle). Points are flattened [x0, y0, x1, y1…].
 */
export function visibilityPolygon(ox: number, oy: number, radius: number, walls: VttWall[]): number[] {
  // segments as flat numbers: x1, y1, dx, dy (the light's square first, then the walls that touch it)
  const segs: number[] = [ox - radius, oy - radius, 2 * radius, 0, ox + radius, oy - radius, 0, 2 * radius, ox + radius, oy + radius, -2 * radius, 0, ox - radius, oy + radius, 0, -2 * radius]
  for (const w of walls) {
    if (w.door && w.open) continue
    const [x1, y1, x2, y2] = w.c
    // only walls that touch the light's square matter
    if (Math.max(x1, x2) < ox - radius || Math.min(x1, x2) > ox + radius || Math.max(y1, y2) < oy - radius || Math.min(y1, y2) > oy + radius) continue
    segs.push(x1, y1, x2 - x1, y2 - y1)
  }
  const n = segs.length / 4
  if (n === 4) return [ox - radius, oy - radius, ox + radius, oy - radius, ox + radius, oy + radius, ox - radius, oy + radius]
  const hits: Array<[number, number, number]> = []
  // a ray at every segment endpoint, and a hair to each side of it
  for (let k = 0; k < n; k++) {
    const b = k * 4
    for (let e = 0; e < 2; e++) {
      const a0 = Math.atan2(segs[b + 1] + e * segs[b + 3] - oy, segs[b] + e * segs[b + 2] - ox)
      for (let d = -1; d <= 1; d++) {
        const a = a0 + d * 1e-4
        const dx = Math.cos(a)
        const dy = Math.sin(a)
        let best = Infinity
        for (let q = 0; q < n; q++) {
          const c = q * 4
          const sx = segs[c + 2]
          const sy = segs[c + 3]
          const den = dx * sy - dy * sx
          if (Math.abs(den) < 1e-9) continue
          const px = segs[c] - ox
          const py = segs[c + 1] - oy
          const t = (px * sy - py * sx) / den
          if (t < 0 || t >= best) continue
          const u = (px * dy - py * dx) / den
          if (u < -1e-9 || u > 1 + 1e-9) continue
          best = t
        }
        if (best < Infinity) hits.push([a, ox + dx * best, oy + dy * best])
      }
    }
  }
  hits.sort((p, q) => p[0] - q[0])
  const out: number[] = []
  for (const [, x, y] of hits) out.push(x, y)
  return out
}

/** Distance from a point to a segment (for picking walls). */
export function distToSegment(px: number, py: number, s: Seg): number {
  const [x1, y1, x2, y2] = s
  const dx = x2 - x1
  const dy = y2 - y1
  const len = dx * dx + dy * dy
  const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / len))
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy))
}

/** Where a light shines: on its token when attached (null if that token is not in the list, e.g. hidden for players). */
export function lightPosition(l: VttLight, tokens: Map<string, VttToken>): [number, number] | null {
  if (!l.tokenId) return [l.x, l.y]
  const t = tokens.get(l.tokenId)
  return t ? [t.x, t.y] : null
}

/** Every wall reachable from `startId` through shared endpoints (a drawn chain, a room outline…). */
export function connectedWalls(walls: VttWall[], startId: string, eps = 0.5): string[] {
  const key = (x: number, y: number): string => `${Math.round(x / eps)}:${Math.round(y / eps)}`
  const byPoint = new Map<string, VttWall[]>()
  for (const w of walls)
    for (const k of [key(w.c[0], w.c[1]), key(w.c[2], w.c[3])]) {
      const list = byPoint.get(k)
      if (list) list.push(w)
      else byPoint.set(k, [w])
    }
  const start = walls.find((w) => w.id === startId)
  if (!start) return []
  const seen = new Set<string>([start.id])
  const queue = [start]
  while (queue.length) {
    const w = queue.pop()!
    for (const k of [key(w.c[0], w.c[1]), key(w.c[2], w.c[3])])
      for (const n of byPoint.get(k) ?? [])
        if (!seen.has(n.id)) {
          seen.add(n.id)
          queue.push(n)
        }
  }
  return walls.filter((w) => seen.has(w.id)).map((w) => w.id)
}
