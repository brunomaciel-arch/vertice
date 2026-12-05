import { useEffect, useRef, useState } from 'react'
import { pickImage } from '@renderer/components/ImagePicker'
import { Crop, Download, ImagePlus, Loader2, ScrollText, Trash2 } from 'lucide-react'
import { ImageFramingDialog, type FramingRequest } from '@renderer/components/ImageFramingDialog'
import { toast } from 'sonner'
import type { Entity, EntityType, IncomingRelation } from '@shared/types'
import { Button } from '@renderer/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@renderer/components/ui/dropdown-menu'
import { Input, Textarea } from '@renderer/components/ui/input'
import { ChipsInput } from '@renderer/components/ChipsInput'
import { EntityAvatar } from '@renderer/components/EntityAvatar'
import { BacklinksPanel } from '@renderer/components/entity/BacklinksPanel'
import { PropertiesPanel } from '@renderer/components/entity/PropertiesPanel'
import { RelationsPanel } from '@renderer/components/entity/RelationsPanel'
import { RichEditor } from '@renderer/editor/RichEditor'
import { ENTITY_COLORS, ENTITY_TYPES } from '@renderer/lib/entity-meta'
import { saveQueue } from '@renderer/lib/save-queue'
import { assetUrl, cn } from '@renderer/lib/utils'
import { useApp } from '@renderer/store/app-store'
import { useWorld } from '@renderer/store/world-store'
import { useSheets } from '@renderer/store/sheets-store'
import { NewSheetDialog, type NewSheetRequest } from '@renderer/components/sheet/NewSheetDialog'
import { openDoc } from '@renderer/lib/navigate'

function Section({ title, children }: { title: string; children: React.ReactNode }): JSX.Element {
  return (
    <section className="grid gap-2 border-b p-4 last:border-b-0">
      <h3 className="text-sm font-semibold">{title}</h3>
      {children}
    </section>
  )
}

export function EntityEditor({ entity }: { entity: Entity }): JSX.Element {
  const patchEntity = useWorld((s) => s.patchEntity)
  const deleteEntity = useWorld((s) => s.deleteEntity)
  const openEntity = useWorld((s) => s.openEntity)
  const askConfirm = useApp((s) => s.askConfirm)
  const hasSheet = useSheets((s) => !!entity.linkedSheetId && s.index.some((m) => m.id === entity.linkedSheetId))
  const [sheetRequest, setSheetRequest] = useState<NewSheetRequest | null>(null)
  const [framing, setFraming] = useState<FramingRequest | null>(null)

  const [body, setBody] = useState<string | null>(null)
  const [incoming, setIncoming] = useState<IncomingRelation[]>([])
  const [nameDraft, setNameDraft] = useState(entity.name)
  const getMarkdown = useRef<(() => string) | null>(null)
  const { id, worldId } = entity

  // renamed from elsewhere (list menu, sheet): follow it unless it is the same text being typed
  useEffect(() => {
    setNameDraft((d) => (d.trim() === entity.name ? d : entity.name))
  }, [entity.name])

  // Load the page body. Pending saves of this page are flushed first so we never read stale text.
  useEffect(() => {
    let cancelled = false
    setBody(null)
    setNameDraft(entity.name)
    void (async () => {
      try {
        await saveQueue.flush(`body:entity:${id}`)
        const md = await window.api.entities.readBody(worldId, id)
        if (!cancelled) setBody(md)
      } catch (e) {
        toast.error(e instanceof Error ? e.message : 'Não foi possível abrir a página.')
        if (!cancelled) setBody('')
      }
    })()
    return () => {
      cancelled = true
    }
    // entity.name is only the initial value for the draft
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, worldId])

  function onBodyChange(get: () => string): void {
    getMarkdown.current = get
    saveQueue.schedule(`body:entity:${id}`, async () => {
      const md = getMarkdown.current?.()
      if (md !== undefined) await window.api.entities.writeBody(worldId, id, md)
    })
  }

  async function chooseAvatar(): Promise<void> {
    try {
      const rel = await pickImage(worldId, 'avatars', 'Escolher imagem da entidade')
      if (rel) patchEntity(id, { avatarAssetPath: rel })
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não foi possível usar a imagem.')
    }
  }

  async function exportMd(): Promise<void> {
    try {
      await saveQueue.flushAll()
      const result = await window.api.docs.exportMarkdown(worldId, 'entity', id)
      if (!result.canceled) toast.success('Markdown exportado.', { description: result.filePath })
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não foi possível exportar.')
    }
  }

  function askDelete(): void {
    askConfirm({
      title: `Excluir "${entity.name}"?`,
      description:
        'A página vai para a lixeira e as relações com outras entidades serão removidas. Menções a ela em outros textos continuam, marcadas como "removida".',
      confirmLabel: 'Excluir entidade',
      destructive: true,
      onConfirm: () => deleteEntity(id)
    })
  }

  return (
    <div className="grid h-full min-h-0 grid-cols-[minmax(0,1fr)_320px]">
      <div className="flex min-h-0 flex-col gap-3 p-5">
        <div className="flex items-start gap-4">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button aria-label="Imagem da entidade" className="group relative shrink-0 rounded-md">
                <EntityAvatar entity={entity} className="size-20" />
                <span className="absolute inset-0 flex items-center justify-center rounded-md bg-black/55 text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                  <ImagePlus className="size-5" />
                </span>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuItem onSelect={() => void chooseAvatar()}>
                <ImagePlus /> {entity.avatarAssetPath ? 'Trocar imagem…' : 'Escolher imagem…'}
              </DropdownMenuItem>
              {entity.avatarAssetPath && (
                <DropdownMenuItem
                  onSelect={() =>
                    setFraming({
                      title: 'Ajustar imagem da entidade',
                      src: assetUrl(worldId, entity.avatarAssetPath!),
                      framing: entity.avatarFraming,
                      aspect: '1 / 1',
                      onSave: (f) => patchEntity(id, { avatarFraming: f })
                    })
                  }
                >
                  <Crop /> Ajustar enquadramento…
                </DropdownMenuItem>
              )}
              {entity.avatarAssetPath && (
                <DropdownMenuItem onSelect={() => patchEntity(id, { avatarAssetPath: null })}>
                  <Trash2 /> Remover imagem
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>

          <div className="grid min-w-0 flex-1 gap-2">
            <Input
              aria-label="Nome da entidade"
              value={nameDraft}
              maxLength={120}
              onChange={(e) => {
                setNameDraft(e.target.value)
                if (e.target.value.trim()) patchEntity(id, { name: e.target.value.trim() })
              }}
              onBlur={() => !nameDraft.trim() && setNameDraft(entity.name)}
              className="h-11 border-transparent bg-transparent px-1 font-display text-3xl font-bold shadow-none hover:border-input focus:border-input"
            />
            <div className="flex flex-wrap items-center gap-3">
              <select
                aria-label="Tipo da entidade"
                value={entity.type}
                onChange={(e) => patchEntity(id, { type: e.target.value as EntityType })}
                className="h-8 rounded-md border border-input bg-card px-2 text-sm"
              >
                {ENTITY_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
              <div role="radiogroup" aria-label="Cor" className="flex items-center gap-1.5">
                {ENTITY_COLORS.map((c) => (
                  <button
                    key={c}
                    role="radio"
                    aria-checked={entity.color === c}
                    aria-label={`Cor ${c}`}
                    onClick={() => patchEntity(id, { color: entity.color === c ? null : c })}
                    className={cn('size-5 rounded-full border-2 border-transparent transition-transform hover:scale-110', entity.color === c && 'border-foreground')}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
              <div className="ml-auto flex gap-1.5">
                {hasSheet ? (
                  <Button variant="outline" size="sm" onClick={() => openDoc('sheet', entity.linkedSheetId!)}>
                    <ScrollText /> Abrir ficha
                  </Button>
                ) : (
                  <Button variant="outline" size="sm" onClick={() => setSheetRequest({ category: entity.type === 'creature' ? 'creature' : 'character', entityId: entity.id })}>
                    <ScrollText /> Criar ficha
                  </Button>
                )}
                <Button variant="outline" size="sm" onClick={() => void exportMd()}>
                  <Download /> Exportar .md
                </Button>
                <Button variant="outline" size="sm" onClick={askDelete}>
                  <Trash2 /> Excluir
                </Button>
              </div>
            </div>
          </div>
        </div>

        <Textarea
          aria-label="Resumo"
          value={entity.summary}
          maxLength={400}
          rows={2}
          onChange={(e) => patchEntity(id, { summary: e.target.value })}
          placeholder="Resumo curto (aparece em dicas ao passar o mouse sobre @menções e nos cards do canvas)"
          className="min-h-[56px]"
        />

        {body === null ? (
          <div className="flex flex-1 items-center justify-center text-muted-foreground">
            <Loader2 className="size-5 animate-spin" />
          </div>
        ) : (
          <RichEditor
            key={id}
            worldId={worldId}
            initialMarkdown={body}
            onChange={onBodyChange}
            onOpenEntity={openEntity}
            className="flex-1"
          />
        )}
      </div>

      <aside aria-label="Detalhes da entidade" className="min-h-0 overflow-y-auto border-l bg-card/40">
        <Section title="Apelidos e tags">
          <ChipsInput label="Apelidos (outros nomes)" values={entity.aliases} onChange={(aliases) => patchEntity(id, { aliases })} placeholder="Enter para adicionar" />
          <ChipsInput label="Tags" values={entity.tags} maxLength={40} onChange={(tags) => patchEntity(id, { tags })} placeholder="Enter para adicionar" />
        </Section>
        <Section title="Propriedades">
          <PropertiesPanel properties={entity.properties} onChange={(properties) => patchEntity(id, { properties })} />
        </Section>
        <Section title="Relações">
          <RelationsPanel entity={entity} incoming={incoming} onChange={(relations) => patchEntity(id, { relations })} />
        </Section>
        <Section title="Mencionado em">
          <BacklinksPanel worldId={worldId} entityId={id} onIncoming={setIncoming} />
        </Section>
      </aside>
      <ImageFramingDialog request={framing} onClose={() => setFraming(null)} />
      <NewSheetDialog request={sheetRequest} onClose={() => setSheetRequest(null)} onCreated={(sid) => openDoc('sheet', sid)} />
    </div>
  )
}
