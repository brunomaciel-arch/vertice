import { useState, type FormEvent } from 'react'
import { Logo } from '@renderer/components/Logo'
import { FolderOpen, FolderPlus, History } from 'lucide-react'
import { Button } from '@renderer/components/ui/button'
import { Input } from '@renderer/components/ui/input'
import { useApp } from '@renderer/store/app-store'

export function Welcome(): JSX.Element {
  const recent = useApp((s) => s.recentVaults)
  const createVault = useApp((s) => s.createVault)
  const openVault = useApp((s) => s.openVault)
  const openRecentVault = useApp((s) => s.openRecentVault)
  const [name, setName] = useState('MeuVault')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent): Promise<void> {
    e.preventDefault()
    setBusy(true)
    await createVault(name)
    setBusy(false)
  }

  return (
    <div className="tactical-grid flex h-full items-center justify-center overflow-y-auto p-8">
      <div className="grid w-full max-w-4xl gap-10 md:grid-cols-[1.1fr_1fr] md:items-center">
        <div>
          <Logo className="mb-5 size-20 drop-shadow-xl" />
          <h1 className="font-display text-5xl font-bold leading-none tracking-tight">Vértice</h1>
          <p className="mt-2 text-sm font-medium uppercase tracking-[0.2em] text-muted-foreground">Worldbuilding &amp; VTT</p>
          <p className="mt-5 max-w-md text-base leading-relaxed text-muted-foreground">
            Worldbuilding, campanhas de RPG e mesa virtual em um só lugar. Tudo fica numa pasta do seu computador e
            funciona sem internet.
          </p>
          <p className="mt-3 max-w-md text-sm leading-relaxed text-muted-foreground">
            Essa pasta é o <strong className="text-foreground">Vault</strong>. Se você a criar dentro do OneDrive ou do
            Google Drive, seus mundos sincronizam sozinhos.
          </p>
        </div>

        <div className="grid gap-5 rounded-lg border bg-card/95 p-6 shadow-xl">
          <form onSubmit={(e) => void submit(e)} className="grid gap-2">
            <label htmlFor="vault-name" className="text-sm font-medium">
              Criar um novo Vault
            </label>
            <Input
              id="vault-name"
              value={name}
              maxLength={60}
              onChange={(e) => setName(e.target.value)}
              placeholder="Nome do Vault"
            />
            <Button type="submit" disabled={busy || !name.trim()}>
              <FolderPlus /> Escolher local e criar…
            </Button>
          </form>

          <div className="grid gap-2">
            <p className="text-sm font-medium">Já tem um Vault?</p>
            <Button variant="outline" onClick={() => void openVault()}>
              <FolderOpen /> Abrir Vault existente…
            </Button>
          </div>

          {recent.length > 0 && (
            <div className="grid gap-1.5">
              <p className="flex items-center gap-1.5 text-sm font-medium">
                <History className="size-4" /> Recentes
              </p>
              <ul className="grid gap-1">
                {recent.map((v) => (
                  <li key={v.path}>
                    <button
                      onClick={() => void openRecentVault(v.path)}
                      className="w-full rounded-md border px-3 py-2 text-left transition-colors hover:border-primary/60 hover:bg-accent"
                    >
                      <span className="block truncate font-medium">{v.name}</span>
                      <span className="block truncate font-mono text-xs text-muted-foreground">{v.path}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
