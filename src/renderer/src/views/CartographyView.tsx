import { useEffect, useState } from 'react'
import { pickImage } from '@renderer/components/ImagePicker'
import { Hand, ImagePlus, Loader2, Map as MapIcon, MapPin, Maximize2, MoreHorizontal, PanelLeftClose, PanelLeftOpen, Pentagon, Plus, Redo2, Ruler, Scaling, Spline, Undo2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@renderer/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@renderer/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '@renderer/components/ui/dropdown-menu'
import { ActionsContextMenu, ActionsDropdownItems } from '@renderer/components/ItemMenu'
import { mapActions } from '@renderer/lib/item-actions'
import { Input } from '@renderer/components/ui/input'
import { MapCanvas } from '@renderer/components/atlas/MapCanvas'
import { MapInspector } from '@renderer/components/atlas/MapInspector'
import { isEditableTarget } from '@renderer/components/flow/flow-actions'
import { formatDistance } from '@renderer/lib/geometry'
import { assetUrl, cn } from '@renderer/lib/utils'
import { useAtlas, type MapTool } from '@renderer/store/atlas-store'
import { useWorld } from '@renderer/store/world-store'

const TOOLS: Array<{ tool: MapTool; label: string; key: string; icon: JSX.Element }> = [
  { tool: 'select', label: 'Selecionar e mover', key: 'V', icon: <Hand /> },
  { tool: 'pin', label: 'Pino', key: 'P', icon: <MapPin /> },
  { tool: 'region', label: 'Região', key: 'R', icon: <Pentagon /> },
  { tool: 'route', label: 'Rota', key: 'T', icon: <Spline /> },
  { tool: 'measure', label: 'Régua', key: 'M', icon: <Ruler /> }
]

function naturalSize(url: string): Promise<{ w: number; h: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight })
    img.onerror = () => reject(new Error('Não foi possível ler a imagem.'))
    img.src = url
  })
}

function NewMapDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }): JSX.Element {
  const worldId = useWorld((s) => s.worldId)
  const createMap = useAtlas((s) => s.createMap)
  const [name, setName] = useState('')
  const [image, setImage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (open) {
      setName('')
      setImage(null)
      setBusy(false)
    }
  }, [open])

  async function pick(): Promise<void> {
    if (!worldId) return
    try {
      const path = await pickImage(worldId, 'maps', 'Escolher mapa')
      if (path) {
        setImage(path)
        if (!name.trim()) setName(path.split('/').pop()!.replace(/-[a-f0-9]{6}\.[a-z]+$/i, '').replace(/[-_]+/g, ' '))
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não foi possível usar a imagem.')
    }
  }

  async function create(): Promise<void> {
    if (!worldId || !image || !name.trim()) return
    setBusy(true)
    try {
      const { w, h } = await naturalSize(assetUrl(worldId, image))
      await createMap(name.trim(), image, w, h)
      onOpenChange(false)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não foi possível criar o mapa.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Novo mapa</DialogTitle>
          <DialogDescription>Use uma imagem de alta resolução (PNG, JPG ou WEBP, até 150 MB). Ela é copiada para a pasta assets/maps do mundo.</DialogDescription>
        </DialogHeader>
        <div className="flex items-center gap-3">
          <div className="flex h-24 w-36 shrink-0 items-center justify-center overflow-hidden rounded-md border bg-muted">
            {image && worldId ? <img src={assetUrl(worldId, image)} alt="Prévia do mapa" className="h-full w-full object-cover" /> : <MapIcon className="size-8 text-muted-foreground" />}
          </div>
          <Button variant="outline" onClick={() => void pick()}>
            <ImagePlus /> {image ? 'Trocar imagem…' : 'Escolher imagem…'}
          </Button>
        </div>
        <label className="grid gap-1.5">
          <span className="text-sm font-medium">Nome</span>
          <Input value={name} maxLength={100} placeholder="Ex.: Continente de Axio" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void create()} />
        </label>
        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button disabled={busy || !image || !name.trim()} onClick={() => void create()}>
            {busy && <Loader2 className="animate-spin" />} Criar mapa
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function CalibrateDialog({ pxLength, onClose }: { pxLength: number | null; onClose: () => void }): JSX.Element {
  const doc = useAtlas((s) => s.doc)
  const mutate = useAtlas((s) => s.mutate)
  const [value, setValue] = useState('')
  const [unit, setUnit] = useState('km')
  useEffect(() => {
    if (pxLength !== null) {
      setValue('')
      setUnit(doc?.scale.unit ?? 'km')
    }
  }, [pxLength, doc?.scale.unit])
  const n = Number(value.replace(',', '.'))
  const valid = pxLength !== null && pxLength > 0 && Number.isFinite(n) && n > 0
  const apply = (): void => {
    if (!valid || pxLength === null) return
    mutate((d) => ({ ...d, scale: { unitsPerPixel: n / pxLength, unit: unit.trim() || 'km' } }))
    toast.success('Escala calibrada. Rotas, régua e regiões agora mostram distâncias reais.')
    onClose()
  }
  return (
    <Dialog open={pxLength !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Calibrar escala</DialogTitle>
          <DialogDescription>A linha traçada tem {Math.round(pxLength ?? 0)} pixels da imagem. Quanto ela representa no mundo?</DialogDescription>
        </DialogHeader>
        <div className="flex gap-2">
          <Input autoFocus aria-label="Distância real" inputMode="decimal" placeholder="Ex.: 100" value={value} onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && apply()} />
          <Input aria-label="Unidade" className="w-28" maxLength={20} value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="km, léguas…" />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button disabled={!valid} onClick={apply}>
            Aplicar escala
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function CartographyView(): JSX.Element {
  const index = useAtlas((s) => s.index)
  const indexLoaded = useAtlas((s) => s.indexLoaded)
  const activeMapId = useAtlas((s) => s.activeMapId)
  const doc = useAtlas((s) => s.doc)
  const loading = useAtlas((s) => s.loading)
  const tool = useAtlas((s) => s.tool)
  const draft = useAtlas((s) => s.draft)
  const canUndo = useAtlas((s) => s.past.length > 0)
  const canRedo = useAtlas((s) => s.future.length > 0)
  const worldId = useWorld((s) => s.worldId)
  const act = useAtlas.getState
  const [newOpen, setNewOpen] = useState(false)
  const [calibrating, setCalibrating] = useState<number | null>(null)
  const [listOpen, setListOpen] = useState(true)

  // keyboard: tools, undo/redo, delete, escape
  useEffect(() => {
    function onKey(e: KeyboardEvent): void {
      if (isEditableTarget(e.target) || document.querySelector('[role=dialog]')) return
      const s = useAtlas.getState()
      if (!s.doc) return
      const mod = e.ctrlKey || e.metaKey
      const key = e.key.toLowerCase()
      if (mod && key === 'z' && !e.shiftKey) {
        e.preventDefault()
        s.undo()
      } else if (mod && (key === 'y' || (key === 'z' && e.shiftKey))) {
        e.preventDefault()
        s.redo()
      } else if (e.key === 'Escape') {
        if (s.drawerEntityId) s.setDrawerEntity(null)
        else if (s.draft.length > 0) s.setDraft([])
        else if (s.tool !== 'select') s.setTool('select')
        else s.select(null)
      } else if (e.key === 'Backspace' && s.draft.length > 0) {
        e.preventDefault()
        s.setDraft(s.draft.slice(0, -1))
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && s.selection) {
        e.preventDefault()
        const sel = s.selection
        const key2 = sel.kind === 'pin' ? 'pins' : sel.kind === 'region' ? 'regions' : 'routes'
        s.mutate((d) => ({ ...d, [key2]: (d[key2] as Array<{ id: string }>).filter((x) => x.id !== sel.id) }))
        s.select(null)
      } else if (!mod) {
        const t = TOOLS.find((x) => x.key.toLowerCase() === key)
        if (t) s.setTool(t.tool)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const startCalibration = (): void => act().setTool('calibrate')

  return (
    <div className="flex h-full">
      {listOpen && (
        <section aria-label="Lista de mapas" className="flex w-60 shrink-0 flex-col border-r">
          <div className="grid gap-2 border-b p-3">
            <h1 className="text-xl font-bold">Cartografia</h1>
            <Button size="sm" onClick={() => setNewOpen(true)}>
              <Plus /> Novo mapa
            </Button>
          </div>
          <ul className="min-h-0 flex-1 overflow-y-auto p-2">
            {indexLoaded && index.length === 0 && <li className="px-2 py-6 text-center text-sm text-muted-foreground">Nenhum mapa ainda.</li>}
            {index.map((m) => (
              <ActionsContextMenu key={m.id} actions={mapActions(m)} title={m.name}>
              <li className={cn('group flex items-center rounded-md hover:bg-accent/60 data-[state=open]:bg-accent/60', m.id === activeMapId && 'bg-accent')}>
                <button onClick={() => void act().openMap(m.id)} aria-current={m.id === activeMapId ? 'true' : undefined} className="flex min-w-0 flex-1 items-center gap-2 p-1.5 text-left">
                  {worldId && m.imagePath ? <img src={assetUrl(worldId, m.imagePath)} alt="" className="size-10 shrink-0 rounded object-cover" loading="lazy" /> : <MapIcon className="size-10 shrink-0 p-2 text-muted-foreground" />}
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{m.name}</span>
                    <span className="block text-[11px] text-muted-foreground">{m.pinCount} {m.pinCount === 1 ? 'pino' : 'pinos'}</span>
                  </span>
                </button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button aria-label={`Ações de ${m.name}`} className="mr-1 rounded p-1 text-muted-foreground opacity-0 hover:bg-accent group-hover:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100">
                      <MoreHorizontal className="size-4" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <ActionsDropdownItems actions={mapActions(m)} />
                  </DropdownMenuContent>
                </DropdownMenu>
              </li>
              </ActionsContextMenu>
            ))}
          </ul>
        </section>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        {doc && activeMapId ? (
          <>
            <div role="toolbar" aria-label="Ferramentas do mapa" className="flex flex-wrap items-center gap-1.5 border-b px-2 py-2">
              <Button variant="ghost" size="icon" className="shrink-0" aria-label={listOpen ? 'Ocultar lista de mapas' : 'Mostrar lista de mapas'} onClick={() => setListOpen((v) => !v)}>
                {listOpen ? <PanelLeftClose /> : <PanelLeftOpen />}
              </Button>
              <span className="mr-1 max-w-[12rem] shrink-0 truncate font-display font-bold">{doc.name}</span>
              <div role="radiogroup" aria-label="Ferramenta" className="flex shrink-0 rounded-md border p-0.5">
                {TOOLS.map((t) => (
                  <button
                    key={t.tool}
                    role="radio"
                    aria-checked={tool === t.tool}
                    aria-label={t.label}
                    title={`${t.label} (${t.key})`}
                    onClick={() => act().setTool(t.tool)}
                    className={cn('flex items-center gap-1.5 rounded px-2 py-1 text-sm [&_svg]:size-4', tool === t.tool ? 'bg-primary text-primary-foreground' : 'hover:bg-accent')}
                  >
                    {t.icon}
                    <span className="hidden 2xl:inline">{t.label}</span>
                  </button>
                ))}
              </div>
              <Button variant={tool === 'calibrate' ? 'default' : 'outline'} size="sm" className="shrink-0" onClick={startCalibration} title="Calibrar escala: trace uma distância conhecida">
                <Scaling /> Escala
              </Button>
              {(tool === 'region' || tool === 'route') && draft.length >= (tool === 'region' ? 3 : 2) && (
                <Button size="sm" className="shrink-0" onClick={() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))}>
                  Concluir {tool === 'region' ? 'região' : 'rota'}
                </Button>
              )}
              <span className="h-5 w-px shrink-0 bg-border" aria-hidden="true" />
              <Button variant="ghost" size="icon" className="shrink-0" aria-label="Desfazer (Ctrl+Z)" title="Desfazer (Ctrl+Z)" disabled={!canUndo} onClick={() => act().undo()}>
                <Undo2 />
              </Button>
              <Button variant="ghost" size="icon" className="shrink-0" aria-label="Refazer (Ctrl+Shift+Z)" title="Refazer (Ctrl+Shift+Z)" disabled={!canRedo} onClick={() => act().redo()}>
                <Redo2 />
              </Button>
              <Button variant="ghost" size="icon" className="shrink-0" aria-label="Ver o mapa inteiro" title="Ver o mapa inteiro" onClick={() => act().requestFit()}>
                <Maximize2 />
              </Button>
              <span className="ml-auto shrink-0 whitespace-nowrap pl-2 text-xs text-muted-foreground">
                {doc.scale.unitsPerPixel ? `Escala: 100 px = ${formatDistance(100, doc.scale)}` : 'Sem escala'}
              </span>
            </div>
            <div className="min-h-0 flex-1">
              <MapCanvas key={activeMapId} doc={doc} onCalibrated={setCalibrating} />
            </div>
          </>
        ) : loading || !indexLoaded ? (
          <div className="flex flex-1 items-center justify-center text-muted-foreground">
            <Loader2 className="size-6 animate-spin" />
          </div>
        ) : (
          <div className="tactical-grid flex flex-1 flex-col items-center justify-center gap-3 text-center text-muted-foreground">
            <MapIcon className="size-10" />
            <p className="max-w-md">{index.length > 0 ? 'Escolha um mapa na lista.' : 'Importe a imagem de um mapa e marque locais da Wiki, regiões e rotas com distâncias reais.'}</p>
            <Button onClick={() => setNewOpen(true)}>
              <Plus /> Novo mapa
            </Button>
          </div>
        )}
      </div>

      {doc && activeMapId && <MapInspector doc={doc} onCalibrate={startCalibration} />}
      <NewMapDialog open={newOpen} onOpenChange={setNewOpen} />
      <CalibrateDialog
        pxLength={calibrating}
        onClose={() => {
          setCalibrating(null)
          act().setTool('select')
        }}
      />
    </div>
  )
}
