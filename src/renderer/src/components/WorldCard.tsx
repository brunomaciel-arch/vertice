import { Archive, ArchiveRestore, Copy, FolderOpen, MoreHorizontal, Pencil, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import type { WorldMeta } from '@shared/types'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@renderer/components/ui/dropdown-menu'
import { WorldCover } from '@renderer/components/WorldCover'
import { cn, isWindows, timeAgo } from '@renderer/lib/utils'
import { useApp } from '@renderer/store/app-store'

export function WorldCard({ world }: { world: WorldMeta }): JSX.Element {
  const enterWorld = useApp((s) => s.enterWorld)
  const openWorldDialog = useApp((s) => s.openWorldDialog)
  const duplicateWorld = useApp((s) => s.duplicateWorld)
  const setArchived = useApp((s) => s.setArchived)
  const trashWorld = useApp((s) => s.trashWorld)
  const askConfirm = useApp((s) => s.askConfirm)
  const busy = useApp((s) => s.busy)

  return (
    <div className="notch group bg-border p-px transition-colors hover:bg-primary/70 has-[:focus-visible]:bg-primary">
      <div className="notch relative flex h-full flex-col bg-card">
        <button onClick={() => enterWorld(world.id)} className="flex flex-1 flex-col text-left outline-none">
          <WorldCover
            world={world}
            className={cn('aspect-[16/9] w-full', world.archived && 'opacity-50 grayscale')}
            letterClassName="text-6xl"
          />
          <div className="flex flex-1 flex-col gap-1.5 p-4">
            <div className="flex items-center gap-2">
              <h3 className="truncate text-lg font-semibold">{world.name}</h3>
              {world.archived && (
                <span className="shrink-0 rounded-sm border px-1.5 py-px text-[11px] text-muted-foreground">Arquivado</span>
              )}
            </div>
            <p className="line-clamp-2 min-h-[2.5rem] text-sm leading-snug text-muted-foreground">
              {world.summary || 'Sem resumo.'}
            </p>
            <p className="mt-auto pt-2 text-xs text-muted-foreground">Atualizado {timeAgo(world.updatedAt)}</p>
          </div>
        </button>

        <div className="absolute right-2 top-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                aria-label={`Ações de ${world.name}`}
                className="rounded-md bg-background/80 p-1.5 text-foreground backdrop-blur transition-colors hover:bg-background"
              >
                <MoreHorizontal className="size-4" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => enterWorld(world.id)}>Abrir mundo</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => openWorldDialog({ mode: 'edit', world })}>
                <Pencil /> Editar detalhes
              </DropdownMenuItem>
              <DropdownMenuItem disabled={busy !== null} onSelect={() => void duplicateWorld(world.id)}>
                <Copy /> Duplicar
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() => void window.api.worlds.reveal(world.id).catch((e: Error) => toast.error(e.message))}
              >
                <FolderOpen /> Abrir pasta no {isWindows() ? 'Explorer' : 'gerenciador de arquivos'}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => void setArchived(world.id, !world.archived)}>
                {world.archived ? <ArchiveRestore /> : <Archive />} {world.archived ? 'Restaurar' : 'Arquivar'}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                destructive
                onSelect={() =>
                  askConfirm({
                    title: `Mover "${world.name}" para a lixeira?`,
                    description:
                      'A pasta inteira do mundo (wiki, fluxos, fichas e arquivos) vai para a lixeira do sistema. Você ainda poderá restaurá-la de lá.',
                    confirmLabel: 'Mover para a lixeira',
                    destructive: true,
                    onConfirm: () => trashWorld(world.id)
                  })
                }
              >
                <Trash2 /> Mover para a lixeira
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </div>
  )
}
