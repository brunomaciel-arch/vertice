import { createPortal } from 'react-dom'
import { EntityAvatar } from '@renderer/components/EntityAvatar'
import { typeInfo } from '@renderer/lib/entity-meta'
import { useWorld } from '@renderer/store/world-store'

export interface HoverTarget {
  entityId: string
  rect: DOMRect
}

/**
 * Preview card shown when the pointer rests on an entity reference (@mention, and later canvas chips).
 * It never takes pointer events, so it cannot flicker or steal clicks.
 */
export function EntityHoverCard({ target }: { target: HoverTarget | null }): JSX.Element | null {
  const entity = useWorld((s) => (target ? s.entities.find((e) => e.id === target.entityId) ?? null : null))
  if (!target) return null

  const width = 300
  const left = Math.max(8, Math.min(target.rect.left, window.innerWidth - width - 8))
  const below = target.rect.bottom + 8
  const style: React.CSSProperties = { left, width, ...(below + 190 > window.innerHeight ? { bottom: window.innerHeight - target.rect.top + 8 } : { top: below }) }
  const properties = entity ? Object.entries(entity.properties).slice(0, 3) : []

  return createPortal(
    <div
      role="tooltip"
      data-entity-hover
      style={style}
      className="pointer-events-none fixed z-[70] rounded-lg border bg-popover p-3 text-popover-foreground shadow-2xl animate-in fade-in-0"
    >
      {entity ? (
        <div className="flex gap-3">
          <EntityAvatar entity={entity} className="size-11" />
          <div className="min-w-0 flex-1">
            <p className="truncate font-display text-base font-semibold">{entity.name}</p>
            <p className="text-xs text-muted-foreground">{typeInfo(entity.type).label}</p>
            {entity.summary && <p className="mt-1.5 line-clamp-4 text-sm leading-snug">{entity.summary}</p>}
            {properties.length > 0 && (
              <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5 text-xs">
                {properties.map(([k, v]) => (
                  <div key={k} className="contents">
                    <dt className="text-muted-foreground">{k}</dt>
                    <dd className="truncate">{typeof v === 'boolean' ? (v ? 'Sim' : 'Não') : String(v)}</dd>
                  </div>
                ))}
              </dl>
            )}
            <p className="mt-2 text-[11px] text-muted-foreground">Clique para abrir a página</p>
          </div>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Esta entidade foi removida.</p>
      )}
    </div>,
    document.body
  )
}
