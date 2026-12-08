import { useEffect } from 'react'
import { Loader2 } from 'lucide-react'
import { toast, Toaster } from 'sonner'
import { saveQueue } from '@renderer/lib/save-queue'
import { CommandPalette } from '@renderer/components/CommandPalette'
import { ConfirmDialog, PromptDialog } from '@renderer/components/ConfirmDialog'
import { SettingsDialog } from '@renderer/components/SettingsDialog'
import { UpdateNotifier } from '@renderer/components/Updates'
import { Shell } from '@renderer/components/Shell'
import { WorldFormDialog } from '@renderer/components/WorldFormDialog'
import { Welcome } from '@renderer/views/Welcome'
import { useApp } from '@renderer/store/app-store'

export default function App(): JSX.Element {
  const booting = useApp((s) => s.booting)
  const vault = useApp((s) => s.vault)
  const theme = useApp((s) => s.theme)

  useEffect(() => {
    void useApp.getState().boot()
    // Before the window closes, the main process asks us to write everything still pending.
    window.api.app.onFlushRequest(() => saveQueue.flushAll())
  }, [])

  // Ctrl+K (Cmd+K on macOS) toggles the command palette while a Vault is open.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 's') {
        event.preventDefault()
        void saveQueue.flushAll().then(() => {
          if (!saveQueue.error) toast.success('Tudo salvo.', { id: 'manual-save', duration: 1500 })
        })
        return
      }
      // Ctrl+\ collapses/expands the sidebar (US "\" key or the ABNT2 key left of Z)
      if ((event.ctrlKey || event.metaKey) && !event.altKey && (event.key === '\\' || event.code === 'Backslash' || event.code === 'IntlBackslash')) {
        if (!useApp.getState().vault) return
        event.preventDefault()
        useApp.getState().toggleSidebar()
        return
      }
      if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'k') {
        const state = useApp.getState()
        if (!state.vault) return
        event.preventDefault()
        state.setPaletteOpen(!state.paletteOpen)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  if (booting) {
    return (
      <div className="flex h-full items-center justify-center text-muted-foreground" role="status">
        <Loader2 className="mr-2 size-5 animate-spin" /> Abrindo o Vértice…
      </div>
    )
  }

  return (
    <>
      {vault ? (
        <>
          <Shell />
          <WorldFormDialog />
          <ConfirmDialog />
          <PromptDialog />
          <SettingsDialog />
          <UpdateNotifier />
          <CommandPalette />
        </>
      ) : (
        <Welcome />
      )}
      <Toaster
        theme={theme}
        position="bottom-right"
        toastOptions={{ classNames: { toast: '!border !border-border !bg-popover !text-popover-foreground' } }}
      />
    </>
  )
}
