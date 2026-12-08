import { toast } from 'sonner'
import { create } from 'zustand'
import type { RecentVault, ThemeName, VaultInfo, WorldInput, WorldMeta } from '@shared/types'
import { saveQueue } from '@renderer/lib/save-queue'

export type View =
  | 'worlds'
  | 'world-home'
  | 'storage'
  | 'wiki'
  | 'ideas'
  | 'journal'
  | 'files'
  | 'flow'
  | 'graph'
  | 'genealogy'
  | 'cartography'
  | 'chronos'
  | 'calendar'
  | 'sheets'
  | 'bestiary'
  | 'roller'
  | 'vtt'

export interface PromptRequest {
  title: string
  label: string
  initial: string
  confirmLabel: string
  maxLength?: number
  onSubmit: (value: string) => Promise<void> | void
}

export interface ConfirmRequest {
  title: string
  description: string
  confirmLabel: string
  destructive?: boolean
  onConfirm: () => Promise<void> | void
}

export type WorldDialogState = { mode: 'create' } | { mode: 'edit'; world: WorldMeta } | null

interface AppState {
  booting: boolean
  vault: VaultInfo | null
  recentVaults: RecentVault[]
  theme: ThemeName
  worlds: WorldMeta[]
  worldsLoaded: boolean
  currentWorldId: string | null
  view: View
  sidebarCollapsed: boolean
  paletteOpen: boolean
  settingsOpen: boolean
  worldDialog: WorldDialogState
  confirm: ConfirmRequest | null
  prompt: PromptRequest | null
  /** Label of the long-running operation in progress (export, import, duplicate...). */
  busy: string | null

  boot: () => Promise<void>
  setTheme: (theme: ThemeName) => Promise<void>
  toggleTheme: () => Promise<void>
  toggleSidebar: () => void
  setSidebarCollapsed: (collapsed: boolean) => void
  setPaletteOpen: (open: boolean) => void
  setSettingsOpen: (open: boolean) => void
  openWorldDialog: (state: WorldDialogState) => void
  askConfirm: (request: ConfirmRequest | null) => void
  /** Asks for a short text (rename and similar). */
  askText: (request: PromptRequest | null) => void

  createVault: (name: string) => Promise<boolean>
  openVault: () => Promise<boolean>
  openRecentVault: (path: string) => Promise<boolean>
  closeVault: () => Promise<void>

  refreshWorlds: () => Promise<void>
  enterWorld: (id: string) => void
  /** Reloads everything of the open world from disk (after files changed outside the editors, like a move). */
  reloadWorld: () => Promise<void>
  go: (view: View) => void
  saveWorld: (existingId: string | null, input: WorldInput) => Promise<boolean>
  duplicateWorld: (id: string) => Promise<void>
  setArchived: (id: string, archived: boolean) => Promise<void>
  trashWorld: (id: string) => Promise<void>
  exportWorld: (id: string) => Promise<void>
  importWorld: () => Promise<void>
}

const errorMessage = (e: unknown): string => (e instanceof Error ? e.message : 'Ocorreu um erro inesperado.')

function applyThemeClass(theme: ThemeName): void {
  document.documentElement.classList.toggle('light', theme === 'light')
}

export const useApp = create<AppState>()((set, get) => {
  /** Runs an action, reporting failures as a toast instead of crashing the UI. */
  async function guard<T>(fn: () => Promise<T>, busyLabel?: string): Promise<T | undefined> {
    if (busyLabel) set({ busy: busyLabel })
    try {
      return await fn()
    } catch (e) {
      toast.error(errorMessage(e))
      return undefined
    } finally {
      if (busyLabel) set({ busy: null })
    }
  }

  async function enterVault(info: VaultInfo): Promise<void> {
    set({ vault: info, currentWorldId: null, view: 'worlds', worlds: [], worldsLoaded: false })
    const recent = await window.api.vault.recent()
    set({ recentVaults: recent })
    await get().refreshWorlds()
  }

  return {
    booting: true,
    vault: null,
    recentVaults: [],
    theme: 'dark',
    worlds: [],
    worldsLoaded: false,
    currentWorldId: null,
    view: 'worlds',
    sidebarCollapsed: false,
    paletteOpen: false,
    settingsOpen: false,
    worldDialog: null,
    confirm: null,
    prompt: null,
    busy: null,

    boot: async () => {
      await guard(async () => {
        const settings = await window.api.app.getSettings()
        applyThemeClass(settings.theme)
        set({ theme: settings.theme })
        const vault = await window.api.vault.current()
        if (vault) await enterVault(vault)
        else set({ recentVaults: await window.api.vault.recent() })
      })
      set({ booting: false })
    },

    setTheme: async (theme) => {
      applyThemeClass(theme)
      set({ theme })
      await guard(() => window.api.app.setTheme(theme))
    },
    toggleTheme: () => get().setTheme(get().theme === 'dark' ? 'light' : 'dark'),
    toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
    setSidebarCollapsed: (collapsed) => set({ sidebarCollapsed: collapsed }),
    setPaletteOpen: (open) => set({ paletteOpen: open }),
    setSettingsOpen: (open) => set({ settingsOpen: open }),
    openWorldDialog: (state) => set({ worldDialog: state }),
    askConfirm: (request) => set({ confirm: request }),
    askText: (request) => set({ prompt: request }),

    createVault: async (name) => {
      const info = await guard(() => window.api.vault.create(name))
      if (!info) return false
      await enterVault(info)
      toast.success(`Vault "${info.name}" criado.`)
      return true
    },
    openVault: async () => {
      const info = await guard(() => window.api.vault.open())
      if (!info) return false
      await enterVault(info)
      return true
    },
    openRecentVault: async (path) => {
      const info = await guard(() => window.api.vault.openRecent(path))
      if (!info) {
        set({ recentVaults: await window.api.vault.recent() })
        return false
      }
      await enterVault(info)
      return true
    },
    closeVault: async () => {
      await guard(() => window.api.vault.close())
      const recent = await window.api.vault.recent().catch(() => [])
      set({
        vault: null,
        worlds: [],
        worldsLoaded: false,
        currentWorldId: null,
        view: 'worlds',
        settingsOpen: false,
        recentVaults: recent
      })
    },

    refreshWorlds: async () => {
      const worlds = await guard(() => window.api.worlds.list())
      if (!worlds) return
      const { currentWorldId } = get()
      const stillThere = currentWorldId ? worlds.some((w) => w.id === currentWorldId) : false
      set({
        worlds,
        worldsLoaded: true,
        ...(currentWorldId && !stillThere ? { currentWorldId: null, view: 'worlds' as View } : {})
      })
    },

    enterWorld: (id) => set({ currentWorldId: id, view: 'world-home' }),
    reloadWorld: async () => {
      const { currentWorldId: id, view } = get()
      if (!id) return
      await saveQueue.flushAll()
      // closing and reopening remounts every view and reloads every store of the world
      set({ currentWorldId: null })
      await new Promise((r) => setTimeout(r, 0))
      set({ currentWorldId: id, view })
      await get().refreshWorlds()
    },
    go: (view) => {
      if (view !== 'worlds' && !get().currentWorldId) return
      set({ view })
    },

    saveWorld: async (existingId, input) => {
      const saved = await guard(() =>
        existingId ? window.api.worlds.update(existingId, input) : window.api.worlds.create(input)
      )
      if (!saved) return false
      await get().refreshWorlds()
      toast.success(existingId ? 'Alterações salvas.' : `Mundo "${saved.name}" criado.`)
      return true
    },

    duplicateWorld: async (id) => {
      const copy = await guard(() => window.api.worlds.duplicate(id), 'Duplicando mundo…')
      if (!copy) return
      await get().refreshWorlds()
      toast.success(`Cópia criada: "${copy.name}".`)
    },

    setArchived: async (id, archived) => {
      const world = await guard(() => window.api.worlds.setArchived(id, archived))
      if (!world) return
      await get().refreshWorlds()
      toast.success(archived ? 'Mundo arquivado.' : 'Mundo restaurado.')
    },

    trashWorld: async (id) => {
      const done = await guard(async () => {
        await window.api.worlds.trash(id)
        return true
      }, 'Movendo para a lixeira…')
      if (!done) return
      await get().refreshWorlds()
      toast.success('Mundo movido para a lixeira.')
    },

    exportWorld: async (id) => {
      const result = await guard(() => window.api.backup.exportWorld(id), 'Exportando mundo…')
      if (!result || result.canceled) return
      toast.success('Mundo exportado com sucesso.', { description: result.filePath })
    },

    importWorld: async () => {
      const result = await guard(() => window.api.backup.importWorld(), 'Importando mundo…')
      if (!result || result.canceled || !result.world) return
      await get().refreshWorlds()
      toast.success(
        result.duplicated
          ? `Importado como "${result.world.name}" (já existia um mundo com o mesmo identificador).`
          : `Mundo "${result.world.name}" importado.`
      )
    }
  }
})
