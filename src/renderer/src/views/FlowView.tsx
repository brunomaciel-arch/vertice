import { useEffect, useState } from 'react'
import { ReactFlowProvider } from '@xyflow/react'
import { Loader2, Plus, Workflow } from 'lucide-react'
import { Button } from '@renderer/components/ui/button'
import { isEditableTarget } from '@renderer/components/flow/flow-actions'
import { FlowCanvas } from '@renderer/components/flow/FlowCanvas'
import { FlowInspector } from '@renderer/components/flow/FlowInspector'
import { FlowList } from '@renderer/components/flow/FlowList'
import { FlowToolbar } from '@renderer/components/flow/FlowToolbar'
import { useFlow } from '@renderer/store/flow-store'

function FlowViewInner(): JSX.Element {
  const activeId = useFlow((s) => s.activeFlowId)
  const loading = useFlow((s) => s.loading)
  const indexLoaded = useFlow((s) => s.indexLoaded)
  const hasFlows = useFlow((s) => s.index.flows.length > 0)
  const [listOpen, setListOpen] = useState(true)

  // Canvas shortcuts. Typing in inputs and editors keeps its own undo and delete behaviour.
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent): void {
      if (isEditableTarget(e.target) || document.querySelector('[role=dialog]')) return
      const mod = e.ctrlKey || e.metaKey
      const key = e.key.toLowerCase()
      const flow = useFlow.getState()
      if (!flow.activeFlowId) return
      if (!mod && (e.key === 'Delete' || e.key === 'Backspace')) {
        e.preventDefault()
        flow.deleteSelection()
      } else if (mod && key === 'z' && !e.shiftKey) {
        e.preventDefault()
        flow.undo()
      } else if (mod && (key === 'y' || (key === 'z' && e.shiftKey))) {
        e.preventDefault()
        flow.redo()
      } else if (e.key === 'Escape' && flow.drawerEntityId) {
        flow.setDrawerEntity(null)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  return (
    <div className="flex h-full">
      {(listOpen || !activeId) && <FlowList />}
      <div className="flex min-w-0 flex-1 flex-col">
        {activeId ? (
          <>
            <FlowToolbar listOpen={listOpen} onToggleList={() => setListOpen((v) => !v)} />
            <div className="min-h-0 flex-1">
              <FlowCanvas key={activeId} />
            </div>
          </>
        ) : loading || !indexLoaded ? (
          <div className="flex flex-1 items-center justify-center text-muted-foreground">
            <Loader2 className="size-6 animate-spin" />
          </div>
        ) : (
          <div className="tactical-grid flex flex-1 flex-col items-center justify-center gap-3 text-center text-muted-foreground">
            <Workflow className="size-10" />
            <p className="max-w-md">{hasFlows ? 'Escolha um fluxo na lista para abrir o canvas.' : 'Monte o mapa da aventura: cenas, testes, escolhas e o caminho que o grupo realmente seguiu na mesa.'}</p>
            {!hasFlows && (
              <Button onClick={() => void useFlow.getState().createFlow('Novo fluxo', null)}>
                <Plus /> Criar primeiro fluxo
              </Button>
            )}
          </div>
        )}
      </div>
      <FlowInspector />
    </div>
  )
}

export function FlowView(): JSX.Element {
  return (
    <ReactFlowProvider>
      <FlowViewInner />
    </ReactFlowProvider>
  )
}
