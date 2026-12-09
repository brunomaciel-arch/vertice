import { useEffect, useMemo, useState } from 'react'
import {
  Crosshair,
  DoorClosed,
  Eye,
  Flame,
  Grid3x3,
  Lightbulb,
  Loader2,
  Maximize2,
  MonitorPlay,
  MonitorX,
  MousePointer2,
  Music,
  Pencil,
  PaintBucket,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  BookOpen,
  Plus,
  Redo2,
  Ruler,
  Search,
  Settings2,
  Sparkles,
  Square,
  Sword,
  Swords,
  Theater,
  Undo2,
  Workflow,
  type LucideIcon
} from 'lucide-react'
import type { EntityType } from '@shared/types'
import { Button } from '@renderer/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@renderer/components/ui/dialog'
import { Input } from '@renderer/components/ui/input'
import { EntityAvatar } from '@renderer/components/EntityAvatar'
import { ActionsContextMenu } from '@renderer/components/ItemMenu'
import { ReferenceDrawer } from '@renderer/components/ReferenceDrawer'
import { VirtualList } from '@renderer/components/VirtualList'
import { ENTITY_DRAG_TYPE, isTypingTarget, requestFit, VttCanvas } from '@renderer/components/vtt/VttCanvas'
import { TableSettingsPanel } from '@renderer/components/vtt/TableSettings'
import { FlowPanel } from '@renderer/components/vtt/FlowPanel'
import { addObjectToken, InitiativePanel, pickMap, ScenePanel, SoundPanel, ToolOptions } from '@renderer/components/vtt/panels'
import { entitySearchText, matchesQuery } from '@renderer/lib/entity-meta'
import { vttSceneActions } from '@renderer/lib/item-actions'
import { cn } from '@renderer/lib/utils'
import '@renderer/lib/vtt-sync'
import { liveOf, sameLive, useVtt, type VttTool } from '@renderer/store/vtt-store'
import { useWorld } from '@renderer/store/world-store'

const TOOLS: Array<{ id: VttTool; label: string; key: string; icon: LucideIcon }> = [
  { id: 'select', label: 'Selecionar e mover', key: 'V', icon: MousePointer2 },
  { id: 'ruler', label: 'Régua', key: 'M', icon: Ruler },
  { id: 'fog', label: 'Névoa de guerra', key: 'F', icon: PaintBucket },
  { id: 'wall', label: 'Paredes', key: 'W', icon: Square },
  { id: 'door', label: 'Portas', key: 'D', icon: DoorClosed },
  { id: 'light', label: 'Luz', key: 'L', icon: Lightbulb },
  { id: 'aoe', label: 'Áreas de efeito', key: 'A', icon: Flame },
  { id: 'trail', label: 'Traçado (rastro de luz)', key: 'T', icon: Sparkles },
  { id: 'draw', label: 'Risco (desenho que fica)', key: 'R', icon: Pencil },
  { id: 'ping', label: 'Ping (ou Alt + clique)', key: 'P', icon: Crosshair }
]

function NewSceneDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }): JSX.Element {
  const worldId = useWorld((s) => s.worldId)
  const [name, setName] = useState('')
  const [mode, setMode] = useState<'tactical' | 'theater'>('tactical')
  const [map, setMap] = useState<{ mapPath: string; mapWidth: number; mapHeight: number } | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (open) {
      setName('')
      setMode('tactical')
      setMap(null)
      setBusy(false)
    }
  }, [open])
  const create = async (): Promise<void> => {
    if (!name.trim() || busy) return
    setBusy(true)
    const scene = await useVtt.getState().createScene({ name: name.trim(), mode, ...(map ?? {}) })
    setBusy(false)
    if (scene) onOpenChange(false)
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Nova cena</DialogTitle>
          <DialogDescription>Cena tática (mapa, grade, tokens, névoa e luz) ou Teatro da Mente (cenário e retratos).</DialogDescription>
        </DialogHeader>
        <label className="grid gap-1.5">
          <span className="text-sm font-medium">Nome</span>
          <Input autoFocus value={name} maxLength={120} placeholder="Ex.: Emboscada na ponte" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void create()} />
        </label>
        <div role="radiogroup" aria-label="Tipo de cena" className="grid grid-cols-2 gap-2">
          {(
            [
              ['tactical', Grid3x3, 'Tática', 'Mapa com grade e tokens'],
              ['theater', Theater, 'Teatro da Mente', 'Cenário e retratos']
            ] as const
          ).map(([m, Icon, t, d]) => (
            <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => setMode(m)} className={cn('flex items-start gap-2 rounded-md border p-2 text-left text-sm', mode === m ? 'border-primary bg-primary/10' : 'hover:bg-accent/60')}>
              <Icon className="mt-0.5 size-4 text-primary" />
              <span>
                <span className="block font-medium">{t}</span>
                <span className="block text-xs text-muted-foreground">{d}</span>
              </span>
            </button>
          ))}
        </div>
        {mode === 'tactical' && worldId && (
          <Button variant="outline" onClick={async () => setMap((await pickMap(worldId)) ?? map)}>
            <Grid3x3 /> {map ? `Mapa: ${map.mapWidth} × ${map.mapHeight} px` : 'Escolher imagem do mapa (opcional)'}
          </Button>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button disabled={!name.trim() || busy} onClick={() => void create()}>
            {busy && <Loader2 className="animate-spin" />} Criar cena
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

const PALETTE_FILTERS: Array<{ id: string; label: string; types: EntityType[] | null }> = [
  { id: 'all', label: 'Todos', types: null },
  { id: 'char', label: 'Personagens', types: ['character'] },
  { id: 'crea', label: 'Criaturas', types: ['creature'] }
]

/** Wiki / Bestiário entities to drag onto the table. */
function EntityPalette({ theater }: { theater: boolean }): JSX.Element {
  const entities = useWorld((s) => s.entities)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const types = PALETTE_FILTERS.find((f) => f.id === filter)?.types ?? null
  const list = useMemo(
    () => entities.filter((e) => (types ? types.includes(e.type) : true) && (!query.trim() || matchesQuery(entitySearchText(e), query))).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
    [entities, types, query]
  )
  return (
    <section aria-label="Entidades para a mesa" className="flex min-h-0 flex-1 flex-col border-t">
      <div className="grid gap-1.5 p-2">
        <div className="flex items-center gap-1">
          <h2 className="flex-1 px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{theater ? 'Arraste para o palco' : 'Arraste para o mapa'}</h2>
          {!theater && (
            <Button variant="outline" size="sm" className="h-6 px-1.5 text-[11px]" title="Marca um objeto no chão do mapa (arma caída, baú, chave…)" onClick={addObjectToken}>
              <Sword /> Objeto
            </Button>
          )}
        </div>
        <div className="relative">
          <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <input aria-label="Buscar entidades" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar na Wiki…" className="h-8 w-full rounded-md border border-input bg-background pl-7 pr-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" />
        </div>
        <div className="flex gap-1">
          {PALETTE_FILTERS.map((f) => (
            <button key={f.id} type="button" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)} className={cn('rounded-full border px-2 py-0.5 text-[11px]', filter === f.id ? 'bg-accent font-medium' : 'text-muted-foreground')}>
              {f.label}
            </button>
          ))}
        </div>
      </div>
      <VirtualList
        className="min-h-0 flex-1 px-2 pb-2"
        items={list}
        rowHeight={38}
        getKey={(e) => e.id}
        renderRow={(e) => (
          <div
            draggable
            data-entity={e.id}
            onDragStart={(ev) => {
              ev.dataTransfer.setData(ENTITY_DRAG_TYPE, e.id)
              ev.dataTransfer.effectAllowed = 'copy'
            }}
            title="Arraste para a mesa"
            className="flex h-[36px] cursor-grab items-center gap-2 rounded-md px-1.5 text-sm hover:bg-accent/60 active:cursor-grabbing"
          >
            <EntityAvatar entity={e} className="size-7 rounded-full" />
            <span className="min-w-0 flex-1 truncate">{e.name}</span>
            {e.linkedSheetId && <span className="text-[10px] text-muted-foreground">ficha</span>}
          </div>
        )}
      />
    </section>
  )
}

type Tab = 'scene' | 'initiative' | 'sound'

export function VttView(): JSX.Element {
  const worldId = useWorld((s) => s.worldId)
  const index = useVtt((s) => s.index)
  const indexLoaded = useVtt((s) => s.indexLoaded)
  const activeId = useVtt((s) => s.activeSceneId)
  const scene = useVtt((s) => s.scene)
  const loading = useVtt((s) => s.loading)
  const tool = useVtt((s) => s.tool)
  const canUndo = useVtt((s) => s.past.length > 0)
  const canRedo = useVtt((s) => s.future.length > 0)
  const playersOpen = useVtt((s) => s.playersOpen)
  const followCamera = useVtt((s) => s.followCamera)
  const live = useVtt((s) => s.live)
  const liveSceneId = live?.sceneId
  const measureOnDrag = useVtt((s) => s.measureOnDrag)
  const blackout = useVtt((s) => s.blackout)
  const [newOpen, setNewOpen] = useState(false)
  const listOpen = useVtt((s) => s.listOpen)
  const rightOpen = useVtt((s) => s.rightOpen)
  const tableOpen = useVtt((s) => s.tablePanel.open)
  const flowOpen = useVtt((s) => s.flowOpen)
  const [tab, setTab] = useState<Tab>('scene')
  const [drawerId, setDrawerId] = useState<string | null>(null)
  const v = useVtt.getState

  // [ scene list · ] side panel · C table settings (also in the theater, where the map canvas is not mounted)
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || document.querySelector('[role=dialog]')) return
      if (isTypingTarget(e.target as HTMLElement | null)) return
      const s = useVtt.getState()
      // Shift+F: the campaign flow over the table (also from inside it, to close it)
      if (e.shiftKey && e.key.toLowerCase() === 'f' && s.scene) {
        e.preventDefault()
        s.setFlowOpen(!s.flowOpen)
        return
      }
      if ((e.target as HTMLElement | null)?.closest?.('[data-flow-panel]')) return
      if (e.key === '[') s.setListOpen(!s.listOpen)
      else if (e.key === ']') s.setRightOpen(!s.rightOpen)
      else if (e.key.toLowerCase() === 'c' && s.scene) s.setTablePanel({ open: !s.tablePanel.open })
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const tabs: Array<{ id: Tab; label: string; icon: LucideIcon }> = [
    { id: 'scene', label: 'Cena', icon: Settings2 },
    { id: 'initiative', label: 'Iniciativa', icon: Swords },
    { id: 'sound', label: 'Sons', icon: Music }
  ]

  return (
    <div className="flex h-full">
      {listOpen && (
        <aside className="flex w-60 shrink-0 flex-col border-r">
          <section aria-label="Lista de cenas" className="flex max-h-[45%] flex-col">
            <div className="grid gap-2 border-b p-3">
              <h1 className="text-xl font-bold">Mesa virtual</h1>
              <Button size="sm" onClick={() => setNewOpen(true)}>
                <Plus /> Nova cena
              </Button>
            </div>
            <ul className="min-h-0 overflow-y-auto p-2">
              {indexLoaded && index.length === 0 && <li className="px-2 py-4 text-center text-sm text-muted-foreground">Nenhuma cena ainda.</li>}
              {index.map((m) => (
                <ActionsContextMenu key={m.id} title={m.name} actions={vttSceneActions(m)}>
                  <li className="rounded-md data-[state=open]:bg-accent/60">
                    <button
                      onClick={() => void v().openScene(m.id)}
                      aria-current={m.id === activeId ? 'true' : undefined}
                      className={cn('flex w-full items-center gap-2 rounded-md p-2 text-left hover:bg-accent/60', m.id === activeId && 'bg-accent')}
                    >
                      {m.mode === 'theater' ? <Theater className="size-4 shrink-0 text-muted-foreground" /> : <Grid3x3 className="size-4 shrink-0 text-muted-foreground" />}
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium">{m.name}</span>
                        <span className="block text-[11px] text-muted-foreground">{m.mode === 'theater' ? 'Teatro da Mente' : `${m.tokenCount} token(s)`}</span>
                      </span>
                      {playersOpen && liveSceneId === m.id && <MonitorPlay data-live-scene className="ml-auto size-4 shrink-0 text-primary" aria-label="Com os jogadores" />}
                    </button>
                  </li>
                </ActionsContextMenu>
              ))}
            </ul>
          </section>
          <EntityPalette theater={scene?.mode === 'theater'} />
        </aside>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <div role="toolbar" aria-label="Ferramentas da mesa" className="flex flex-wrap items-center gap-1.5 border-b px-2 py-1.5">
          <Button variant="ghost" size="icon" aria-label={listOpen ? 'Ocultar cenas' : 'Mostrar cenas'} title={`${listOpen ? 'Ocultar' : 'Mostrar'} cenas ([)`} onClick={() => v().setListOpen(!listOpen)}>
            {listOpen ? <PanelLeftClose /> : <PanelLeftOpen />}
          </Button>
          {scene && scene.mode === 'tactical' && (
            <>
              <div role="radiogroup" aria-label="Ferramenta" className="flex rounded-md border p-0.5">
                {TOOLS.map((t) => (
                  <button key={t.id} type="button" role="radio" aria-checked={tool === t.id} aria-label={t.label} title={`${t.label} (${t.key})`} onClick={() => v().setTool(t.id)} className={cn('rounded p-1.5 [&_svg]:size-4', tool === t.id ? 'bg-primary text-primary-foreground' : 'hover:bg-accent')}>
                    <t.icon />
                  </button>
                ))}
              </div>
              <Button
                variant={measureOnDrag ? 'secondary' : 'ghost'}
                size="icon"
                aria-pressed={measureOnDrag}
                aria-label="Régua inteligente: medir ao arrastar tokens"
                title={measureOnDrag ? 'Régua inteligente ligada: arrastar um token mostra a distância percorrida' : 'Régua inteligente desligada'}
                onClick={() => v().setMeasureOnDrag(!measureOnDrag)}
                className="relative"
              >
                <Ruler />
                <span className={cn('absolute bottom-0.5 right-0.5 size-1.5 rounded-full', measureOnDrag ? 'bg-primary' : 'bg-muted-foreground/40')} aria-hidden="true" />
              </Button>
              <Button variant="ghost" size="icon" aria-label="Desfazer" title="Desfazer (Ctrl+Z)" disabled={!canUndo} onClick={() => v().undo()}>
                <Undo2 />
              </Button>
              <Button variant="ghost" size="icon" aria-label="Refazer" title="Refazer (Ctrl+Y)" disabled={!canRedo} onClick={() => v().redo()}>
                <Redo2 />
              </Button>
              <Button variant="ghost" size="icon" aria-label="Enquadrar mapa" title="Enquadrar mapa" onClick={() => requestFit()}>
                <Maximize2 />
              </Button>
            </>
          )}
          <span className="ml-auto" />
          {scene && (
            <Button size="sm" variant={flowOpen ? 'secondary' : 'outline'} aria-pressed={flowOpen} data-flow-toggle title="Fluxo da campanha sobre a mesa (Shift+F)" onClick={() => v().setFlowOpen(!flowOpen)}>
              <Workflow /> Fluxo
            </Button>
          )}
          {scene && (
            <Button size="sm" variant={tableOpen ? 'secondary' : 'outline'} aria-pressed={tableOpen} title="Condições, alcances, dano, regras e contadores (C)" onClick={() => v().setTablePanel({ open: !tableOpen })}>
              <BookOpen /> Configurações de Mesa
            </Button>
          )}
          {playersOpen ? (
            <>
              <label className="flex items-center gap-1.5 text-xs" title="Os jogadores veem o mesmo enquadramento que você">
                <input type="checkbox" title="Os jogadores acompanham sua cena, modo, quadro e câmera (Shift+Espaço)" checked={followCamera} onChange={(e) => v().setPlayers({ followCamera: e.target.checked })} className="accent-[hsl(var(--primary))]" />
                Seguir minha tela
              </label>
              {!followCamera && scene && !sameLive(live, liveOf(scene)) && (
                <Button size="sm" data-show-players onClick={() => v().showToPlayers()} title="Os jogadores ainda veem outra cena, modo ou quadro. Clique para mostrar o que está aberto aqui.">
                  <MonitorPlay /> Mostrar aos jogadores
                </Button>
              )}
              <Button size="sm" variant={blackout ? 'default' : 'outline'} aria-pressed={blackout} onClick={() => v().setPlayers({ blackout: !blackout })} title="Escurece a tela dos jogadores (pausa, troca de cena)">
                <Eye /> {blackout ? 'Mostrar tela' : 'Tela preta'}
              </Button>
              <Button size="sm" variant="outline" onClick={() => void window.api.vtt.closePlayers()}>
                <MonitorX /> Fechar janela dos jogadores
              </Button>
            </>
          ) : (
            <Button size="sm" onClick={() => void window.api.vtt.openPlayers()} title="Abre uma janela limpa para arrastar até a TV, o projetor ou compartilhar no Discord">
              <MonitorPlay /> Janela dos jogadores
            </Button>
          )}
          {scene && (
            <Button variant="ghost" size="icon" aria-pressed={rightOpen} aria-label={rightOpen ? 'Ocultar painel lateral' : 'Mostrar painel lateral'} title={`${rightOpen ? 'Ocultar' : 'Mostrar'} painel lateral: cena, iniciativa e sons (])`} onClick={() => v().setRightOpen(!rightOpen)}>
              {rightOpen ? <PanelRightClose /> : <PanelRightOpen />}
            </Button>
          )}
        </div>
        <div className="relative min-h-0 flex-1">
          {scene && worldId ? (
            <>
              <VttCanvas key={scene.id} worldId={worldId} scene={scene} onOpenEntity={setDrawerId} />
              {scene.mode !== 'theater' && <ToolOptions />}
              <TableSettingsPanel />
              <FlowPanel />
            </>
          ) : loading || !indexLoaded ? (
            <div className="flex h-full items-center justify-center text-muted-foreground">
              <Loader2 className="size-6 animate-spin" />
            </div>
          ) : (
            <div className="tactical-grid flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-muted-foreground">
              <Grid3x3 className="size-10" />
              <p className="max-w-md">Mesa para jogo presencial: mapa com grade, tokens da Wiki e do Bestiário, névoa, paredes e luz, iniciativa e sons. A janela dos jogadores vai para a TV ou o projetor.</p>
              <Button onClick={() => setNewOpen(true)}>
                <Plus /> Nova cena
              </Button>
            </div>
          )}
        </div>
      </div>

      {drawerId ? (
        <ReferenceDrawer entityId={drawerId} onNavigate={setDrawerId} onClose={() => setDrawerId(null)} className="w-80 shrink-0 border-l" />
      ) : (
        scene &&
        worldId &&
        rightOpen && (
          <aside aria-label="Painel da mesa" className="flex w-[272px] shrink-0 flex-col border-l">
            <div role="tablist" aria-label="Painéis" className="flex border-b">
              {tabs.map((t) => (
                <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)} className={cn('flex flex-1 flex-col items-center gap-0.5 py-1.5 text-[11px] [&_svg]:size-4', tab === t.id ? 'border-b-2 border-primary font-medium text-foreground' : 'text-muted-foreground hover:bg-accent/40')}>
                  <t.icon />
                  {t.label}
                </button>
              ))}
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              {tab === 'scene' && <ScenePanel worldId={worldId} scene={scene} />}
              {tab === 'initiative' && <InitiativePanel scene={scene} />}
              {tab === 'sound' && <SoundPanel worldId={worldId} />}
            </div>
          </aside>
        )
      )}
      <NewSceneDialog open={newOpen} onOpenChange={setNewOpen} />
    </div>
  )
}
