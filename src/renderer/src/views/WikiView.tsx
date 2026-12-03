import { useMemo, useState } from 'react'
import { BookOpen, Plus, Search } from 'lucide-react'
import { Button } from '@renderer/components/ui/button'
import { Input } from '@renderer/components/ui/input'
import { EntityAvatar } from '@renderer/components/EntityAvatar'
import { EntityEditor } from '@renderer/components/entity/EntityEditor'
import { VirtualList } from '@renderer/components/VirtualList'
import { ENTITY_TYPES, entitySearchText, matchesQuery, typeInfo } from '@renderer/lib/entity-meta'
import { cn } from '@renderer/lib/utils'
import { useWorld } from '@renderer/store/world-store'
import { ActionsContextMenu } from '@renderer/components/ItemMenu'
import { NewSheetDialog, type NewSheetRequest } from '@renderer/components/sheet/NewSheetDialog'
import { entityActions } from '@renderer/lib/item-actions'
import { openDoc } from '@renderer/lib/navigate'
import type { Entity, EntityType } from '@shared/types'

export function WikiView(): JSX.Element {
  const entities = useWorld((s) => s.entities)
  const loaded = useWorld((s) => s.entitiesLoaded)
  const selectedId = useWorld((s) => s.selectedEntityId)
  const selectEntity = useWorld((s) => s.selectEntity)
  const setNewEntityOpen = useWorld((s) => s.setNewEntityOpen)
  const [sheetRequest, setSheetRequest] = useState<NewSheetRequest | null>(null)

  const [query, setQuery] = useState('')
  const [typeFilter, setTypeFilter] = useState<EntityType | 'all'>('all')
  const [tagFilter, setTagFilter] = useState('')

  const index = useMemo(() => entities.map((e) => ({ e, text: entitySearchText(e) })), [entities])
  const tags = useMemo(() => [...new Set(entities.flatMap((e) => e.tags))].sort((a, b) => a.localeCompare(b, 'pt-BR')), [entities])
  const counts = useMemo(() => {
    const c = new Map<string, number>()
    for (const e of entities) c.set(e.type, (c.get(e.type) ?? 0) + 1)
    return c
  }, [entities])

  const filtered = useMemo(
    () =>
      index
        .filter(({ e, text }) => (typeFilter === 'all' || e.type === typeFilter) && (!tagFilter || e.tags.includes(tagFilter)) && matchesQuery(text, query))
        .map(({ e }) => e)
        .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
    [index, typeFilter, tagFilter, query]
  )

  const selected = entities.find((e) => e.id === selectedId) ?? null

  return (
    <div className="flex h-full">
      <section aria-label="Lista de entidades" className="flex w-72 shrink-0 flex-col border-r">
        <div className="grid gap-2 border-b p-3">
          <div className="flex items-center justify-between">
            <h1 className="text-xl font-bold">Wiki</h1>
            <Button size="sm" onClick={() => setNewEntityOpen(true)}>
              <Plus /> Nova
            </Button>
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
            <Input aria-label="Buscar entidades" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar nome, apelido, tag…" className="pl-8" />
          </div>
          <div className="flex flex-wrap gap-1" role="group" aria-label="Filtrar por tipo">
            <button
              aria-pressed={typeFilter === 'all'}
              onClick={() => setTypeFilter('all')}
              className={cn('rounded-full border px-2.5 py-0.5 text-xs transition-colors hover:bg-accent', typeFilter === 'all' && 'border-primary bg-accent')}
            >
              Todos ({entities.length})
            </button>
            {ENTITY_TYPES.filter((t) => counts.get(t.value)).map((t) => (
              <button
                key={t.value}
                aria-pressed={typeFilter === t.value}
                onClick={() => setTypeFilter(typeFilter === t.value ? 'all' : t.value)}
                className={cn('rounded-full border px-2.5 py-0.5 text-xs transition-colors hover:bg-accent', typeFilter === t.value && 'border-primary bg-accent')}
              >
                {t.plural} ({counts.get(t.value)})
              </button>
            ))}
          </div>
          {tags.length > 0 && (
            <select aria-label="Filtrar por tag" value={tagFilter} onChange={(e) => setTagFilter(e.target.value)} className="h-8 rounded-md border border-input bg-card px-2 text-sm">
              <option value="">Todas as tags</option>
              {tags.map((t) => (
                <option key={t} value={t}>
                  #{t}
                </option>
              ))}
            </select>
          )}
        </div>

        {!loaded ? (
          <p className="p-4 text-sm text-muted-foreground">Carregando…</p>
        ) : filtered.length === 0 ? (
          <div className="p-6 text-center text-sm text-muted-foreground">
            {entities.length === 0 ? 'Nenhuma entidade ainda. Crie a primeira com "Nova".' : 'Nada encontrado com esses filtros.'}
          </div>
        ) : (
          <VirtualList<Entity>
            className="min-h-0 flex-1"
            items={filtered}
            rowHeight={60}
            getKey={(e) => e.id}
            renderRow={(e) => (
              <ActionsContextMenu actions={entityActions(e, { onCreateSheet: () => setSheetRequest({ category: e.type === 'creature' ? 'creature' : 'character', entityId: e.id }) })} title={e.name}>
              <button
                onClick={() => selectEntity(e.id)}
                aria-current={e.id === selectedId ? 'true' : undefined}
                className={cn('flex h-full w-full items-center gap-3 px-3 text-left transition-colors hover:bg-accent/60 data-[state=open]:bg-accent/60', e.id === selectedId && 'bg-accent')}
              >
                <EntityAvatar entity={e} className="size-9" />
                <span className="min-w-0">
                  <span className="block truncate font-medium">{e.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {typeInfo(e.type).label}
                    {e.summary ? ` · ${e.summary}` : ''}
                  </span>
                </span>
              </button>
              </ActionsContextMenu>
            )}
          />
        )}
      </section>

      <div className="min-w-0 flex-1">
        {selected ? (
          <EntityEditor key={selected.id} entity={selected} />
        ) : (
          <div className="tactical-grid flex h-full flex-col items-center justify-center gap-3 text-center text-muted-foreground">
            <BookOpen className="size-10" />
            <p className="max-w-sm">Selecione uma entidade na lista ou crie uma nova. Personagens, locais, facções, itens e conceitos ficam todos aqui.</p>
            <Button onClick={() => setNewEntityOpen(true)}>
              <Plus /> Nova entidade
            </Button>
          </div>
        )}
      </div>
      <NewSheetDialog request={sheetRequest} onClose={() => setSheetRequest(null)} onCreated={(sid) => openDoc('sheet', sid)} />
    </div>
  )
}
