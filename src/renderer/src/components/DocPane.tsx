import { useEffect, useRef, useState } from 'react'
import { Download, Loader2, RotateCcw, Sparkles, Trash2, Workflow, XCircle } from 'lucide-react'
import { toast } from 'sonner'
import type { EntityType, JournalMeta } from '@shared/types'
import { Button } from '@renderer/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@renderer/components/ui/dialog'
import { Input } from '@renderer/components/ui/input'
import { ChipsInput } from '@renderer/components/ChipsInput'
import { RichEditor } from '@renderer/editor/RichEditor'
import { ENTITY_TYPES, previewOf } from '@renderer/lib/entity-meta'
import { saveQueue } from '@renderer/lib/save-queue'
import { cn } from '@renderer/lib/utils'
import { useApp } from '@renderer/store/app-store'
import { useFlow } from '@renderer/store/flow-store'
import { useWorld } from '@renderer/store/world-store'

function ConvertDialog({ idea, open, onOpenChange }: { idea: JournalMeta; open: boolean; onOpenChange: (o: boolean) => void }): JSX.Element {
  const convertIdea = useWorld((s) => s.convertIdea)
  const openEntity = useWorld((s) => s.openEntity)
  const [type, setType] = useState<EntityType>('character')
  const [name, setName] = useState(idea.title)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (open) {
      setName(idea.title)
      setBusy(false)
    }
  }, [open, idea.title])

  async function confirm(): Promise<void> {
    if (!name.trim()) return
    setBusy(true)
    const entity = await convertIdea(idea.id, { type, name })
    setBusy(false)
    if (entity) {
      onOpenChange(false)
      toast.success(`"${entity.name}" criada na Wiki.`)
      openEntity(entity.id)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Transformar ideia em entidade</DialogTitle>
          <DialogDescription>O texto da ideia vira a página da entidade. A ideia fica marcada como convertida.</DialogDescription>
        </DialogHeader>
        <div role="radiogroup" aria-label="Tipo" className="grid grid-cols-4 gap-2">
          {ENTITY_TYPES.map((t) => {
            const Icon = t.icon
            return (
              <button
                key={t.value}
                type="button"
                role="radio"
                aria-checked={type === t.value}
                onClick={() => setType(t.value)}
                className={cn('flex flex-col items-center gap-1 rounded-md border px-2 py-2.5 text-xs hover:bg-accent', type === t.value && 'border-primary bg-accent')}
              >
                <Icon className="size-4" />
                {t.label}
              </button>
            )
          })}
        </div>
        <label className="grid gap-1.5">
          <span className="text-sm font-medium">Nome da entidade</span>
          <Input value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
        </label>
        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button disabled={busy || !name.trim()} onClick={() => void confirm()}>
            {busy && <Loader2 className="animate-spin" />} Criar entidade
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

const NEW_FLOW = '__new__'

function FlowNodeDialog({ idea, open, onOpenChange }: { idea: JournalMeta; open: boolean; onOpenChange: (o: boolean) => void }): JSX.Element {
  const worldId = useWorld((s) => s.worldId)
  const patchJournal = useWorld((s) => s.patchJournal)
  const flows = useFlow((s) => s.index.flows)
  const [flowId, setFlowId] = useState('')
  const [newName, setNewName] = useState('Ideias da campanha')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (open) {
      setFlowId(flows[0]?.id ?? NEW_FLOW)
      setBusy(false)
    }
  }, [open, flows])

  async function confirm(): Promise<void> {
    if (!worldId) return
    setBusy(true)
    try {
      await saveQueue.flushAll() // the idea's latest text must be on disk first
      let target = flowId
      if (target === NEW_FLOW) {
        const doc = await window.api.flows.create(worldId, { name: newName.trim() || 'Ideias da campanha' })
        await useFlow.getState().loadIndex(worldId)
        target = doc.id
      }
      const { body } = await window.api.journal.read(worldId, idea.id)
      const nodeId = await useFlow.getState().appendScene(target, idea.title, body)
      if (!nodeId) return
      patchJournal(idea.id, { status: 'converted' })
      onOpenChange(false)
      toast.success('Ideia adicionada como cena no Fluxo.')
      useApp.getState().go('flow')
      await useFlow.getState().openFlow(target)
      useFlow.getState().selectOnly(nodeId)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não foi possível criar o nó.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Transformar ideia em cena do Fluxo</DialogTitle>
          <DialogDescription>A ideia vira uma Cena no fim do fluxo escolhido, com o título e o texto dela. As @menções continuam ligadas à Wiki.</DialogDescription>
        </DialogHeader>
        <label className="grid gap-1.5">
          <span className="text-sm font-medium">Fluxo de destino</span>
          <select value={flowId} onChange={(e) => setFlowId(e.target.value)} className="h-9 rounded-md border border-input bg-card px-2 text-sm" aria-label="Fluxo de destino">
            {flows.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
            <option value={NEW_FLOW}>Novo fluxo…</option>
          </select>
        </label>
        {flowId === NEW_FLOW && (
          <label className="grid gap-1.5">
            <span className="text-sm font-medium">Nome do novo fluxo</span>
            <Input value={newName} maxLength={100} onChange={(e) => setNewName(e.target.value)} />
          </label>
        )}
        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button disabled={busy || (flowId === NEW_FLOW && !newName.trim())} onClick={() => void confirm()}>
            {busy && <Loader2 className="animate-spin" />} Criar cena
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Editor for one journal document (session log or idea). Metadata lives in the store; the body is loaded from disk. */
export function DocPane({ meta }: { meta: JournalMeta }): JSX.Element {
  const worldId = useWorld((s) => s.worldId)!
  const patchJournal = useWorld((s) => s.patchJournal)
  const setPreview = useWorld((s) => s.setPreview)
  const deleteJournal = useWorld((s) => s.deleteJournal)
  const openEntity = useWorld((s) => s.openEntity)
  const entityExists = useWorld((s) => (meta.convertedToEntityId ? s.entities.some((e) => e.id === meta.convertedToEntityId) : false))
  const askConfirm = useApp((s) => s.askConfirm)

  const { id } = meta
  const [body, setBody] = useState<string | null>(null)
  const [titleDraft, setTitleDraft] = useState(meta.title)
  const [convertOpen, setConvertOpen] = useState(false)
  const [flowNodeOpen, setFlowNodeOpen] = useState(false)
  const getMarkdown = useRef<(() => string) | null>(null)

  useEffect(() => {
    setTitleDraft((d) => (d.trim() === meta.title ? d : meta.title))
  }, [meta.title])

  useEffect(() => {
    let cancelled = false
    setBody(null)
    setTitleDraft(meta.title)
    void (async () => {
      try {
        await saveQueue.flush(`body:journal:${id}`)
        const doc = await window.api.journal.read(worldId, id)
        if (!cancelled) setBody(doc.body)
      } catch (e) {
        toast.error(e instanceof Error ? e.message : 'Não foi possível abrir o documento.')
        if (!cancelled) setBody('')
      }
    })()
    return () => {
      cancelled = true
    }
    // meta.title only seeds the draft
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, worldId])

  function onBodyChange(get: () => string): void {
    getMarkdown.current = get
    saveQueue.schedule(`body:journal:${id}`, async () => {
      const md = getMarkdown.current?.()
      if (md === undefined) return
      await window.api.journal.writeBody(worldId, id, md)
      setPreview(id, previewOf(md))
    })
  }

  async function exportMd(): Promise<void> {
    try {
      await saveQueue.flushAll()
      const result = await window.api.docs.exportMarkdown(worldId, 'journal', id)
      if (!result.canceled) toast.success('Markdown exportado.', { description: result.filePath })
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não foi possível exportar.')
    }
  }

  function askDelete(): void {
    askConfirm({
      title: `Excluir "${meta.title}"?`,
      description: 'O documento vai para a lixeira.',
      confirmLabel: 'Excluir',
      destructive: true,
      onConfirm: () => deleteJournal(id)
    })
  }

  const isIdea = meta.kind === 'idea'

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 p-5">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          aria-label="Título"
          value={titleDraft}
          maxLength={160}
          onChange={(e) => {
            setTitleDraft(e.target.value)
            if (e.target.value.trim()) patchJournal(id, { title: e.target.value.trim() })
          }}
          onBlur={() => !titleDraft.trim() && setTitleDraft(meta.title)}
          className="h-11 min-w-[14rem] flex-1 border-transparent bg-transparent px-1 font-display text-2xl font-bold shadow-none hover:border-input focus:border-input"
        />
        <Button variant="outline" size="sm" onClick={() => void exportMd()}>
          <Download /> Exportar .md
        </Button>
        <Button variant="outline" size="sm" onClick={askDelete}>
          <Trash2 /> Excluir
        </Button>
      </div>

      {isIdea ? (
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={cn(
              'rounded-sm border px-2 py-0.5 text-xs',
              meta.status === 'converted' && 'border-success/50 text-success',
              meta.status === 'discarded' && 'text-muted-foreground'
            )}
          >
            {meta.status === 'converted' ? 'Convertida' : meta.status === 'discarded' ? 'Descartada' : 'Aberta'}
          </span>
          {meta.status === 'converted' && entityExists && meta.convertedToEntityId && (
            <Button variant="outline" size="sm" onClick={() => openEntity(meta.convertedToEntityId!)}>
              Ver entidade criada
            </Button>
          )}
          {meta.status !== 'converted' && (
            <>
              <Button size="sm" onClick={() => setConvertOpen(true)}>
                <Sparkles /> Virar entidade da Wiki
              </Button>
              <Button variant="outline" size="sm" onClick={() => setFlowNodeOpen(true)}>
                <Workflow /> Virar cena no Fluxo
              </Button>
            </>
          )}
          {meta.status === 'discarded' ? (
            <Button variant="ghost" size="sm" onClick={() => patchJournal(id, { status: 'open' })}>
              <RotateCcw /> Reabrir
            </Button>
          ) : (
            meta.status !== 'converted' && (
              <Button variant="ghost" size="sm" onClick={() => patchJournal(id, { status: 'discarded' })}>
                <XCircle /> Descartar
              </Button>
            )
          )}
          <ConvertDialog idea={meta} open={convertOpen} onOpenChange={setConvertOpen} />
          <FlowNodeDialog idea={meta} open={flowNodeOpen} onOpenChange={setFlowNodeOpen} />
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-4 text-sm">
          <label className="flex items-center gap-2">
            Sessão nº
            <Input
              type="number"
              min={1}
              aria-label="Número da sessão"
              className="h-8 w-20"
              value={meta.sessionNumber ?? ''}
              onChange={(e) => Number(e.target.value) > 0 && patchJournal(id, { sessionNumber: Math.floor(Number(e.target.value)) })}
            />
          </label>
          <label className="flex items-center gap-2">
            Data
            <Input
              type="date"
              aria-label="Data da sessão"
              className="h-8 w-40"
              value={meta.sessionDate ?? ''}
              onChange={(e) => e.target.value && patchJournal(id, { sessionDate: e.target.value })}
            />
          </label>
        </div>
      )}

      <div className="max-w-xl">
        <ChipsInput label="Tags" values={meta.tags} maxLength={40} onChange={(tags) => patchJournal(id, { tags })} placeholder="Enter para adicionar" />
      </div>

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
          placeholder={isIdea ? 'Desenvolva a ideia. Use @ para citar entidades.' : 'Registre o que aconteceu na sessão. Use @ para citar personagens, locais e itens.'}
          className="flex-1"
        />
      )}
    </div>
  )
}
