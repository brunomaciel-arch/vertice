import { useState } from 'react'
import { ArrowRight, Plus, Trash2, UserPlus } from 'lucide-react'
import type { Entity, EntityRelation, IncomingRelation, RelationCategory } from '@shared/types'
import { Button } from '@renderer/components/ui/button'
import { Input } from '@renderer/components/ui/input'
import { EntityPicker } from '@renderer/components/EntityPicker'
import { RELATION_CATEGORIES, RELATION_SUGGESTIONS, categoryLabel } from '@renderer/lib/entity-meta'
import { useWorld } from '@renderer/store/world-store'

interface Props {
  entity: Entity
  incoming: IncomingRelation[]
  onChange: (next: EntityRelation[]) => void
}

export function RelationsPanel({ entity, incoming, onChange }: Props): JSX.Element {
  const entities = useWorld((s) => s.entities)
  const openEntity = useWorld((s) => s.openEntity)
  const nameOf = (id: string): string => entities.find((e) => e.id === id)?.name ?? 'Entidade removida'

  const [category, setCategory] = useState<RelationCategory>('social')
  const [label, setLabel] = useState('')
  const [target, setTarget] = useState<string | null>(null)

  const canAdd = label.trim().length > 0 && target !== null

  function add(): void {
    if (!canAdd || !target) return
    onChange([...entity.relations, { targetEntityId: target, label: label.trim(), category }])
    setLabel('')
    setTarget(null)
  }

  return (
    <div className="grid gap-3">
      {entity.relations.length === 0 && incoming.length === 0 && (
        <p className="text-xs text-muted-foreground">Sem relações ainda. Ligue esta entidade a outras: "aliado de", "localizado em"…</p>
      )}

      {entity.relations.length > 0 && (
        <ul className="grid gap-1.5">
          {entity.relations.map((r, i) => (
            <li key={`${r.targetEntityId}-${r.label}-${i}`} className="flex items-center gap-2 rounded-md border px-2 py-1.5 text-sm">
              <span className="shrink-0 rounded-sm bg-secondary px-1.5 py-px text-[11px]">{categoryLabel(r.category)}</span>
              <span className="text-muted-foreground">{r.label}</span>
              <ArrowRight className="size-3.5 shrink-0 text-muted-foreground" />
              <button className="min-w-0 flex-1 truncate text-left font-medium text-primary hover:underline" onClick={() => openEntity(r.targetEntityId)}>
                {nameOf(r.targetEntityId)}
              </button>
              <button
                aria-label={`Remover relação ${r.label} ${nameOf(r.targetEntityId)}`}
                className="rounded-sm p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
                onClick={() => onChange(entity.relations.filter((_, idx) => idx !== i))}
              >
                <Trash2 className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {incoming.length > 0 && (
        <div className="grid gap-1.5">
          <p className="text-xs text-muted-foreground">Relações recebidas (de outras entidades)</p>
          <ul className="grid gap-1">
            {incoming.map((r, i) => (
              <li key={`${r.fromEntityId}-${r.label}-${i}`} className="flex items-center gap-2 text-sm">
                <button className="truncate font-medium text-primary hover:underline" onClick={() => openEntity(r.fromEntityId)}>
                  {r.fromName}
                </button>
                <span className="text-muted-foreground">{r.label}</span>
                <span className="rounded-sm bg-secondary px-1.5 py-px text-[11px]">{categoryLabel(r.category)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid gap-1.5 rounded-md border border-dashed p-2">
        <div className="grid grid-cols-2 gap-1.5">
          <select
            aria-label="Categoria da relação"
            value={category}
            onChange={(e) => setCategory(e.target.value as RelationCategory)}
            className="h-8 rounded-md border border-input bg-card px-2 text-sm"
          >
            {RELATION_CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
          <Input
            aria-label="Tipo da relação"
            className="h-8"
            list={`relation-labels-${category}`}
            value={label}
            maxLength={60}
            placeholder="ex.: aliado de"
            onChange={(e) => setLabel(e.target.value)}
          />
          <datalist id={`relation-labels-${category}`}>
            {RELATION_SUGGESTIONS[category].map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        </div>
        <div className="flex items-center gap-1.5">
          <EntityPicker excludeIds={[entity.id]} onPick={setTarget}>
            <Button variant="outline" size="sm" className="min-w-0 flex-1 justify-start">
              <UserPlus />
              <span className="truncate">{target ? nameOf(target) : 'Escolher entidade…'}</span>
            </Button>
          </EntityPicker>
          <Button size="sm" disabled={!canAdd} onClick={add}>
            <Plus /> Adicionar
          </Button>
        </div>
      </div>
    </div>
  )
}
