import { toast } from 'sonner'
import { create } from 'zustand'
import type { GenealogyMeta, GenealogyTree } from '@shared/types'
import { saveQueue } from '@renderer/lib/save-queue'

interface GenealogyState {
  worldId: string | null
  index: GenealogyMeta[]
  indexLoaded: boolean
  activeTreeId: string | null
  tree: GenealogyTree | null
  loading: boolean

  loadIndex: (worldId: string) => Promise<void>
  reset: () => void
  createTree: (name: string, memberIds?: string[]) => Promise<void>
  openTree: (id: string) => Promise<void>
  closeTree: () => void
  renameTree: (name: string) => void
  deleteTree: (id: string) => Promise<void>
  renameTreeById: (id: string, name: string) => Promise<void>
  duplicateTree: (id: string) => Promise<void>
  addMembers: (ids: string[]) => void
  removeMember: (id: string) => void
  setPositions: (positions: GenealogyTree['positions']) => void
  /** Forgets manual positions so the automatic layout takes over. */
  clearPositions: () => void
}

export const useGenealogy = create<GenealogyState>()((set, get) => {
  function save(): void {
    const { worldId, activeTreeId } = get()
    if (!worldId || !activeTreeId) return
    const treeId = activeTreeId
    saveQueue.schedule(`tree:${treeId}`, async () => {
      const s = get()
      if (s.worldId !== worldId || s.activeTreeId !== treeId || !s.tree) return
      await window.api.trees.write(worldId, treeId, s.tree)
      set((cur) => ({ index: cur.index.map((t) => (t.id === treeId && cur.tree ? { ...t, name: cur.tree.name, memberCount: cur.tree.memberIds.length } : t)) }))
    })
  }
  const edit = (fn: (t: GenealogyTree) => GenealogyTree): void => {
    const tree = get().tree
    if (!tree) return
    set({ tree: fn(tree) })
    save()
  }
  async function guard<T>(fn: () => Promise<T>): Promise<T | undefined> {
    try {
      return await fn()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Ocorreu um erro inesperado.')
      return undefined
    }
  }

  return {
    worldId: null,
    index: [],
    indexLoaded: false,
    activeTreeId: null,
    tree: null,
    loading: false,

    loadIndex: async (worldId) => {
      set({ worldId, index: [], indexLoaded: false, activeTreeId: null, tree: null })
      const index = await guard(() => window.api.trees.list(worldId))
      if (get().worldId === worldId) set({ index: index ?? [], indexLoaded: true })
    },
    reset: () => set({ worldId: null, index: [], indexLoaded: false, activeTreeId: null, tree: null }),

    createTree: async (name, memberIds = []) => {
      const worldId = get().worldId
      if (!worldId) return
      const tree = await guard(() => window.api.trees.create(worldId, name, memberIds))
      if (!tree) return
      set((s) => ({ index: [...s.index, { id: tree.id, name: tree.name, memberCount: tree.memberIds.length, updatedAt: tree.updatedAt }].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')) }))
      await get().openTree(tree.id)
    },
    openTree: async (id) => {
      const { worldId, activeTreeId } = get()
      if (!worldId) return
      if (activeTreeId) await saveQueue.flush(`tree:${activeTreeId}`)
      set({ loading: true })
      const tree = await guard(() => window.api.trees.read(worldId, id))
      if (get().worldId !== worldId) return
      set({ loading: false, ...(tree ? { activeTreeId: id, tree } : {}) })
    },
    closeTree: () => {
      const id = get().activeTreeId
      if (id) void saveQueue.flush(`tree:${id}`)
      set({ activeTreeId: null, tree: null })
    },
    renameTree: (name) => edit((t) => ({ ...t, name })),
    deleteTree: async (id) => {
      const worldId = get().worldId
      if (!worldId) return
      saveQueue.cancel(`tree:${id}`)
      const ok = await guard(async () => {
        await window.api.trees.delete(worldId, id)
        return true
      })
      if (!ok) return
      set((s) => ({ index: s.index.filter((t) => t.id !== id), ...(s.activeTreeId === id ? { activeTreeId: null, tree: null } : {}) }))
      toast.success('Árvore movida para a lixeira. As entidades e relações continuam na Wiki.')
    },
    renameTreeById: async (id, name) => {
      const worldId = get().worldId
      if (!worldId || !name.trim()) return
      if (get().activeTreeId === id) {
        get().renameTree(name.trim())
        await saveQueue.flush(`tree:${id}`)
        return
      }
      const ok = await guard(async () => {
        const tree = await window.api.trees.read(worldId, id)
        await window.api.trees.write(worldId, id, { ...tree, name: name.trim() })
        return true
      })
      if (ok) set((s) => ({ index: s.index.map((t) => (t.id === id ? { ...t, name: name.trim() } : t)).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')) }))
    },
    duplicateTree: async (id) => {
      const worldId = get().worldId
      if (!worldId) return
      await saveQueue.flush(`tree:${id}`)
      const copy = await guard(async () => {
        const src = await window.api.trees.read(worldId, id)
        const created = await window.api.trees.create(worldId, `${src.name} (cópia)`, src.memberIds)
        await window.api.trees.write(worldId, created.id, { ...created, positions: src.positions })
        return created
      })
      if (!copy) return
      set((s) => ({ index: [...s.index, { id: copy.id, name: copy.name, memberCount: copy.memberIds.length, updatedAt: copy.updatedAt }].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')) }))
      toast.success(`"${copy.name}" criada.`)
    },
    addMembers: (ids) => edit((t) => ({ ...t, memberIds: [...new Set([...t.memberIds, ...ids])] })),
    removeMember: (id) =>
      edit((t) => {
        const positions = { ...t.positions }
        delete positions[id]
        return { ...t, memberIds: t.memberIds.filter((m) => m !== id), positions }
      }),
    setPositions: (positions) => edit((t) => ({ ...t, positions: { ...t.positions, ...positions } })),
    clearPositions: () => edit((t) => ({ ...t, positions: {} }))
  }
})
