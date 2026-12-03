import { useMemo, useState } from 'react'
import { NotebookPen, Plus, Search } from 'lucide-react'
import type { JournalMeta } from '@shared/types'
import { Button } from '@renderer/components/ui/button'
import { Input } from '@renderer/components/ui/input'
import { DocPane } from '@renderer/components/DocPane'
import { VirtualList } from '@renderer/components/VirtualList'
import { fold } from '@renderer/lib/entity-meta'
import { cn } from '@renderer/lib/utils'
import { useWorld } from '@renderer/store/world-store'
import { ActionsContextMenu } from '@renderer/components/ItemMenu'
import { journalActions } from '@renderer/lib/item-actions'

function formatDate(date?: string): string {
  if (!date) return ''
  const [y, m, d] = date.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' })
}

export function JournalView(): JSX.Element {
  const journal = useWorld((s) => s.journal)
  const loaded = useWorld((s) => s.journalLoaded)
  const selectedId = useWorld((s) => s.selectedSessionId)
  const selectDoc = useWorld((s) => s.selectDoc)
  const createJournal = useWorld((s) => s.createJournal)
  const [query, setQuery] = useState('')

  const sessions = useMemo(
    () =>
      journal
        .filter((m) => m.kind === 'session')
        .sort(
          (a, b) =>
            (b.sessionDate ?? b.createdAt).localeCompare(a.sessionDate ?? a.createdAt) ||
            (b.sessionNumber ?? 0) - (a.sessionNumber ?? 0)
        ),
    [journal]
  )
  const filtered = useMemo(() => {
    const tokens = fold(query).split(/\s+/).filter(Boolean)
    if (tokens.length === 0) return sessions
    return sessions.filter((m) => {
      const text = fold(`${m.title} ${m.preview} ${m.tags.join(' ')}`)
      return tokens.every((t) => text.includes(t))
    })
  }, [sessions, query])

  const selected = sessions.find((m) => m.id === selectedId) ?? null

  async function newSession(): Promise<void> {
    const next = Math.max(0, ...sessions.map((s) => s.sessionNumber ?? 0)) + 1
    await createJournal({ kind: 'session', title: `Sessão ${next}`, sessionNumber: next })
  }

  return (
    <div className="flex h-full">
      <section aria-label="Lista de sessões" className="flex w-72 shrink-0 flex-col border-r">
        <div className="grid gap-2 border-b p-3">
          <div className="flex items-center justify-between">
            <h1 className="text-xl font-bold">Diário de sessão</h1>
            <Button size="sm" onClick={() => void newSession()}>
              <Plus /> Nova
            </Button>
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
            <Input aria-label="Buscar sessões" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar sessões…" className="pl-8" />
          </div>
        </div>
        {!loaded ? (
          <p className="p-4 text-sm text-muted-foreground">Carregando…</p>
        ) : filtered.length === 0 ? (
          <p className="p-6 text-center text-sm text-muted-foreground">
            {sessions.length === 0 ? 'Nenhuma sessão registrada. Crie a primeira com "Nova".' : 'Nada encontrado.'}
          </p>
        ) : (
          <VirtualList<JournalMeta>
            className="min-h-0 flex-1"
            items={filtered}
            rowHeight={76}
            getKey={(m) => m.id}
            renderRow={(m) => (
              <ActionsContextMenu actions={journalActions(m)} title={m.title}>
              <button
                onClick={() => selectDoc('session', m.id)}
                aria-current={m.id === selectedId ? 'true' : undefined}
                className={cn('flex h-full w-full flex-col justify-center gap-0.5 px-3 text-left transition-colors hover:bg-accent/60 data-[state=open]:bg-accent/60', m.id === selectedId && 'bg-accent')}
              >
                <span className="flex items-baseline gap-2">
                  {m.sessionNumber !== undefined && <span className="font-mono text-xs text-primary">#{m.sessionNumber}</span>}
                  <span className="truncate font-medium">{m.title}</span>
                </span>
                <span className="text-xs text-muted-foreground">{formatDate(m.sessionDate)}</span>
                <span className="truncate text-xs text-muted-foreground">{m.preview || 'Sem texto ainda.'}</span>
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
            <NotebookPen className="size-10" />
            <p className="max-w-sm">Registre cada sessão em ordem cronológica, citando personagens e locais com @.</p>
            <Button onClick={() => void newSession()}>
              <Plus /> Nova sessão
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}
