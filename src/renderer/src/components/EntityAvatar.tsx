import { useState } from 'react'
import type { Entity } from '@shared/types'
import { typeInfo } from '@renderer/lib/entity-meta'
import { assetUrl, cn } from '@renderer/lib/utils'
import { framedImgStyle } from '@renderer/lib/framing'

interface Props {
  entity: Pick<Entity, 'type' | 'avatarAssetPath' | 'color' | 'worldId' | 'updatedAt'> & { avatarFraming?: Entity['avatarFraming'] }
  className?: string
}

/** Entity avatar image, or a colored badge with the type icon. */
export function EntityAvatar({ entity, className }: Props): JSX.Element {
  const [failed, setFailed] = useState<string | null>(null)
  const src = entity.avatarAssetPath ? assetUrl(entity.worldId, entity.avatarAssetPath) : null
  const Icon = typeInfo(entity.type).icon

  if (src && failed !== src) {
    return (
      <span className={cn('block shrink-0 overflow-hidden rounded-md', className)}>
        <img src={src} alt="" draggable={false} onError={() => setFailed(src)} className="block" style={framedImgStyle(entity.avatarFraming)} />
      </span>
    )
  }
  return (
    <span
      aria-hidden="true"
      className={cn('flex shrink-0 items-center justify-center rounded-md', className)}
      style={{ backgroundColor: `${entity.color ?? '#8d99ae'}26`, color: entity.color ?? 'hsl(var(--muted-foreground))' }}
    >
      <Icon className="size-1/2" />
    </span>
  )
}
