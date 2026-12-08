import { useEffect, useRef, useState } from 'react'
import { Download, ExternalLink, Loader2, RefreshCw, RotateCw } from 'lucide-react'
import { toast } from 'sonner'
import type { UpdateState } from '@shared/types'
import { Button } from '@renderer/components/ui/button'
import { saveQueue } from '@renderer/lib/save-queue'
import { useApp } from '@renderer/store/app-store'

/* Self-update from GitHub Releases: the "Atualizações" section of Configurações and the toasts that announce it. */

const RELEASES = 'https://github.com/brunomaciel-arch/vertice/releases'

function useUpdateState(): UpdateState | null {
  const [state, setState] = useState<UpdateState | null>(null)
  useEffect(() => {
    let alive = true
    void window.api.updates
      .state()
      .then((s) => alive && setState(s))
      .catch(() => undefined)
    const off = window.api.updates.onState(setState)
    return () => {
      alive = false
      off()
    }
  }, [])
  return state
}

export async function installNow(): Promise<void> {
  // every pending save reaches the disk before the app closes for the installer
  await saveQueue.flushAll()
  await window.api.updates.install()
}

const mb = (bytes: number): string => `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB/s`

export function UpdatesSection(): JSX.Element {
  const s = useUpdateState()
  if (!s) return <p className="text-sm text-muted-foreground">Carregando…</p>
  const busy = s.status === 'checking' || s.status === 'downloading'
  return (
    <section className="grid gap-2" aria-label="Atualizações">
      <h3 className="text-sm font-semibold">Atualizações</h3>
      <div className="grid gap-2 rounded-md border bg-muted/40 p-3 text-sm" data-update-status={s.status}>
        <p>
          Versão instalada: <span className="font-mono">{s.current}</span>
        </p>
        {s.status === 'disabled' && <p className="text-xs text-muted-foreground">{s.error}</p>}
        {s.status === 'checking' && (
          <p className="flex items-center gap-2 text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Procurando no GitHub…
          </p>
        )}
        {s.status === 'none' && <p className="text-success">Você está na versão mais recente.</p>}
        {s.status === 'error' && <p className="text-destructive">{s.error}</p>}
        {(s.status === 'available' || s.status === 'downloading' || s.status === 'ready') && s.version && (
          <div className="grid gap-2">
            <p className="font-semibold text-primary">Nova versão: {s.version}</p>
            {s.notes && <pre className="max-h-40 overflow-y-auto whitespace-pre-wrap rounded border bg-background p-2 font-sans text-xs text-muted-foreground">{s.notes}</pre>}
          </div>
        )}
        {s.status === 'downloading' && (
          <div className="grid gap-1">
            <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Download da atualização" aria-valuenow={s.percent ?? 0} aria-valuemin={0} aria-valuemax={100}>
              <div className="h-full bg-primary transition-[width]" style={{ width: `${s.percent ?? 0}%` }} />
            </div>
            <p className="text-xs text-muted-foreground">
              Baixando… {s.percent ?? 0}%{s.bytesPerSecond ? ` · ${mb(s.bytesPerSecond)}` : ''}
            </p>
          </div>
        )}
        {s.status === 'ready' && <p className="text-xs text-muted-foreground">Baixada e conferida. Instale agora, ou simplesmente feche o Vértice quando quiser: ela entra ao fechar.</p>}
        <div className="flex flex-wrap gap-2">
          {s.status === 'available' && (
            <Button size="sm" onClick={() => void window.api.updates.download()}>
              <Download /> Baixar e preparar
            </Button>
          )}
          {s.status === 'ready' && (
            <Button size="sm" onClick={() => void installNow()}>
              <RotateCw /> Reiniciar e atualizar
            </Button>
          )}
          {s.status !== 'disabled' && s.status !== 'ready' && (
            <Button size="sm" variant="outline" disabled={busy} onClick={() => void window.api.updates.check()}>
              {s.status === 'checking' ? <Loader2 className="animate-spin" /> : <RefreshCw />} Procurar atualizações
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={() => window.open(RELEASES)}>
            <ExternalLink /> Ver no GitHub
          </Button>
        </div>
        {s.status !== 'disabled' && (
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" checked={s.auto} onChange={(e) => void window.api.updates.setAuto(e.target.checked)} className="accent-[hsl(var(--primary))]" />
            Procurar uma nova versão ao abrir o Vértice (nunca baixa nem instala sem você pedir)
          </label>
        )}
      </div>
    </section>
  )
}

/** Toasts when the quiet check at start-up finds something, and when the download is ready. */
export function UpdateNotifier(): null {
  const s = useUpdateState()
  const told = useRef<string>('')
  useEffect(() => {
    if (!s?.version) return
    const key = `${s.status}:${s.version}`
    if (told.current === key) return
    if (s.status === 'available') {
      told.current = key
      toast.info(`Vértice ${s.version} disponível`, {
        description: 'Veja o que mudou e atualize em Configurações.',
        duration: 15000,
        action: { label: 'Ver', onClick: () => useApp.getState().setSettingsOpen(true) }
      })
    } else if (s.status === 'ready') {
      told.current = key
      toast.success(`Vértice ${s.version} pronto para instalar`, {
        description: 'Reinicie agora ou feche o Vértice quando quiser.',
        duration: 30000,
        action: { label: 'Reiniciar', onClick: () => void installNow() }
      })
    }
  }, [s])
  return null
}
