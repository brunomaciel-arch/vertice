import { useEffect, useMemo, useState } from 'react'
import { pickImage } from '@renderer/components/ImagePicker'
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Copy, Dices, Eye, EyeOff, ImagePlus, Lightbulb, Loader2, MonitorPlay, Music, Pause, Pencil, Play, Plus, Repeat, RotateCcw, ScrollText, Square, Swords, Trash2, UserPlus, Volume2, X } from 'lucide-react'
import { toast } from 'sonner'
import type { InitiativeEntry, SoundTrack, TheaterLayout, VttDrawing, VttLight, VttScene, VttTemplate, VttTemplateKind, VttToken } from '@shared/types'
import { activeLayout, MAX_LAYOUTS, newLayout, TOKEN_COLORS, withLayout } from '@shared/vtt-model'
import { Button } from '@renderer/components/ui/button'
import { Input } from '@renderer/components/ui/input'
import { NumField } from '@renderer/components/sheet/fields'
import { checkRoll } from '@renderer/components/sheet/context'
import { evaluateSheet } from '@renderer/lib/sheet-eval'
import { formatTime, pauseTrack, playTrack, seekTrack, setTrackLoop, setTrackVolume, stopAll, stopTrack, useSound } from '@renderer/lib/soundboard'
import { getGmView, pinPlayersView } from '@renderer/lib/vtt-sync'
import { TEMPLATE_LABEL } from '@renderer/lib/vtt-shapes'
import { formatUnits } from '@renderer/lib/vtt-geometry'
import { OBJECT_ICON_LIST } from './object-icons'
import { activeProfile, CONDITION_NAME_MAX, profileConditions } from '@shared/table-model'
import { useTable } from '@renderer/store/table-store'
import { removeTokens, resolveToken, setTokenBar, sheetOf, toggleTokenCondition } from '@renderer/lib/vtt-tokens'
import { connectedWalls } from '@renderer/lib/vtt-geometry'
import { deleteSelection } from '@renderer/lib/vtt-selection'
import { assetUrl, cn } from '@renderer/lib/utils'
import { useApp } from '@renderer/store/app-store'
import { useRolls } from '@renderer/store/roll-store'
import { useSheets } from '@renderer/store/sheets-store'
import { liveOf, NO_SELECTION, sameLive, useVtt, type VttSelection } from '@renderer/store/vtt-store'
import { useWorld } from '@renderer/store/world-store'

const uid = (): string => globalThis.crypto.randomUUID()
const v = useVtt.getState
const label = 'text-xs font-medium text-muted-foreground'

function Section({ title, children, actions }: { title: string; children: React.ReactNode; actions?: React.ReactNode }): JSX.Element {
  return (
    <section className="grid grid-cols-1 gap-2 border-b p-3">
      <div className="flex items-center gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</h3>
        <span className="ml-auto flex gap-1">{actions}</span>
      </div>
      {children}
    </section>
  )
}

function Toggle({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode }): JSX.Element {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="accent-[hsl(var(--primary))]" />
      {children}
    </label>
  )
}

/** Loads an image to read its natural size. */
export function naturalSize(src: string): Promise<{ w: number; h: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight })
    img.onerror = () => reject(new Error('Não foi possível ler a imagem.'))
    img.src = src
  })
}

export async function pickMap(worldId: string): Promise<{ mapPath: string; mapWidth: number; mapHeight: number } | null> {
  try {
    const p = await pickImage(worldId, 'maps', 'Escolher mapa')
    if (!p) return null
    const { w, h } = await naturalSize(assetUrl(worldId, p))
    return { mapPath: p, mapWidth: w, mapHeight: h }
  } catch (e) {
    toast.error(e instanceof Error ? e.message : 'Não foi possível usar a imagem.')
    return null
  }
}

/* ================================== Scene ================================== */

export function ScenePanel({ worldId, scene }: { worldId: string; scene: VttScene }): JSX.Element {
  const mutate = useVtt((s) => s.mutate)
  const fogBrush = useVtt((s) => s.fogBrush)
  const setTool = useVtt((s) => s.setTool)
  const g = scene.grid
  const setGrid = (p: Partial<VttScene['grid']>): void => mutate((s) => ({ ...s, grid: { ...s.grid, ...p } }), `grid:${Object.keys(p).join()}`)
  return (
    <div>
      <Section title="Cena">
        <label className="grid gap-1">
          <span className={label}>Nome</span>
          <Input aria-label="Nome da cena" value={scene.name} maxLength={120} onChange={(e) => mutate((s) => ({ ...s, name: e.target.value }), 'name')} />
        </label>
        <div role="radiogroup" aria-label="Modo da cena" className="flex rounded-md border p-0.5 text-xs">
          {(
            [
              ['tactical', 'Tático (mapa e grade)'],
              ['theater', 'Teatro da Mente']
            ] as const
          ).map(([m, l]) => (
            <button key={m} type="button" role="radio" aria-checked={scene.mode === m} onClick={() => mutate((s) => ({ ...s, mode: m }))} className={cn('flex-1 rounded px-2 py-1', scene.mode === m ? 'bg-primary text-primary-foreground' : 'hover:bg-accent')}>
              {l}
            </button>
          ))}
        </div>
      </Section>

      {scene.mode === 'theater' ? (
        <TheaterSections scene={scene} worldId={worldId} />
      ) : (
        <>
          <Section title="Mapa">
            <Button
              variant="outline"
              size="sm"
              onClick={async () => {
                const m = await pickMap(worldId)
                if (m) mutate((s) => ({ ...s, ...m }))
              }}
            >
              <ImagePlus /> {scene.mapPath ? 'Trocar mapa' : 'Escolher imagem do mapa'}
            </Button>
            {scene.mapPath && <p className="text-[11px] text-muted-foreground">{scene.mapWidth} × {scene.mapHeight} px</p>}
          </Section>
          <Section title="Grade">
            <div role="radiogroup" aria-label="Tipo de grade" className="flex rounded-md border p-0.5 text-xs">
              {(
                [
                  ['square', 'Quadrada'],
                  ['hex', 'Hexagonal'],
                  ['none', 'Sem grade']
                ] as const
              ).map(([t, l]) => (
                <button key={t} type="button" role="radio" aria-checked={g.type === t} onClick={() => setGrid({ type: t })} className={cn('flex-1 rounded px-1 py-1', g.type === t ? 'bg-primary text-primary-foreground' : 'hover:bg-accent')}>
                  {l}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-3 gap-2">
              <label className="grid gap-1">
                <span className={label}>Célula (px)</span>
                <NumField aria-label="Tamanho da célula" value={g.size} min={8} max={1000} step={1} onChange={(n) => setGrid({ size: n })} />
              </label>
              <label className="grid gap-1">
                <span className={label}>Desloc. X</span>
                <NumField aria-label="Deslocamento X da grade" value={g.offsetX} min={-1000} max={1000} onChange={(n) => setGrid({ offsetX: n })} />
              </label>
              <label className="grid gap-1">
                <span className={label}>Desloc. Y</span>
                <NumField aria-label="Deslocamento Y da grade" value={g.offsetY} min={-1000} max={1000} onChange={(n) => setGrid({ offsetY: n })} />
              </label>
            </div>
            <Button variant="outline" size="sm" onClick={() => setTool('calibrate')} title="Arraste um retângulo sobre uma célula desenhada no mapa">
              <Square /> Calibrar pela imagem
            </Button>
            <div className="grid grid-cols-[1fr_auto] gap-2">
              <label className="grid gap-1">
                <span className={label}>Cada célula vale</span>
                <NumField aria-label="Distância por célula" value={g.unitsPerCell} min={0.01} step={0.5} onChange={(n) => setGrid({ unitsPerCell: n })} />
              </label>
              <label className="grid w-20 gap-1">
                <span className={label}>Unidade</span>
                <Input aria-label="Unidade de distância" value={g.unit} maxLength={12} onChange={(e) => setGrid({ unit: e.target.value })} />
              </label>
            </div>
            <div className="flex items-center gap-2">
              <span className={label}>Cor</span>
              {['#000000', '#ffffff', '#ffd166', '#4cc9f0'].map((c) => (
                <button key={c} type="button" aria-label={`Cor da grade ${c}`} onClick={() => setGrid({ color: c })} className={cn('size-5 rounded-full border-2', g.color === c ? 'border-primary' : 'border-muted')} style={{ background: c }} />
              ))}
              <input type="range" aria-label="Opacidade da grade" min={0} max={1} step={0.05} value={g.opacity} onChange={(e) => setGrid({ opacity: Number(e.target.value) })} className="min-w-0 flex-1 accent-[hsl(var(--primary))]" />
            </div>
          </Section>
          <Section title="Névoa de guerra">
            <Toggle checked={scene.fog.enabled} onChange={(on) => mutate((s) => ({ ...s, fog: { ...s.fog, enabled: on } }))}>
              Névoa ligada (jogadores só veem o que foi revelado)
            </Toggle>
            <div className="flex flex-wrap gap-1.5">
              <div role="radiogroup" aria-label="Pincel de névoa" className="flex rounded-md border p-0.5 text-xs">
                {(
                  [
                    ['reveal', 'Revelar'],
                    ['hide', 'Esconder']
                  ] as const
                ).map(([m, l]) => (
                  <button key={m} type="button" role="radio" aria-checked={fogBrush.mode === m} onClick={() => { v().setFogBrush({ mode: m }); setTool('fog') }} className={cn('rounded px-2 py-1', fogBrush.mode === m ? 'bg-primary text-primary-foreground' : 'hover:bg-accent')}>
                    {l}
                  </button>
                ))}
              </div>
              <div role="radiogroup" aria-label="Forma do pincel" className="flex rounded-md border p-0.5 text-xs">
                {(
                  [
                    ['brush', 'Pincel'],
                    ['rect', 'Retângulo']
                  ] as const
                ).map(([m, l]) => (
                  <button key={m} type="button" role="radio" aria-checked={fogBrush.shape === m} onClick={() => { v().setFogBrush({ shape: m }); setTool('fog') }} className={cn('rounded px-2 py-1', fogBrush.shape === m ? 'bg-primary text-primary-foreground' : 'hover:bg-accent')}>
                    {l}
                  </button>
                ))}
              </div>
            </div>
            {fogBrush.shape === 'brush' && (
              <label className="flex items-center gap-2 text-xs">
                <span className="text-muted-foreground">Raio</span>
                <input type="range" aria-label="Raio do pincel" min={10} max={400} step={5} value={fogBrush.radius} onChange={(e) => v().setFogBrush({ radius: Number(e.target.value) })} className="min-w-0 flex-1 accent-[hsl(var(--primary))]" />
                <span className="w-10 text-right tabular-nums">{fogBrush.radius}</span>
              </label>
            )}
            <p className="text-[11px] text-muted-foreground">Arraste para pintar. Um clique sem arrastar, com a ferramenta Névoa (F), seleciona a área já pintada naquele ponto para escondê-la, revelá-la ou excluí-la.</p>
            <div className="flex gap-1.5">
              <Button variant="outline" size="sm" className="flex-1" onClick={() => mutate((s) => ({ ...s, fog: { enabled: true, ops: [] } }))}>
                <EyeOff /> Cobrir tudo
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="flex-1"
                onClick={() => {
                  const w = Math.max(scene.mapWidth, 20000)
                  const h = Math.max(scene.mapHeight, 20000)
                  mutate((s) => ({ ...s, fog: { enabled: true, ops: [{ id: uid(), op: 'reveal', shape: 'rect', points: [-w, -h, w * 2, h * 2], radius: 1 }] } }))
                }}
              >
                <Eye /> Revelar tudo
              </Button>
            </div>
          </Section>
          <Section title="Paredes e luz">
            <Toggle checked={scene.lighting.enabled} onChange={(on) => mutate((s) => ({ ...s, lighting: { ...s.lighting, enabled: on } }))}>
              Iluminação dinâmica (paredes bloqueiam a luz)
            </Toggle>
            <label className="flex items-center gap-2 text-xs">
              <span className="text-muted-foreground">Escuridão</span>
              <input type="range" aria-label="Escuridão" min={0.2} max={1} step={0.05} value={scene.lighting.darkness} onChange={(e) => mutate((s) => ({ ...s, lighting: { ...s.lighting, darkness: Number(e.target.value) } }), 'darkness')} className="min-w-0 flex-1 accent-[hsl(var(--primary))]" />
              <span className="w-9 text-right tabular-nums">{Math.round(scene.lighting.darkness * 100)}%</span>
            </label>
            <p className="text-[11px] text-muted-foreground">
              {scene.walls.length} parede(s) · {scene.lights.length} luz(es). Ferramentas: <b>W</b> parede (cliques encadeados, Enter termina), <b>D</b> porta, <b>L</b> luz. Tokens com "Luz" iluminam ao redor.
            </p>
            {(scene.walls.length > 0 || scene.lights.length > 0) && (
              <Button
                variant="ghost"
                size="sm"
                className="text-destructive"
                onClick={() =>
                  useApp.getState().askConfirm({
                    title: 'Apagar todas as paredes e luzes?',
                    description: 'As portas também saem. Dá para desfazer com Ctrl+Z.',
                    confirmLabel: 'Apagar',
                    destructive: true,
                    onConfirm: () => mutate((s) => ({ ...s, walls: [], lights: [] }))
                  })
                }
              >
                <Trash2 /> Apagar paredes e luzes
              </Button>
            )}
          </Section>
        </>
      )}
      <PlayersViewSection scene={scene} />
    </div>
  )
}

/* ================================== Token ================================== */

const RANGE_COLORS = ['#8ecae6', '#06d6a0', '#ffd166', '#f4a261', '#ef476f', '#c77dff']

/** Profile ranges shown around a token: an emanation of that size, labelled with the range name. */
function toggleTokenRange(tokenId: string, name: string, cells: number, index: number): void {
  v().mutate((s) => {
    const has = s.templates.some((t) => t.tokenId === tokenId && t.label === name)
    if (has) return { ...s, templates: s.templates.filter((t) => !(t.tokenId === tokenId && t.label === name)) }
    const tok = s.tokens.find((t) => t.id === tokenId)
    if (!tok) return s
    const tpl: VttTemplate = { id: uid(), kind: 'emanation', x: tok.x, y: tok.y, size: Math.max(0.25, cells), angle: 0, spread: 53, width: 1, color: RANGE_COLORS[index % RANGE_COLORS.length], hidden: true, tokenId, label: name }
    return { ...s, templates: [...s.templates, tpl] }
  })
}

export function TokenPanel({ scene, tokenId, onOpenEntity }: { scene: VttScene; tokenId: string; onOpenEntity: (id: string) => void }): JSX.Element | null {
  const mutate = useVtt((s) => s.mutate)
  const entities = useWorld((s) => s.entities)
  const table = useTable((s) => s.table)
  useSheets((s) => s.docs)
  const raw = scene.tokens.find((t) => t.id === tokenId)
  const [newCond, setNewCond] = useState('')
  const [newBar, setNewBar] = useState('')
  if (!raw) return null
  const entity = raw.entityId ? entities.find((e) => e.id === raw.entityId) : undefined
  const t = resolveToken(raw, new Map(entities.map((e) => [e.id, e])))
  const doc = sheetOf(entity)
  const linkedSheet = raw.linkMode === 'linked' && !!doc
  const set = (p: Partial<VttToken>, key?: string): void => mutate((s) => ({ ...s, tokens: s.tokens.map((x) => (x.id === tokenId ? { ...x, ...p } : x)) }), key)
  const mutateToken = (fn: (x: VttToken) => VttToken): void => mutate((s) => ({ ...s, tokens: s.tokens.map((x) => (x.id === tokenId ? fn(x) : x)) }), `bars:${tokenId}`)
  const profile = activeProfile(table)
  const condList = profileConditions(profile)
  const ranges = profile.entries.filter((e) => e.kind === 'range')
  const shownRanges = scene.templates.filter((x) => x.tokenId === tokenId && x.label)
  // conditions still on the token that the profile no longer has (renamed elsewhere, another profile)
  const strays = t.conditions.filter((c) => !condList.some((x) => x.name === c))
  const addCondition = (): void => {
    const name = newCond.trim().slice(0, CONDITION_NAME_MAX)
    if (!name) return
    if (!condList.some((x) => x.name.toLocaleLowerCase('pt-BR') === name.toLocaleLowerCase('pt-BR')))
      useTable.getState().updateProfile((p) => ({ ...p, entries: [...p.entries, { id: uid(), kind: 'condition', name, icon: '', description: '' }] }))
    const existing = condList.find((x) => x.name.toLocaleLowerCase('pt-BR') === name.toLocaleLowerCase('pt-BR'))?.name ?? name
    if (!t.conditions.includes(existing)) toggleTokenCondition(raw, existing, mutateToken)
    setNewCond('')
  }
  const units = (cells: number): string => formatUnits(cells * scene.grid.unitsPerCell, scene.grid.unit)
  const rangesHidden = shownRanges.every((x) => x.hidden)

  return (
    <div>
      <Section title={raw.object ? 'Objeto' : 'Token'}>
        <div className="flex items-center gap-1.5">
          {raw.entityId && raw.linkMode === 'linked' ? (
            <p className="min-w-0 flex-1 truncate font-semibold" title={t.name}>
              {t.name}
            </p>
          ) : (
            <Input aria-label="Nome do token" value={raw.name} maxLength={80} className="h-8 min-w-0 flex-1" onChange={(e) => set({ name: e.target.value }, 'tname')} />
          )}
          <label title="Cor do token" className="relative size-8 shrink-0 cursor-pointer overflow-hidden rounded-md border" style={{ background: raw.color }}>
            <input type="color" aria-label="Cor do token" value={raw.color} onChange={(e) => set({ color: e.target.value }, `tcolor:${tokenId}`)} className="absolute inset-0 cursor-pointer opacity-0" />
          </label>
          <Button variant={raw.hidden ? 'secondary' : 'outline'} size="icon" className="size-8 shrink-0" aria-pressed={raw.hidden} aria-label="Oculto dos jogadores" title={raw.hidden ? 'Oculto dos jogadores (H)' : 'Visível para os jogadores (H)'} onClick={() => set({ hidden: !raw.hidden })}>
            {raw.hidden ? <EyeOff /> : <Eye />}
          </Button>
          <Button
            variant="outline"
            size="icon"
            className="size-8 shrink-0 text-destructive"
            aria-label="Remover token"
            title="Remover do mapa (Delete)"
            onClick={() => {
              mutate((s) => removeTokens(s, new Set([tokenId])))
              v().select(NO_SELECTION)
            }}
          >
            <Trash2 />
          </Button>
        </div>
        <label className="flex items-center gap-2 text-xs">
          <span className="w-8 shrink-0 font-semibold uppercase tracking-wide text-muted-foreground">Tam.</span>
          <input type="range" aria-label="Tamanho do token (controle)" min={0.25} max={6} step={0.25} value={Math.min(6, raw.size)} onChange={(e) => set({ size: Number(e.target.value) }, `tsize:${tokenId}`)} className="min-w-0 flex-1 accent-[hsl(var(--primary))]" />
          <NumField aria-label="Tamanho do token" className="h-7 w-12 px-1 text-center" value={raw.size} min={0.25} max={12} step={0.5} onChange={(n) => set({ size: n }, `tsize:${tokenId}`)} />
          <span className="text-muted-foreground">c</span>
        </label>
        <div className="flex flex-wrap items-center gap-1" role="radiogroup" aria-label="Cores rápidas do token">
          {TOKEN_COLORS.map((c) => (
            <button key={c} type="button" role="radio" aria-checked={raw.color === c} aria-label={`Cor ${c}`} onClick={() => set({ color: c })} className={cn('size-4 rounded-full border-2', raw.color === c ? 'border-foreground' : 'border-transparent')} style={{ background: c }} />
          ))}
        </div>
        <div className="flex gap-1.5">
          {entity && (
            <Button variant="outline" size="sm" className="h-7 flex-1 px-2 text-xs" title="Ver ficha e página ao lado" onClick={() => onOpenEntity(entity.id)}>
              <ScrollText /> Ficha
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            className="h-7 flex-1 px-2 text-xs"
            onClick={() => {
              if (scene.initiative.entries.some((e) => e.tokenId === tokenId)) return toast.info('Já está na iniciativa.')
              mutate((s) => ({ ...s, initiative: { ...s.initiative, entries: [...s.initiative.entries, { id: uid(), name: t.name, tokenId, ...(raw.entityId ? { entityId: raw.entityId } : {}), value: 0, hidden: raw.hidden }] } }))
            }}
          >
            <Swords /> Para a iniciativa
          </Button>
        </div>
        {entity && (
          <div role="radiogroup" aria-label="Vínculo do token" className="flex rounded-md border p-0.5 text-[11px]">
            {(
              [
                ['linked', 'Ligado à ficha', 'PV da ficha; condições acompanham o personagem em todas as cenas.'],
                ['instance', 'Cópia própria', 'PV e condições só deste token (vários goblins da mesma ficha).']
              ] as const
            ).map(([m, l, hint]) => (
              <button
                key={m}
                type="button"
                role="radio"
                title={hint}
                aria-checked={raw.linkMode === m}
                onClick={() => set(m === 'instance' && raw.linkMode === 'linked' ? { linkMode: m, name: t.name, bars: t.bars, conditions: t.conditions } : { linkMode: m })}
                className={cn('flex-1 rounded px-2 py-0.5', raw.linkMode === m ? 'bg-primary text-primary-foreground' : 'hover:bg-accent')}
              >
                {l}
              </button>
            ))}
          </div>
        )}
      </Section>
      {raw.object && <ObjectSection worldId={useWorld.getState().worldId ?? ''} token={raw} set={set} />}
      {!raw.object && (
        <>
          <Section title="Barras" actions={<Toggle checked={raw.showBars} onChange={(on) => set({ showBars: on })}>Jogadores veem</Toggle>}>
            {t.bars.length === 0 && <p className="text-xs text-muted-foreground">{linkedSheet ? 'A ficha não tem barras de recurso.' : 'Sem barras.'}</p>}
            {t.bars.map((b, i) => (
              <div key={i} className="grid gap-1">
                <div className="flex items-center gap-1.5 text-sm">
                  <span className="min-w-0 flex-1 truncate">{b.name}</span>
                  <button type="button" aria-label={`Diminuir ${b.name} do token`} className="rounded border p-0.5 hover:bg-accent" onClick={() => setTokenBar(raw, i, b.current - 1, mutateToken)}>
                    <ChevronLeft className="size-3.5" />
                  </button>
                  <NumField aria-label={`${b.name} do token`} className="h-7 w-14 px-1 text-center" value={b.current} onChange={(n) => setTokenBar(raw, i, n, mutateToken)} />
                  <span className="text-xs text-muted-foreground">/ {b.max}</span>
                  <button type="button" aria-label={`Aumentar ${b.name} do token`} className="rounded border p-0.5 hover:bg-accent" onClick={() => setTokenBar(raw, i, b.current + 1, mutateToken)}>
                    <ChevronRight className="size-3.5" />
                  </button>
                  {!linkedSheet && (
                    <button type="button" aria-label={`Remover barra ${b.name}`} className="rounded p-0.5 text-muted-foreground hover:text-destructive" onClick={() => set({ bars: raw.bars.filter((_, j) => j !== i) })}>
                      <X className="size-3.5" />
                    </button>
                  )}
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                  <div className="h-full" style={{ width: `${b.max > 0 ? Math.min(100, Math.max(0, (b.current / b.max) * 100)) : 0}%`, background: b.color }} />
                </div>
                {!linkedSheet && (
                  <label className="flex items-center gap-1 text-[11px] text-muted-foreground">
                    Máximo
                    <NumField aria-label={`Máximo de ${b.name}`} className="h-6 w-16 px-1" value={b.max} min={0} onChange={(n) => set({ bars: raw.bars.map((x, j) => (j === i ? { ...x, max: n } : x)) })} />
                  </label>
                )}
              </div>
            ))}
            {!linkedSheet && raw.bars.length < 2 && (
              <div className="flex gap-1.5">
                <Input aria-label="Nova barra" placeholder="Nova barra (ex.: PV)" value={newBar} onChange={(e) => setNewBar(e.target.value)} className="h-7" />
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7"
                  disabled={!newBar.trim()}
                  onClick={() => {
                    set({ bars: [...raw.bars, { name: newBar.trim(), current: 10, max: 10, color: TOKEN_COLORS[(raw.bars.length + 1) % TOKEN_COLORS.length], inverted: false }] })
                    setNewBar('')
                  }}
                >
                  <Plus />
                </Button>
              </div>
            )}
          </Section>
          <Section
            title="Condições"
            actions={
              <Button variant="ghost" size="sm" className="h-6 px-1.5 text-[11px]" title="Abre a lista de condições do perfil de Mesa (C)" onClick={() => v().setTablePanel({ open: true, tab: 'reference', filter: 'condition' })}>
                Editar lista
              </Button>
            }
          >
            <div role="group" aria-label="Condições do token" className="flex flex-wrap gap-1">
              {condList.map((c) => {
                const on = t.conditions.includes(c.name)
                return (
                  <button key={c.id} type="button" aria-pressed={on} title={c.description || c.name} onClick={() => toggleTokenCondition(raw, c.name, mutateToken)} className={cn('rounded-md border px-1.5 py-0.5 text-xs', on ? 'border-amber-500 bg-amber-500/15 font-semibold text-amber-500' : 'text-muted-foreground hover:bg-accent')}>
                    {c.icon && <span aria-hidden="true">{c.icon} </span>}
                    {c.name}
                  </button>
                )
              })}
              {strays.map((c) => (
                <button key={c} type="button" aria-pressed title={`${c} (não está no perfil "${profile.name}"): clique para tirar`} onClick={() => toggleTokenCondition(raw, c, mutateToken)} className="rounded-md border border-dashed border-amber-500 px-1.5 py-0.5 text-xs font-semibold text-amber-500">
                  {c} <X className="inline size-3" />
                </button>
              ))}
            </div>
            <Input
              aria-label="Nova condição"
              placeholder="Nova condição (entra no perfil)…"
              value={newCond}
              maxLength={CONDITION_NAME_MAX}
              className="h-7"
              onChange={(e) => setNewCond(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') addCondition()
              }}
            />
          </Section>
          <Section
            title="Alcances (células)"
            actions={
              shownRanges.length > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-6 px-1.5 text-[11px]"
                  aria-pressed={!rangesHidden}
                  title="Mostrar ou esconder dos jogadores os alcances deste token"
                  onClick={() => mutate((s) => ({ ...s, templates: s.templates.map((x) => (x.tokenId === tokenId && x.label ? { ...x, hidden: !rangesHidden } : x)) }))}
                >
                  {rangesHidden ? <EyeOff /> : <Eye />} {rangesHidden ? 'Só você vê' : 'Jogadores veem'}
                </Button>
              )
            }
          >
            {ranges.length === 0 ? (
              <p className="text-xs text-muted-foreground">O perfil de Mesa não tem alcances.</p>
            ) : (
              <div role="group" aria-label="Alcances do token" className="flex flex-wrap gap-1">
                {ranges.map((r, i) => {
                  const on = shownRanges.some((x) => x.label === r.name)
                  return (
                    <button
                      key={r.id}
                      type="button"
                      aria-pressed={on}
                      title={`${r.name}: ${units(r.cells ?? 0)}${r.description ? ` — ${r.description}` : ''}`}
                      onClick={() => toggleTokenRange(tokenId, r.name, r.cells ?? 1, i)}
                      className={cn('rounded-md border px-1.5 py-0.5 text-xs', on ? 'font-semibold' : 'text-muted-foreground hover:bg-accent')}
                      style={on ? { borderColor: RANGE_COLORS[i % RANGE_COLORS.length], color: RANGE_COLORS[i % RANGE_COLORS.length], background: `${RANGE_COLORS[i % RANGE_COLORS.length]}22` } : undefined}
                    >
                      {r.name} · {r.cells}
                    </button>
                  )
                })}
              </div>
            )}
          </Section>
        </>
      )}
      <TokenLights scene={scene} tokenId={tokenId} />
    </div>
  )
}

const LIGHT_COLORS = ['#ffd166', '#ff9f1c', '#f8f9fa', '#8ecae6', '#06d6a0', '#c77dff', '#ef476f']

function LightFields({ l, set }: { l: VttLight; set: (p: Partial<VttLight>) => void }): JSX.Element {
  return (
    <div className="grid gap-1.5">
      <label className="flex items-center gap-2 text-xs">
        <Lightbulb className="size-4 shrink-0" style={{ color: l.color }} />
        <span className="text-muted-foreground">Raio (células)</span>
        <NumField aria-label="Raio da luz" className="h-7 w-16" value={l.radius} min={0.5} max={200} onChange={(n) => set({ radius: n })} />
      </label>
      <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label="Cor da luz">
        {LIGHT_COLORS.map((c) => (
          <button key={c} type="button" role="radio" aria-checked={l.color === c} aria-label={`Cor da luz ${c}`} onClick={() => set({ color: c })} className={cn('size-5 rounded-full border-2', l.color === c ? 'border-foreground' : 'border-transparent')} style={{ background: c }} />
        ))}
        <label title="Outra cor" className={cn('relative size-5 cursor-pointer overflow-hidden rounded-full border-2', LIGHT_COLORS.includes(l.color) ? 'border-dashed border-muted-foreground' : 'border-foreground')} style={{ background: LIGHT_COLORS.includes(l.color) ? 'conic-gradient(#ef476f, #ffd166, #06d6a0, #8ecae6, #c77dff, #ef476f)' : l.color }}>
          <input type="color" aria-label="Escolher outra cor de luz" value={l.color} onChange={(e) => set({ color: e.target.value })} className="absolute inset-0 cursor-pointer opacity-0" />
        </label>
      </div>
      <label className="flex items-center gap-2 text-xs">
        <span className="shrink-0 text-muted-foreground">Cor</span>
        <input type="range" aria-label="Intensidade da cor da luz" min={0} max={1} step={0.05} value={l.intensity ?? 0.5} onChange={(e) => set({ intensity: Number(e.target.value) })} className="min-w-0 flex-1 accent-[hsl(var(--primary))]" />
        <span className="w-8 text-right tabular-nums text-muted-foreground">{Math.round((l.intensity ?? 0.5) * 100)}%</span>
      </label>
    </div>
  )
}

/** Lights carried by a token (torch, lantern, darkvision…): they follow it wherever it moves. */
function TokenLights({ scene, tokenId }: { scene: VttScene; tokenId: string }): JSX.Element {
  const mutate = useVtt((s) => s.mutate)
  const mine = scene.lights.filter((l) => l.tokenId === tokenId)
  const free = scene.lights.filter((l) => !l.tokenId)
  const token = scene.tokens.find((t) => t.id === tokenId)
  const setLight = (id: string, p: Partial<VttLight>): void => mutate((s) => ({ ...s, lights: s.lights.map((x) => (x.id === id ? { ...x, ...p } : x)) }), `l:${id}`)
  return (
    <Section
      title="Luz do token"
      actions={
        <Button
          variant="ghost"
          size="sm"
          className="h-6 px-1.5 text-xs"
          onClick={() => token && mutate((s) => ({ ...s, lights: [...s.lights, { id: uid(), x: token.x, y: token.y, radius: 6, color: '#ffd166', tokenId }], lighting: { ...s.lighting, enabled: true } }))}
        >
          <Plus /> Adicionar luz
        </Button>
      }
    >
      {mine.length === 0 && free.length === 0 && <p className="text-[11px] text-muted-foreground">Sem luz (tocha, lanterna, visão no escuro…).</p>}
      {mine.map((l) => (
        <div key={l.id} className="grid gap-1.5 rounded-md border p-2">
          <LightFields l={l} set={(p) => setLight(l.id, p)} />
          <div className="flex gap-1.5">
            <Button variant="outline" size="sm" className="h-7 flex-1 text-xs" onClick={() => setLight(l.id, { tokenId: undefined, x: (token?.x ?? l.x) + scene.grid.size, y: token?.y ?? l.y })}>
              Soltar no mapa
            </Button>
            <Button variant="ghost" size="sm" className="h-7 text-xs text-destructive" aria-label="Remover luz do token" onClick={() => mutate((s) => ({ ...s, lights: s.lights.filter((x) => x.id !== l.id) }))}>
              <Trash2 />
            </Button>
          </div>
        </div>
      ))}
      {free.length > 0 && (
        <select
          aria-label="Fixar uma luz do mapa neste token"
          className="h-8 rounded-md border bg-background px-2 text-xs"
          value=""
          onChange={(e) => e.target.value && setLight(e.target.value, { tokenId })}
        >
          <option value="">Fixar uma luz do mapa…</option>
          {free.map((l, i) => (
            <option key={l.id} value={l.id}>
              Luz {i + 1} · raio {l.radius}
            </option>
          ))}
        </select>
      )}
    </Section>
  )
}

/* =============================== Initiative =============================== */

function rollFor(scene: VttScene, entry: InitiativeEntry): number {
  const tok = entry.tokenId ? scene.tokens.find((t) => t.id === entry.tokenId) : undefined
  const entity = useWorld.getState().entities.find((e) => e.id === (tok?.entityId ?? entry.entityId))
  const doc = sheetOf(entity)
  const ev = doc ? evaluateSheet(doc) : null
  const formula = scene.initiative.formula
  const usable = ev ? checkRoll(formula, ev)?.error === undefined : checkRoll(formula, evaluateSheet({ blocks: [] }))?.error === undefined
  const rec = useRolls.getState().roll({ notation: usable ? formula : '1d20', label: `Iniciativa: ${entry.name}`, sheet: ev, silent: true, ...(doc ? { sheetId: doc.id, sheetName: entry.name } : {}) })
  return rec?.total ?? 0
}

const sortEntries = (entries: InitiativeEntry[]): InitiativeEntry[] => [...entries].sort((a, b) => b.value - a.value || a.name.localeCompare(b.name, 'pt-BR'))

export function InitiativePanel({ scene }: { scene: VttScene }): JSX.Element {
  const mutate = useVtt((s) => s.mutate)
  const selection = useVtt((s) => s.selection)
  const entities = useWorld((s) => s.entities)
  const [custom, setCustom] = useState('')
  const ini = scene.initiative
  const names = useMemo(() => new Map(entities.map((e) => [e.id, e.name])), [entities])
  const nameOf = (e: InitiativeEntry): string => {
    const tok = e.tokenId ? scene.tokens.find((t) => t.id === e.tokenId) : undefined
    if (tok?.entityId && tok.linkMode === 'linked') return names.get(tok.entityId) ?? e.name
    return tok?.name ?? e.name
  }
  const setIni = (p: Partial<VttScene['initiative']>, key?: string): void => mutate((s) => ({ ...s, initiative: { ...s.initiative, ...p } }), key)
  const addTokens = (tokens: VttToken[]): void => {
    const have = new Set(ini.entries.map((e) => e.tokenId))
    const fresh = tokens.filter((t) => !have.has(t.id)).map((t) => ({ id: uid(), name: t.entityId && t.linkMode === 'linked' ? (names.get(t.entityId) ?? t.name) : t.name, tokenId: t.id, ...(t.entityId ? { entityId: t.entityId } : {}), value: 0, hidden: t.hidden }))
    if (fresh.length) setIni({ entries: [...ini.entries, ...fresh] })
  }
  const next = (dir: 1 | -1): void => {
    if (ini.entries.length === 0) return
    let turn = ini.turn + dir
    let round = ini.round
    if (turn >= ini.entries.length) {
      turn = 0
      round += 1
    } else if (turn < 0) {
      turn = ini.entries.length - 1
      round = Math.max(1, round - 1)
    }
    setIni({ turn, round })
  }

  return (
    <div>
      <Section title={`Rodada ${ini.round}`} actions={<Toggle checked={ini.visible} onChange={(on) => setIni({ visible: on })}>Jogadores veem</Toggle>}>
        <div className="flex gap-1.5">
          <Button variant="outline" size="sm" aria-label="Turno anterior" onClick={() => next(-1)} disabled={ini.entries.length === 0}>
            <ChevronLeft />
          </Button>
          <Button size="sm" className="flex-1" onClick={() => next(1)} disabled={ini.entries.length === 0}>
            Próximo turno <ChevronRight />
          </Button>
        </div>
        <ol className="grid gap-1" aria-label="Ordem de iniciativa">
          {ini.entries.map((e, i) => (
            <li key={e.id} className={cn('flex items-center gap-1.5 rounded-md border px-1.5 py-1 text-sm', i === ini.turn && 'border-amber-500 bg-amber-500/10')}>
              <NumField aria-label={`Iniciativa de ${nameOf(e)}`} className="h-7 w-12 px-1 text-center" value={e.value} onChange={(n) => setIni({ entries: ini.entries.map((x) => (x.id === e.id ? { ...x, value: n } : x)) }, `ini:${e.id}`)} />
              <button type="button" className={cn('min-w-0 flex-1 truncate text-left', i === ini.turn && 'font-semibold')} onClick={() => e.tokenId && v().select({ tokens: [e.tokenId] })}>
                {nameOf(e)}
              </button>
              <button type="button" aria-label={e.hidden ? `Mostrar ${nameOf(e)} aos jogadores` : `Esconder ${nameOf(e)} dos jogadores`} className="rounded p-1 text-muted-foreground hover:bg-accent" onClick={() => setIni({ entries: ini.entries.map((x) => (x.id === e.id ? { ...x, hidden: !x.hidden } : x)) })}>
                {e.hidden ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
              </button>
              <button type="button" aria-label={`Rolar iniciativa de ${nameOf(e)}`} className="rounded p-1 text-muted-foreground hover:bg-accent" onClick={() => setIni({ entries: ini.entries.map((x) => (x.id === e.id ? { ...x, value: rollFor(scene, { ...e, name: nameOf(e) }) } : x)) })}>
                <Dices className="size-3.5" />
              </button>
              <button type="button" aria-label={`Tirar ${nameOf(e)} da iniciativa`} className="rounded p-1 text-muted-foreground hover:text-destructive" onClick={() => setIni({ entries: ini.entries.filter((x) => x.id !== e.id), turn: Math.min(ini.turn, Math.max(0, ini.entries.length - 2)) })}>
                <X className="size-3.5" />
              </button>
            </li>
          ))}
        </ol>
        {ini.entries.length === 0 && <p className="text-xs text-muted-foreground">Adicione os tokens da cena e role a iniciativa.</p>}
        <div className="grid grid-cols-2 gap-1.5">
          <Button variant="outline" size="sm" onClick={() => addTokens(scene.tokens)} disabled={scene.tokens.length === 0}>
            <UserPlus /> Todos os tokens
          </Button>
          <Button variant="outline" size="sm" onClick={() => addTokens(scene.tokens.filter((t) => selection.tokens.includes(t.id)))} disabled={selection.tokens.length === 0}>
            <UserPlus /> Selecionados
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={ini.entries.length === 0}
            onClick={() => {
              const rolled = ini.entries.map((e) => ({ ...e, value: rollFor(scene, { ...e, name: nameOf(e) }) }))
              setIni({ entries: sortEntries(rolled), turn: 0, round: 1 })
              toast.success('Iniciativa rolada e ordenada.')
            }}
          >
            <Dices /> Rolar todos
          </Button>
          <Button variant="outline" size="sm" disabled={ini.entries.length < 2} onClick={() => setIni({ entries: sortEntries(ini.entries), turn: 0 })}>
            <ArrowDown /> Ordenar
          </Button>
        </div>
        <div className="flex gap-1.5">
          <Input aria-label="Combatente avulso" placeholder="Combatente avulso…" value={custom} className="h-8" onChange={(e) => setCustom(e.target.value)} onKeyDown={(e) => {
            if (e.key === 'Enter' && custom.trim()) {
              setIni({ entries: [...ini.entries, { id: uid(), name: custom.trim(), value: 0, hidden: false }] })
              setCustom('')
            }
          }} />
        </div>
        <label className="grid gap-1">
          <span className={label}>Fórmula (usa a ficha do token; sem ficha, 1d20)</span>
          <Input aria-label="Fórmula de iniciativa" className="h-8 font-mono text-xs" value={ini.formula} onChange={(e) => setIni({ formula: e.target.value }, 'iniformula')} />
        </label>
        {ini.entries.length > 0 && (
          <Button variant="ghost" size="sm" className="text-destructive" onClick={() => setIni({ entries: [], turn: 0, round: 1 })}>
            <Trash2 /> Encerrar combate
          </Button>
        )}
      </Section>
    </div>
  )
}

/* ================================ Soundboard ================================ */

const KIND_LABEL: Record<SoundTrack['kind'], string> = { music: 'Música', ambience: 'Ambiente', effect: 'Efeito' }

/** "assets/audio/chuva-forte-2.mp3" → "chuva forte 2". */
const trackName = (p: string): string => p.split('/').pop()!.replace(/\.[^.]+$/, '').replace(/-[0-9a-f]{6}$/, '').replace(/[-_]+/g, ' ')

/** Adds files of the world to the soundboard; ones already listed are not added twice. */
function addTracks(paths: string[]): void {
  v().updateSoundboard((b) => {
    const have = new Set(b.tracks.map((t) => t.path))
    const fresh = [...new Set(paths)].filter((p) => !have.has(p))
    const repeated = paths.length - fresh.length
    if (repeated > 0) toast.info(repeated === 1 ? 'Esse áudio já está na trilha sonora.' : `${repeated} áudios já estavam na trilha sonora.`)
    if (fresh.length === 0) return b
    return { ...b, tracks: [...b.tracks, ...fresh.map((p) => ({ id: uid(), name: trackName(p), path: p, kind: 'ambience' as const, loop: true, volume: 0.8 }))] }
  })
}

/** Audio files already in the world's Files that are not on the soundboard (e.g. removed from the list earlier). */
function FromFiles({ worldId, listed }: { worldId: string; listed: Set<string> }): JSX.Element {
  const [open, setOpen] = useState(false)
  const [files, setFiles] = useState<string[] | null>(null)
  useEffect(() => {
    if (!open) return
    let alive = true
    window.api.files
      .list(worldId)
      .then((l) => alive && setFiles(l.files.filter((f) => f.kind === 'audio').map((f) => f.path).sort((a, b) => a.localeCompare(b, 'pt-BR'))))
      .catch(() => alive && setFiles([]))
    return () => {
      alive = false
    }
  }, [open, worldId])
  const missing = (files ?? []).filter((p) => !listed.has(p))
  return (
    <div className="grid gap-1">
      <Button variant="ghost" size="sm" className="h-7 justify-start px-2 text-xs" aria-expanded={open} onClick={() => setOpen(!open)}>
        <ChevronRight className={cn('transition-transform', open && 'rotate-90')} /> Áudios que já estão em Arquivos
      </Button>
      {open && (
        <div data-audio-files className="grid gap-1 rounded-md border p-1.5">
          {files === null ? (
            <p className="flex items-center gap-1 text-xs text-muted-foreground"><Loader2 className="size-3 animate-spin" /> Procurando…</p>
          ) : missing.length === 0 ? (
            <p className="text-xs text-muted-foreground">Todos os áudios de Arquivos já estão na trilha.</p>
          ) : (
            <>
              <ul className="grid max-h-48 gap-0.5 overflow-y-auto">
                {missing.map((p) => (
                  <li key={p} className="flex items-center gap-1 text-xs">
                    <span className="min-w-0 flex-1 truncate" title={p}>{trackName(p)}</span>
                    <button type="button" aria-label={`Adicionar ${trackName(p)} à trilha`} className="rounded p-1 text-muted-foreground hover:text-foreground" onClick={() => addTracks([p])}>
                      <Plus className="size-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
              {missing.length > 1 && (
                <Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => addTracks(missing)}>
                  <Plus /> Adicionar todos ({missing.length})
                </Button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}

export function SoundPanel({ worldId }: { worldId: string }): JSX.Element {
  const board = useVtt((s) => s.soundboard)
  const loaded = useVtt((s) => s.soundLoaded)
  const states = useSound((s) => s.tracks)
  const master = useSound((s) => s.master)
  // (re)load whenever the list is not loaded for the table's world, also when the world is set after this mounts
  const storeWorld = useVtt((s) => s.worldId)
  useEffect(() => {
    if (!loaded && storeWorld) void v().loadSoundboard()
  }, [loaded, storeWorld])
  const listed = useMemo(() => new Set(board.tracks.map((t) => t.path)), [board.tracks])
  const update = (id: string, p: Partial<SoundTrack>): void => v().updateSoundboard((b) => ({ ...b, tracks: b.tracks.map((t) => (t.id === id ? { ...t, ...p } : t)) }))

  return (
    <div>
      <Section
        title="Trilha sonora"
        actions={
          <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={stopAll}>
            <Square /> Parar tudo
          </Button>
        }
      >
        <label className="flex items-center gap-2 text-xs">
          <Volume2 className="size-4 text-muted-foreground" />
          <input type="range" aria-label="Volume geral" min={0} max={1} step={0.05} value={master} onChange={(e) => useSound.getState().setMaster(Number(e.target.value))} className="min-w-0 flex-1 accent-[hsl(var(--primary))]" />
        </label>
        <Button
          variant="outline"
          size="sm"
          onClick={async () => {
            try {
              const paths = await window.api.vtt.pickAudio(worldId)
              if (paths.length > 0) addTracks(paths)
            } catch (e) {
              toast.error(e instanceof Error ? e.message : 'Não foi possível importar o áudio.')
            }
          }}
        >
          <Music /> Adicionar áudios
        </Button>
        {loaded && <FromFiles worldId={worldId} listed={listed} />}
        {loaded && board.tracks.length === 0 && <p className="text-xs text-muted-foreground">Os arquivos são copiados para Arquivos (assets/audio) e tocam neste computador.</p>}
        <ul className="grid gap-2">
          {board.tracks.map((t) => {
            const st = states[t.id]
            const status = st?.status
            const busy = status === 'loading'
            const on = status === 'playing' || busy
            return (
              <li key={t.id} data-track={t.id} data-status={status ?? 'stopped'} className={cn('grid gap-1 rounded-md border p-2', st && 'border-primary bg-primary/5')}>
                <div className="flex items-center gap-1.5">
                  <Button
                    size="icon"
                    variant={on ? 'default' : 'outline'}
                    className="size-7 shrink-0"
                    aria-label={on ? `Pausar ${t.name}` : status === 'paused' ? `Continuar ${t.name}` : `Tocar ${t.name}`}
                    title={busy ? 'Carregando…' : on ? 'Pausar' : status === 'paused' ? 'Continuar' : 'Tocar'}
                    onClick={() => (on ? pauseTrack(t.id) : playTrack(worldId, t))}
                  >
                    {busy ? <Loader2 className="animate-spin" /> : on ? <Pause /> : <Play />}
                  </Button>
                  <Button size="icon" variant="ghost" className="size-7 shrink-0" aria-label={`Parar ${t.name}`} title="Parar (volta ao início)" disabled={!st} onClick={() => stopTrack(t.id)}>
                    <Square className="size-3.5" />
                  </Button>
                  <input aria-label="Nome da faixa" value={t.name} maxLength={80} onChange={(e) => update(t.id, { name: e.target.value })} className="h-7 min-w-0 flex-1 rounded border border-transparent bg-transparent px-1 text-sm hover:border-input focus:border-input" />
                  <button type="button" aria-label={`Remover ${t.name}`} className="rounded p-1 text-muted-foreground hover:text-destructive" onClick={() => { stopTrack(t.id); v().updateSoundboard((b) => ({ ...b, tracks: b.tracks.filter((x) => x.id !== t.id) })) }}>
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
                <div className="flex items-center gap-1.5 text-[11px] tabular-nums text-muted-foreground">
                  <span className="w-9 text-right" data-track-time>{formatTime(st?.time ?? 0)}</span>
                  <input
                    type="range"
                    aria-label={`Posição de ${t.name}`}
                    min={0}
                    max={st?.duration || 1}
                    step={0.1}
                    value={st ? Math.min(st.time, st.duration || st.time) : 0}
                    disabled={!st || !st.duration}
                    onChange={(e) => seekTrack(t.id, Number(e.target.value))}
                    className="min-w-0 flex-1 accent-[hsl(var(--primary))] disabled:opacity-40"
                  />
                  <span className="w-9" data-track-duration>{st?.duration ? formatTime(st.duration) : '--:--'}</span>
                </div>
                <div className="flex items-center gap-1.5 text-xs">
                  <select aria-label={`Tipo de ${t.name}`} value={t.kind} onChange={(e) => update(t.id, { kind: e.target.value as SoundTrack['kind'], loop: e.target.value !== 'effect' })} className="h-6 rounded border bg-background px-1">
                    {(['music', 'ambience', 'effect'] as const).map((k) => (
                      <option key={k} value={k}>
                        {KIND_LABEL[k]}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    aria-pressed={t.loop}
                    aria-label="Repetir"
                    title="Repetir"
                    onClick={() => {
                      update(t.id, { loop: !t.loop })
                      setTrackLoop(t.id, !t.loop)
                    }}
                    className={cn('rounded border p-0.5', t.loop ? 'border-primary text-primary' : 'text-muted-foreground')}
                  >
                    <Repeat className="size-3.5" />
                  </button>
                  <Volume2 className="size-3.5 text-muted-foreground" aria-hidden="true" />
                  <input type="range" aria-label={`Volume de ${t.name}`} min={0} max={1} step={0.05} value={t.volume} onChange={(e) => { update(t.id, { volume: Number(e.target.value) }); setTrackVolume(t.id, Number(e.target.value)) }} className="min-w-0 flex-1 accent-[hsl(var(--primary))]" />
                </div>
              </li>
            )
          })}
        </ul>
        <p className="text-[11px] text-muted-foreground">Música toca uma por vez; ambientes e efeitos se somam. ▶ pausa e continua do mesmo ponto; ■ para e volta ao início; arraste a barra para pular.</p>
      </Section>
    </div>
  )
}

export function LightPanel({ scene, lightId }: { scene: VttScene; lightId: string }): JSX.Element | null {
  const mutate = useVtt((s) => s.mutate)
  const entities = useWorld((s) => s.entities)
  const l = scene.lights.find((x) => x.id === lightId)
  if (!l) return null
  const set = (p: Partial<VttLight>): void => mutate((s) => ({ ...s, lights: s.lights.map((x) => (x.id === lightId ? { ...x, ...p } : x)) }), `l:${lightId}`)
  const emap = new Map(entities.map((e) => [e.id, e]))
  const tokens = scene.tokens.map((t) => resolveToken(t, emap))
  const owner = l.tokenId ? tokens.find((t) => t.id === l.tokenId) : undefined
  return (
    <Section title="Luz">
      <LightFields l={l} set={set} />
      <label className="grid gap-1">
        <span className={label}>Fixar a um token</span>
        <select
          aria-label="Fixar a luz a um token"
          className="h-8 rounded-md border bg-background px-2 text-sm"
          value={l.tokenId ?? ''}
          onChange={(e) => {
            const t = tokens.find((x) => x.id === e.target.value)
            if (t) set({ tokenId: t.id, x: t.x, y: t.y })
            else set({ tokenId: undefined, x: (owner?.x ?? l.x) + scene.grid.size, y: owner?.y ?? l.y })
          }}
        >
          <option value="">Solta no mapa</option>
          {tokens.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
              {t.hidden ? ' (oculto)' : ''}
            </option>
          ))}
        </select>
        <span className="text-[11px] text-muted-foreground">{owner ? `Acompanha ${owner.name}. Também dá para clicar num token com a ferramenta Luz.` : 'Dica: com a ferramenta Luz (L), clique num token para criar uma luz já fixada nele.'}</span>
      </label>
      <Button variant="ghost" size="sm" className="text-destructive" onClick={() => { mutate((s) => ({ ...s, lights: s.lights.filter((x) => x.id !== lightId) })); v().select(NO_SELECTION) }}>
        <Trash2 /> Excluir luz
      </Button>
    </Section>
  )
}

export function WallPanel({ scene, wallId }: { scene: VttScene; wallId: string }): JSX.Element | null {
  const mutate = useVtt((s) => s.mutate)
  const w = scene.walls.find((x) => x.id === wallId)
  if (!w) return null
  const chain = connectedWalls(scene.walls, wallId)
  return (
    <Section title={w.door ? 'Porta' : 'Parede'}>
      <Toggle checked={w.door} onChange={(on) => mutate((s) => ({ ...s, walls: s.walls.map((x) => (x.id === wallId ? { ...x, door: on, open: on && x.open } : x)) }))}>
        É uma porta
      </Toggle>
      {w.door && (
        <Toggle checked={w.open} onChange={(on) => mutate((s) => ({ ...s, walls: s.walls.map((x) => (x.id === wallId ? { ...x, open: on } : x)) }))}>
          Aberta (a luz passa)
        </Toggle>
      )}
      <p className="text-[11px] text-muted-foreground">{w.door ? 'Dois cliques na porta abrem ou fecham. ' : ''}Três cliques numa parede selecionam todos os trechos ligados a ela.</p>
      {chain.length > 1 && (
        <Button variant="outline" size="sm" onClick={() => v().select({ walls: chain })}>
          Selecionar parede inteira ({chain.length} trechos)
        </Button>
      )}
      <Button variant="ghost" size="sm" className="text-destructive" onClick={() => { mutate((s) => ({ ...s, walls: s.walls.filter((x) => x.id !== wallId) })); v().select(NO_SELECTION) }}>
        <Trash2 /> {w.door ? 'Excluir porta' : 'Excluir parede'}
      </Button>
    </Section>
  )
}

/** One or more fog areas picked with the fog tool: flip them between revealed/hidden, or delete them. */
export function FogPanel({ scene, ids }: { scene: VttScene; ids: string[] }): JSX.Element | null {
  const mutate = useVtt((s) => s.mutate)
  const ops = scene.fog.ops.filter((o) => ids.includes(o.id))
  if (ops.length === 0) return null
  const allRevealed = ops.every((o) => o.op === 'reveal')
  const allHidden = ops.every((o) => o.op === 'hide')
  const setOp = (op: 'reveal' | 'hide'): void => mutate((s) => ({ ...s, fog: { ...s.fog, ops: s.fog.ops.map((o) => (ids.includes(o.id) ? { ...o, op } : o)) } }))
  const what = ops.length === 1 ? (ops[0].shape === 'rect' ? 'Retângulo' : 'Pincelada') : `${ops.length} áreas`
  return (
    <Section title="Área de névoa">
      <p className="text-sm font-medium" data-fog-summary>
        {what} · {allRevealed ? 'revelada' : allHidden ? 'escondida' : 'misto'}
      </p>
      <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Estado da área de névoa">
        <Button size="sm" role="radio" aria-checked={allRevealed} variant={allRevealed ? 'default' : 'outline'} onClick={() => setOp('reveal')}>
          <Eye /> Revelar
        </Button>
        <Button size="sm" role="radio" aria-checked={allHidden} variant={allHidden ? 'default' : 'outline'} onClick={() => setOp('hide')}>
          <EyeOff /> Esconder
        </Button>
      </div>
      <p className="text-[11px] text-muted-foreground">As áreas se sobrepõem na ordem em que foram pintadas: uma pintada depois cobre as anteriores. Shift + clique (com a ferramenta Névoa) seleciona mais de uma.</p>
      <Button variant="ghost" size="sm" className="text-destructive" onClick={deleteSelection}>
        <Trash2 /> {ops.length === 1 ? 'Excluir área' : 'Excluir áreas'}
      </Button>
    </Section>
  )
}

/** Several things selected at once (box selection, Shift+click, triple click on a wall). */
export function SelectionPanel({ scene, selection }: { scene: VttScene; selection: VttSelection }): JSX.Element {
  const mutate = useVtt((s) => s.mutate)
  const doors = scene.walls.filter((w) => w.door && selection.walls.includes(w.id)).length
  const walls = selection.walls.length - doors
  const parts = [
    selection.tokens.length && `${selection.tokens.length} token${selection.tokens.length === 1 ? '' : 's'}`,
    walls && `${walls} parede${walls === 1 ? '' : 's'}`,
    doors && `${doors} porta${doors === 1 ? '' : 's'}`,
    selection.lights.length && `${selection.lights.length} luz${selection.lights.length === 1 ? '' : 'es'}`,
    selection.fog.length && `${selection.fog.length} área${selection.fog.length === 1 ? '' : 's'} de névoa`,
    selection.templates.length && `${selection.templates.length} área${selection.templates.length === 1 ? '' : 's'} de efeito`,
    selection.drawings.length && `${selection.drawings.length} risco${selection.drawings.length === 1 ? '' : 's'}`
  ].filter(Boolean)
  const ids = new Set(selection.tokens)
  const allHidden = selection.tokens.length > 0 && scene.tokens.filter((t) => ids.has(t.id)).every((t) => t.hidden)
  return (
    <Section title="Seleção">
      <p className="text-sm font-medium" data-selection-summary>
        {parts.join(' · ')}
      </p>
      <p className="text-[11px] text-muted-foreground">Arraste qualquer item selecionado para mover tudo junto; setas movem uma célula; Shift+clique adiciona ou tira itens.</p>
      {selection.tokens.length > 0 && (
        <Button variant="outline" size="sm" onClick={() => mutate((s) => ({ ...s, tokens: s.tokens.map((t) => (ids.has(t.id) ? { ...t, hidden: !allHidden } : t)) }))}>
          {allHidden ? <Eye /> : <EyeOff />} {allHidden ? 'Mostrar tokens aos jogadores' : 'Ocultar tokens dos jogadores'}
        </Button>
      )}
      <Button variant="ghost" size="sm" className="text-destructive" onClick={deleteSelection}>
        <Trash2 /> Excluir selecionados
      </Button>
    </Section>
  )
}

/* ============================ object tokens ============================ */

/** A small marker for something lying on the map (a dropped weapon, a chest, a key), placed at the GM's view center. */
export function addObjectToken(): void {
  const s = useVtt.getState()
  if (!s.scene) return
  const view = getGmView()
  const cell = s.scene.grid.size
  const x = view ? view.x + view.w / 2 : s.scene.mapWidth / 2
  const y = view ? view.y + view.h / 2 : s.scene.mapHeight / 2
  const id = uid()
  const token: VttToken = { id, name: 'Arma caída', linkMode: 'instance', x: Math.round(x / cell) * cell + cell / 4, y: Math.round(y / cell) * cell + cell / 4, size: 0.5, color: '#f4a261', hidden: false, light: 0, bars: [], conditions: [], showBars: false, object: 'sword' }
  s.mutate((sc) => ({ ...sc, tokens: [...sc.tokens, token] }))
  s.select({ tokens: [id] })
}

function ObjectSection({ worldId, token, set }: { worldId: string; token: VttToken; set: (p: Partial<VttToken>, key?: string) => void }): JSX.Element {
  return (
    <Section title="Objeto">
      <div role="radiogroup" aria-label="Ícone do objeto" className="grid grid-cols-7 gap-1">
        {OBJECT_ICON_LIST.map(({ id, label: l, Icon }) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={token.object === id && !token.imagePath}
            aria-label={l}
            title={l}
            onClick={() => set({ object: id, imagePath: undefined, framing: undefined })}
            className={cn('flex aspect-square items-center justify-center rounded-md border', token.object === id && !token.imagePath ? 'border-primary bg-primary/15 text-primary' : 'text-muted-foreground hover:bg-accent')}
          >
            <Icon className="size-4" />
          </button>
        ))}
      </div>
      <div className="flex gap-1.5">
        <Button
          variant="outline"
          size="sm"
          className="flex-1"
          onClick={async () => {
            const p = await pickImage(worldId, 'images', 'Imagem do objeto')
            if (p) set({ imagePath: p, framing: null })
          }}
        >
          <ImagePlus /> {token.imagePath ? 'Trocar imagem' : 'Usar imagem'}
        </Button>
        {token.imagePath && (
          <Button variant="ghost" size="sm" onClick={() => set({ imagePath: undefined, framing: undefined })}>
            Usar ícone
          </Button>
        )}
      </div>
      <p className="text-[11px] text-muted-foreground">Objetos não têm barras nem ficha: servem para marcar o que está no chão (uma arma caída, um baú, uma chave). Dê um nome que os jogadores entendam.</p>
    </Section>
  )
}

/* ============================ areas of effect ============================ */

const MARK_COLORS = ['#ef476f', '#f4a261', '#ffd166', '#06d6a0', '#8ecae6', '#118ab2', '#c77dff', '#f8f9fa']

function ColorRow({ value, onPick, labelText }: { value: string; onPick: (c: string) => void; labelText: string }): JSX.Element {
  return (
    <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label={labelText}>
      {MARK_COLORS.map((c) => (
        <button key={c} type="button" role="radio" aria-checked={value === c} aria-label={`${labelText} ${c}`} onClick={() => onPick(c)} className={cn('size-5 rounded-full border-2', value === c ? 'border-foreground' : 'border-transparent')} style={{ background: c }} />
      ))}
      <label title="Outra cor" className={cn('relative size-5 cursor-pointer overflow-hidden rounded-full border-2', MARK_COLORS.includes(value) ? 'border-dashed border-muted-foreground' : 'border-foreground')} style={{ background: MARK_COLORS.includes(value) ? 'conic-gradient(#ef476f, #ffd166, #06d6a0, #8ecae6, #c77dff, #ef476f)' : value }}>
        <input type="color" aria-label={`${labelText}: outra`} value={value} onChange={(e) => onPick(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" />
      </label>
    </div>
  )
}

export const TEMPLATE_KINDS: Array<{ id: VttTemplateKind; hint: string }> = [
  { id: 'cone', hint: 'Sai de um ponto e abre em leque (sopros, jatos).' },
  { id: 'burst', hint: 'Círculo a partir de um ponto (bola de fogo, explosão).' },
  { id: 'emanation', hint: 'Aura em volta de um token, contada da borda dele; acompanha o token.' },
  { id: 'line', hint: 'Faixa reta a partir de um ponto (relâmpago, rajada).' }
]

export function TemplatePanel({ scene, templateId }: { scene: VttScene; templateId: string }): JSX.Element | null {
  const mutate = useVtt((s) => s.mutate)
  const entities = useWorld((s) => s.entities)
  const t = scene.templates.find((x) => x.id === templateId)
  if (!t) return null
  const set = (p: Partial<VttTemplate>, key?: string): void => mutate((s) => ({ ...s, templates: s.templates.map((x) => (x.id === templateId ? { ...x, ...p } : x)) }), key ?? `tpl:${templateId}`)
  const emap = new Map(entities.map((e) => [e.id, e]))
  const units = (cells: number): string => formatUnits(cells * scene.grid.unitsPerCell, scene.grid.unit)
  const circle = t.kind === 'burst' || t.kind === 'emanation'
  return (
    <Section title="Área de efeito">
      <div role="radiogroup" aria-label="Forma da área" className="grid grid-cols-2 gap-1.5">
        {TEMPLATE_KINDS.map((k) => (
          <Button key={k.id} size="sm" role="radio" aria-checked={t.kind === k.id} variant={t.kind === k.id ? 'default' : 'outline'} title={k.hint} onClick={() => set({ kind: k.id, ...(k.id !== 'emanation' ? { tokenId: undefined } : {}) })}>
            {TEMPLATE_LABEL[k.id]}
          </Button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="grid gap-1">
          <span className={label}>{circle ? 'Raio' : 'Comprimento'} (células)</span>
          <NumField aria-label="Tamanho da área" value={t.size} min={0.25} max={500} step={1} onChange={(n) => set({ size: n })} />
          <span className="text-[11px] text-muted-foreground">{units(t.size)}</span>
        </label>
        {t.kind === 'line' && (
          <label className="grid gap-1">
            <span className={label}>Largura (células)</span>
            <NumField aria-label="Largura da linha" value={t.width} min={0.25} max={50} step={1} onChange={(n) => set({ width: n })} />
            <span className="text-[11px] text-muted-foreground">{units(t.width)}</span>
          </label>
        )}
        {t.kind === 'cone' && (
          <label className="grid gap-1">
            <span className={label}>Abertura (graus)</span>
            <NumField aria-label="Abertura do cone" value={t.spread} min={5} max={360} step={1} onChange={(n) => set({ spread: n })} />
            <span className="text-[11px] text-muted-foreground">53° = largura igual ao comprimento; 90° = quarto de círculo</span>
          </label>
        )}
        {(t.kind === 'cone' || t.kind === 'line') && (
          <label className="grid gap-1">
            <span className={label}>Direção (graus)</span>
            <NumField aria-label="Direção da área" value={t.angle} min={-360} max={360} step={15} onChange={(n) => set({ angle: n })} />
          </label>
        )}
      </div>
      {t.kind === 'emanation' && (
        <label className="grid gap-1">
          <span className={label}>Em volta de</span>
          <select
            aria-label="Token da emanação"
            className="h-8 rounded-md border bg-background px-2 text-sm"
            value={t.tokenId ?? ''}
            onChange={(e) => {
              const tok = scene.tokens.find((x) => x.id === e.target.value)
              const old = t.tokenId ? scene.tokens.find((x) => x.id === t.tokenId) : undefined
              set(tok ? { tokenId: tok.id, x: tok.x, y: tok.y } : { tokenId: undefined, x: old?.x ?? t.x, y: old?.y ?? t.y })
            }}
          >
            <option value="">Ponto fixo no mapa</option>
            {scene.tokens.map((x) => (
              <option key={x.id} value={x.id}>
                {resolveToken(x, emap).name}
              </option>
            ))}
          </select>
        </label>
      )}
      <ColorRow value={t.color} labelText="Cor da área" onPick={(c) => set({ color: c })} />
      <Toggle checked={t.hidden} onChange={(on) => set({ hidden: on })}>
        Oculta dos jogadores (H)
      </Toggle>
      <p className="text-[11px] text-muted-foreground">Arraste a área para mover; arraste o ponto branco para mirar e mudar o tamanho (Shift: ângulos de 15°, Alt: tamanho livre).</p>
      <Button variant="ghost" size="sm" className="text-destructive" onClick={deleteSelection}>
        <Trash2 /> Excluir área
      </Button>
    </Section>
  )
}

export function DrawingPanel({ scene, drawingId }: { scene: VttScene; drawingId: string }): JSX.Element | null {
  const mutate = useVtt((s) => s.mutate)
  const d = scene.drawings.find((x) => x.id === drawingId)
  if (!d) return null
  const set = (p: Partial<VttDrawing>, key?: string): void => mutate((s) => ({ ...s, drawings: s.drawings.map((x) => (x.id === drawingId ? { ...x, ...p } : x)) }), key ?? `drw:${drawingId}`)
  return (
    <Section title="Risco">
      <ColorRow value={d.color} labelText="Cor do risco" onPick={(c) => set({ color: c })} />
      <label className="flex items-center gap-2 text-xs">
        <span className="text-muted-foreground">Espessura</span>
        <input type="range" aria-label="Espessura do risco" min={1} max={80} step={1} value={d.width} onChange={(e) => set({ width: Number(e.target.value) })} className="min-w-0 flex-1 accent-[hsl(var(--primary))]" />
        <span className="w-8 text-right tabular-nums">{Math.round(d.width)}</span>
      </label>
      <Toggle checked={d.hidden} onChange={(on) => set({ hidden: on })}>
        Oculto dos jogadores (H)
      </Toggle>
      <Button variant="ghost" size="sm" className="text-destructive" onClick={deleteSelection}>
        <Trash2 /> Excluir risco
      </Button>
    </Section>
  )
}

/** Options of the drawing tools, shown over the map while one of them is active. */
export function ToolOptions(): JSX.Element | null {
  const tool = useVtt((s) => s.tool)
  const aoe = useVtt((s) => s.aoeBrush)
  const trail = useVtt((s) => s.trailBrush)
  const draw = useVtt((s) => s.drawBrush)
  if (tool !== 'aoe' && tool !== 'trail' && tool !== 'draw') return null
  const v = useVtt.getState
  return (
    <div role="toolbar" aria-label="Opções da ferramenta" className="absolute left-3 top-3 z-10 grid max-w-[min(560px,calc(100%-24px))] gap-2 rounded-lg border bg-card/95 p-2 text-xs shadow-lg backdrop-blur">
      {tool === 'aoe' && (
        <>
          <div role="radiogroup" aria-label="Forma da nova área" className="flex flex-wrap gap-1">
            {TEMPLATE_KINDS.map((k) => (
              <Button key={k.id} size="sm" className="h-7" role="radio" aria-checked={aoe.kind === k.id} variant={aoe.kind === k.id ? 'default' : 'outline'} title={k.hint} onClick={() => v().setAoeBrush({ kind: k.id })}>
                {TEMPLATE_LABEL[k.id]}
              </Button>
            ))}
          </div>
          <ColorRow value={aoe.color} labelText="Cor da nova área" onPick={(c) => v().setAoeBrush({ color: c })} />
          <p className="text-muted-foreground">Clique para criar com 1 célula (a partir do centro do quadrado ou hexágono), ou arraste para mirar e dimensionar. {aoe.kind === 'emanation' ? 'Comece em cima de um token para a aura acompanhá-lo.' : ''}</p>
        </>
      )}
      {(tool === 'trail' || tool === 'draw') && (
        <>
          <ColorRow value={tool === 'trail' ? trail.color : draw.color} labelText={tool === 'trail' ? 'Cor do traçado' : 'Cor do risco'} onPick={(c) => (tool === 'trail' ? v().setTrailBrush({ color: c }) : v().setDrawBrush({ color: c }))} />
          <label className="flex items-center gap-2">
            <span className="text-muted-foreground">Espessura</span>
            <input
              type="range"
              aria-label={tool === 'trail' ? 'Espessura do traçado' : 'Espessura do risco'}
              min={2}
              max={tool === 'trail' ? 24 : 40}
              step={1}
              value={tool === 'trail' ? trail.width : draw.width}
              onChange={(e) => (tool === 'trail' ? v().setTrailBrush({ width: Number(e.target.value) }) : v().setDrawBrush({ width: Number(e.target.value) }))}
              className="min-w-0 flex-1 accent-[hsl(var(--primary))]"
            />
            <span className="w-6 text-right tabular-nums">{tool === 'trail' ? trail.width : draw.width}</span>
          </label>
          <p className="text-muted-foreground">
            {tool === 'trail' ? 'Segure o clique e mova: um rastro de luz segue o mouse e some sozinho. Os jogadores veem.' : 'Segure o clique e desenhe. O risco fica no mapa; para apagar, selecione-o com V e aperte Delete.'}
          </p>
        </>
      )}
    </div>
  )
}

/* ============================ Theater of the Mind ============================ */

function TheaterSections({ scene, worldId }: { scene: VttScene; worldId: string }): JSX.Element {
  const mutate = useVtt((s) => s.mutate)
  const live = useVtt((s) => s.live)
  const [renaming, setRenaming] = useState<string | null>(null)
  const th = activeLayout(scene)
  const setLayout = (fn: (l: TheaterLayout) => TheaterLayout, key?: string): void => mutate((s) => withLayout(s, fn), key)
  const addLayout = (l: TheaterLayout): void => {
    if (scene.theater.layouts.length >= MAX_LAYOUTS) return void toast.error(`No máximo ${MAX_LAYOUTS} quadros por cena.`)
    mutate((s) => ({ ...s, theater: { layouts: [...s.theater.layouts, l], activeLayoutId: l.id } }))
  }
  const liveHere = live?.sceneId === scene.id && live.mode === 'theater'
  return (
    <>
      <Section
        title="Quadros"
        actions={
          <Button variant="ghost" size="sm" className="h-6 px-1.5 text-[11px]" onClick={() => addLayout(newLayout(`Quadro ${scene.theater.layouts.length + 1}`))}>
            <Plus /> Novo
          </Button>
        }
      >
        <p className="text-[11px] text-muted-foreground">Cada quadro tem seu cenário, retratos e legenda (taverna, porão, telhado…). Os jogadores só mudam de quadro quando você mostra.</p>
        <ul role="radiogroup" aria-label="Quadros do teatro" className="grid gap-1">
          {scene.theater.layouts.map((l, i) => (
            <li key={l.id} className="flex items-center gap-1">
              {renaming === l.id ? (
                <Input
                  autoFocus
                  aria-label="Nome do quadro"
                  defaultValue={l.name}
                  maxLength={60}
                  className="h-7"
                  onBlur={(e) => {
                    const name = e.target.value.trim()
                    if (name) mutate((s) => withLayout(s, (x) => ({ ...x, name }), l.id))
                    setRenaming(null)
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
                    if (e.key === 'Escape') {
                      e.stopPropagation()
                      setRenaming(null)
                    }
                  }}
                />
              ) : (
                <button
                  type="button"
                  role="radio"
                  aria-checked={l.id === th.id}
                  onClick={() => mutate((s) => ({ ...s, theater: { ...s.theater, activeLayoutId: l.id } }))}
                  onDoubleClick={() => setRenaming(l.id)}
                  title="Clique para editar este quadro; dois cliques renomeiam"
                  className={cn('flex min-w-0 flex-1 items-center gap-1.5 rounded-md border px-2 py-1 text-left text-xs', l.id === th.id ? 'border-primary bg-primary/10 font-semibold' : 'hover:bg-accent')}
                >
                  <span className="min-w-0 flex-1 truncate">{l.name}</span>
                  {liveHere && live?.layoutId === l.id && <MonitorPlay className="size-3.5 shrink-0 text-primary" aria-label="Com os jogadores" />}
                </button>
              )}
              <button type="button" aria-label={`Subir ${l.name}`} disabled={i === 0} className="rounded p-1 hover:bg-accent disabled:opacity-30" onClick={() => mutate((s) => { const ls = [...s.theater.layouts]; [ls[i - 1], ls[i]] = [ls[i], ls[i - 1]]; return { ...s, theater: { ...s.theater, layouts: ls } } })}>
                <ArrowUp className="size-3.5" />
              </button>
              <button type="button" aria-label={`Renomear ${l.name}`} className="rounded p-1 hover:bg-accent" onClick={() => setRenaming(l.id)}>
                <Pencil className="size-3.5" />
              </button>
              <button
                type="button"
                aria-label={`Duplicar ${l.name}`}
                className="rounded p-1 hover:bg-accent"
                onClick={() => addLayout({ ...structuredClone(l), id: uid(), name: `${l.name} (cópia)`.slice(0, 60), portraits: l.portraits.map((p) => ({ ...p, id: uid() })), spotlightId: undefined })}
              >
                <Copy className="size-3.5" />
              </button>
              <button
                type="button"
                aria-label={`Excluir ${l.name}`}
                disabled={scene.theater.layouts.length < 2}
                className="rounded p-1 hover:bg-accent hover:text-destructive disabled:opacity-30"
                onClick={() =>
                  useApp.getState().askConfirm({
                    title: `Excluir o quadro "${l.name}"?`,
                    description: 'Cenário, retratos e legenda deste quadro saem da cena. Dá para desfazer com Ctrl+Z.',
                    confirmLabel: 'Excluir quadro',
                    destructive: true,
                    onConfirm: () =>
                      mutate((s) => {
                        const layouts = s.theater.layouts.filter((x) => x.id !== l.id)
                        return { ...s, theater: { layouts, activeLayoutId: s.theater.activeLayoutId === l.id ? layouts[0].id : s.theater.activeLayoutId } }
                      })
                  })
                }
              >
                <Trash2 className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      </Section>
      <Section title={`Palco: ${th.name}`}>
        <Button
          variant="outline"
          size="sm"
          onClick={async () => {
            try {
              const p = await pickImage(worldId, 'images')
              if (p) setLayout((l) => ({ ...l, backgroundPath: p, framing: null }))
            } catch (e) {
              toast.error(e instanceof Error ? e.message : 'Não foi possível usar a imagem.')
            }
          }}
        >
          <ImagePlus /> {th.backgroundPath ? 'Trocar cenário' : 'Escolher cenário'}
        </Button>
        {th.backgroundPath && (
          <>
            <div role="radiogroup" aria-label="Encaixe do cenário" className="flex rounded-md border p-0.5 text-xs">
              {(
                [
                  ['cover', 'Preencher a tela'],
                  ['contain', 'Imagem inteira']
                ] as const
              ).map(([f, l]) => (
                <button key={f} type="button" role="radio" aria-checked={th.fit === f} onClick={() => setLayout((x) => ({ ...x, fit: f }))} className={cn('flex-1 rounded px-1 py-1', th.fit === f ? 'bg-primary text-primary-foreground' : 'hover:bg-accent')}>
                  {l}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-muted-foreground">Arraste o cenário no palco para mover e use a roda do mouse para aproximar. Os jogadores veem o mesmo enquadramento.</p>
            {th.framing && (
              <Button variant="ghost" size="sm" onClick={() => setLayout((l) => ({ ...l, framing: null }))}>
                <RotateCcw /> Reenquadrar ({Math.round(th.framing.zoom * 100)}%)
              </Button>
            )}
          </>
        )}
        <label className="grid gap-1">
          <span className={label}>Legenda / narração (aparece para os jogadores)</span>
          <textarea aria-label="Legenda do palco" value={th.caption} rows={3} maxLength={2000} onChange={(e) => setLayout((l) => ({ ...l, caption: e.target.value }), `caption:${th.id}`)} className="rounded-md border border-input bg-background px-2 py-1 text-sm" />
        </label>
        <span className={label}>Retratos (arraste entidades da lista à esquerda para o palco; clique no retrato para destacar)</span>
        <ul className="grid gap-1">
          {th.portraits.map((p, i) => (
            <li key={p.id} className="flex items-center gap-1 text-sm">
              <span className={cn('min-w-0 flex-1 truncate', th.spotlightId === p.id && 'font-semibold text-amber-500', p.hidden && 'text-muted-foreground line-through decoration-dotted')}>{p.name}</span>
              <button
                type="button"
                aria-pressed={!!p.hidden}
                aria-label={p.hidden ? `Mostrar ${p.name} aos jogadores` : `Ocultar ${p.name} dos jogadores`}
                title={p.hidden ? 'Oculto: só você vê' : 'Visível para os jogadores'}
                className={cn('rounded p-1 hover:bg-accent', p.hidden && 'text-amber-500')}
                onClick={() => setLayout((l) => ({ ...l, portraits: l.portraits.map((x) => (x.id === p.id ? { ...x, hidden: !x.hidden } : x)) }))}
              >
                {p.hidden ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
              </button>
              <button type="button" aria-label={`Mover ${p.name} para a esquerda`} disabled={i === 0} className="rounded p-1 hover:bg-accent disabled:opacity-30" onClick={() => setLayout((l) => { const ps = [...l.portraits]; [ps[i - 1], ps[i]] = [ps[i], ps[i - 1]]; return { ...l, portraits: ps } })}>
                <ArrowUp className="size-3.5 -rotate-90" />
              </button>
              <button type="button" aria-label={`Remover ${p.name} do palco`} className="rounded p-1 hover:bg-accent hover:text-destructive" onClick={() => setLayout((l) => ({ ...l, portraits: l.portraits.filter((x) => x.id !== p.id), spotlightId: l.spotlightId === p.id ? undefined : l.spotlightId }))}>
                <X className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      </Section>
    </>
  )
}

/* ============================== players view ============================== */

function PlayersViewSection({ scene }: { scene: VttScene }): JSX.Element {
  const follow = useVtt((s) => s.followCamera)
  const live = useVtt((s) => s.live)
  const liveScene = useVtt((s) => s.liveScene)
  const here = sameLive(live, liveOf(scene))
  const what = (): string => {
    if (!live || !liveScene) return 'nada (tela vazia)'
    const layout = liveScene.theater.layouts.find((l) => l.id === live.layoutId)
    const where = live.mode === 'theater' ? `Teatro${layout ? ` — ${layout.name}` : ''}` : 'Tático'
    return `${live.sceneId === scene.id ? 'esta cena' : `"${liveScene.name}"`} · ${where}`
  }
  return (
    <Section title="Visão dos jogadores">
      <p data-players-see className="text-xs">
        <span className="text-muted-foreground">Jogadores veem: </span>
        <span className={cn('font-semibold', here && 'text-primary')}>{follow ? 'a sua tela (seguindo)' : what()}</span>
      </p>
      {!follow && (
        <Button size="sm" variant={here ? 'outline' : 'default'} disabled={here} onClick={() => v().showToPlayers()} title="Os jogadores passam a ver esta cena, neste modo (e neste quadro do Teatro)">
          <MonitorPlay /> {here ? 'Já está com os jogadores' : scene.mode === 'theater' ? 'Mostrar este quadro aos jogadores' : 'Mostrar esta cena aos jogadores'}
        </Button>
      )}
      {scene.mode === 'tactical' && (
        <Button variant="outline" size="sm" className="h-auto min-h-8 justify-between whitespace-normal py-1 text-left" onClick={() => pinPlayersView() && toast.success('Enquadramento dos jogadores fixado.')}>
          Fixar minha visão atual
          <kbd className="rounded border bg-muted px-1.5 font-mono text-[10px] text-muted-foreground">Espaço</kbd>
        </Button>
      )}
      <p className="text-[11px] text-muted-foreground">
        Com "Seguir minha tela" desligado, você pode abrir outras cenas, mudar de modo ou de quadro e preparar tudo: os jogadores só mudam quando você mostra.{scene.mode === 'tactical' ? ' Espaço fixa a visão atual (e mostra a cena); Shift+Espaço liga/desliga "Seguir minha tela".' : ''}
      </p>
    </Section>
  )
}
