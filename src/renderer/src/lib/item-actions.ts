import { Ban, BookOpen, Copy, ExternalLink, FileStack, Folder, FolderOpen, Pencil, Plus, RotateCcw, ScrollText, Trash2, Unlink } from 'lucide-react'
import { toast } from 'sonner'
import type { Entity, FlowFolder, FlowMeta, GenealogyMeta, JournalMeta, MapMeta, SheetMeta, VttSceneMeta } from '@shared/types'
import { cloneBlocks } from '@shared/sheet-model'
import type { MenuAction } from '@renderer/components/ItemMenu'
import { openDoc } from '@renderer/lib/navigate'
import { useApp } from '@renderer/store/app-store'
import { useAtlas } from '@renderer/store/atlas-store'
import { useFlow } from '@renderer/store/flow-store'
import { useGenealogy } from '@renderer/store/genealogy-store'
import { useSheets } from '@renderer/store/sheets-store'
import { useVtt } from '@renderer/store/vtt-store'
import { useWorld } from '@renderer/store/world-store'

/*
 * Actions of the items listed in the left panels. Each builder feeds both the right-click menu and the "⋯" menu,
 * so the two always offer the same things.
 */

const app = useApp.getState
const rename = (title: string, initial: string, onSubmit: (v: string) => Promise<void> | void, maxLength = 120): void =>
  app().askText({ title, label: 'Nome', initial, confirmLabel: 'Renomear', maxLength, onSubmit })

export function entityActions(entity: Entity, opts: { onCreateSheet: () => void }): MenuAction[] {
  const w = useWorld.getState
  const hasSheet = !!entity.linkedSheetId && useSheets.getState().index.some((m) => m.id === entity.linkedSheetId)
  return [
    { label: 'Abrir', icon: BookOpen, onSelect: () => w().openEntity(entity.id) },
    { label: 'Renomear', icon: Pencil, onSelect: () => rename('Renomear entidade', entity.name, (name) => w().patchEntity(entity.id, { name })) },
    { label: 'Duplicar', icon: Copy, onSelect: () => void w().duplicateEntity(entity.id) },
    hasSheet
      ? { label: 'Abrir ficha', icon: ScrollText, separator: true, onSelect: () => openDoc('sheet', entity.linkedSheetId!) }
      : { label: 'Criar ficha', icon: ScrollText, separator: true, onSelect: opts.onCreateSheet },
    {
      label: 'Excluir',
      icon: Trash2,
      destructive: true,
      separator: true,
      onSelect: () =>
        app().askConfirm({
          title: `Excluir "${entity.name}"?`,
          description: 'A página vai para a lixeira e as relações com outras entidades serão removidas. Menções a ela em outros textos continuam, marcadas como "removida".',
          confirmLabel: 'Excluir entidade',
          destructive: true,
          onConfirm: () => w().deleteEntity(entity.id)
        })
    }
  ]
}

export function journalActions(meta: JournalMeta): MenuAction[] {
  const w = useWorld.getState
  const isIdea = meta.kind === 'idea'
  const actions: MenuAction[] = [
    { label: 'Abrir', icon: FolderOpen, onSelect: () => w().selectDoc(meta.kind, meta.id) },
    { label: 'Renomear', icon: Pencil, onSelect: () => rename(isIdea ? 'Renomear ideia' : 'Renomear sessão', meta.title, (title) => w().patchJournal(meta.id, { title }), 200) },
    { label: 'Duplicar', icon: Copy, onSelect: () => void w().duplicateJournal(meta.id) }
  ]
  if (isIdea && meta.status !== 'converted')
    actions.push(
      meta.status === 'discarded'
        ? { label: 'Reabrir ideia', icon: RotateCcw, separator: true, onSelect: () => w().patchJournal(meta.id, { status: 'open' }) }
        : { label: 'Descartar ideia', icon: Ban, separator: true, onSelect: () => w().patchJournal(meta.id, { status: 'discarded' }) }
    )
  if (isIdea && meta.convertedToEntityId && w().entities.some((e) => e.id === meta.convertedToEntityId))
    actions.push({ label: 'Abrir entidade criada', icon: ExternalLink, onSelect: () => w().openEntity(meta.convertedToEntityId!) })
  actions.push({
    label: 'Excluir',
    icon: Trash2,
    destructive: true,
    separator: true,
    onSelect: () =>
      app().askConfirm({ title: `Excluir "${meta.title}"?`, description: 'O documento vai para a lixeira.', confirmLabel: 'Excluir', destructive: true, onConfirm: () => w().deleteJournal(meta.id) })
  })
  return actions
}

export function flowActions(flow: FlowMeta, folders: FlowFolder[]): MenuAction[] {
  const f = useFlow.getState
  return [
    { label: 'Abrir', icon: FolderOpen, onSelect: () => void f().openFlow(flow.id) },
    { label: 'Renomear', icon: Pencil, onSelect: () => rename('Renomear fluxo', flow.name, (name) => f().renameFlow(flow.id, name)) },
    { label: 'Duplicar', icon: Copy, onSelect: () => void f().duplicateFlow(flow.id) },
    ...(flow.folderId ? [{ label: 'Mover para: sem pasta', icon: Folder, separator: true, onSelect: () => void f().moveFlow(flow.id, null) }] : []),
    ...folders
      .filter((x) => x.id !== flow.folderId)
      .map((x, i) => ({ label: `Mover para: ${x.name}`, icon: Folder, separator: !flow.folderId && i === 0, onSelect: () => void f().moveFlow(flow.id, x.id) })),
    {
      label: 'Excluir',
      icon: Trash2,
      destructive: true,
      separator: true,
      onSelect: () =>
        app().askConfirm({
          title: `Excluir o fluxo "${flow.name}"?`,
          description: 'O fluxo inteiro vai para a lixeira, com todas as cenas e conexões.',
          confirmLabel: 'Excluir fluxo',
          destructive: true,
          onConfirm: () => f().deleteFlow(flow.id)
        })
    }
  ]
}

export function folderActions(folder: FlowFolder, onNewFlow: () => void): MenuAction[] {
  const f = useFlow.getState
  return [
    { label: 'Novo fluxo aqui', icon: Plus, onSelect: onNewFlow },
    { label: 'Renomear', icon: Pencil, onSelect: () => rename('Renomear pasta', folder.name, (name) => f().renameFolder(folder.id, name)) },
    {
      label: 'Excluir pasta',
      icon: Trash2,
      destructive: true,
      separator: true,
      onSelect: () =>
        app().askConfirm({
          title: `Excluir a pasta "${folder.name}"?`,
          description: 'Os fluxos dentro dela não são apagados: voltam para a raiz da lista.',
          confirmLabel: 'Excluir pasta',
          destructive: true,
          onConfirm: () => f().deleteFolder(folder.id)
        })
    }
  ]
}

export function treeActions(t: GenealogyMeta): MenuAction[] {
  const g = useGenealogy.getState
  return [
    { label: 'Abrir', icon: FolderOpen, onSelect: () => void g().openTree(t.id) },
    { label: 'Renomear', icon: Pencil, onSelect: () => rename('Renomear árvore', t.name, (name) => g().renameTreeById(t.id, name), 100) },
    { label: 'Duplicar', icon: Copy, onSelect: () => void g().duplicateTree(t.id) },
    {
      label: 'Excluir',
      icon: Trash2,
      destructive: true,
      separator: true,
      onSelect: () =>
        app().askConfirm({
          title: `Excluir a árvore "${t.name}"?`,
          description: 'Só o arranjo da árvore vai para a lixeira. Personagens e relações de família continuam na Wiki.',
          confirmLabel: 'Excluir árvore',
          destructive: true,
          onConfirm: () => g().deleteTree(t.id)
        })
    }
  ]
}

export function mapActions(m: MapMeta): MenuAction[] {
  const a = useAtlas.getState
  return [
    { label: 'Abrir', icon: FolderOpen, onSelect: () => void a().openMap(m.id) },
    { label: 'Renomear', icon: Pencil, onSelect: () => rename('Renomear mapa', m.name, (name) => a().renameMap(m.id, name)) },
    { label: 'Duplicar', icon: Copy, onSelect: () => void a().duplicateMap(m.id) },
    {
      label: 'Excluir',
      icon: Trash2,
      destructive: true,
      separator: true,
      onSelect: () =>
        app().askConfirm({
          title: `Excluir o mapa "${m.name}"?`,
          description: 'Pinos, regiões e rotas vão para a lixeira junto com o mapa. A imagem continua em Arquivos.',
          confirmLabel: 'Excluir mapa',
          destructive: true,
          onConfirm: () => a().deleteMap(m.id)
        })
    }
  ]
}

/** Sheets, templates and creatures. `entity` is the linked Wiki page, if any. */
export function sheetActions(meta: SheetMeta, entity: Entity | null, opts: { onNewFromTemplate: () => void }): MenuAction[] {
  const st = useSheets.getState
  const name = entity?.name ?? meta.name
  const isTemplate = meta.kind === 'template'
  const duplicate = async (): Promise<void> => {
    const src = await st().ensure(meta.id)
    if (!src) return
    const copy = await st().create({ name: `${name} (cópia)`, kind: src.kind, category: src.category, columns: src.columns, blocks: cloneBlocks(src.blocks), origin: name })
    if (copy) {
      st().open(copy.id, copy.category)
      toast.success(isTemplate ? 'Template duplicado.' : 'Cópia criada (sem página na Wiki). Vincule a uma entidade se quiser.')
    }
  }
  const saveAsTemplate = async (): Promise<void> => {
    const src = await st().ensure(meta.id)
    if (!src) return
    const t = await st().create({ name: `${name} (template)`, kind: 'template', category: src.category, columns: src.columns, blocks: cloneBlocks(src.blocks), origin: name })
    if (t) toast.success(`Template "${t.name}" salvo. Ele aparece em "Ponto de partida" ao criar fichas.`)
  }
  const doRename = (): void =>
    rename(isTemplate ? 'Renomear template' : entity ? 'Renomear (página e ficha)' : 'Renomear ficha', name, async (value) => {
      if (entity) useWorld.getState().patchEntity(entity.id, { name: value })
      await st().ensure(meta.id)
      st().update(meta.id, (d) => ({ ...d, name: value }))
    })
  const actions: MenuAction[] = [
    { label: 'Abrir', icon: FolderOpen, onSelect: () => st().open(meta.id, isTemplate ? 'character' : meta.category) },
    { label: 'Renomear', icon: Pencil, onSelect: doRename },
    { label: meta.category === 'creature' && !isTemplate ? 'Duplicar (variante)' : 'Duplicar', icon: Copy, onSelect: () => void duplicate() },
    isTemplate ? { label: 'Nova ficha com este template', icon: Plus, onSelect: opts.onNewFromTemplate } : { label: 'Salvar como template', icon: FileStack, onSelect: () => void saveAsTemplate() }
  ]
  if (entity && !isTemplate) {
    actions.push({ label: 'Abrir página na Wiki', icon: BookOpen, separator: true, onSelect: () => useWorld.getState().openEntity(entity.id) })
    actions.push({ label: 'Desvincular da página', icon: Unlink, onSelect: () => st().link(meta.id, null) })
  }
  actions.push({
    label: 'Excluir',
    icon: Trash2,
    destructive: true,
    separator: true,
    onSelect: () =>
      app().askConfirm({
        title: `Excluir ${isTemplate ? 'o template' : 'a ficha'} "${name}"?`,
        description: entity ? 'A ficha vai para a lixeira. A página da Wiki continua, só perde o vínculo.' : 'A ficha vai para a lixeira.',
        confirmLabel: 'Excluir',
        destructive: true,
        onConfirm: () => st().remove(meta.id)
      })
  })
  return actions
}

export function vttSceneActions(m: VttSceneMeta): MenuAction[] {
  const v = useVtt.getState
  return [
    { label: 'Abrir', icon: FolderOpen, onSelect: () => void v().openScene(m.id) },
    { label: 'Renomear', icon: Pencil, onSelect: () => rename('Renomear cena', m.name, (name) => v().renameScene(m.id, name)) },
    { label: 'Duplicar', icon: Copy, onSelect: () => void v().duplicateScene(m.id) },
    {
      label: 'Excluir',
      icon: Trash2,
      destructive: true,
      separator: true,
      onSelect: () =>
        app().askConfirm({
          title: `Excluir a cena "${m.name}"?`,
          description: 'Tokens, paredes, luzes, névoa e iniciativa desta cena vão para a lixeira. Mapas e entidades continuam.',
          confirmLabel: 'Excluir cena',
          destructive: true,
          onConfirm: () => v().deleteScene(m.id)
        })
    }
  ]
}
