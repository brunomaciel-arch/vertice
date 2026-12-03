import type { CSSProperties } from 'react'
import type { ImageFraming } from '@shared/types'
import { DEFAULT_FRAMING } from '@shared/image-framing'

/**
 * CSS for an <img> filling a box with `overflow: hidden`. object-position does the crop and a scale around the
 * same focus point does the zoom — equivalent to placing a (zoom × cover) image at (box − image) × focus, so a
 * framing looks the same in any box size (small avatar, card, banner).
 */
export function framedImgStyle(framing: ImageFraming | null | undefined, fit: 'cover' | 'contain' = 'cover'): CSSProperties {
  const f = framing ?? DEFAULT_FRAMING
  const origin = `${f.focusX}% ${f.focusY}%`
  return {
    width: '100%',
    height: '100%',
    objectFit: fit,
    objectPosition: origin,
    ...(f.zoom !== 1 ? { transform: `scale(${f.zoom})`, transformOrigin: origin } : {})
  }
}
