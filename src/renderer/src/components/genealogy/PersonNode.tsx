import { memo } from 'react'
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react'
import { EntityAvatar } from '@renderer/components/EntityAvatar'
import { CARD_H, CARD_W } from '@renderer/lib/family'
import { typeInfo } from '@renderer/lib/entity-meta'
import { cn } from '@renderer/lib/utils'
import type { Entity } from '@shared/types'

export interface PersonData extends Record<string, unknown> {
  entity: Entity
  factions: Entity[]
  /** Relatives that exist in the world but are not in this tree. */
  missing: number
}
export type PersonNodeType = Node<PersonData, 'person'>

/** Person card. Every side is a connection point (ConnectionMode.Loose): dragging between two cards creates a family link. */
export const PersonNode = memo(function PersonNode({ data, selected }: NodeProps<PersonNodeType>): JSX.Element {
  const { entity, factions, missing } = data
  const accent = entity.color ?? 'hsl(var(--primary))'
  return (
    <div
      style={{ width: CARD_W, height: CARD_H, borderTopColor: accent }}
      className={cn(
        'flex flex-col gap-1 rounded-lg border border-t-4 bg-card p-2 text-card-foreground shadow-md transition-shadow',
        selected && 'ring-2 ring-primary ring-offset-2 ring-offset-background'
      )}
      aria-label={`${entity.name}, ${typeInfo(entity.type).label}`}
    >
      <Handle id="top" type="source" position={Position.Top} className="flow-handle" />
      <Handle id="right" type="source" position={Position.Right} className="flow-handle" />
      <Handle id="bottom" type="source" position={Position.Bottom} className="flow-handle" />
      <Handle id="left" type="source" position={Position.Left} className="flow-handle" />
      <div className="flex min-w-0 items-center gap-2">
        <EntityAvatar entity={entity} className="size-9" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold leading-tight">{entity.name}</div>
          <div className="truncate text-[11px] leading-tight text-muted-foreground">{entity.summary || typeInfo(entity.type).label}</div>
        </div>
      </div>
      <div className="mt-auto flex min-w-0 items-center gap-1 overflow-hidden">
        {factions.slice(0, 2).map((f) => (
          <span key={f.id} className="max-w-[45%] truncate rounded-full border px-1.5 text-[10px] leading-4" style={{ borderColor: f.color ?? undefined }} title={f.name}>
            {f.name}
          </span>
        ))}
        {factions.length > 2 && <span className="text-[10px] text-muted-foreground">+{factions.length - 2}</span>}
        {missing > 0 && (
          <span className="ml-auto shrink-0 rounded-full bg-amber-500/15 px-1.5 text-[10px] leading-4 text-amber-500" title={`${missing} parente(s) fora desta árvore`}>
            +{missing} fora
          </span>
        )}
      </div>
    </div>
  )
})
