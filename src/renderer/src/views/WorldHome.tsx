import { useEffect, useState } from 'react'
import { FolderOpen, HardDrive, Pencil } from 'lucide-react'
import { toast } from 'sonner'
import type { StorageReport } from '@shared/types'
import { Button } from '@renderer/components/ui/button'
import { WorldCover } from '@renderer/components/WorldCover'
import { NAV_GROUPS } from '@renderer/lib/modules'
import { formatMb, isWindows, timeAgo } from '@renderer/lib/utils'
import { useApp } from '@renderer/store/app-store'
import { useFlow } from '@renderer/store/flow-store'
import { useAtlas } from '@renderer/store/atlas-store'
import { useCalendar } from '@renderer/store/calendar-store'
import { useChronos } from '@renderer/store/chronos-store'
import { useGenealogy } from '@renderer/store/genealogy-store'
import { useRolls } from '@renderer/store/roll-store'
import { useSheets } from '@renderer/store/sheets-store'
import { useVtt } from '@renderer/store/vtt-store'
import { formatDate } from '@renderer/lib/calendar-math'
import { useWorld } from '@renderer/store/world-store'

export function WorldHome(): JSX.Element | null {
  const world = useApp((s) => s.worlds.find((w) => w.id === s.currentWorldId) ?? null)
  const openWorldDialog = useApp((s) => s.openWorldDialog)
  const go = useApp((s) => s.go)
  const entityCount = useWorld((s) => s.entities.length)
  const ideaCount = useWorld((s) => s.journal.filter((m) => m.kind === 'idea' && (m.status ?? 'open') === 'open').length)
  const flowCount = useFlow((s) => s.index.flows.length)
  const sessionCount = useWorld((s) => s.journal.filter((m) => m.kind === 'session').length)
  const relationCount = useWorld((s) => s.entities.reduce((n, e) => n + e.relations.length, 0))
  const mapCount = useAtlas((s) => s.index.length)
  const treeCount = useGenealogy((s) => s.index.length)
  const eventCount = useChronos((s) => s.doc.events.length)
  const calendar = useCalendar((s) => (s.loaded ? s.config : null))
  const sheetCount = useSheets((s) => s.index.filter((m) => m.kind === 'sheet' && m.category === 'character').length)
  const creatureCount = useSheets((s) => s.index.filter((m) => m.kind === 'sheet' && m.category === 'creature').length)
  const rollCount = useRolls((s) => s.history.length)
  const vttCount = useVtt((s) => s.index.length)
  const [report, setReport] = useState<StorageReport | null>(null)

  const worldId = world?.id
  const updatedAt = world?.updatedAt
  useEffect(() => {
    if (!worldId) return
    let cancelled = false
    window.api.storage
      .report(worldId)
      .then((r) => !cancelled && setReport(r))
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [worldId, updatedAt])

  if (!world) return null

  const allItems = NAV_GROUPS.flatMap((g) => g.items)
  const shortcuts = allItems.filter((i) => i.view !== 'world-home' && i.view !== 'storage')

  return (
    <div>
      <div className="relative h-56 overflow-hidden border-b">
        <WorldCover world={world} className="absolute inset-0 h-full w-full" letterClassName="text-[10rem] opacity-30" />
        <div className="absolute inset-0 bg-gradient-to-t from-background via-background/70 to-transparent" />
        <div className="relative flex h-full flex-col justify-end gap-2 p-8">
          <h1 className="text-4xl font-bold">{world.name}</h1>
          <p className="max-w-2xl text-muted-foreground">{world.summary || 'Sem resumo ainda. Use "Editar detalhes" para escrever um.'}</p>
        </div>
      </div>

      <div className="mx-auto max-w-6xl p-8">
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={() => openWorldDialog({ mode: 'edit', world })}>
            <Pencil /> Editar detalhes
          </Button>
          <Button variant="outline" onClick={() => go('storage')}>
            <HardDrive /> Backup e armazenamento
          </Button>
          <Button
            variant="outline"
            onClick={() => void window.api.worlds.reveal(world.id).catch((e: Error) => toast.error(e.message))}
          >
            <FolderOpen /> Abrir pasta no {isWindows() ? 'Explorer' : 'gerenciador de arquivos'}
          </Button>
          <p className="ml-auto text-xs text-muted-foreground">
            {report ? `${formatMb(report.totalBytes)} em ${report.totalFiles} arquivos · ` : ''}
            atualizado {timeAgo(world.updatedAt)}
          </p>
        </div>

        <h2 className="mb-3 mt-10 text-xl font-semibold">Atalhos</h2>
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(250px,1fr))] gap-3">
          {shortcuts.map((m) => {
            const Icon = m.icon
            const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`
            const counts: Record<string, string | null> = {
              wiki: plural(entityCount, 'entidade', 'entidades'),
              ideas: plural(ideaCount, 'ideia aberta', 'ideias abertas'),
              flow: plural(flowCount, 'fluxo', 'fluxos'),
              journal: plural(sessionCount, 'sessão', 'sessões'),
              graph: plural(relationCount, 'relação', 'relações'),
              genealogy: plural(treeCount, 'árvore', 'árvores'),
              cartography: plural(mapCount, 'mapa', 'mapas'),
              chronos: plural(eventCount, 'evento', 'eventos'),
              calendar: calendar ? formatDate(calendar, calendar.currentDate) : null,
              sheets: plural(sheetCount, 'ficha', 'fichas'),
              bestiary: plural(creatureCount, 'criatura', 'criaturas'),
              roller: plural(rollCount, 'rolagem', 'rolagens'),
              vtt: plural(vttCount, 'cena', 'cenas')
            }
            const count = counts[m.id] ?? null
            return (
              <li key={m.id}>
                <button
                  onClick={() => go(m.view)}
                  className="flex h-full w-full flex-col gap-1 rounded-lg border bg-card p-4 text-left transition-colors hover:border-primary/60"
                >
                  <span className="flex items-center gap-2">
                    <Icon className="size-4 shrink-0 text-primary" />
                    <span className="font-medium">{m.label}</span>
                    {count && <span className="ml-auto text-xs text-muted-foreground">{count}</span>}
                  </span>
                  <span className="text-sm leading-snug text-muted-foreground">{m.description}</span>
                </button>
              </li>
            )
          })}
        </ul>

      </div>
    </div>
  )
}
