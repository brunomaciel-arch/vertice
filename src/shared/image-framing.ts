import type { ImageFraming } from './types'

export const DEFAULT_FRAMING: ImageFraming = { zoom: 1, focusX: 50, focusY: 50 }

const clamp = (v: unknown, min: number, max: number, fallback: number): number => {
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback
}

/** Validated framing, or null when missing or equal to the default (nothing to store). */
export function normalizeFraming(raw: unknown): ImageFraming | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const f = { zoom: Math.round(clamp(r.zoom, 1, 5, 1) * 100) / 100, focusX: Math.round(clamp(r.focusX, 0, 100, 50) * 10) / 10, focusY: Math.round(clamp(r.focusY, 0, 100, 50) * 10) / 10 }
  return isDefaultFraming(f) ? null : f
}

export const isDefaultFraming = (f: ImageFraming | null | undefined): boolean => !f || (f.zoom === 1 && f.focusX === 50 && f.focusY === 50)
