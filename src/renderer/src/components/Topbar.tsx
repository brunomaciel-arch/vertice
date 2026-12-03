import { useEffect, useState } from 'react'
import { AlertTriangle, Check, ChevronsUpDown, Loader2, Moon, Search, Sun } from 'lucide-react'
import { saveQueue } from '@renderer/lib/save-queue'
import { Button } from '@renderer/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@renderer/components/ui/dropdown-menu'
import { WorldCover } from '@renderer/components/WorldCover'
import { useApp } from '@renderer/store/app-store'

function SaveIndicator(): JSX.Element | null {
  const [, force] = useState(0)
  useEffect(() => saveQueue.subscribe(() => force((n) => n + 1)), [])
  const worldOpen = useApp((s) => s.currentWorldId !== null)
  if (!worldOpen) return null

  if (saveQueue.error) {
    return (
      <span role="status" className="flex items-center gap-1.5 text-xs text-destructive" title={saveQueue.error}>
        <AlertTriangle className="size-3.5" /> Não salvo (Ctrl+S tenta de novo)
      </span>
    )
  }
  if (saveQueue.pending > 0) {
    return (
      <span role="status" className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Loader2 className="size-3.5 animate-spin" /> Salvando…
      </span>
    )
  }
  return (
    <span role="status" className="flex items-center gap-1.5 text-xs text-muted-foreground">
      <Check className="size-3.5 text-success" /> Salvo
    </span>
  )
}

export function Topbar(): JSX.Element {
  const worlds = useApp((s) => s.worlds)
  const currentWorldId = useApp((s) => s.currentWorldId)
  const enterWorld = useApp((s) => s.enterWorld)
  const go = useApp((s) => s.go)
  const setPaletteOpen = useApp((s) => s.setPaletteOpen)
  const theme = useApp((s) => s.theme)
  const toggleTheme = useApp((s) => s.toggleTheme)
  const busy = useApp((s) => s.busy)

  const current = worlds.find((w) => w.id === currentWorldId) ?? null
  const active = worlds.filter((w) => !w.archived)

  return (
    <header className="flex h-12 shrink-0 items-center gap-3 border-b bg-background px-4">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="sm" className="max-w-[260px] gap-2">
            {current && <WorldCover world={current} className="size-5 rounded-sm" letterClassName="text-[10px]" />}
            <span className="truncate">{current ? current.name : 'Selecionar mundo'}</span>
            <ChevronsUpDown className="opacity-60" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="max-h-80 w-64 overflow-y-auto">
          <DropdownMenuLabel>Mundos do Vault</DropdownMenuLabel>
          {active.length === 0 && <p className="px-2 py-2 text-sm text-muted-foreground">Nenhum mundo ainda.</p>}
          {active.map((w) => (
            <DropdownMenuItem key={w.id} onSelect={() => enterWorld(w.id)}>
              <WorldCover world={w} className="size-5 rounded-sm" letterClassName="text-[10px]" />
              <span className="truncate">{w.name}</span>
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => go('worlds')}>Ver todos os mundos</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <button
        onClick={() => setPaletteOpen(true)}
        className="mx-auto flex h-8 w-full max-w-md items-center gap-2 rounded-md border bg-muted/50 px-3 text-left text-muted-foreground transition-colors hover:border-primary/60 hover:text-foreground"
      >
        <Search className="size-4" />
        <span className="flex-1 truncate">Buscar entidades, notas e comandos</span>
        <kbd className="rounded border px-1.5 py-px font-mono text-[11px]">Ctrl K</kbd>
      </button>

      <div className="flex items-center gap-3">
        <SaveIndicator />
        {busy && (
          <span role="status" className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Loader2 className="size-3.5 animate-spin" /> {busy}
          </span>
        )}
        <Button variant="ghost" size="icon" onClick={() => void toggleTheme()} aria-label="Alternar tema claro/escuro">
          {theme === 'dark' ? <Sun /> : <Moon />}
        </Button>
      </div>
    </header>
  )
}
