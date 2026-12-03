import { toast } from 'sonner'
import { create } from 'zustand'
import type {
  ConvertIdeaInput,
  Entity,
  EntityPatch,
  EntityType,
  JournalCreateInput,
  JournalKind,
  JournalMeta,
  JournalPatch
} from '@shared/types'
import { saveQueue } from '@renderer/lib/save-queue'
import { useApp } from '@renderer/store/app-store'

const errorMessage = (e: unknown): string => (e instanceof Error ? e.message : 'Ocorreu um erro inesperado.')

/** Patches waiting for their debounced write, merged per target. */
const pendingEntityPatches = new Map<string, EntityPatch>()
const pendingJournalPatches = new Map<string, JournalPatch>()

interface WorldState {
  worldId: string | null
  entities: Entity[]
  entitiesLoaded: boolean
  journal: JournalMeta[]
  journalLoaded: boolean
  selectedEntityId: string | null
  selectedIdeaId: string | null
  selectedSessionId: string | null
  newEntityOpen: boolean
  setNewEntityOpen: (open: boolean) => void

  loadWorld: (worldId: string) => Promise<void>
  reset: () => void
  selectEntity: (id: string | null) => void
  openEntity: (id: string) => void
  selectDoc: (kind: JournalKind, id: string | null) => void

  createEntity: (type: EntityType, name: string, body?: string) => Promise<Entity | undefined>
  patchEntity: (id: string, patch: EntityPatch) => void
  deleteEntity: (id: string) => Promise<void>
  /** Copy of the page (text, tags, properties, relations); the sheet link is not copied. */
  duplicateEntity: (id: string) => Promise<Entity | undefined>

  refreshJournal: () => Promise<void>
  createJournal: (input: JournalCreateInput) => Promise<JournalMeta | undefined>
  patchJournal: (id: string, patch: JournalPatch) => void
  setPreview: (id: string, preview: string) => void
  deleteJournal: (id: string) => Promise<void>
  duplicateJournal: (id: string) => Promise<JournalMeta | undefined>
  convertIdea: (id: string, input: ConvertIdeaInput) => Promise<Entity | undefined>
}

export const useWorld = create<WorldState>()((set, get) => ({
  worldId: null,
  entities: [],
  entitiesLoaded: false,
  journal: [],
  journalLoaded: false,
  selectedEntityId: null,
  selectedIdeaId: null,
  selectedSessionId: null,
  newEntityOpen: false,
  setNewEntityOpen: (open) => set({ newEntityOpen: open }),

  loadWorld: async (worldId) => {
    await saveQueue.flushAll() // finish writes started in the previous world
    set({
      worldId,
      entities: [],
      entitiesLoaded: false,
      journal: [],
      journalLoaded: false,
      selectedEntityId: null,
      selectedIdeaId: null,
      selectedSessionId: null
    })
    try {
      const [entities, journal] = await Promise.all([window.api.entities.list(worldId), window.api.journal.list(worldId)])
      if (get().worldId !== worldId) return // the user switched worlds meanwhile
      set({ entities, entitiesLoaded: true, journal, journalLoaded: true })
    } catch (e) {
      toast.error(errorMessage(e))
      set({ entitiesLoaded: true, journalLoaded: true })
    }
  },

  reset: () =>
    set({
      worldId: null,
      entities: [],
      entitiesLoaded: false,
      journal: [],
      journalLoaded: false,
      selectedEntityId: null,
      selectedIdeaId: null,
      selectedSessionId: null
    }),

  selectEntity: (id) => set({ selectedEntityId: id }),
  openEntity: (id) => {
    set({ selectedEntityId: id })
    useApp.getState().go('wiki')
  },
  selectDoc: (kind, id) => set(kind === 'idea' ? { selectedIdeaId: id } : { selectedSessionId: id }),

  createEntity: async (type, name, body) => {
    const worldId = get().worldId
    if (!worldId) return undefined
    try {
      const entity = await window.api.entities.create(worldId, { type, name, body })
      if (get().worldId === worldId) set((s) => ({ entities: [...s.entities, entity], selectedEntityId: entity.id }))
      return entity
    } catch (e) {
      toast.error(errorMessage(e))
      return undefined
    }
  },

  duplicateEntity: async (id) => {
    const worldId = get().worldId
    const src = get().entities.find((e) => e.id === id)
    if (!worldId || !src) return undefined
    try {
      await saveQueue.flushAll()
      const body = await window.api.entities.readBody(worldId, id)
      const copy = await get().createEntity(src.type, `${src.name} (cópia)`, body)
      if (!copy) return undefined
      get().patchEntity(copy.id, {
        aliases: [],
        summary: src.summary,
        tags: src.tags,
        color: src.color ?? null,
        avatarAssetPath: src.avatarAssetPath ?? null,
        avatarFraming: src.avatarFraming ?? null,
        properties: src.properties,
        relations: src.relations
      })
      toast.success(`"${copy.name}" criada.`)
      return copy
    } catch (e) {
      toast.error(errorMessage(e))
      return undefined
    }
  },

  patchEntity: (id, patch) => {
    const worldId = get().worldId
    if (!worldId) return
    set((s) => ({
      entities: s.entities.map((e) => {
        if (e.id !== id) return e
        const next: Entity = { ...e }
        if (patch.type !== undefined) next.type = patch.type
        if (patch.name !== undefined) next.name = patch.name
        if (patch.aliases !== undefined) next.aliases = patch.aliases
        if (patch.summary !== undefined) next.summary = patch.summary
        if (patch.tags !== undefined) next.tags = patch.tags
        if (patch.properties !== undefined) next.properties = patch.properties
        if (patch.relations !== undefined) next.relations = patch.relations
        if (patch.avatarAssetPath !== undefined) {
          if (patch.avatarAssetPath !== next.avatarAssetPath) delete next.avatarFraming
          if (patch.avatarAssetPath === null) delete next.avatarAssetPath
          else next.avatarAssetPath = patch.avatarAssetPath
        }
        if (patch.avatarFraming !== undefined) {
          if (patch.avatarFraming && next.avatarAssetPath) next.avatarFraming = patch.avatarFraming
          else delete next.avatarFraming
        }
        if (patch.color !== undefined) {
          if (patch.color === null) delete next.color
          else next.color = patch.color
        }
        if (patch.linkedSheetId !== undefined) {
          if (patch.linkedSheetId === null) delete next.linkedSheetId
          else next.linkedSheetId = patch.linkedSheetId
        }
        return next
      })
    }))
    pendingEntityPatches.set(id, { ...(pendingEntityPatches.get(id) ?? {}), ...patch })
    saveQueue.schedule(`entity:${id}`, async () => {
      const merged = pendingEntityPatches.get(id)
      if (!merged) return
      pendingEntityPatches.delete(id)
      try {
        const saved = await window.api.entities.update(worldId, id, merged)
        if (get().worldId === worldId) {
          set((s) => ({ entities: s.entities.map((e) => (e.id === id ? { ...e, updatedAt: saved.updatedAt } : e)) }))
        }
      } catch (e) {
        // put the patch back so a retry (Ctrl+S) does not lose it
        pendingEntityPatches.set(id, { ...merged, ...(pendingEntityPatches.get(id) ?? {}) })
        throw e
      }
    })
  },

  deleteEntity: async (id) => {
    const worldId = get().worldId
    if (!worldId) return
    saveQueue.cancel(`entity:${id}`)
    saveQueue.cancel(`body:entity:${id}`)
    pendingEntityPatches.delete(id)
    try {
      await saveQueue.flushAll()
      await window.api.entities.delete(worldId, id)
      set((s) => ({
        entities: s.entities
          .filter((e) => e.id !== id)
          .map((e) => ({ ...e, relations: e.relations.filter((r) => r.targetEntityId !== id) })),
        selectedEntityId: s.selectedEntityId === id ? null : s.selectedEntityId
      }))
      toast.success('Entidade movida para a lixeira.')
    } catch (e) {
      toast.error(errorMessage(e))
    }
  },

  refreshJournal: async () => {
    const worldId = get().worldId
    if (!worldId) return
    try {
      const journal = await window.api.journal.list(worldId)
      if (get().worldId === worldId) set({ journal })
    } catch (e) {
      toast.error(errorMessage(e))
    }
  },

  createJournal: async (input) => {
    const worldId = get().worldId
    if (!worldId) return undefined
    try {
      const doc = await window.api.journal.create(worldId, input)
      if (get().worldId === worldId) {
        set((s) => ({
          journal: [...s.journal, doc.meta],
          ...(doc.meta.kind === 'idea' ? { selectedIdeaId: doc.meta.id } : { selectedSessionId: doc.meta.id })
        }))
      }
      return doc.meta
    } catch (e) {
      toast.error(errorMessage(e))
      return undefined
    }
  },

  duplicateJournal: async (id) => {
    const worldId = get().worldId
    if (!worldId) return undefined
    try {
      await saveQueue.flushAll()
      const src = await window.api.journal.read(worldId, id)
      const meta = await get().createJournal({
        kind: src.meta.kind,
        title: `${src.meta.title} (cópia)`,
        body: src.body,
        ...(src.meta.sessionNumber !== undefined ? { sessionNumber: src.meta.sessionNumber } : {}),
        ...(src.meta.sessionDate ? { sessionDate: src.meta.sessionDate } : {})
      })
      if (meta && src.meta.tags.length) get().patchJournal(meta.id, { tags: src.meta.tags })
      return meta
    } catch (e) {
      toast.error(errorMessage(e))
      return undefined
    }
  },

  patchJournal: (id, patch) => {
    const worldId = get().worldId
    if (!worldId) return
    set((s) => ({
      journal: s.journal.map((m) => (m.id === id ? { ...m, ...patch } : m))
    }))
    pendingJournalPatches.set(id, { ...(pendingJournalPatches.get(id) ?? {}), ...patch })
    saveQueue.schedule(`journal:${id}`, async () => {
      const merged = pendingJournalPatches.get(id)
      if (!merged) return
      pendingJournalPatches.delete(id)
      try {
        await window.api.journal.update(worldId, id, merged)
      } catch (e) {
        pendingJournalPatches.set(id, { ...merged, ...(pendingJournalPatches.get(id) ?? {}) })
        throw e
      }
    })
  },

  setPreview: (id, preview) =>
    set((s) => ({ journal: s.journal.map((m) => (m.id === id ? { ...m, preview } : m)) })),

  deleteJournal: async (id) => {
    const worldId = get().worldId
    if (!worldId) return
    saveQueue.cancel(`journal:${id}`)
    saveQueue.cancel(`body:journal:${id}`)
    pendingJournalPatches.delete(id)
    try {
      await window.api.journal.delete(worldId, id)
      set((s) => ({
        journal: s.journal.filter((m) => m.id !== id),
        selectedIdeaId: s.selectedIdeaId === id ? null : s.selectedIdeaId,
        selectedSessionId: s.selectedSessionId === id ? null : s.selectedSessionId
      }))
      toast.success('Documento movido para a lixeira.')
    } catch (e) {
      toast.error(errorMessage(e))
    }
  },

  convertIdea: async (id, input) => {
    const worldId = get().worldId
    if (!worldId) return undefined
    try {
      await saveQueue.flushAll() // the idea's latest text must be on disk before it is copied
      const entity = await window.api.journal.convertToEntity(worldId, id, input)
      const [entities, journal] = await Promise.all([window.api.entities.list(worldId), window.api.journal.list(worldId)])
      if (get().worldId === worldId) set({ entities, journal })
      return entity
    } catch (e) {
      toast.error(errorMessage(e))
      return undefined
    }
  }
}))
