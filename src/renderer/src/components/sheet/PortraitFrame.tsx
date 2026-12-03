import { useEffect, useRef, useState } from 'react'
import type { ImageFraming } from '@shared/types'
import { framedImgStyle } from '@renderer/lib/framing'
import { cn } from '@renderer/lib/utils'

export type Framing = ImageFraming

const ASPECT = { square: '1 / 1', tall: '3 / 4', wide: '4 / 3' } as const

/**
 * Image cropped in a frame with zoom and focus point. When editable: drag to reposition, mouse wheel to zoom.
 * `aspect` is a named shape or any CSS aspect-ratio ("16 / 9").
 */
export function FramedImage({
  src,
  alt,
  framing,
  aspect,
  fit = 'cover',
  editable,
  onChange,
  className
}: {
  src: string
  alt: string
  framing: Framing
  aspect: keyof typeof ASPECT | string
  fit?: 'cover' | 'contain'
  editable: boolean
  onChange: (f: Framing) => void
  className?: string
}): JSX.Element {
  const boxRef = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState({ w: 0, h: 0 })
  const [natural, setNatural] = useState({ w: 0, h: 0 })
  const drag = useRef<{ x: number; y: number; fx: number; fy: number } | null>(null)
  const latest = useRef({ framing, onChange })
  latest.current = { framing, onChange }

  useEffect(() => {
    const el = boxRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }))
    ro.observe(el)
    setBox({ w: el.clientWidth, h: el.clientHeight })
    return () => ro.disconnect()
  }, [])

  // wheel zoom needs a non-passive listener so the page does not scroll
  useEffect(() => {
    const el = boxRef.current
    if (!el || !editable) return
    const onWheel = (e: WheelEvent): void => {
      e.preventDefault()
      const { framing: f, onChange: change } = latest.current
      const zoom = Math.min(5, Math.max(1, Math.round(f.zoom * Math.exp(-e.deltaY * 0.0015) * 100) / 100))
      if (zoom !== f.zoom) change({ ...f, zoom })
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [editable])

  // rendered image size, to turn a mouse drag into a focus change that follows the pointer
  const ready = box.w > 0 && natural.w > 0
  const base = ready ? (fit === 'cover' ? Math.max : Math.min)(box.w / natural.w, box.h / natural.h) : 1
  const rw = natural.w * base * framing.zoom
  const rh = natural.h * base * framing.zoom

  return (
    <div
      ref={boxRef}
      style={{ aspectRatio: aspect in ASPECT ? ASPECT[aspect as keyof typeof ASPECT] : aspect }}
      className={cn('relative w-full touch-none select-none overflow-hidden rounded-lg border bg-muted', editable && 'cursor-grab active:cursor-grabbing', className)}
      title={editable ? 'Arraste para posicionar · roda do mouse para zoom' : undefined}
      onPointerDown={(e) => {
        if (!editable || e.button !== 0) return
        e.currentTarget.setPointerCapture(e.pointerId)
        drag.current = { x: e.clientX, y: e.clientY, fx: framing.focusX, fy: framing.focusY }
      }}
      onPointerMove={(e) => {
        const d = drag.current
        if (!d || !ready) return
        const ox = Math.abs(rw - box.w)
        const oy = Math.abs(rh - box.h)
        const sx = rw > box.w ? -1 : 1
        const sy = rh > box.h ? -1 : 1
        const focusX = ox > 0.5 ? Math.min(100, Math.max(0, d.fx + sx * ((e.clientX - d.x) / ox) * 100)) : framing.focusX
        const focusY = oy > 0.5 ? Math.min(100, Math.max(0, d.fy + sy * ((e.clientY - d.y) / oy) * 100)) : framing.focusY
        onChange({ ...framing, focusX: Math.round(focusX * 10) / 10, focusY: Math.round(focusY * 10) / 10 })
      }}
      onPointerUp={() => (drag.current = null)}
      onPointerCancel={() => (drag.current = null)}
    >
      <img
        src={src}
        alt={alt}
        draggable={false}
        onLoad={(e) => setNatural({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
        className="pointer-events-none block"
        style={framedImgStyle(framing, fit)}
      />
    </div>
  )
}

/** Sheet portrait (named shapes only). */
export function PortraitFrame(props: Omit<Parameters<typeof FramedImage>[0], 'aspect'> & { aspect: keyof typeof ASPECT }): JSX.Element {
  return <FramedImage {...props} />
}
