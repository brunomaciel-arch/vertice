import { useEffect, useMemo, useState } from 'react'
import { BookOpen, FileStack, Link2, Loader2, Unlink } from 'lucide-react'
import type { SheetCategory } from '@shared/types'
import { cloneBlocks } from '@shared/sheet-model'
import { Button } from '@renderer/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@renderer/components/ui/dialog'
import { Input } from '@renderer/components/ui/input'
import { EntityAvatar } from '@renderer/components/EntityAvatar'
import { EntityPicker } from '@renderer/components/EntityPicker'
import { SHEET_PRESETS } from '@renderer/lib/sheet-presets'
import { cn } from '@renderer/lib/utils'
import { useSheets } from '@renderer/store/sheets-store'
import { useWorld } from '@renderer/store/world-store'

export interface NewSheetRequest {
  category: SheetCategory
  /** Pre-selected entity (e.g. "Criar ficha" on a Wiki page). */
  entityId?: string
  /** Pre-selected template id. */
  templateId?: string
}

type LinkMode = 'new' | 'existing' | 'none'

/** Creates a sheet from a preset or a saved template, optionally creating / linking the Wiki page. */
export function NewSheetDialog({ request, onClose, onCreated }: { request: NewSheetRequest | null; onClose: () => void; onCreated: (sheetId: string) => void }): JSX.Element {
  const index = useSheets((s) => s.index)
  const entities = useWorld((s) => s.entities)
  const category = request?.category ?? 'character'
  const [name, setName] = useState('')
  const [source, setSource] = useState<string>('preset:d20')
  const [linkMode, setLinkMode] = useState<LinkMode>('new')
  const [entityId, setEntityId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const presets = useMemo(() => SHEET_PRESETS.filter((p) => p.category === 'any' || p.category === category), [category])
  const templates = useMemo(() => index.filter((m) => m.kind === 'template'), [index])

  useEffect(() => {
    if (!request) return
    const ent = request.entityId ? entities.find((e) => e.id === request.entityId) : undefined
    setName(ent?.name ?? '')
    setEntityId(ent?.id ?? null)
    setLinkMode(ent ? 'existing' : 'new')
    setSource(request.templateId ? `template:${request.templateId}` : request.category === 'creature' ? 'preset:creature' : 'preset:d20')
    setBusy(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request])

  const entity = entityId ? entities.find((e) => e.id === entityId) ?? null : null
  const finalName = linkMode === 'existing' ? (entity?.name ?? '') : name.trim()
  const valid = !!finalName && (linkMode !== 'existing' || !!entity)

  const create = async (): Promise<void> => {
    if (!valid || busy || !request) return
    setBusy(true)
    const st = useSheets.getState()
    let blocks
    let columns: 1 | 2 | 3 = 2
    let origin = ''
    if (source.startsWith('template:')) {
      const t = await st.ensure(source.slice(9))
      if (!t) return setBusy(false)
      blocks = cloneBlocks(t.blocks)
      columns = t.columns
      origin = t.name
    } else {
      const p = SHEET_PRESETS.find((x) => `preset:${x.id}` === source) ?? SHEET_PRESETS[0]
      blocks = p.blocks()
      columns = p.columns
      origin = p.name
    }
    let linkTo = linkMode === 'existing' ? entity?.id ?? null : null
    if (linkMode === 'new') {
      const e = await useWorld.getState().createEntity(category === 'creature' ? 'creature' : 'character', finalName)
      if (!e) return setBusy(false)
      linkTo = e.id
    }
    const doc = await st.create({ name: finalName, kind: 'sheet', category, columns, blocks, origin })
    setBusy(false)
    if (!doc) return
    if (linkTo) st.link(doc.id, linkTo)
    onCreated(doc.id)
    onClose()
  }

  const option = (value: string, title: string, description: string, icon?: JSX.Element): JSX.Element => (
    <button
      key={value}
      type="button"
      role="radio"
      aria-checked={source === value}
      onClick={() => setSource(value)}
      className={cn('flex items-start gap-2 rounded-md border p-2 text-left text-sm transition-colors', source === value ? 'border-primary bg-primary/10' : 'hover:bg-accent/60')}
    >
      {icon}
      <span className="min-w-0">
        <span className="block font-medium">{title}</span>
        <span className="block text-xs leading-snug text-muted-foreground">{description}</span>
      </span>
    </button>
  )

  return (
    <Dialog open={request !== null} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{category === 'creature' ? 'Nova criatura' : 'Nova ficha'}</DialogTitle>
          <DialogDescription>Escolha um ponto de partida. Tudo pode ser mudado depois no modo Editar.</DialogDescription>
        </DialogHeader>

        <div role="radiogroup" aria-label="Página na Wiki" className="grid gap-1.5 sm:grid-cols-3">
          {(
            [
              ['new', <BookOpen key="i" className="size-4" />, 'Criar página na Wiki', category === 'creature' ? 'Nova entidade Criatura' : 'Nova entidade Personagem'],
              ['existing', <Link2 key="i" className="size-4" />, 'Usar página existente', 'A ficha vira parte da entidade'],
              ['none', <Unlink key="i" className="size-4" />, 'Só a ficha', 'Sem página na Wiki']
            ] as const
          ).map(([v, icon, t, d]) => (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={linkMode === v}
              onClick={() => setLinkMode(v)}
              className={cn('flex items-start gap-2 rounded-md border p-2 text-left text-sm', linkMode === v ? 'border-primary bg-primary/10' : 'hover:bg-accent/60')}
            >
              <span className="mt-0.5 text-primary">{icon}</span>
              <span>
                <span className="block font-medium">{t}</span>
                <span className="block text-xs text-muted-foreground">{d}</span>
              </span>
            </button>
          ))}
        </div>

        {linkMode === 'existing' ? (
          <EntityPicker
            types={category === 'creature' ? ['creature', 'character'] : ['character', 'creature']}
            excludeIds={entities.filter((e) => e.linkedSheetId && index.some((m) => m.id === e.linkedSheetId)).map((e) => e.id)}
            placeholder="Buscar personagem ou criatura sem ficha…"
            onPick={setEntityId}
          >
            <Button variant="outline" className="justify-start">
              {entity ? <EntityAvatar entity={entity} className="size-5" /> : <Link2 />}
              {entity ? entity.name : 'Escolher entidade…'}
            </Button>
          </EntityPicker>
        ) : (
          <label className="grid gap-1.5">
            <span className="text-sm font-medium">Nome</span>
            <Input autoFocus value={name} maxLength={120} placeholder={category === 'creature' ? 'Ex.: Lobo das cinzas' : 'Ex.: Mira Valerion'} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void create()} />
          </label>
        )}

        <div className="grid gap-1.5">
          <span className="text-sm font-medium">Ponto de partida</span>
          <div role="radiogroup" aria-label="Modelo" className="grid max-h-[40vh] gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2">
            {presets.map((p) => option(`preset:${p.id}`, p.name, p.description))}
            {templates.map((t) => option(`template:${t.id}`, t.name, `Template salvo · ${t.blockCount} blocos`, <FileStack className="mt-0.5 size-4 shrink-0 text-primary" />))}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={onClose}>
            Cancelar
          </Button>
          <Button disabled={!valid || busy} onClick={() => void create()}>
            {busy && <Loader2 className="animate-spin" />} {category === 'creature' ? 'Criar criatura' : 'Criar ficha'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
