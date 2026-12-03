import { Eye, EyeOff, Link2, Locate, MapPin as PinIcon, Plus, Ruler, Trash2, Unlink } from 'lucide-react'
import type { MapDoc, MapShape } from '@shared/types'
import { Button } from '@renderer/components/ui/button'
import { Input } from '@renderer/components/ui/input'
import { EntityPicker } from '@renderer/components/EntityPicker'
import { ReferenceDrawer } from '@renderer/components/ReferenceDrawer'
import { centroid, formatArea, formatDistance, pathLength, polygonArea } from '@renderer/lib/geometry'
import { NOTE_COLORS } from '@renderer/lib/flow-model'
import { EntityChip } from '@renderer/lib/mini-markdown'
import { cn } from '@renderer/lib/utils'
import { useAtlas } from '@renderer/store/atlas-store'
import { useWorld } from '@renderer/store/world-store'

const PIN_COLORS = ['#ef476f', '#ffd166', '#06d6a0', '#4cc9f0', '#b385ff', '#f4a261', '#f78fb3', '#e2e8f0']

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`

function Section({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }): JSX.Element {
  return (
    <section className="grid gap-2 border-b p-4 last:border-b-0">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  )
}

function Swatches({ colors, value, onPick }: { colors: string[]; value: string; onPick: (c: string) => void }): JSX.Element {
  return (
    <div role="radiogroup" aria-label="Cor" className="flex flex-wrap gap-1.5">
      {colors.map((c) => (
        <button key={c} role="radio" aria-checked={value === c} aria-label={c} onClick={() => onPick(c)} className={cn('size-6 rounded-full border-2 border-transparent', value === c && 'border-foreground')} style={{ backgroundColor: c }} />
      ))}
    </div>
  )
}

function LayerSelect({ doc, value, onChange }: { doc: MapDoc; value: string; onChange: (id: string) => void }): JSX.Element {
  return (
    <select aria-label="Camada" value={value} onChange={(e) => onChange(e.target.value)} className="h-9 rounded-md border border-input bg-card px-2 text-sm">
      {doc.layers.map((l) => (
        <option key={l.id} value={l.id}>
          {l.name}
        </option>
      ))}
    </select>
  )
}

function EntityLink({ entityId, onLink, onUnlink, preferLocation }: { entityId?: string; onLink: (id: string) => void; onUnlink: () => void; preferLocation: boolean }): JSX.Element {
  const setDrawer = useAtlas((s) => s.setDrawerEntity)
  const exists = useWorld((s) => (entityId ? s.entities.some((e) => e.id === entityId) : false))
  if (entityId) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        {exists ? <EntityChip id={entityId} onOpen={setDrawer} /> : <span className="text-xs text-muted-foreground">Entidade removida da Wiki</span>}
        <Button variant="ghost" size="sm" onClick={onUnlink}>
          <Unlink /> Desvincular
        </Button>
      </div>
    )
  }
  return (
    <div className="flex flex-wrap gap-1.5">
      {preferLocation && (
        <EntityPicker types={['location']} onPick={onLink} placeholder="Buscar local da Wiki…">
          <Button variant="outline" size="sm">
            <Link2 /> Vincular local
          </Button>
        </EntityPicker>
      )}
      <EntityPicker onPick={onLink} placeholder="Buscar qualquer entidade…">
        <Button variant="outline" size="sm">
          <Link2 /> {preferLocation ? 'Outra entidade' : 'Vincular entidade'}
        </Button>
      </EntityPicker>
    </div>
  )
}

function ItemHeader({ kind, title, onDelete }: { kind: string; title: string; onDelete: () => void }): JSX.Element {
  return (
    <div className="flex items-center justify-between border-b px-4 py-3">
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground">{kind}</p>
        <h2 className="truncate font-display text-lg font-bold">{title}</h2>
      </div>
      <Button variant="outline" size="sm" onClick={onDelete}>
        <Trash2 /> Excluir
      </Button>
    </div>
  )
}

function ShapeInspector({ doc, shape, kind }: { doc: MapDoc; shape: MapShape; kind: 'region' | 'route' }): JSX.Element {
  const mutate = useAtlas((s) => s.mutate)
  const select = useAtlas((s) => s.select)
  const entityName = useWorld((s) => (shape.entityId ? s.entities.find((e) => e.id === shape.entityId)?.name : undefined))
  const key = kind === 'region' ? 'regions' : 'routes'
  const patch = (p: Partial<MapShape>, coalesce?: string): void => mutate((d) => ({ ...d, [key]: d[key].map((s) => (s.id === shape.id ? { ...s, ...p } : s)) }), coalesce)
  return (
    <>
      <ItemHeader
        kind={kind === 'region' ? 'Região' : 'Rota'}
        title={entityName ?? (shape.name || (kind === 'region' ? 'Região sem nome' : 'Rota sem nome'))}
        onDelete={() => {
          mutate((d) => ({ ...d, [key]: d[key].filter((s) => s.id !== shape.id) }))
          select(null)
        }}
      />
      <Section title={kind === 'region' ? 'Área' : 'Distância'}>
        <p className="font-display text-2xl font-bold">{kind === 'region' ? formatArea(polygonArea(shape.points), doc.scale) : formatDistance(pathLength(shape.points), doc.scale)}</p>
        {kind === 'region' && <p className="text-xs text-muted-foreground">Perímetro: {formatDistance(pathLength([...shape.points, shape.points[0]]), doc.scale)}</p>}
        {!doc.scale.unitsPerPixel && <p className="text-xs text-warning">O mapa ainda não tem escala: o valor está em pixels. Use "Calibrar escala".</p>}
        <p className="text-xs text-muted-foreground">{shape.points.length} pontos · arraste os pontos azuis no mapa para ajustar.</p>
      </Section>
      <Section title="Nome">
        <Input aria-label="Nome" value={shape.name} maxLength={120} placeholder={entityName ? `Usa o nome da Wiki: ${entityName}` : kind === 'region' ? 'Ex.: Reino de Vael' : 'Ex.: Estrada do Sal'} onChange={(e) => patch({ name: e.target.value }, `name:${shape.id}`)} />
      </Section>
      <Section title="Entidade da Wiki">
        <EntityLink entityId={shape.entityId} preferLocation={kind === 'region'} onLink={(id) => patch({ entityId: id })} onUnlink={() => patch({ entityId: undefined })} />
      </Section>
      <Section title="Cor e camada">
        <Swatches colors={NOTE_COLORS} value={shape.color} onPick={(c) => patch({ color: c })} />
        <LayerSelect doc={doc} value={shape.layerId} onChange={(id) => patch({ layerId: id })} />
      </Section>
    </>
  )
}

function MapOverview({ doc, onCalibrate }: { doc: MapDoc; onCalibrate: () => void }): JSX.Element {
  const mutate = useAtlas((s) => s.mutate)
  const activeLayerId = useAtlas((s) => s.activeLayerId)
  const setActiveLayer = useAtlas((s) => s.setActiveLayer)
  const select = useAtlas((s) => s.select)
  const focusOn = useAtlas((s) => s.focusOn)
  const entities = useWorld((s) => s.entities)
  const nameOf = (id?: string): string | undefined => (id ? entities.find((e) => e.id === id)?.name : undefined)
  const layerItems = (id: string): number => doc.pins.filter((p) => p.layerId === id).length + doc.regions.filter((r) => r.layerId === id).length + doc.routes.filter((r) => r.layerId === id).length

  return (
    <>
      <Section title="Mapa">
        <Input aria-label="Nome do mapa" value={doc.name} maxLength={100} onChange={(e) => mutate((d) => ({ ...d, name: e.target.value }), 'map-name')} />
        <p className="text-xs text-muted-foreground">
          {doc.width} × {doc.height} px · {plural(doc.pins.length, 'pino', 'pinos')} · {plural(doc.regions.length, 'região', 'regiões')} · {plural(doc.routes.length, 'rota', 'rotas')}
        </p>
      </Section>
      <Section title="Escala">
        {doc.scale.unitsPerPixel ? (
          <p className="text-sm">
            1 px = {new Intl.NumberFormat('pt-BR', { maximumSignificantDigits: 4 }).format(doc.scale.unitsPerPixel)} {doc.scale.unit} · largura total ≈ {formatDistance(doc.width, doc.scale)}
          </p>
        ) : (
          <p className="text-sm text-warning">Sem escala. As distâncias aparecem em pixels.</p>
        )}
        <div className="flex flex-wrap gap-1.5">
          <Button variant="outline" size="sm" onClick={onCalibrate}>
            <Ruler /> {doc.scale.unitsPerPixel ? 'Recalibrar' : 'Calibrar escala'}
          </Button>
          {doc.scale.unitsPerPixel && (
            <Button variant="ghost" size="sm" onClick={() => mutate((d) => ({ ...d, scale: { ...d.scale, unitsPerPixel: null } }))}>
              Remover escala
            </Button>
          )}
        </div>
        <p className="text-xs text-muted-foreground">Trace uma distância conhecida no mapa (por exemplo, a barra de escala desenhada nele) e informe quanto ela vale.</p>
      </Section>
      <Section
        title="Camadas"
        action={
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              const id = crypto.randomUUID()
              mutate((d) => ({ ...d, layers: [...d.layers, { id, name: `Camada ${d.layers.length + 1}`, visible: true }] }))
              setActiveLayer(id)
            }}
          >
            <Plus /> Camada
          </Button>
        }
      >
        <p className="text-xs text-muted-foreground">Itens novos vão para a camada marcada como ativa.</p>
        <ul className="grid gap-1.5">
          {doc.layers.map((l) => (
            <li key={l.id} className="flex items-center gap-1.5">
              <input type="radio" name="active-layer" aria-label={`Camada ativa: ${l.name}`} checked={activeLayerId === l.id} onChange={() => setActiveLayer(l.id)} className="size-4 accent-[hsl(var(--primary))]" />
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 shrink-0"
                aria-label={l.visible ? `Ocultar ${l.name}` : `Mostrar ${l.name}`}
                aria-pressed={l.visible}
                onClick={() => mutate((d) => ({ ...d, layers: d.layers.map((x) => (x.id === l.id ? { ...x, visible: !x.visible } : x)) }))}
              >
                {l.visible ? <Eye /> : <EyeOff className="opacity-50" />}
              </Button>
              <Input aria-label="Nome da camada" value={l.name} maxLength={60} className="h-8" onChange={(e) => mutate((d) => ({ ...d, layers: d.layers.map((x) => (x.id === l.id ? { ...x, name: e.target.value } : x)) }), `layer:${l.id}`)} />
              <span className="w-6 shrink-0 text-right text-xs text-muted-foreground">{layerItems(l.id)}</span>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 shrink-0"
                aria-label={`Remover ${l.name}`}
                title="Remover camada (os itens vão para a primeira camada)"
                disabled={doc.layers.length <= 1}
                onClick={() => {
                  mutate((d) => {
                    const layers = d.layers.filter((x) => x.id !== l.id)
                    const to = layers[0].id
                    const move = <T extends { layerId: string }>(items: T[]): T[] => items.map((it) => (it.layerId === l.id ? { ...it, layerId: to } : it))
                    return { ...d, layers, pins: move(d.pins), regions: move(d.regions), routes: move(d.routes) }
                  })
                  if (activeLayerId === l.id) setActiveLayer(doc.layers.find((x) => x.id !== l.id)!.id)
                }}
              >
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
      </Section>
      <Section title="Locais no mapa">
        {doc.pins.length === 0 && doc.regions.length === 0 && <p className="text-xs text-muted-foreground">Nada marcado ainda. Use a ferramenta Pino ou Região.</p>}
        <ul className="grid gap-1">
          {doc.pins.map((p) => (
            <li key={p.id}>
              <button
                onClick={() => {
                  select({ kind: 'pin', id: p.id })
                  focusOn([p.x, p.y])
                }}
                className="flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-sm hover:bg-accent"
              >
                <PinIcon className="size-4 shrink-0" style={{ color: p.color }} />
                <span className="truncate">{nameOf(p.entityId) ?? p.label}</span>
                <Locate className="ml-auto size-3.5 text-muted-foreground" />
              </button>
            </li>
          ))}
          {doc.regions.map((r) => (
            <li key={r.id}>
              <button
                onClick={() => {
                  select({ kind: 'region', id: r.id })
                  focusOn(centroid(r.points))
                }}
                className="flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-sm hover:bg-accent"
              >
                <span className="size-3 shrink-0 rounded-sm" style={{ backgroundColor: r.color }} />
                <span className="truncate">{nameOf(r.entityId) ?? (r.name || 'Região sem nome')}</span>
                <Locate className="ml-auto size-3.5 text-muted-foreground" />
              </button>
            </li>
          ))}
        </ul>
      </Section>
    </>
  )
}

export function MapInspector({ doc, onCalibrate }: { doc: MapDoc; onCalibrate: () => void }): JSX.Element {
  const selection = useAtlas((s) => s.selection)
  const drawer = useAtlas((s) => s.drawerEntityId)
  const mutate = useAtlas((s) => s.mutate)
  const select = useAtlas((s) => s.select)
  const setDrawer = useAtlas((s) => s.setDrawerEntity)
  const entities = useWorld((s) => s.entities)

  if (drawer) return <ReferenceDrawer entityId={drawer} onNavigate={setDrawer} onClose={() => setDrawer(null)} className="w-[340px]" />

  let body: JSX.Element
  const pin = selection?.kind === 'pin' ? doc.pins.find((p) => p.id === selection.id) : undefined
  const region = selection?.kind === 'region' ? doc.regions.find((r) => r.id === selection.id) : undefined
  const route = selection?.kind === 'route' ? doc.routes.find((r) => r.id === selection.id) : undefined
  if (pin) {
    const entityName = pin.entityId ? entities.find((e) => e.id === pin.entityId)?.name : undefined
    const patch = (p: Partial<typeof pin>, coalesce?: string): void => mutate((d) => ({ ...d, pins: d.pins.map((x) => (x.id === pin.id ? { ...x, ...p } : x)) }), coalesce)
    body = (
      <>
        <ItemHeader
          kind="Pino"
          title={entityName ?? pin.label}
          onDelete={() => {
            mutate((d) => ({ ...d, pins: d.pins.filter((x) => x.id !== pin.id) }))
            select(null)
          }}
        />
        <Section title="Local da Wiki">
          <EntityLink entityId={pin.entityId} preferLocation onLink={(id) => patch({ entityId: id })} onUnlink={() => patch({ entityId: undefined })} />
          <p className="text-xs text-muted-foreground">Com um local vinculado, o pino mostra sempre o nome atual da Wiki e aparece em "Mencionado em" na página dele.</p>
        </Section>
        {!pin.entityId && (
          <Section title="Rótulo">
            <Input aria-label="Rótulo do pino" value={pin.label} maxLength={120} onChange={(e) => patch({ label: e.target.value }, `label:${pin.id}`)} />
          </Section>
        )}
        <Section title="Cor e camada">
          <Swatches colors={PIN_COLORS} value={pin.color} onPick={(c) => patch({ color: c })} />
          <LayerSelect doc={doc} value={pin.layerId} onChange={(id) => patch({ layerId: id })} />
          <p className="text-xs text-muted-foreground">
            Posição: {Math.round(pin.x)}, {Math.round(pin.y)} px · arraste o pino no mapa para mover.
          </p>
        </Section>
      </>
    )
  } else if (region) body = <ShapeInspector key={region.id} doc={doc} shape={region} kind="region" />
  else if (route) body = <ShapeInspector key={route.id} doc={doc} shape={route} kind="route" />
  else body = <MapOverview doc={doc} onCalibrate={onCalibrate} />

  return (
    <aside aria-label="Inspetor do mapa" className="w-[340px] shrink-0 overflow-y-auto border-l bg-card/60">
      {body}
    </aside>
  )
}
