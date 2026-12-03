import { useMemo, useState } from 'react'
import { Loader2, PackageOpen, Plus } from 'lucide-react'
import { Button } from '@renderer/components/ui/button'
import { WorldCard } from '@renderer/components/WorldCard'
import { cn } from '@renderer/lib/utils'
import { useApp } from '@renderer/store/app-store'

export function WorldsDashboard(): JSX.Element {
  const worlds = useApp((s) => s.worlds)
  const loaded = useApp((s) => s.worldsLoaded)
  const openWorldDialog = useApp((s) => s.openWorldDialog)
  const importWorld = useApp((s) => s.importWorld)
  const busy = useApp((s) => s.busy)
  const [showArchived, setShowArchived] = useState(false)

  const archivedCount = useMemo(() => worlds.filter((w) => w.archived).length, [worlds])
  const visible = useMemo(() => worlds.filter((w) => showArchived || !w.archived), [worlds, showArchived])

  return (
    <div className="mx-auto max-w-6xl p-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">Mundos</h1>
          <p className="mt-1 text-muted-foreground">
            {loaded ? `${worlds.length - archivedCount} ${worlds.length - archivedCount === 1 ? 'mundo ativo' : 'mundos ativos'}` : 'Carregando…'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {archivedCount > 0 && (
            <Button variant="outline" aria-pressed={showArchived} onClick={() => setShowArchived((v) => !v)}>
              {showArchived ? 'Ocultar' : 'Mostrar'} arquivados ({archivedCount})
            </Button>
          )}
          <Button variant="outline" disabled={busy !== null} onClick={() => void importWorld()}>
            <PackageOpen /> Importar (.zip)
          </Button>
          <Button onClick={() => openWorldDialog({ mode: 'create' })}>
            <Plus /> Novo mundo
          </Button>
        </div>
      </div>

      {!loaded ? (
        <div className="mt-16 flex justify-center text-muted-foreground">
          <Loader2 className="size-6 animate-spin" />
        </div>
      ) : visible.length === 0 ? (
        <div className="tactical-grid mt-10 flex flex-col items-center gap-4 rounded-lg border border-dashed px-6 py-16 text-center">
          <h2 className="text-xl font-semibold">{worlds.length === 0 ? 'Nenhum mundo neste Vault' : 'Todos os mundos estão arquivados'}</h2>
          <p className="max-w-md text-muted-foreground">
            {worlds.length === 0
              ? 'Crie o primeiro mundo ou importe um .zip exportado antes.'
              : 'Use "Mostrar arquivados" para vê-los ou crie um novo mundo.'}
          </p>
          <div className="flex gap-2">
            <Button onClick={() => openWorldDialog({ mode: 'create' })}>
              <Plus /> Criar mundo
            </Button>
            <Button variant="outline" disabled={busy !== null} onClick={() => void importWorld()}>
              <PackageOpen /> Importar (.zip)
            </Button>
          </div>
        </div>
      ) : (
        <div className={cn('mt-8 grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-5')}>
          {visible.map((world) => (
            <WorldCard key={world.id} world={world} />
          ))}
        </div>
      )}
    </div>
  )
}
