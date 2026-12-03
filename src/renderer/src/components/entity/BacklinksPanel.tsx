import { useEffect, useState } from 'react'
import { BookOpen, CalendarClock, GitFork, Lightbulb, Map as MapIcon, NotebookPen, ScrollText, Workflow } from 'lucide-react'
import type { BacklinkSource } from '@shared/types'
import { saveQueue } from '@renderer/lib/save-queue'
import { DOC_KIND_LABEL, openDoc } from '@renderer/lib/navigate'

interface Props {
  worldId: string
  entityId: string
  /** Called with the incoming relations so the relations panel can show them. */
  onIncoming: (relations: import('@shared/types').IncomingRelation[]) => void
}

/** Pages and notes that mention this entity. Refreshes whenever pending saves settle. */
export function BacklinksPanel({ worldId, entityId, onIncoming }: Props): JSX.Element {
  const [mentions, setMentions] = useState<BacklinkSource[] | null>(null)

  useEffect(() => {
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined

    const load = (): void => {
      window.api.links
        .backlinks(worldId, entityId)
        .then((b) => {
          if (cancelled) return
          setMentions(b.mentions)
          onIncoming(b.relations)
        })
        .catch(() => undefined)
    }
    load()
    const unsubscribe = saveQueue.subscribe(() => {
      if (saveQueue.pending === 0) {
        clearTimeout(timer)
        timer = setTimeout(load, 400)
      }
    })
    return () => {
      cancelled = true
      clearTimeout(timer)
      unsubscribe()
    }
    // onIncoming is a stable setState from the parent
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [worldId, entityId])

  const open = (source: BacklinkSource): void => openDoc(source.kind, source.id, source.journalKind)


  if (mentions === null) return <p className="text-xs text-muted-foreground">Procurando menções…</p>
  if (mentions.length === 0) {
    return <p className="text-xs text-muted-foreground">Nenhuma página ou nota menciona esta entidade ainda. Use @ no texto para ligá-las.</p>
  }
  return (
    <ul className="grid gap-1">
      {mentions.map((m) => {
        const Icon =
          m.kind === 'entity' ? BookOpen : m.kind === 'flow' ? Workflow : m.kind === 'map' ? MapIcon : m.kind === 'event' ? CalendarClock : m.kind === 'tree' ? GitFork : m.kind === 'sheet' ? ScrollText : m.journalKind === 'idea' ? Lightbulb : NotebookPen
        return (
          <li key={`${m.kind}-${m.id}`}>
            <button className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent" onClick={() => open(m)}>
              <Icon className="size-4 shrink-0 text-muted-foreground" />
              <span className="truncate">{m.title}</span>
              <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                {m.kind === 'journal' ? (m.journalKind === 'idea' ? 'Ideia' : 'Sessão') : DOC_KIND_LABEL[m.kind]}
              </span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}
