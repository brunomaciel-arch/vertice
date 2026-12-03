import { useCallback, useEffect, useMemo, useState } from 'react'
import { Download, FolderOpen, Loader2, PackageOpen, RefreshCw, SearchX, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import type { OrphanFile, StorageCategoryKey, StorageReport } from '@shared/types'
import { Button } from '@renderer/components/ui/button'
import { assetUrl, formatMb, isWindows } from '@renderer/lib/utils'
import { useApp } from '@renderer/store/app-store'

const CATEGORY_COLORS: Record<StorageCategoryKey, string> = {
  wiki: 'hsl(268 92% 74%)',
  images: 'hsl(192 85% 55%)',
  maps: 'hsl(38 94% 58%)',
  audio: 'hsl(330 85% 66%)',
  sheetsFlows: 'hsl(160 68% 50%)',
  other: 'hsl(218 16% 56%)'
}

const IMAGE_RE = /\.(png|jpe?g|webp|gif|avif|bmp|svg)$/i

export function StorageView(): JSX.Element | null {
  const world = useApp((s) => s.worlds.find((w) => w.id === s.currentWorldId) ?? null)
  const exportWorld = useApp((s) => s.exportWorld)
  const importWorld = useApp((s) => s.importWorld)
  const askConfirm = useApp((s) => s.askConfirm)
  const refreshWorlds = useApp((s) => s.refreshWorlds)
  const busy = useApp((s) => s.busy)

  const [report, setReport] = useState<StorageReport | null>(null)
  const [loading, setLoading] = useState(true)
  const [orphans, setOrphans] = useState<OrphanFile[] | null>(null)
  const [scanning, setScanning] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(new Set())

  const worldId = world?.id

  const loadReport = useCallback(async (): Promise<void> => {
    if (!worldId) return
    setLoading(true)
    try {
      setReport(await window.api.storage.report(worldId))
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não foi possível calcular o armazenamento.')
    } finally {
      setLoading(false)
    }
  }, [worldId])

  useEffect(() => {
    void loadReport()
  }, [loadReport])

  async function scanOrphans(): Promise<void> {
    if (!worldId) return
    setScanning(true)
    try {
      const found = await window.api.storage.orphans(worldId)
      setOrphans(found)
      setSelected(new Set(found.map((o) => o.path)))
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não foi possível procurar arquivos órfãos.')
    } finally {
      setScanning(false)
    }
  }

  const selectedBytes = useMemo(
    () => (orphans ?? []).filter((o) => selected.has(o.path)).reduce((sum, o) => sum + o.bytes, 0),
    [orphans, selected]
  )

  function toggle(path: string): void {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(path)) next.delete(path)
      else next.add(path)
      return next
    })
  }

  function askTrashSelected(): void {
    if (!worldId || selected.size === 0) return
    const paths = [...selected]
    askConfirm({
      title: `Mover ${paths.length} ${paths.length === 1 ? 'arquivo órfão' : 'arquivos órfãos'} para a lixeira?`,
      description: `Libera cerca de ${formatMb(selectedBytes)}. Os arquivos vão para a lixeira do sistema e podem ser restaurados de lá.`,
      confirmLabel: 'Mover para a lixeira',
      destructive: true,
      onConfirm: async () => {
        try {
          const result = await window.api.storage.trashOrphans(worldId, paths)
          if (result.trashed > 0) toast.success(`${result.trashed} arquivo(s) na lixeira — ${formatMb(result.freedBytes)} liberados.`)
          if (result.failed > 0) toast.warning(`${result.failed} arquivo(s) não puderam ser movidos (ou passaram a ser usados).`)
        } catch (e) {
          toast.error(e instanceof Error ? e.message : 'Não foi possível mover os arquivos.')
        }
        await Promise.all([loadReport(), scanOrphans(), refreshWorlds()])
      }
    })
  }

  if (!world) return null
  const total = report?.totalBytes ?? 0
  const where = isWindows() ? 'Explorer' : 'gerenciador de arquivos'

  return (
    <div className="mx-auto max-w-4xl p-8">
      <h1 className="text-3xl font-bold">Backup e armazenamento</h1>
      <p className="mt-1 text-muted-foreground">
        {world.name} · tudo o que este mundo ocupa na pasta do Vault.
      </p>

      <section className="mt-8 rounded-lg border bg-card p-5" aria-labelledby="uso-disco">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="uso-disco" className="text-base font-semibold">
              Uso de disco
            </h2>
            <p className="mt-1 font-display text-3xl font-bold">
              {report ? formatMb(report.totalBytes) : '—'}
              <span className="ml-2 text-sm font-normal text-muted-foreground">
                {report ? `em ${report.totalFiles} arquivos` : ''}
              </span>
            </p>
          </div>
          <Button variant="outline" size="sm" disabled={loading} onClick={() => void loadReport()}>
            {loading ? <Loader2 className="animate-spin" /> : <RefreshCw />} Recalcular
          </Button>
        </div>

        <div className="mt-4 flex h-3 overflow-hidden rounded-full bg-muted" role="img" aria-label="Distribuição do uso de disco por categoria">
          {report?.categories
            .filter((c) => c.bytes > 0)
            .map((c) => (
              <div
                key={c.key}
                style={{ width: `${(c.bytes / total) * 100}%`, backgroundColor: CATEGORY_COLORS[c.key] }}
                title={`${c.label}: ${formatMb(c.bytes)}`}
              />
            ))}
        </div>

        <ul className="mt-4 grid gap-x-8 gap-y-1.5 sm:grid-cols-2">
          {report?.categories.map((c) => (
            <li key={c.key} className="flex items-center gap-2 text-sm">
              <span className="size-2.5 shrink-0 rounded-sm" style={{ backgroundColor: CATEGORY_COLORS[c.key] }} />
              <span className="flex-1">{c.label}</span>
              <span className="text-xs text-muted-foreground">{c.files} arq.</span>
              <span className="w-24 text-right font-mono text-xs">{formatMb(c.bytes)}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-6 rounded-lg border bg-card p-5" aria-labelledby="backup">
        <h2 id="backup" className="text-base font-semibold">
          Backup
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          O .zip contém a pasta inteira do mundo (dados, wiki e arquivos). Ao importar, ele entra como um mundo novo
          no Vault, sem sobrescrever nada.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button disabled={busy !== null} onClick={() => void exportWorld(world.id)}>
            <Download /> Exportar mundo completo (.zip)
          </Button>
          <Button variant="outline" disabled={busy !== null} onClick={() => void importWorld()}>
            <PackageOpen /> Importar mundo (.zip)
          </Button>
          <Button
            variant="outline"
            onClick={() => void window.api.worlds.reveal(world.id).catch((e: Error) => toast.error(e.message))}
          >
            <FolderOpen /> Abrir pasta no {where}
          </Button>
        </div>
      </section>

      <section className="mt-6 rounded-lg border bg-card p-5" aria-labelledby="orfaos">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="orfaos" className="text-base font-semibold">
              Arquivos órfãos
            </h2>
            <p className="mt-1 max-w-xl text-sm text-muted-foreground">
              Imagens, áudios e outros arquivos da pasta <span className="font-mono">assets</span> que nenhum registro do
              mundo usa mais.
            </p>
          </div>
          <Button variant="outline" size="sm" disabled={scanning} onClick={() => void scanOrphans()}>
            {scanning ? <Loader2 className="animate-spin" /> : <SearchX />} {orphans ? 'Procurar de novo' : 'Procurar órfãos'}
          </Button>
        </div>

        {orphans && orphans.length === 0 && (
          <p className="mt-4 rounded-md border border-dashed p-4 text-sm text-muted-foreground">
            Nenhum arquivo órfão. Tudo em assets está em uso.
          </p>
        )}

        {orphans && orphans.length > 0 && (
          <>
            <div className="mt-4 flex items-center justify-between text-sm">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  className="size-4 accent-[hsl(var(--primary))]"
                  checked={selected.size === orphans.length}
                  onChange={(e) => setSelected(e.target.checked ? new Set(orphans.map((o) => o.path)) : new Set())}
                />
                Selecionar todos ({orphans.length})
              </label>
              <span className="text-muted-foreground">
                {selected.size} selecionado(s) · {formatMb(selectedBytes)}
              </span>
            </div>
            <ul className="mt-2 max-h-80 divide-y overflow-y-auto rounded-md border">
              {orphans.map((o) => (
                <li key={o.path}>
                  <label className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-accent/50">
                    <input
                      type="checkbox"
                      className="size-4 accent-[hsl(var(--primary))]"
                      checked={selected.has(o.path)}
                      onChange={() => toggle(o.path)}
                    />
                    {IMAGE_RE.test(o.path) ? (
                      <img src={assetUrl(world.id, o.path)} alt="" loading="lazy" className="size-9 rounded-sm object-cover" />
                    ) : (
                      <span className="size-9 rounded-sm border bg-muted" aria-hidden="true" />
                    )}
                    <span className="flex-1 truncate font-mono text-xs">{o.path}</span>
                    <span className="font-mono text-xs text-muted-foreground">{formatMb(o.bytes)}</span>
                  </label>
                </li>
              ))}
            </ul>
            <div className="mt-3 flex justify-end">
              <Button variant="destructive" disabled={selected.size === 0} onClick={askTrashSelected}>
                <Trash2 /> Mover selecionados para a lixeira
              </Button>
            </div>
          </>
        )}
      </section>
    </div>
  )
}
