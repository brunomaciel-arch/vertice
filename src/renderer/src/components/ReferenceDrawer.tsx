import { useEffect, useState } from 'react'
import { ArrowLeft, BookOpen, ExternalLink, Loader2, ScrollText } from 'lucide-react'
import { Button } from '@renderer/components/ui/button'
import { EntityAvatar } from '@renderer/components/EntityAvatar'
import { categoryLabel, typeInfo } from '@renderer/lib/entity-meta'
import { MiniMarkdown } from '@renderer/lib/mini-markdown'
import { saveQueue } from '@renderer/lib/save-queue'
import { cn } from '@renderer/lib/utils'
import { useWorld } from '@renderer/store/world-store'
import { useSheets } from '@renderer/store/sheets-store'
import { SheetView } from '@renderer/components/sheet/SheetView'
import { openDoc } from '@renderer/lib/navigate'

interface Props {
  entityId: string
  /** Opens another entity in the same drawer (links inside the page, relations). */
  onNavigate: (entityId: string) => void
  onClose: () => void
  className?: string
}

/** Side drawer that shows an entity's page without leaving the current canvas, map or timeline. */
export function ReferenceDrawer({ entityId, onNavigate, onClose, className }: Props): JSX.Element {
  const entity = useWorld((s) => s.entities.find((e) => e.id === entityId) ?? null)
  const entities = useWorld((s) => s.entities)
  const openEntity = useWorld((s) => s.openEntity)
  const [body, setBody] = useState<string | null>(null)
  const id = entity?.id
  const worldId = entity?.worldId

  useEffect(() => {
    if (!id || !worldId) return
    let cancelled = false
    setBody(null)
    void (async () => {
      try {
        await saveQueue.flush(`body:entity:${id}`)
        const md = await window.api.entities.readBody(worldId, id)
        if (!cancelled) setBody(md)
      } catch {
        if (!cancelled) setBody('')
      }
    })()
    return () => {
      cancelled = true
    }
  }, [id, worldId])

  const sheetId = entity?.linkedSheetId
  const hasSheet = useSheets((st) => !!sheetId && st.index.some((m) => m.id === sheetId))
  const sheet = useSheets((st) => (sheetId ? st.docs[sheetId] : undefined))
  const [tab, setTab] = useState<'sheet' | 'page'>('sheet')
  useEffect(() => {
    if (hasSheet && sheetId) void useSheets.getState().ensure(sheetId)
  }, [hasSheet, sheetId])

  const nameOf = (eid: string): string => entities.find((e) => e.id === eid)?.name ?? 'Entidade removida'

  return (
    <aside aria-label="Referência" className={cn('flex w-[380px] shrink-0 flex-col border-l bg-card/60', className)}>
      <div className="flex items-center gap-2 border-b px-3 py-2">
        <Button variant="ghost" size="sm" onClick={() => onClose()}>
          <ArrowLeft /> Voltar
        </Button>
        {entity && (
          <Button variant="outline" size="sm" className="ml-auto" onClick={() => openEntity(entity.id)}>
            <ExternalLink /> Abrir na Wiki
          </Button>
        )}
      </div>

      {!entity ? (
        <p className="p-4 text-sm text-muted-foreground">Esta entidade foi removida.</p>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="flex gap-3 p-4">
            <EntityAvatar entity={entity} className="size-16" />
            <div className="min-w-0">
              <h2 className="font-display text-2xl font-bold leading-tight">{entity.name}</h2>
              <p className="text-sm text-muted-foreground">{typeInfo(entity.type).label}</p>
              {entity.aliases.length > 0 && <p className="mt-1 text-xs text-muted-foreground">Também: {entity.aliases.join(', ')}</p>}
            </div>
          </div>
          {entity.summary && <p className="px-4 pb-3 text-sm leading-relaxed">{entity.summary}</p>}
          {entity.tags.length > 0 && (
            <div className="flex flex-wrap gap-1 px-4 pb-3">
              {entity.tags.map((t) => (
                <span key={t} className="rounded-sm bg-secondary px-1.5 py-0.5 text-xs">
                  #{t}
                </span>
              ))}
            </div>
          )}

          {Object.keys(entity.properties).length > 0 && (
            <section className="border-t px-4 py-3">
              <h3 className="mb-1.5 text-sm font-semibold">Propriedades</h3>
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
                {Object.entries(entity.properties).map(([k, v]) => (
                  <div key={k} className="contents">
                    <dt className="text-muted-foreground">{k}</dt>
                    <dd>{typeof v === 'boolean' ? (v ? 'Sim' : 'Não') : String(v)}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}

          {entity.relations.length > 0 && (
            <section className="border-t px-4 py-3">
              <h3 className="mb-1.5 text-sm font-semibold">Relações</h3>
              <ul className="grid gap-1 text-sm">
                {entity.relations.map((r, i) => (
                  <li key={i} className="flex items-center gap-1.5">
                    <span className="rounded-sm bg-secondary px-1.5 py-px text-[11px]">{categoryLabel(r.category)}</span>
                    <span className="text-muted-foreground">{r.label}</span>
                    <button className="truncate font-medium text-primary hover:underline" onClick={() => onNavigate(r.targetEntityId)}>
                      {nameOf(r.targetEntityId)}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {hasSheet && (
            <div role="tablist" aria-label="Conteúdo" className="mx-4 mb-2 flex rounded-md border p-0.5 text-sm">
              {(
                [
                  ['sheet', 'Ficha', <ScrollText key="i" className="size-3.5" />],
                  ['page', 'Página', <BookOpen key="i" className="size-3.5" />]
                ] as const
              ).map(([t, label, icon]) => (
                <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={cn('flex flex-1 items-center justify-center gap-1.5 rounded px-2 py-1', tab === t ? 'bg-accent font-medium' : 'text-muted-foreground hover:bg-accent/60')}>
                  {icon}
                  {label}
                </button>
              ))}
            </div>
          )}

          {hasSheet && tab === 'sheet' ? (
            <section className="border-t px-3 py-3" aria-label="Ficha">
              {sheet ? (
                <>
                  <SheetView doc={sheet} mode="play" compact onOpenEntity={onNavigate} />
                  <Button variant="outline" size="sm" className="mt-3 w-full" onClick={() => openDoc('sheet', sheet.id)}>
                    <ScrollText /> Abrir ficha completa
                  </Button>
                </>
              ) : (
                <Loader2 className="size-4 animate-spin text-muted-foreground" />
              )}
            </section>
          ) : (
            <section className="border-t px-4 py-3">
              <h3 className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
                <BookOpen className="size-4" /> Página da Wiki
              </h3>
              {body === null ? <Loader2 className="size-4 animate-spin text-muted-foreground" /> : <MiniMarkdown text={body} empty="A página ainda não tem texto." onOpenEntity={onNavigate} className="text-sm" />}
            </section>
          )}
        </div>
      )}
    </aside>
  )
}
