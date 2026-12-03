import { memo, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { Handle, NodeResizer, Position, useUpdateNodeInternals, type NodeProps } from '@xyflow/react'
import { ArrowDown, ArrowRight, BarChart3, Ban, Check, Circle, Dices, FileText, Grid3x3, Lock, Play, Plus, Search, StickyNote, Zap, type LucideIcon } from 'lucide-react'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@renderer/components/ui/dropdown-menu'
import { activateVttScene } from '@renderer/lib/vtt-sync'
import { useVtt } from '@renderer/store/vtt-store'
import type { FlowNote, NoteKind } from '@shared/types'
import { EntityChip, MiniMarkdown } from '@renderer/lib/mini-markdown'
import { entityIdsOfNode } from '@renderer/lib/flow-entities'
import { paletteColor, readableOn, STATUS_LABEL, type CheckNode, type FrameNode, type ImageNodeT, type NoteNodeT, type SceneNode } from '@renderer/lib/flow-model'
import { framedImgStyle } from '@renderer/lib/framing'
import { assetUrl, cn } from '@renderer/lib/utils'
import { useApp } from '@renderer/store/app-store'
import { isAnchorArmed, useFlow } from '@renderer/store/flow-store'
import { useWorld } from '@renderer/store/world-store'

type Slot = 'notesAbove' | 'notesBelow'
type Status = 'pending' | 'current' | 'done' | 'discarded'

const KIND_ICON: Record<NoteKind, LucideIcon> = { note: StickyNote, clue: Search, lock: Lock, trigger: Zap, stat: BarChart3 }
const KIND_LABEL: Record<NoteKind, string> = { note: 'Nota', clue: 'Pista', lock: 'Tranca', trigger: 'Gatilho', stat: 'Estatística' }

/* --------------------------------- handles -------------------------------- */

function FourHandles(): JSX.Element {
  return (
    <>
      <Handle id="top" type="source" position={Position.Top} className="flow-handle" />
      <Handle id="right" type="source" position={Position.Right} className="flow-handle" />
      <Handle id="bottom" type="source" position={Position.Bottom} className="flow-handle" />
      <Handle id="left" type="source" position={Position.Left} className="flow-handle" />
    </>
  )
}

/* ------------------------------ status widgets ----------------------------- */

const STATUS_ICON: Record<Status, LucideIcon> = { pending: Circle, current: Play, done: Check, discarded: Ban }

function StatusBadge({ status }: { status: Status }): JSX.Element | null {
  if (status === 'pending') return null
  const style = status === 'current' ? 'bg-warning text-black' : status === 'done' ? 'bg-success text-black' : 'bg-muted-foreground/60 text-background'
  return <span className={cn('shrink-0 rounded px-1.5 py-px text-[10px] font-bold tracking-wider', style)}>{status === 'current' ? 'ATUAL' : status === 'done' ? 'FEITA' : 'DESCARTADA'}</span>
}

function StatusControl({ id, status }: { id: string; status: Status }): JSX.Element {
  const setStatus = useFlow((s) => s.setStatus)
  return (
    <div role="group" aria-label="Status operacional" className="nodrag nopan flex flex-wrap items-center gap-x-1 gap-y-0.5 border-t bg-muted/40 px-1.5 py-1">
      {(['pending', 'current', 'done', 'discarded'] as Status[]).map((s) => {
        const Icon = STATUS_ICON[s]
        return (
          <button
            key={s}
            type="button"
            aria-label={`Marcar como ${STATUS_LABEL[s]}`}
            aria-pressed={status === s}
            title={STATUS_LABEL[s]}
            onClick={() => setStatus(id, s)}
            className={cn('flex shrink-0 items-center gap-1 whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] transition-colors hover:bg-accent', status === s && 'bg-accent font-semibold text-accent-foreground')}
          >
            <Icon className="size-3" />
            {STATUS_LABEL[s]}
          </button>
        )
      })}
    </div>
  )
}

const statusFrame: Record<Status, string> = {
  pending: '',
  current: 'shadow-[0_0_0_2px_hsl(var(--warning)),0_0_24px_hsl(var(--warning)/0.5)]',
  done: 'opacity-75',
  discarded: 'opacity-45'
}

/* ------------------------------- docked notes ------------------------------ */

/**
 * Keeps the card's header where it is when the notes docked above it change: the node is moved up (or down)
 * by exactly the height the top notes gained (or lost). Only right after a note edit (see isAnchorArmed).
 */
function useAnchorAbove(nodeId: string): React.RefObject<HTMLDivElement> {
  const ref = useRef<HTMLDivElement>(null)
  const last = useRef<number | null>(null)
  const shift = useFlow((s) => s.shiftNodeSilently)
  const check = (): void => {
    const h = ref.current?.offsetHeight ?? 0
    if (last.current !== null && h !== last.current && isAnchorArmed(nodeId)) shift(nodeId, last.current - h)
    last.current = h
  }
  // every render (a note added, removed or retyped) …
  useLayoutEffect(check)
  // … and late size changes (an image inside a note finishing loading)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(check)
    ro.observe(el)
    return () => ro.disconnect()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return ref
}

function DockedNotes({ nodeId, slot, notes, boxRef }: { nodeId: string; slot: Slot; notes: FlowNote[]; boxRef?: React.RefObject<HTMLDivElement> }): JSX.Element | null {
  const updateDockedNote = useFlow((s) => s.updateDockedNote)
  const setDrawerEntity = useFlow((s) => s.setDrawerEntity)
  // the top stack keeps an (empty) box so its height can always be measured
  if (notes.length === 0) return boxRef ? <div ref={boxRef} /> : null
  return (
    <div ref={boxRef} data-docked={slot} className={cn('grid', slot === 'notesAbove' ? 'border-b' : 'border-t')}>
      {notes.map((note) => {
        const Icon = KIND_ICON[note.kind]
        return (
          <div key={note.id} className="flex gap-2 border-l-4 px-2.5 py-1.5 [&+&]:border-t" style={{ borderLeftColor: note.color, backgroundColor: `${note.color}14` }}>
            <Icon className="mt-0.5 size-3.5 shrink-0" style={{ color: note.color }} aria-label={KIND_LABEL[note.kind]} />
            <MiniMarkdown
              text={note.text}
              empty={`${KIND_LABEL[note.kind]} vazia`}
              onOpenEntity={setDrawerEntity}
              onChangeText={(text) => updateDockedNote(nodeId, slot, note.id, { text })}
              className="min-w-0 flex-1"
            />
          </div>
        )
      })}
    </div>
  )
}

function EntityChips({ ids }: { ids: string[] }): JSX.Element | null {
  const setDrawerEntity = useFlow((s) => s.setDrawerEntity)
  // a string selector keeps the result stable between renders
  const existing = useWorld((s) => ids.filter((id) => s.entities.some((e) => e.id === id)).join(','))
  if (!existing) return null
  return (
    <div className="flex flex-wrap gap-1 border-t px-2.5 py-1.5" aria-label="Entidades da cena">
      {existing.split(',').map((id) => (
        <EntityChip key={id} id={id} onOpen={setDrawerEntity} />
      ))}
    </div>
  )
}

/* ---------------------------------- scene ---------------------------------- */

/** "Ativar no VTT": opens the linked VTT scene (and shows it on the players window); unlinked nodes offer a list. */
function VttTrigger({ nodeId, sceneId, title }: { nodeId: string; sceneId?: string; title: string }): JSX.Element {
  const scenes = useVtt((s) => s.index)
  const linked = scenes.find((m) => m.id === sceneId)
  const btn = 'nodrag ml-auto flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] hover:bg-accent'
  if (linked)
    return (
      <button type="button" className={btn} title={`Abrir "${linked.name}" na Mesa virtual (e na janela dos jogadores)`} onClick={() => activateVttScene(linked.id)}>
        <Grid3x3 className="size-3" /> Ativar no VTT
      </button>
    )
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className={cn(btn, 'text-muted-foreground')} title="Ligar esta cena a uma cena da Mesa virtual">
          <Grid3x3 className="size-3" /> Ligar ao VTT
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {scenes.map((m) => (
          <DropdownMenuItem key={m.id} onSelect={() => useFlow.getState().updateNodeData(nodeId, { vttSceneId: m.id })}>
            <Grid3x3 /> {m.name}
          </DropdownMenuItem>
        ))}
        <DropdownMenuItem
          onSelect={async () => {
            const created = await useVtt.getState().createScene({ name: title || 'Cena do fluxo' })
            if (created) {
              useFlow.getState().updateNodeData(nodeId, { vttSceneId: created.id })
              useApp.getState().go('vtt')
            }
          }}
        >
          <Plus /> Nova cena “{title || 'Cena do fluxo'}”
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export const SceneNodeView = memo(function SceneNodeView({ id, data, selected }: NodeProps<SceneNode>): JSX.Element {
  const palette = useFlow((s) => s.palette)
  const executionMode = useFlow((s) => s.executionMode)
  const updateNodeData = useFlow((s) => s.updateNodeData)
  const setDrawerEntity = useFlow((s) => s.setDrawerEntity)
  const journalExists = useWorld((s) => (data.journalDocId ? s.journal.some((m) => m.id === data.journalDocId) : false))
  const color = paletteColor(palette, data.colorId)
  const entityIds = useMemo(() => entityIdsOfNode(data), [data])
  const aboveRef = useAnchorAbove(id)

  return (
    <div className={cn('flow-node relative w-[300px] rounded-lg transition-shadow', statusFrame[data.status], selected && 'outline outline-2 outline-offset-2 outline-ring')}>
      <FourHandles />
      <div className="overflow-hidden rounded-lg border bg-card text-card-foreground shadow-lg">
        <DockedNotes nodeId={id} slot="notesAbove" notes={data.notesAbove} boxRef={aboveRef} />
        <header className="flex items-center gap-2 px-2.5 py-1.5" style={{ backgroundColor: color, color: readableOn(color) }}>
          <input
            aria-label="Título da cena"
            value={data.title}
            onChange={(e) => updateNodeData(id, { title: e.target.value }, `title:${id}`)}
            className={cn('nodrag min-w-0 flex-1 bg-transparent font-display text-[15px] font-semibold outline-none placeholder:opacity-60', data.status === 'discarded' && 'line-through')}
            placeholder="Título da cena"
          />
          <StatusBadge status={data.status} />
        </header>
        <div className="px-3 py-2">
          <MiniMarkdown
            text={data.summary}
            empty="Sem resumo. Selecione a cena para escrever."
            onOpenEntity={setDrawerEntity}
            onChangeText={(summary) => updateNodeData(id, { summary })}
            className={cn(data.status === 'discarded' && 'line-through decoration-1')}
          />
        </div>
        <EntityChips ids={entityIds} />
        <div className="nodrag nopan flex items-center gap-1 border-t px-2 py-1">
          {data.journalDocId && journalExists ? (
            <button
              type="button"
              onClick={() => {
                useWorld.getState().selectDoc('session', data.journalDocId!)
                useApp.getState().go('journal')
              }}
              className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] hover:bg-accent"
            >
              <FileText className="size-3" /> Abrir registro
            </button>
          ) : (
            <span className="px-1.5 text-[11px] text-muted-foreground">Sem registro no Diário</span>
          )}
          <VttTrigger nodeId={id} sceneId={data.vttSceneId} title={data.title} />
        </div>
        <DockedNotes nodeId={id} slot="notesBelow" notes={data.notesBelow} />
        {(selected || executionMode) && <StatusControl id={id} status={data.status} />}
      </div>
    </div>
  )
})

/* ----------------------------------- check ---------------------------------- */

export const CheckNodeView = memo(function CheckNodeView({ id, data, selected }: NodeProps<CheckNode>): JSX.Element {
  const executionMode = useFlow((s) => s.executionMode)
  const updateNodeData = useFlow((s) => s.updateNodeData)
  const setCheckDirection = useFlow((s) => s.setCheckDirection)
  const setDrawerEntity = useFlow((s) => s.setDrawerEntity)
  const updateNodeInternals = useUpdateNodeInternals()
  const entityIds = useMemo(() => entityIdsOfNode(data), [data])
  const right = data.outputDirection === 'right'
  const aboveRef = useAnchorAbove(id)

  // React Flow caches port positions; refresh them when the ports move to the other side.
  useEffect(() => updateNodeInternals(id), [id, right, updateNodeInternals])

  return (
    <div className={cn('flow-node relative w-[270px] rounded-lg transition-shadow', !right && 'pb-5', statusFrame[data.status], selected && 'outline outline-2 outline-offset-2 outline-ring')}>
      {/* three entry points; the side used by Sucesso/Falha gives its place to the opposite free side */}
      <Handle id="top" type="target" position={Position.Top} isConnectableStart={false} className="flow-handle" />
      <Handle id="left" type="target" position={Position.Left} isConnectableStart={false} className="flow-handle" />
      {right ? (
        <Handle id="bottom" type="target" position={Position.Bottom} isConnectableStart={false} className="flow-handle" />
      ) : (
        <Handle id="right" type="target" position={Position.Right} isConnectableStart={false} style={{ top: 'calc(50% - 10px)' }} className="flow-handle" />
      )}
      <div className="overflow-hidden rounded-lg border-2 border-dashed border-warning/70 bg-card text-card-foreground shadow-lg">
        <DockedNotes nodeId={id} slot="notesAbove" notes={data.notesAbove} boxRef={aboveRef} />
        <header className="flex items-center gap-2 bg-warning/15 px-2.5 py-1.5">
          <Dices className="size-4 shrink-0 text-warning" aria-hidden="true" />
          <input
            aria-label="Título do teste"
            value={data.title}
            onChange={(e) => updateNodeData(id, { title: e.target.value }, `title:${id}`)}
            className={cn('nodrag min-w-0 flex-1 bg-transparent font-display text-[15px] font-semibold outline-none', data.status === 'discarded' && 'line-through')}
            placeholder="Ex.: Percepção CD 14"
          />
          <StatusBadge status={data.status} />
          {!executionMode && (
            <button
              type="button"
              aria-label={right ? 'Saídas para baixo' : 'Saídas para a direita'}
              title={right ? 'Mudar as saídas Sucesso/Falha para baixo' : 'Mudar as saídas Sucesso/Falha para a direita'}
              onClick={() => setCheckDirection(id, right ? 'bottom' : 'right')}
              className="nodrag nopan shrink-0 rounded p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              {right ? <ArrowDown className="size-3.5" /> : <ArrowRight className="size-3.5" />}
            </button>
          )}
        </header>
        <div className="grid gap-1.5 px-3 py-2">
          {data.condition && <MiniMarkdown text={data.condition} onOpenEntity={setDrawerEntity} onChangeText={(condition) => updateNodeData(id, { condition })} className="font-medium" />}
          <MiniMarkdown
            text={data.consequence}
            empty="Sem condição ou consequência. Selecione o teste para escrever."
            onOpenEntity={setDrawerEntity}
            onChangeText={(consequence) => updateNodeData(id, { consequence })}
          />
        </div>
        <EntityChips ids={entityIds} />
        <DockedNotes nodeId={id} slot="notesBelow" notes={data.notesBelow} />
        {(selected || executionMode) && <StatusControl id={id} status={data.status} />}
      </div>
      {right ? (
        <>
          <Handle id="success" type="source" position={Position.Right} isConnectableEnd={false} style={{ top: '35%' }} className="flow-handle flow-handle-success" />
          <Handle id="fail" type="source" position={Position.Right} isConnectableEnd={false} style={{ top: '68%' }} className="flow-handle flow-handle-fail" />
          <span className="pointer-events-none absolute left-full top-[35%] ml-2 -translate-y-[calc(100%+3px)] whitespace-nowrap text-[10px] font-bold text-success">SUCESSO</span>
          <span className="pointer-events-none absolute left-full top-[68%] ml-2 -translate-y-[calc(100%+3px)] whitespace-nowrap text-[10px] font-bold text-destructive">FALHA</span>
        </>
      ) : (
        <>
          <Handle id="success" type="source" position={Position.Bottom} isConnectableEnd={false} style={{ left: '28%' }} className="flow-handle flow-handle-success" />
          <Handle id="fail" type="source" position={Position.Bottom} isConnectableEnd={false} style={{ left: '72%' }} className="flow-handle flow-handle-fail" />
          <span className="pointer-events-none absolute bottom-0 left-[28%] -translate-x-1/2 text-[10px] font-bold text-success">SUCESSO</span>
          <span className="pointer-events-none absolute bottom-0 left-[72%] -translate-x-1/2 text-[10px] font-bold text-destructive">FALHA</span>
        </>
      )}
    </div>
  )
})

/* ------------------------------------ note ---------------------------------- */

export const NoteNodeView = memo(function NoteNodeView({ id, data, selected }: NodeProps<NoteNodeT>): JSX.Element {
  const updateNodeData = useFlow((s) => s.updateNodeData)
  const beginInteraction = useFlow((s) => s.beginInteraction)
  const setDrawerEntity = useFlow((s) => s.setDrawerEntity)
  const Icon = KIND_ICON[data.kind]
  return (
    <div className={cn('flow-node relative h-full min-w-[160px]', selected && 'rounded-md outline outline-2 outline-offset-2 outline-ring')}>
      <NodeResizer isVisible={selected} minWidth={160} minHeight={50} onResizeStart={beginInteraction} />
      <FourHandles />
      <div className="h-full overflow-hidden rounded-md border border-l-4 bg-card shadow-md" style={{ borderLeftColor: data.color, backgroundColor: `color-mix(in srgb, ${data.color} 10%, hsl(var(--card)))` }}>
        <div className="flex items-center gap-1.5 px-2.5 pt-1.5 text-[10px] font-bold uppercase tracking-wider" style={{ color: data.color }}>
          <Icon className="size-3" aria-hidden="true" /> {KIND_LABEL[data.kind]}
        </div>
        <div className="px-2.5 pb-2 pt-1">
          <MiniMarkdown text={data.text} empty="Nota vazia. Selecione para escrever." onOpenEntity={setDrawerEntity} onChangeText={(text) => updateNodeData(id, { text })} />
        </div>
      </div>
    </div>
  )
})

/* ----------------------------------- frame ---------------------------------- */

export const FrameNodeView = memo(function FrameNodeView({ id, data, selected }: NodeProps<FrameNode>): JSX.Element {
  const updateNodeData = useFlow((s) => s.updateNodeData)
  const beginInteraction = useFlow((s) => s.beginInteraction)
  return (
    <div className="h-full w-full rounded-xl border-2 border-dashed" style={{ borderColor: `${data.tint}aa`, backgroundColor: `${data.tint}1c` }}>
      <NodeResizer isVisible={selected} minWidth={240} minHeight={160} onResizeStart={beginInteraction} />
      <div className="frame-drag flex cursor-grab items-center rounded-t-xl px-3 py-2 active:cursor-grabbing" style={{ backgroundColor: `${data.tint}33` }}>
        <input
          aria-label="Título do grupo"
          value={data.title}
          onChange={(e) => updateNodeData(id, { title: e.target.value }, `title:${id}`)}
          className="nodrag min-w-0 flex-1 bg-transparent font-display text-base font-semibold outline-none"
          placeholder="Título do grupo"
        />
      </div>
    </div>
  )
})

/* ----------------------------------- image ---------------------------------- */

export const ImageNodeView = memo(function ImageNodeView({ id, data, selected }: NodeProps<ImageNodeT>): JSX.Element {
  const worldId = useWorld((s) => s.worldId)
  const updateNodeData = useFlow((s) => s.updateNodeData)
  const beginInteraction = useFlow((s) => s.beginInteraction)
  return (
    <div className={cn('flex h-full w-full flex-col overflow-hidden rounded-md border bg-card shadow-md', selected && 'outline outline-2 outline-offset-2 outline-ring')}>
      <NodeResizer isVisible={selected} minWidth={80} minHeight={60} keepAspectRatio onResizeStart={beginInteraction} />
      {worldId && data.assetPath ? (
        <div className="min-h-0 flex-1 overflow-hidden">
          <img src={assetUrl(worldId, data.assetPath)} alt={data.caption || 'Imagem de referência'} draggable={false} className="block" style={framedImgStyle(data.framing, 'contain')} />
        </div>
      ) : (
        <div className="flex flex-1 items-center justify-center text-xs text-muted-foreground">Imagem indisponível</div>
      )}
      {(data.caption || selected) && (
        <input
          aria-label="Legenda da imagem"
          value={data.caption}
          onChange={(e) => updateNodeData(id, { caption: e.target.value }, `caption:${id}`)}
          placeholder="Legenda (opcional)"
          className="nodrag border-t bg-transparent px-2 py-1 text-xs outline-none"
        />
      )}
    </div>
  )
})

export const nodeTypes = {
  scene: SceneNodeView,
  check: CheckNodeView,
  note: NoteNodeView,
  frame: FrameNodeView,
  image: ImageNodeView
}
