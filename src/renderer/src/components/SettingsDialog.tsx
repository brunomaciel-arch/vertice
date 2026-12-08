import { useEffect, useState } from 'react'
import { FolderOpen, LogOut, Moon, Sun } from 'lucide-react'
import { Button } from '@renderer/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@renderer/components/ui/dialog'
import { useApp } from '@renderer/store/app-store'
import { cn } from '@renderer/lib/utils'
import { toast } from 'sonner'
import { UpdatesSection } from '@renderer/components/Updates'

export function SettingsDialog(): JSX.Element {
  const open = useApp((s) => s.settingsOpen)
  const setOpen = useApp((s) => s.setSettingsOpen)
  const vault = useApp((s) => s.vault)
  const theme = useApp((s) => s.theme)
  const setTheme = useApp((s) => s.setTheme)
  const closeVault = useApp((s) => s.closeVault)
  const [version, setVersion] = useState('')

  useEffect(() => {
    void window.api.app.getVersion().then(setVersion).catch(() => undefined)
  }, [])

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Configurações</DialogTitle>
          <DialogDescription>Aparência, local dos seus dados e atualizações.</DialogDescription>
        </DialogHeader>

        <section className="grid gap-2">
          <h3 className="text-sm font-semibold">Tema</h3>
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Tema">
            {(
              [
                { value: 'dark', label: 'Escuro', icon: Moon },
                { value: 'light', label: 'Claro', icon: Sun }
              ] as const
            ).map(({ value, label, icon: Icon }) => (
              <button
                key={value}
                role="radio"
                aria-checked={theme === value}
                onClick={() => void setTheme(value)}
                className={cn(
                  'flex items-center justify-center gap-2 rounded-md border px-3 py-2 text-sm transition-colors hover:bg-accent',
                  theme === value && 'border-primary bg-accent text-accent-foreground'
                )}
              >
                <Icon className="size-4" /> {label}
              </button>
            ))}
          </div>
        </section>

        <section className="grid gap-2">
          <h3 className="text-sm font-semibold">Vault</h3>
          <div className="rounded-md border bg-muted/40 p-3">
            <p className="font-medium">{vault?.name}</p>
            <p className="break-all font-mono text-xs text-muted-foreground">{vault?.path}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => void window.api.vault.reveal().catch((e: Error) => toast.error(e.message))}
            >
              <FolderOpen /> Abrir pasta do Vault
            </Button>
            <Button variant="outline" size="sm" onClick={() => void closeVault()}>
              <LogOut /> Trocar de Vault
            </Button>
          </div>
        </section>

        <UpdatesSection />

        <p className="text-xs text-muted-foreground">Vértice {version && `v${version}`}</p>
      </DialogContent>
    </Dialog>
  )
}
