import { useMemo, useState } from 'react'
import { FileStack, Loader2, Plus, ScrollText, Search } from 'lucide-react'
import type { SheetCategory, SheetMeta } from '@shared/types'
import { Button } from '@renderer/components/ui/button'
import { EntityAvatar } from '@renderer/components/EntityAvatar'
import { NewSheetDialog, type NewSheetRequest } from '@renderer/components/sheet/NewSheetDialog'
import { SheetWorkspace } from '@renderer/components/sheet/SheetWorkspace'
import { fold } from '@renderer/lib/entity-meta'
import { cn } from '@renderer/lib/utils'
import { useApp } from '@renderer/store/app-store'
import { ActionsContextMenu } from '@renderer/components/ItemMenu'
import { sheetActions } from '@renderer/lib/item-actions'
import { useSheets } from '@renderer/store/sheets-store'
import { useWorld } from '@renderer/store/world-store'

export function SheetsView(): JSX.Element {
  const index = useSheets((s) => s.index)
  const indexLoaded = useSheets((s) => s.indexLoaded)
  const activeId = useSheets((s) => s.activeSheetId)
  const entities = useWorld((s) => s.entities)
  const [query, setQuery] = useState('')
  const [request, setRequest] = useState<NewSheetRequest | null>(null)
  const st = useSheets.getState

  const linked = useMemo(() => new Map(entities.filter((e) => e.linkedSheetId).map((e) => [e.linkedSheetId!, e])), [entities])
  const nameOf = (m: SheetMeta): string => linked.get(m.id)?.name ?? m.name
  const q = fold(query.trim())
  const match = (m: SheetMeta): boolean => !q || fold(nameOf(m)).includes(q)
  const sheets = index.filter((m) => m.kind === 'sheet' && m.category === 'character' && match(m)).sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'pt-BR'))
  const templates = index.filter((m) => m.kind === 'template' && match(m))
  const active = activeId && index.some((m) => m.id === activeId && (m.category === 'character' || m.kind === 'template')) ? activeId : null

  const row = (m: SheetMeta): JSX.Element => {
    const e = linked.get(m.id)
    return (
      <ActionsContextMenu key={m.id} title={nameOf(m)} actions={sheetActions(m, e ?? null, { onNewFromTemplate: () => setRequest({ category: m.category, templateId: m.id }) })}>
      <li className="rounded-md data-[state=open]:bg-accent/60">
        <button
          onClick={() => st().open(m.id, 'character')}
          aria-current={m.id === active ? 'true' : undefined}
          className={cn('flex w-full items-center gap-2 rounded-md p-1.5 text-left hover:bg-accent/60', m.id === active && 'bg-accent')}
        >
          {e ? <EntityAvatar entity={e} className="size-8" /> : m.kind === 'template' ? <FileStack className="size-8 shrink-0 p-1.5 text-primary" /> : <ScrollText className="size-8 shrink-0 p-1.5 text-muted-foreground" />}
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium">{nameOf(m)}</span>
            <span className="block text-[11px] text-muted-foreground">
              {m.kind === 'template' ? `Template · ${m.category === 'creature' ? 'criatura' : 'personagem'}` : e ? 'Página na Wiki' : 'Sem página'} · {m.blockCount} blocos
            </span>
          </span>
        </button>
      </li>
      </ActionsContextMenu>
    )
  }

  return (
    <div className="flex h-full">
      <section aria-label="Lista de fichas" className="flex w-64 shrink-0 flex-col border-r">
        <div className="grid gap-2 border-b p-3">
          <h1 className="text-xl font-bold">Fichas</h1>
          <Button size="sm" onClick={() => setRequest({ category: 'character' })}>
            <Plus /> Nova ficha
          </Button>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <input aria-label="Buscar fichas" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar…" className="h-8 w-full rounded-md border border-input bg-background pl-7 pr-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" />
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-2">
          {!indexLoaded && <Loader2 className="mx-auto mt-6 size-5 animate-spin text-muted-foreground" />}
          {indexLoaded && sheets.length === 0 && <p className="px-2 py-4 text-center text-sm text-muted-foreground">{q ? 'Nada encontrado.' : 'Nenhuma ficha ainda.'}</p>}
          <ul className="grid gap-0.5">{sheets.map(row)}</ul>
          <h2 className="mb-1 mt-4 flex items-center gap-1.5 px-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            <FileStack className="size-3.5" /> Templates
          </h2>
          {templates.length === 0 && <p className="px-2 text-xs text-muted-foreground">Monte uma ficha e use "Salvar como template" para reaproveitar o sistema.</p>}
          <ul className="grid gap-0.5">{templates.map(row)}</ul>
        </div>
      </section>
      <div className="flex min-w-0 flex-1 flex-col">
        {active ? (
          <SheetWorkspace key={active} sheetId={active} onNewFromTemplate={(templateId, category: SheetCategory) => setRequest({ category, templateId })} />
        ) : (
          <div className="tactical-grid flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center text-muted-foreground">
            <ScrollText className="size-10" />
            <p className="max-w-md">Fichas modulares para qualquer sistema: atributos, perícias, barras, inventário em grade, cartas e fórmulas como @{'{Força.mod}'} que recalculam sozinhas.</p>
            <Button onClick={() => setRequest({ category: 'character' })}>
              <Plus /> Nova ficha
            </Button>
          </div>
        )}
      </div>
      <NewSheetDialog request={request} onClose={() => setRequest(null)} onCreated={(id) => {
          const category = request?.category ?? 'character'
          st().open(id, category)
          if (category === 'creature') useApp.getState().go('bestiary')
        }} />
    </div>
  )
}
