import { useEffect, useRef, useState } from 'react'
import { pickImage } from '@renderer/components/ImagePicker'
import { useReactFlow } from '@xyflow/react'
import { Check, Clapperboard, Dices, Frame, ImagePlus, LayoutGrid, Palette, PanelLeftClose, PanelLeftOpen, Play, Redo2, RotateCcw, StickyNote, Undo2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@renderer/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@renderer/components/ui/dropdown-menu'
import { Input } from '@renderer/components/ui/input'
import { PaletteDialog, ResetFlowDialog } from '@renderer/components/flow/dialogs'
import { addImageFromAsset, centerPosition } from '@renderer/components/flow/flow-actions'
import type { FlowEdge, FlowNode } from '@renderer/lib/flow-model'
import { cn } from '@renderer/lib/utils'
import { useFlow } from '@renderer/store/flow-store'
import { useWorld } from '@renderer/store/world-store'

export function FlowToolbar({ listOpen, onToggleList }: { listOpen: boolean; onToggleList: () => void }): JSX.Element {
  const rf = useReactFlow<FlowNode, FlowEdge>()
  const name = useFlow((s) => s.name)
  const activeId = useFlow((s) => s.activeFlowId)
  const executionMode = useFlow((s) => s.executionMode)
  const palette = useFlow((s) => s.palette)
  const canUndo = useFlow((s) => s.past.length > 0)
  const canRedo = useFlow((s) => s.future.length > 0)
  const nodeCount = useFlow((s) => s.nodes.length)
  const act = useFlow.getState

  const [nameDraft, setNameDraft] = useState(name)
  const [resetOpen, setResetOpen] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [adjustHandles, setAdjustHandles] = useState(true)
  // Labels only when the toolbar is wide enough; otherwise icons with tooltips, so it never wraps over the canvas.
  const barRef = useRef<HTMLDivElement>(null)
  const [wide, setWide] = useState(true)
  useEffect(() => {
    const el = barRef.current
    if (!el) return
    const observer = new ResizeObserver(() => setWide(el.clientWidth >= 1020))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  useEffect(() => setNameDraft(name), [name, activeId])

  /** After rearranging, bring the whole diagram into view. */
  const organize = (direction: 'LR' | 'TB'): void => {
    act().autoLayout(direction, adjustHandles)
    setTimeout(() => void rf.fitView({ duration: 350, padding: 0.2, maxZoom: 1 }), 80)
  }

  const add = (kind: 'scene' | 'check' | 'note' | 'frame'): void => {
    act().addNode(kind, centerPosition(rf, nodeCount))
  }

  async function addImage(): Promise<void> {
    const worldId = useWorld.getState().worldId
    if (!worldId) return
    try {
      const path = await pickImage(worldId, 'images')
      if (path) await addImageFromAsset(path, centerPosition(rf, nodeCount))
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não foi possível adicionar a imagem.')
    }
  }

  const tool = (label: string, icon: JSX.Element, onClick: () => void): JSX.Element => (
    <Button variant="outline" size="sm" className="shrink-0" disabled={executionMode} onClick={onClick} title={label} aria-label={label}>
      {icon}
      {wide && <span>{label}</span>}
    </Button>
  )

  return (
    <div ref={barRef} role="toolbar" aria-label="Ferramentas do fluxo" className="flex items-center gap-1.5 overflow-x-auto border-b bg-background px-2 py-2">
      <Button variant="ghost" size="icon" className="shrink-0" aria-label={listOpen ? 'Ocultar lista de fluxos' : 'Mostrar lista de fluxos'} title={listOpen ? 'Ocultar lista de fluxos' : 'Mostrar lista de fluxos'} onClick={onToggleList}>
        {listOpen ? <PanelLeftClose /> : <PanelLeftOpen />}
      </Button>
      <Input
        aria-label="Nome do fluxo"
        value={nameDraft}
        maxLength={100}
        onChange={(e) => setNameDraft(e.target.value)}
        onBlur={() => (nameDraft.trim() && nameDraft.trim() !== name && activeId ? void act().renameFlow(activeId, nameDraft.trim()) : setNameDraft(name))}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        className={cn("h-8 shrink-0 border-transparent bg-transparent font-display text-base font-bold shadow-none hover:border-input focus:border-input", wide ? "w-52" : "w-36")}
      />
      <span className="h-5 w-px shrink-0 bg-border" aria-hidden="true" />
      {tool('Cena', <Clapperboard />, () => add('scene'))}
      {tool('Teste', <Dices />, () => add('check'))}
      {tool('Nota', <StickyNote />, () => add('note'))}
      {tool('Grupo', <Frame />, () => add('frame'))}
      {tool('Imagem', <ImagePlus />, () => void addImage())}
      <span className="h-5 w-px shrink-0 bg-border" aria-hidden="true" />

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm" disabled={executionMode || nodeCount === 0} title="Organizar (auto-layout)">
            <LayoutGrid /> {wide && 'Organizar'}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-64">
          <DropdownMenuLabel>Auto-layout (respeita grupos)</DropdownMenuLabel>
          <DropdownMenuItem onSelect={() => organize('LR')}>Horizontal (esquerda → direita)</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => organize('TB')}>Vertical (cima → baixo)</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onSelect={(e) => {
              e.preventDefault()
              setAdjustHandles(!adjustHandles)
            }}
          >
            <span className="flex size-4 items-center justify-center">{adjustHandles && <Check className="size-4" />}</span>
            Ajustar portas das conexões
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Button variant="ghost" size="icon" aria-label="Desfazer (Ctrl+Z)" title="Desfazer (Ctrl+Z)" disabled={!canUndo} onClick={() => act().undo()}>
        <Undo2 />
      </Button>
      <Button variant="ghost" size="icon" aria-label="Refazer (Ctrl+Shift+Z)" title="Refazer (Ctrl+Shift+Z)" disabled={!canRedo} onClick={() => act().redo()}>
        <Redo2 />
      </Button>

      <div className="ml-auto flex shrink-0 items-center gap-1.5">
        <Button variant="outline" size="sm" onClick={() => setPaletteOpen(true)} title="Editar as cores das cenas">
          <Palette /> {wide && 'Paleta'}
        </Button>
        <Button variant="outline" size="sm" disabled={nodeCount === 0} onClick={() => setResetOpen(true)} title="Limpar status e caminhos percorridos">
          <RotateCcw /> {wide && 'Reiniciar'}
        </Button>
        <Button
          size="sm"
          variant={executionMode ? 'default' : 'outline'}
          aria-pressed={executionMode}
          onClick={() => act().setExecutionMode(!executionMode)}
          title="Modo execução: trava a edição e mostra os controles de status em todas as cenas"
          className={cn(executionMode && 'bg-warning text-black hover:bg-warning/90')}
        >
          <Play /> {wide ? 'Modo execução' : 'Execução'}
        </Button>
      </div>

      <ResetFlowDialog open={resetOpen} onOpenChange={setResetOpen} onConfirm={(clear) => act().resetExecution(clear)} />
      <PaletteDialog open={paletteOpen} onOpenChange={setPaletteOpen} palette={palette} onChange={(p) => act().setPalette(p)} />
    </div>
  )
}
