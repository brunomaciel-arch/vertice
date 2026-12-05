import { useEffect, useMemo, useRef, useState } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { FolderOpen, ImageOff, Search, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { create } from 'zustand'
import type { AssetFile } from '@shared/types'
import { Button } from '@renderer/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@renderer/components/ui/dialog'
import { Input } from '@renderer/components/ui/input'
import { assetUrl, cn } from '@renderer/lib/utils'

/*
 * One image chooser for every place that takes a picture (avatars, maps, covers, portraits, Flow images, tokens…):
 * import a new file from the computer, or reuse one that is already in the world's Files.
 */

export type ImageSubdir = 'images' | 'avatars' | 'maps'

/** What the person chose: a file already in the world, or whatever the upload step returned. */
export type PickResult<U> = { asset: string } | { uploaded: U }

interface PickRequest {
  worldId: string
  title: string
  upload: () => Promise<unknown>
  resolve: (r: PickResult<unknown> | null) => void
}

const usePicker = create<{ req: PickRequest | null }>(() => ({ req: null }))

/** Opens the chooser with a custom upload step (e.g. the world cover, which is imported only on save). */
export function pickImageSource<U>(worldId: string, title: string, upload: () => Promise<U | null>): Promise<PickResult<U> | null> {
  return new Promise((resolve) => {
    // a second request replaces a pending one (which then counts as cancelled)
    usePicker.getState().req?.resolve(null)
    usePicker.setState({ req: { worldId, title, upload, resolve: resolve as (r: PickResult<unknown> | null) => void } })
  })
}

/** Same contract as window.api.images.pickAndImport: the image's path inside the world, or null if cancelled. */
export async function pickImage(worldId: string, subdir: ImageSubdir, title = 'Escolher imagem'): Promise<string | null> {
  const r = await pickImageSource(worldId, title, () => window.api.images.pickAndImport(worldId, subdir))
  if (!r) return null
  return 'asset' in r ? r.asset : r.uploaded
}

const COLS = 4
const ROW = 132

export function ImagePickerDialog(): JSX.Element {
  const req = usePicker((s) => s.req)
  const [files, setFiles] = useState<AssetFile[] | null>(null)
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)
  // keeps the last request while the dialog animates out (req is already null then)
  const last = useRef<PickRequest | null>(null)
  if (req) last.current = req
  const worldId = last.current?.worldId ?? ''

  useEffect(() => {
    if (!req) return
    setQuery('')
    setFiles(null)
    let alive = true
    window.api.files
      .list(req.worldId)
      .then((l) => alive && setFiles(l.files.filter((f) => f.kind === 'image').sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt))))
      .catch(() => alive && setFiles([]))
    return () => {
      alive = false
    }
  }, [req])

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (files ?? []).filter((f) => !q || f.path.toLowerCase().includes(q))
  }, [files, query])
  const rows = Math.ceil(shown.length / COLS)
  const virtualizer = useVirtualizer({ count: rows, getScrollElement: () => scrollRef.current, estimateSize: () => ROW, overscan: 2 })

  const finish = (r: PickResult<unknown> | null): void => {
    req?.resolve(r)
    usePicker.setState({ req: null })
  }
  const upload = async (): Promise<void> => {
    if (!req) return
    setBusy(true)
    try {
      const u = await req.upload()
      if (u) finish({ uploaded: u })
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não foi possível usar a imagem.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={!!req} onOpenChange={(o) => !o && finish(null)}>
      <DialogContent className="max-w-2xl" aria-label="Escolher imagem">
        <DialogHeader>
          <DialogTitle>{last.current?.title ?? 'Escolher imagem'}</DialogTitle>
          <DialogDescription>Envie uma imagem do computador ou reutilize uma que já está nos Arquivos deste mundo.</DialogDescription>
        </DialogHeader>
        <Button onClick={() => void upload()} disabled={busy} className="justify-start">
          <Upload /> Enviar do computador…
        </Button>
        <div className="grid gap-2">
          <div className="flex items-center gap-2">
            <FolderOpen className="size-4 text-muted-foreground" aria-hidden="true" />
            <p className="text-sm font-medium">Dos Arquivos do mundo</p>
            <span className="text-xs text-muted-foreground">{files ? `${shown.length} imagem${shown.length === 1 ? '' : 's'}` : 'carregando…'}</span>
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input aria-label="Buscar nos Arquivos" placeholder="Buscar pelo nome ou pasta…" value={query} onChange={(e) => setQuery(e.target.value)} className="pl-8" />
          </div>
          <div ref={scrollRef} className="h-[340px] overflow-y-auto rounded-md border bg-muted/30 p-2" role="listbox" aria-label="Imagens dos Arquivos">
            {files && shown.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-sm text-muted-foreground">
                <ImageOff className="size-6" aria-hidden="true" />
                {files.length === 0 ? 'Ainda não há imagens nos Arquivos deste mundo.' : 'Nenhuma imagem com esse nome.'}
              </div>
            ) : (
              <div style={{ height: virtualizer.getTotalSize(), position: 'relative' }}>
                {virtualizer.getVirtualItems().map((row) => (
                  <div key={row.key} className="absolute inset-x-0 grid grid-cols-4 gap-2" style={{ top: row.start, height: ROW - 8 }}>
                    {shown.slice(row.index * COLS, row.index * COLS + COLS).map((f) => {
                      const name = f.path.split('/').pop() ?? f.path
                      return (
                        <button
                          key={f.path}
                          type="button"
                          role="option"
                          aria-selected={false}
                          data-pick-image={f.path}
                          title={f.path.replace(/^assets\//, '')}
                          onClick={() => finish({ asset: f.path })}
                          className={cn('group grid min-w-0 grid-rows-[1fr_auto] overflow-hidden rounded-md border bg-card text-left outline-none hover:border-primary focus-visible:ring-2 focus-visible:ring-ring')}
                        >
                          <img src={assetUrl(worldId, f.path)} alt="" loading="lazy" decoding="async" draggable={false} className="h-full min-h-0 w-full object-cover" />
                          <span className="truncate px-1.5 py-1 text-[11px] text-muted-foreground group-hover:text-foreground">{name}</span>
                        </button>
                      )
                    })}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
