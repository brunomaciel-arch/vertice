import { useState } from 'react'
import type { WorldMeta } from '@shared/types'
import { assetUrl, cn } from '@renderer/lib/utils'
import { framedImgStyle } from '@renderer/lib/framing'

function hueFrom(id: string): number {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 360
  return h
}

interface Props {
  world: Pick<WorldMeta, 'id' | 'name' | 'coverAssetPath' | 'updatedAt'> & { coverFraming?: WorldMeta['coverFraming'] }
  className?: string
  letterClassName?: string
}

/** The world's cover image, or a generated tactical-grid placeholder with the initial letter. */
export function WorldCover({ world, className, letterClassName }: Props): JSX.Element {
  const [failed, setFailed] = useState<string | null>(null)
  const src = world.coverAssetPath ? assetUrl(world.id, world.coverAssetPath, world.updatedAt) : null

  if (src && failed !== src) {
    return (
      <div className={cn('overflow-hidden', className)}>
        <img src={src} alt="" draggable={false} onError={() => setFailed(src)} className="block" style={framedImgStyle(world.coverFraming)} />
      </div>
    )
  }
  const hue = hueFrom(world.id)
  return (
    <div
      aria-hidden="true"
      className={cn('tactical-grid flex items-center justify-center', className)}
      style={{ backgroundColor: `hsl(${hue} 40% 14%)` }}
    >
      <span
        className={cn('font-display text-4xl font-bold', letterClassName)}
        style={{ color: `hsl(${hue} 70% 70%)` }}
      >
        {world.name.trim().charAt(0).toUpperCase() || '?'}
      </span>
    </div>
  )
}
