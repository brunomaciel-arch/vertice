import { useMemo, useState } from 'react'
import { Loader2, Plus, Search, Skull } from 'lucide-react'
import type { Entity, SheetMeta } from '@shared/types'
import { Button } from '@renderer/components/ui/button'
import { EntityAvatar } from '@renderer/components/EntityAvatar'
import { VirtualList } from '@renderer/components/VirtualList'
import { NewSheetDialog, type NewSheetRequest } from '@renderer/components/sheet/NewSheetDialog'
import { SheetWorkspace } from '@renderer/components/sheet/SheetWorkspace'
import { entitySearchText, fold, matchesQuery } from '@renderer/lib/entity-meta'
import { cn } from '@renderer/lib/utils'
import { useApp } from '@renderer/store/app-store'
import { ActionsContextMenu } from '@renderer/components/ItemMenu'
import { sheetActions } from '@renderer/lib/item-actions'
import { useSheets } from '@renderer/store/sheets-store'
import { useWorld } from '@renderer/store/world-store'

type Row = { meta: SheetMeta; entity: Entity | null; name: string }

/** Creatures: sheets of category "creature", tied to creature pages of the Wiki. */
export function BestiaryView(): JSX.Element {
  const index = useSheets((s) => s.index)
  const indexLoaded = useSheets((s) => s.indexLoaded)
  const activeId = useSheets((s) => s.activeCreatureId)
  const entities = useWorld((s) => s.entities)
  const [query, setQuery] = useState('')
  const [tag, setTag] = useState('')
  const [request, setRequest] = useState<NewSheetRequest | null>(null)
  const st = useSheets.getState

  const sheetIds = useMemo(() => new Set(index.map((m) => m.id)), [index])
  const byLinked = useMemo(() => new Map(entities.filter((e) => e.linkedSheetId && sheetIds.has(e.linkedSheetId)).map((e) => [e.linkedSheetId!, e])), [entities, sheetIds])
  const creatures = index.filter((m) => m.kind === 'sheet' && m.category === 'creature')
  const allTags = useMemo(() => [...new Set(creatures.flatMap((m) => byLinked.get(m.id)?.tags ?? []))].sort((a, b) => a.localeCompare(b, 'pt-BR')), [creatures, byLinked])

  const rows: Row[] = useMemo(() => {
    const q = query.trim()
    const list: Row[] = creatures
      .map((meta) => {
        const entity = byLinked.get(meta.id) ?? null
        return { meta, entity, name: entity?.name ?? meta.name }
      })
      .filter((r) => (!q || matchesQuery(r.entity ? entitySearchText(r.entity) : fold(r.name), q)) && (!tag || r.entity?.tags.includes(tag)))
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
    return list
  }, [creatures, byLinked, query, tag])

  // creature pages of the Wiki that still have no sheet
  const withoutSheet = useMemo(
    () => entities.filter((e) => e.type === 'creature' && !(e.linkedSheetId && sheetIds.has(e.linkedSheetId)) && (!query.trim() || matchesQuery(entitySearchText(e), query))).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
    [entities, sheetIds, query]
  )
  const active = activeId && creatures.some((m) => m.id === activeId) ? activeId : null

  return (
    <div className="flex h-full">
      <section aria-label="Lista de criaturas" className="flex w-64 shrink-0 flex-col border-r">
        <div className="grid gap-2 border-b p-3">
          <h1 className="text-xl font-bold">Bestiário</h1>
          <Button size="sm" onClick={() => setRequest({ category: 'creature' })}>
            <Plus /> Nova criatura
          </Button>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <input aria-label="Buscar criaturas" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar por nome, apelido, tag…" className="h-8 w-full rounded-md border border-input bg-background pl-7 pr-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" />
          </div>
          {allTags.length > 0 && (
            <select aria-label="Filtrar por tag" value={tag} onChange={(e) => setTag(e.target.value)} className="h-8 rounded-md border bg-background px-2 text-sm">
              <option value="">Todas as tags</option>
              {allTags.map((t) => (
                <option key={t} value={t}>
                  #{t}
                </option>
              ))}
            </select>
          )}
          <p className="text-[11px] text-muted-foreground">{creatures.length} criatura(s) com ficha</p>
        </div>
        {!indexLoaded ? (
          <Loader2 className="mx-auto mt-6 size-5 animate-spin text-muted-foreground" />
        ) : (
          <VirtualList
            className="min-h-0 flex-1 p-2"
            items={rows}
            rowHeight={46}
            getKey={(r) => r.meta.id}
            renderRow={(r) => (
              <ActionsContextMenu title={r.name} actions={sheetActions(r.meta, r.entity, { onNewFromTemplate: () => setRequest({ category: 'creature', templateId: r.meta.id }) })}>
                <button
                  onClick={() => st().open(r.meta.id, 'creature')}
                  aria-current={r.meta.id === active ? 'true' : undefined}
                  className={cn('flex h-[44px] w-full items-center gap-2 rounded-md px-1.5 text-left hover:bg-accent/60 data-[state=open]:bg-accent/60', r.meta.id === active && 'bg-accent')}
                >
                  {r.entity ? <EntityAvatar entity={r.entity} className="size-8" /> : <Skull className="size-8 shrink-0 p-1.5 text-muted-foreground" />}
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{r.name}</span>
                    <span className="block truncate text-[11px] text-muted-foreground">{r.entity?.tags.length ? r.entity.tags.map((t) => `#${t}`).join(' ') : r.entity?.summary || `${r.meta.blockCount} blocos`}</span>
                  </span>
                </button>
              </ActionsContextMenu>
            )}
          />
        )}
        {withoutSheet.length > 0 && (
          <div className="max-h-[35%] overflow-y-auto border-t p-2">
            <h2 className="px-1.5 pb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Na Wiki, sem ficha</h2>
            <ul className="grid gap-0.5">
              {withoutSheet.map((e) => (
                <li key={e.id} className="flex items-center gap-2 rounded-md px-1.5 py-1 text-sm">
                  <EntityAvatar entity={e} className="size-6" />
                  <span className="min-w-0 flex-1 truncate text-muted-foreground">{e.name}</span>
                  <Button size="sm" variant="outline" className="h-6 px-2 text-xs" onClick={() => setRequest({ category: 'creature', entityId: e.id })}>
                    Criar ficha
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
      <div className="flex min-w-0 flex-1 flex-col">
        {active ? (
          <SheetWorkspace key={active} sheetId={active} onNewFromTemplate={(templateId) => setRequest({ category: 'creature', templateId })} />
        ) : (
          <div className="tactical-grid flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center text-muted-foreground">
            <Skull className="size-10" />
            <p className="max-w-md">Cada criatura tem página na Wiki (história, habitat, @menções) e ficha jogável (PV, ataques, traços). Duplique para criar variantes.</p>
            <Button onClick={() => setRequest({ category: 'creature' })}>
              <Plus /> Nova criatura
            </Button>
          </div>
        )}
      </div>
      <NewSheetDialog
        request={request}
        onClose={() => setRequest(null)}
        onCreated={(id) => {
          st().open(id, 'creature')
          useApp.getState().go('bestiary')
        }}
      />
    </div>
  )
}
