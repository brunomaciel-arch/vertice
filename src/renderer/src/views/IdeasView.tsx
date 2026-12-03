import { useMemo, useRef, useState, type FormEvent } from 'react'
import { Lightbulb, Plus } from 'lucide-react'
import type { IdeaStatus, JournalMeta } from '@shared/types'
import { Button } from '@renderer/components/ui/button'
import { Input } from '@renderer/components/ui/input'
import { DocPane } from '@renderer/components/DocPane'
import { VirtualList } from '@renderer/components/VirtualList'
import { cn, timeAgo } from '@renderer/lib/utils'
import { useWorld } from '@renderer/store/world-store'
import { ActionsContextMenu } from '@renderer/components/ItemMenu'
import { journalActions } from '@renderer/lib/item-actions'

type Filter = IdeaStatus | 'all'
const FILTERS: Array<{ value: Filter; label: string }> = [
  { value: 'open', label: 'Abertas' },
  { value: 'converted', label: 'Convertidas' },
  { value: 'discarded', label: 'Descartadas' },
  { value: 'all', label: 'Todas' }
]
const STATUS_LABEL: Record<IdeaStatus, string> = { open: 'Aberta', converted: 'Convertida', discarded: 'Descartada' }

export function IdeasView(): JSX.Element {
  const journal = useWorld((s) => s.journal)
  const loaded = useWorld((s) => s.journalLoaded)
  const selectedId = useWorld((s) => s.selectedIdeaId)
  const selectDoc = useWorld((s) => s.selectDoc)
  const createJournal = useWorld((s) => s.createJournal)
  const [draft, setDraft] = useState('')
  const [filter, setFilter] = useState<Filter>('open')
  const inputRef = useRef<HTMLInputElement>(null)

  const ideas = useMemo(() => journal.filter((m) => m.kind === 'idea').sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [journal])
  const filtered = useMemo(() => ideas.filter((m) => filter === 'all' || (m.status ?? 'open') === filter), [ideas, filter])
  const counts = useMemo(() => {
    const c: Record<Filter, number> = { open: 0, converted: 0, discarded: 0, all: ideas.length }
    for (const i of ideas) c[i.status ?? 'open'] += 1
    return c
  }, [ideas])
  const selected = ideas.find((m) => m.id === selectedId) ?? null

  async function capture(e: FormEvent): Promise<void> {
    e.preventDefault()
    const title = draft.trim()
    if (!title) return
    setDraft('')
    if (filter === 'converted' || filter === 'discarded') setFilter('open')
    await createJournal({ kind: 'idea', title })
    inputRef.current?.focus()
  }

  return (
    <div className="flex h-full">
      <section aria-label="Lista de ideias" className="flex w-72 shrink-0 flex-col border-r">
        <div className="grid gap-2 border-b p-3">
          <h1 className="text-xl font-bold">Caixa de ideias</h1>
          <form onSubmit={(e) => void capture(e)} className="flex gap-1.5">
            <Input
              ref={inputRef}
              aria-label="Nova ideia"
              value={draft}
              maxLength={160}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Anote uma ideia e tecle Enter"
            />
            <Button type="submit" size="icon" aria-label="Guardar ideia" disabled={!draft.trim()}>
              <Plus />
            </Button>
          </form>
          <div role="group" aria-label="Filtrar ideias" className="flex flex-wrap gap-1">
            {FILTERS.map((f) => (
              <button
                key={f.value}
                aria-pressed={filter === f.value}
                onClick={() => setFilter(f.value)}
                className={cn('rounded-full border px-2.5 py-0.5 text-xs transition-colors hover:bg-accent', filter === f.value && 'border-primary bg-accent')}
              >
                {f.label} ({counts[f.value]})
              </button>
            ))}
          </div>
        </div>
        {!loaded ? (
          <p className="p-4 text-sm text-muted-foreground">Carregando…</p>
        ) : filtered.length === 0 ? (
          <p className="p-6 text-center text-sm text-muted-foreground">
            {ideas.length === 0 ? 'Nenhuma ideia ainda. Anote a primeira acima, sem pensar em organizar.' : 'Nenhuma ideia neste filtro.'}
          </p>
        ) : (
          <VirtualList<JournalMeta>
            className="min-h-0 flex-1"
            items={filtered}
            rowHeight={72}
            getKey={(m) => m.id}
            renderRow={(m) => (
              <ActionsContextMenu actions={journalActions(m)} title={m.title}>
              <button
                onClick={() => selectDoc('idea', m.id)}
                aria-current={m.id === selectedId ? 'true' : undefined}
                className={cn('flex h-full w-full flex-col justify-center gap-0.5 px-3 text-left transition-colors hover:bg-accent/60 data-[state=open]:bg-accent/60', m.id === selectedId && 'bg-accent')}
              >
                <span className="truncate font-medium">{m.title}</span>
                <span className="truncate text-xs text-muted-foreground">{m.preview || 'Sem detalhes ainda.'}</span>
                <span className="text-[11px] text-muted-foreground">
                  {STATUS_LABEL[m.status ?? 'open']} · {timeAgo(m.createdAt)}
                </span>
              </button>
              </ActionsContextMenu>
            )}
          />
        )}
      </section>
      <div className="min-w-0 flex-1">
        {selected ? (
          <DocPane key={selected.id} meta={selected} />
        ) : (
          <div className="tactical-grid flex h-full flex-col items-center justify-center gap-3 text-center text-muted-foreground">
            <Lightbulb className="size-10" />
            <p className="max-w-sm">Capture ideias soltas na hora. Depois, transforme as boas em entidades da Wiki com um clique.</p>
          </div>
        )}
      </div>
    </div>
  )
}
