import { useMemo, useState } from 'react'
import { ChevronDown, ChevronRight, Folder, FolderPlus, MoreHorizontal, Plus, Workflow } from 'lucide-react'
import type { FlowFolder, FlowMeta } from '@shared/types'
import { Button } from '@renderer/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '@renderer/components/ui/dropdown-menu'
import { ActionsContextMenu, ActionsDropdownItems } from '@renderer/components/ItemMenu'
import { flowActions, folderActions } from '@renderer/lib/item-actions'
import { NameDialog, type NameDialogState } from '@renderer/components/flow/dialogs'
import { cn } from '@renderer/lib/utils'
import { useFlow } from '@renderer/store/flow-store'

export function FlowList(): JSX.Element {
  const index = useFlow((s) => s.index)
  const activeId = useFlow((s) => s.activeFlowId)
  const store = useFlow.getState
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const [dialog, setDialog] = useState<NameDialogState | null>(null)

  const byFolder = useMemo(() => {
    const m = new Map<string | null, FlowMeta[]>()
    for (const f of index.flows) m.set(f.folderId, [...(m.get(f.folderId) ?? []), f])
    return m
  }, [index.flows])

  const newFlow = (folderId: string | null): void =>
    setDialog({ title: 'Novo fluxo', description: 'Um fluxo é o mapa de uma aventura ou de um arco da campanha.', initial: '', confirmLabel: 'Criar fluxo', onSubmit: (name) => void store().createFlow(name, folderId) })
  const newFolder = (): void => setDialog({ title: 'Nova pasta', description: 'Agrupe fluxos por campanha ou arco.', initial: '', confirmLabel: 'Criar pasta', onSubmit: (name) => void store().createFolder(name) })
  const toggleFolder = (id: string): void =>
    setCollapsed((prev) => {
      const n = new Set(prev)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })

  function FlowRow({ flow }: { flow: FlowMeta }): JSX.Element {
    return (
      <ActionsContextMenu actions={flowActions(flow, index.folders)} title={flow.name}>
      <li className={cn('group flex items-center rounded-md hover:bg-accent/60 data-[state=open]:bg-accent/60', flow.id === activeId && 'bg-accent')}>
        <button onClick={() => void store().openFlow(flow.id)} aria-current={flow.id === activeId ? 'true' : undefined} className="flex min-w-0 flex-1 items-center gap-2 px-2 py-1.5 text-left">
          <Workflow className="size-4 shrink-0 text-primary" />
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium">{flow.name}</span>
            <span className="block text-[11px] text-muted-foreground">{flow.sceneCount === 0 ? 'Vazio' : `${flow.doneCount}/${flow.sceneCount} concluídas`}</span>
          </span>
        </button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button aria-label={`Ações de ${flow.name}`} className="mr-1 rounded p-1 text-muted-foreground opacity-0 hover:bg-accent hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100 data-[state=open]:opacity-100">
              <MoreHorizontal className="size-4" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <ActionsDropdownItems actions={flowActions(flow, index.folders)} />
          </DropdownMenuContent>
        </DropdownMenu>
      </li>
      </ActionsContextMenu>
    )
  }

  function FolderBlock({ folder }: { folder: FlowFolder }): JSX.Element {
    const open = !collapsed.has(folder.id)
    const flows = byFolder.get(folder.id) ?? []
    return (
      <li>
        <ActionsContextMenu actions={folderActions(folder, () => newFlow(folder.id))} title={`Pasta ${folder.name}`}>
        <div className="group flex items-center rounded-md hover:bg-accent/40 data-[state=open]:bg-accent/40">
          <button onClick={() => toggleFolder(folder.id)} aria-expanded={open} className="flex min-w-0 flex-1 items-center gap-1.5 px-1.5 py-1.5 text-left text-sm font-semibold">
            {open ? <ChevronDown className="size-4 shrink-0" /> : <ChevronRight className="size-4 shrink-0" />}
            <Folder className="size-4 shrink-0" />
            <span className="truncate">{folder.name}</span>
            <span className="text-xs font-normal text-muted-foreground">{flows.length}</span>
          </button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button aria-label={`Ações da pasta ${folder.name}`} className="mr-1 rounded p-1 text-muted-foreground opacity-0 hover:bg-accent hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100 data-[state=open]:opacity-100">
                <MoreHorizontal className="size-4" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <ActionsDropdownItems actions={folderActions(folder, () => newFlow(folder.id))} />
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        </ActionsContextMenu>
        {open && (
          <ul className="ml-4 grid gap-0.5 border-l pl-1.5">
            {flows.length === 0 && <li className="px-2 py-1 text-xs text-muted-foreground">Pasta vazia</li>}
            {flows.map((f) => (
              <FlowRow key={f.id} flow={f} />
            ))}
          </ul>
        )}
      </li>
    )
  }

  const rootFlows = byFolder.get(null) ?? []
  return (
    <section aria-label="Lista de fluxos" className="flex w-64 shrink-0 flex-col border-r">
      <div className="grid gap-2 border-b p-3">
        <h1 className="text-xl font-bold">Fluxo de Campanha</h1>
        <div className="flex gap-1.5">
          <Button size="sm" className="flex-1" onClick={() => newFlow(null)}>
            <Plus /> Novo fluxo
          </Button>
          <Button size="sm" variant="outline" aria-label="Nova pasta" title="Nova pasta" onClick={newFolder}>
            <FolderPlus />
          </Button>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        <ul className="grid gap-0.5">
          {index.folders.map((f) => (
            <FolderBlock key={f.id} folder={f} />
          ))}
          {rootFlows.map((f) => (
            <FlowRow key={f.id} flow={f} />
          ))}
        </ul>
        {index.flows.length === 0 && index.folders.length === 0 && <p className="px-2 py-6 text-center text-sm text-muted-foreground">Nenhum fluxo ainda. Crie o primeiro com "Novo fluxo".</p>}
      </div>
      <NameDialog state={dialog} onClose={() => setDialog(null)} />
    </section>
  )
}
