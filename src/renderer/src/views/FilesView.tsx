import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import {
  ChevronRight,
  Copy,
  ExternalLink,
  File as FileIcon,
  FileText,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  Loader2,
  Music,
  RefreshCw,
  Search,
  Trash2,
  Upload
} from 'lucide-react'
import { toast } from 'sonner'
import type { AssetFile, AssetListing } from '@shared/types'
import { Button } from '@renderer/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@renderer/components/ui/dialog'
import { Input } from '@renderer/components/ui/input'
import { fold } from '@renderer/lib/entity-meta'
import { assetUrl, cn, formatMb } from '@renderer/lib/utils'
import { useApp } from '@renderer/store/app-store'
import { saveQueue } from '@renderer/lib/save-queue'

type Cell = { type: 'folder'; path: string } | { type: 'file'; file: AssetFile }

const ASSET_DRAG = 'application/x-vertice-asset'
/** Where the view was before a move reloaded the world (the view remounts). */
let resume: { folder: string; selected: string | null } | null = null
const folderLabel = (p: string): string => (p === 'assets' ? 'Raiz' : p.slice('assets/'.length))

const CARD = 168
const baseName = (p: string): string => p.slice(p.lastIndexOf('/') + 1)
const dirName = (p: string): string => p.slice(0, p.lastIndexOf('/'))

function FileThumb({ file, worldId, className }: { file: AssetFile; worldId: string; className?: string }): JSX.Element {
  if (file.kind === 'image') {
    return <img src={assetUrl(worldId, file.path, file.modifiedAt)} alt="" loading="lazy" draggable={false} className={cn('object-cover', className)} />
  }
  const Icon = file.kind === 'audio' ? Music : file.kind === 'pdf' ? FileText : FileIcon
  return (
    <div className={cn('tactical-grid flex items-center justify-center text-muted-foreground', className)}>
      <Icon className="size-10" />
    </div>
  )
}

export function FilesView(): JSX.Element | null {
  const world = useApp((s) => s.worlds.find((w) => w.id === s.currentWorldId) ?? null)
  const askConfirm = useApp((s) => s.askConfirm)
  const worldId = world?.id

  const [listing, setListing] = useState<AssetListing | null>(null)
  const [loading, setLoading] = useState(true)
  const [folder, setFolder] = useState(() => resume?.folder ?? 'assets')
  const [query, setQuery] = useState('')
  const [selectedPath, setSelectedPath] = useState<string | null>(() => resume?.selected ?? null)
  const [moveOpen, setMoveOpen] = useState(false)
  const [moveTarget, setMoveTarget] = useState('assets')
  const [dropFolder, setDropFolder] = useState<string | null>(null)
  const [moving, setMoving] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [importing, setImporting] = useState(false)
  const [folderDialog, setFolderDialog] = useState(false)
  const [folderName, setFolderName] = useState('')
  const [width, setWidth] = useState(800)
  const gridRef = useRef<HTMLDivElement>(null)

  const load = useCallback(async (): Promise<void> => {
    if (!worldId) return
    setLoading(true)
    try {
      setListing(await window.api.files.list(worldId))
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não foi possível listar os arquivos.')
    } finally {
      setLoading(false)
    }
  }, [worldId])

  useEffect(() => {
    resume = null
    void load()
  }, [load])

  /** Moves files to a folder; references in pages, sheets and scenes follow (the world reloads when any changed). */
  async function moveTo(paths: string[], target: string, fromPanel = false): Promise<void> {
    if (!worldId || paths.length === 0) return
    setMoving(true)
    try {
      await saveQueue.flushAll()
      const r = await window.api.files.move(worldId, paths, target)
      setMoveOpen(false)
      if (r.moved.length === 0) {
        if (r.skipped > 0) toast.info('Nada foi movido.')
        return
      }
      toast.success(r.moved.length === 1 ? `Movido para ${folderLabel(target)}.` : `${r.moved.length} arquivos movidos para ${folderLabel(target)}.`, {
        description: r.updatedFiles > 0 ? `Referências atualizadas em ${r.updatedFiles} registro(s) do mundo.` : 'Nenhum registro usava o arquivo.'
      })
      const followed = r.moved.find((m) => m.from === selectedPath)
      const newSel = followed?.to ?? selectedPath
      // moving the open file from its panel: go along to its new folder
      const nextFolder = followed && fromPanel ? target : folder
      if (r.updatedFiles > 0) {
        resume = { folder: nextFolder, selected: newSel }
        await useApp.getState().reloadWorld()
        return
      }
      setFolder(nextFolder)
      setSelectedPath(newSel)
      await load()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não foi possível mover.')
    } finally {
      setMoving(false)
    }
  }

  /** Folder cards and breadcrumbs accept files dragged from the grid. */
  const dropProps = (target: string): React.HTMLAttributes<HTMLElement> => ({
    onDragOver: (e) => {
      if (!e.dataTransfer.types.includes(ASSET_DRAG)) return
      e.preventDefault()
      e.stopPropagation()
      e.dataTransfer.dropEffect = 'move'
      setDropFolder(target)
    },
    onDragLeave: () => setDropFolder((d) => (d === target ? null : d)),
    onDrop: (e) => {
      const p = e.dataTransfer.getData(ASSET_DRAG)
      if (!p) return
      e.preventDefault()
      e.stopPropagation()
      setDropFolder(null)
      void moveTo([p], target)
    }
  })

  useEffect(() => {
    const el = gridRef.current
    if (!el) return
    const observer = new ResizeObserver(() => setWidth(el.clientWidth))
    observer.observe(el)
    setWidth(el.clientWidth)
    return () => observer.disconnect()
  }, [])

  const cells = useMemo<Cell[]>(() => {
    if (!listing) return []
    const tokens = fold(query).split(/\s+/).filter(Boolean)
    if (tokens.length > 0) {
      return listing.files.filter((f) => tokens.every((t) => fold(f.path).includes(t))).map((file) => ({ type: 'file' as const, file }))
    }
    const folders = listing.folders.filter((f) => dirName(f) === folder).map((path) => ({ type: 'folder' as const, path }))
    const files = listing.files.filter((f) => dirName(f.path) === folder).map((file) => ({ type: 'file' as const, file }))
    return [...folders, ...files]
  }, [listing, folder, query])

  const columns = Math.max(2, Math.floor((width - 16) / CARD))
  const rowCount = Math.ceil(cells.length / columns)
  const virtualizer = useVirtualizer({
    count: rowCount,
    getScrollElement: () => gridRef.current,
    estimateSize: () => CARD,
    overscan: 3
  })

  const selected = listing?.files.find((f) => f.path === selectedPath) ?? null

  async function importFiles(run: () => Promise<{ imported: string[]; skipped: number; kept?: number } | null>): Promise<void> {
    setImporting(true)
    try {
      const result = await run()
      if (!result) return
      if (result.imported.length > 0) toast.success(`${result.imported.length} arquivo(s) importado(s).`)
      if (result.kept) toast.info(`${result.kept} arquivo(s) já existia(m): ficou só o original.`)
      if (result.skipped > 0) toast.warning(`${result.skipped} item(ns) ignorado(s): tipo não suportado ou não é um arquivo.`)
      await load()
      if (result.imported.length === 1) setSelectedPath(result.imported[0])
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não foi possível importar.')
    } finally {
      setImporting(false)
    }
  }

  async function createFolder(): Promise<void> {
    if (!worldId || !folderName.trim()) return
    try {
      const created = await window.api.files.createFolder(worldId, folder, folderName)
      setFolderDialog(false)
      setFolderName('')
      await load()
      setFolder(created)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não foi possível criar a pasta.')
    }
  }

  function askDeleteFile(file: AssetFile): void {
    if (!worldId) return
    askConfirm({
      title: `Excluir "${baseName(file.path)}"?`,
      description: file.orphan
        ? 'O arquivo vai para a lixeira.'
        : 'Este arquivo está em uso por registros do mundo (capa, avatar ou texto). Ao excluí-lo, esses lugares ficarão com imagem quebrada. Ele vai para a lixeira e pode ser restaurado de lá.',
      confirmLabel: 'Excluir arquivo',
      destructive: true,
      onConfirm: async () => {
        const r = await window.api.files.delete(worldId, [file.path]).catch((e: Error) => {
          toast.error(e.message)
          return null
        })
        if (r && r.trashed > 0) toast.success('Arquivo movido para a lixeira.')
        setSelectedPath(null)
        await load()
      }
    })
  }

  function askDeleteFolder(): void {
    if (!worldId || folder === 'assets') return
    const parent = dirName(folder)
    askConfirm({
      title: `Excluir a pasta "${baseName(folder)}"?`,
      description: 'A pasta e tudo que está dentro dela vão para a lixeira.',
      confirmLabel: 'Excluir pasta',
      destructive: true,
      onConfirm: async () => {
        await window.api.files.delete(worldId, [folder]).catch((e: Error) => toast.error(e.message))
        setFolder(parent)
        setSelectedPath(null)
        await load()
      }
    })
  }

  async function copyPath(file: AssetFile): Promise<void> {
    try {
      await navigator.clipboard.writeText(file.path)
      toast.success('Caminho copiado.')
    } catch {
      toast.error('Não foi possível copiar.')
    }
  }

  if (!world || !worldId) return null
  const crumbs = folder.split('/')

  return (
    <div
      className="relative flex h-full flex-col"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault()
          setDragging(true)
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragging(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        setDragging(false)
        const files = Array.from(e.dataTransfer.files)
        if (files.length > 0) void importFiles(() => window.api.files.importDropped(worldId, folder, files))
      }}
    >
      <div className="flex flex-wrap items-center gap-2 border-b px-5 py-3">
        <h1 className="mr-2 text-xl font-bold">Arquivos</h1>
        <nav aria-label="Pasta atual" className="flex min-w-0 items-center gap-1 text-sm">
          {crumbs.map((c, i) => {
            const path = crumbs.slice(0, i + 1).join('/')
            return (
              <span key={path} className="flex items-center gap-1">
                {i > 0 && <ChevronRight className="size-3.5 text-muted-foreground" />}
                <button
                  onClick={() => {
                    setFolder(path)
                    setQuery('')
                  }}
                  {...dropProps(path)}
                  aria-current={i === crumbs.length - 1 ? 'page' : undefined}
                  className={cn('rounded-sm px-1.5 py-0.5 hover:bg-accent', i === crumbs.length - 1 && 'font-semibold', dropFolder === path && 'bg-primary/20 ring-1 ring-primary')}
                >
                  {i === 0 ? 'Raiz' : c}
                </button>
              </span>
            )
          })}
        </nav>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
            <Input aria-label="Buscar arquivos" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar em todas as pastas…" className="w-64 pl-8" />
          </div>
          <Button variant="outline" size="icon" aria-label="Atualizar lista" disabled={loading} onClick={() => void load()}>
            {loading ? <Loader2 className="animate-spin" /> : <RefreshCw />}
          </Button>
          {folder !== 'assets' && (
            <Button variant="outline" onClick={askDeleteFolder}>
              <Trash2 /> Excluir pasta
            </Button>
          )}
          <Button variant="outline" onClick={() => setFolderDialog(true)}>
            <FolderPlus /> Nova pasta
          </Button>
          <Button disabled={importing} onClick={() => void importFiles(() => window.api.files.pickAndImport(worldId, folder))}>
            {importing ? <Loader2 className="animate-spin" /> : <Upload />} Importar…
          </Button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1">
        <div ref={gridRef} className="min-w-0 flex-1 overflow-y-auto p-2">
          {listing && cells.length === 0 ? (
            <div className="tactical-grid m-3 flex h-64 flex-col items-center justify-center gap-2 rounded-lg border border-dashed text-center text-muted-foreground">
              <FolderOpen className="size-9" />
              <p className="max-w-sm">
                {query ? 'Nenhum arquivo encontrado.' : 'Esta pasta está vazia. Arraste arquivos para cá ou use "Importar…".'}
              </p>
            </div>
          ) : (
            <div style={{ height: virtualizer.getTotalSize(), position: 'relative' }}>
              {virtualizer.getVirtualItems().map((row) => (
                <div
                  key={row.key}
                  className="absolute left-0 grid w-full gap-2 px-1"
                  style={{ top: 0, height: CARD, transform: `translateY(${row.start}px)`, gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
                >
                  {cells.slice(row.index * columns, row.index * columns + columns).map((cell) =>
                    cell.type === 'folder' ? (
                      <button
                        key={cell.path}
                        data-folder={cell.path}
                        onClick={() => setFolder(cell.path)}
                        {...dropProps(cell.path)}
                        className={cn('flex h-40 flex-col items-center justify-center gap-2 rounded-lg border bg-card transition-colors hover:border-primary/60', dropFolder === cell.path && 'border-primary bg-primary/10 ring-2 ring-primary')}
                      >
                        <Folder className="size-10 text-primary" />
                        <span className="max-w-full truncate px-2 text-sm font-medium">{baseName(cell.path)}</span>
                      </button>
                    ) : (
                      <button
                        key={cell.file.path}
                        data-file={cell.file.path}
                        draggable
                        title="Arraste para uma pasta (ou para o caminho no topo) para mover"
                        onDragStart={(e) => {
                          e.dataTransfer.setData(ASSET_DRAG, cell.file.path)
                          e.dataTransfer.effectAllowed = 'move'
                        }}
                        onDragEnd={() => setDropFolder(null)}
                        onClick={() => setSelectedPath(cell.file.path)}
                        aria-pressed={cell.file.path === selectedPath}
                        className={cn(
                          'flex h-40 flex-col overflow-hidden rounded-lg border bg-card text-left transition-colors hover:border-primary/60',
                          cell.file.path === selectedPath && 'border-primary ring-1 ring-primary'
                        )}
                      >
                        <FileThumb file={cell.file} worldId={worldId} className="h-[104px] w-full" />
                        <span className="grid gap-0.5 px-2 py-1.5">
                          <span className="truncate text-xs font-medium">{baseName(cell.file.path)}</span>
                          <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                            {formatMb(cell.file.size)}
                            {cell.file.orphan && <span className="rounded-sm border border-warning/50 px-1 text-warning">sem uso</span>}
                          </span>
                        </span>
                      </button>
                    )
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <aside aria-label="Pré-visualização" className="w-80 shrink-0 overflow-y-auto border-l bg-card/40 p-4">
          {selected ? (
            <div className="grid gap-3">
              <div className="overflow-hidden rounded-md border bg-muted">
                {selected.kind === 'image' && (
                  <img src={assetUrl(worldId, selected.path, selected.modifiedAt)} alt={baseName(selected.path)} className="max-h-72 w-full object-contain" />
                )}
                {selected.kind === 'audio' && (
                  <div className="p-3">
                    <audio controls preload="metadata" src={assetUrl(worldId, selected.path, selected.modifiedAt)} className="w-full" />
                  </div>
                )}
                {selected.kind === 'pdf' && (
                  <iframe title={baseName(selected.path)} src={assetUrl(worldId, selected.path, selected.modifiedAt)} className="h-72 w-full bg-white" />
                )}
                {selected.kind === 'other' && <FileThumb file={selected} worldId={worldId} className="h-40 w-full" />}
              </div>
              <div className="grid gap-1 text-sm">
                <p className="break-all font-medium">{baseName(selected.path)}</p>
                <p className="break-all font-mono text-xs text-muted-foreground">{selected.path}</p>
                <p className="text-xs text-muted-foreground">
                  {formatMb(selected.size)} · {new Date(selected.modifiedAt).toLocaleString('pt-BR')}
                </p>
                {selected.orphan ? (
                  <p className="text-xs text-warning">Nenhum registro do mundo usa este arquivo.</p>
                ) : (
                  <p className="text-xs text-success">Em uso por algum registro do mundo.</p>
                )}
              </div>
              <div className="grid gap-1.5">
                <Button variant="outline" size="sm" onClick={() => void copyPath(selected)}>
                  <Copy /> Copiar caminho
                </Button>
                <Button variant="outline" size="sm" onClick={() => void window.api.files.open(worldId, selected.path).catch((e: Error) => toast.error(e.message))}>
                  <ExternalLink /> Abrir no programa padrão
                </Button>
                <Button variant="outline" size="sm" onClick={() => void window.api.files.reveal(worldId, selected.path).catch((e: Error) => toast.error(e.message))}>
                  <FolderOpen /> Mostrar na pasta
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={moving}
                  onClick={() => {
                    setMoveTarget(dirName(selected.path))
                    setMoveOpen(true)
                  }}
                >
                  <FolderInput /> Mover para outra pasta…
                </Button>
                <Button variant="outline" size="sm" onClick={() => askDeleteFile(selected)}>
                  <Trash2 /> Excluir
                </Button>
              </div>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Selecione um arquivo para ver a pré-visualização. Você também pode arrastar arquivos do computador para esta janela.</p>
          )}
        </aside>
      </div>

      {dragging && (
        <div className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center border-2 border-dashed border-primary bg-background/80 text-lg font-semibold">
          Solte para importar em {folder === 'assets' ? 'Raiz' : baseName(folder)}
        </div>
      )}

      <Dialog open={moveOpen} onOpenChange={setMoveOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Mover "{selected ? baseName(selected.path) : ''}"</DialogTitle>
            <DialogDescription>Escolha a pasta. Páginas, fichas, cenas e tudo o que usa este arquivo passam a apontar para o novo lugar.</DialogDescription>
          </DialogHeader>
          <div role="radiogroup" aria-label="Pasta de destino" className="grid max-h-72 gap-0.5 overflow-y-auto rounded-md border p-1">
            {['assets', ...(listing?.folders ?? [])].map((f) => {
              const here = selected ? dirName(selected.path) === f : false
              const depth = f === 'assets' ? 0 : f.split('/').length - 1
              return (
                <button
                  key={f}
                  type="button"
                  role="radio"
                  aria-checked={moveTarget === f}
                  disabled={here}
                  onClick={() => setMoveTarget(f)}
                  className={cn('flex items-center gap-2 rounded px-2 py-1.5 text-left text-sm disabled:opacity-50', moveTarget === f ? 'bg-primary text-primary-foreground' : 'hover:bg-accent')}
                  style={{ paddingLeft: 8 + depth * 16 }}
                >
                  <Folder className="size-4 shrink-0" />
                  <span className="truncate">{f === 'assets' ? 'Raiz' : baseName(f)}</span>
                  {here && <span className="ml-auto text-[11px]">(atual)</span>}
                </button>
              )
            })}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setMoveOpen(false)}>
              Cancelar
            </Button>
            <Button disabled={!selected || moving || dirName(selected.path) === moveTarget} onClick={() => selected && void moveTo([selected.path], moveTarget, true)}>
              {moving ? <Loader2 className="animate-spin" /> : <FolderInput />} Mover
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={folderDialog} onOpenChange={setFolderDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Nova pasta</DialogTitle>
            <DialogDescription>Será criada dentro de "{folder === 'assets' ? 'Raiz' : baseName(folder)}". Espaços e acentos são convertidos para manter os caminhos estáveis.</DialogDescription>
          </DialogHeader>
          <Input autoFocus value={folderName} maxLength={40} placeholder="Ex.: mapas" onChange={(e) => setFolderName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void createFolder()} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setFolderDialog(false)}>
              Cancelar
            </Button>
            <Button disabled={!folderName.trim()} onClick={() => void createFolder()}>
              Criar pasta
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
