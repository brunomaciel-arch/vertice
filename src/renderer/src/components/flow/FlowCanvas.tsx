import { useEffect, useMemo, useRef } from 'react'
import { Background, BackgroundVariant, ConnectionMode, Controls, MarkerType, MiniMap, ReactFlow, useReactFlow, useStore } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { useShallow } from 'zustand/react/shallow'
import { addImagesFromFiles, centerPosition, isEditableTarget } from '@renderer/components/flow/flow-actions'
import { nodeTypes } from '@renderer/components/flow/nodes'
import { edgeTypes } from '@renderer/components/flow/edges'
import { paletteColor, type FlowEdge, type FlowNode } from '@renderer/lib/flow-model'
import { useApp } from '@renderer/store/app-store'
import { useFlow } from '@renderer/store/flow-store'

const EDGE_DEFAULT = '#7d8aa6'
const EDGE_TRAVELED = '#f4a261'

function toDisplayEdge(e: FlowEdge): FlowEdge {
  const traveled = e.data?.traveled === true
  const color = e.data?.color ?? (traveled ? EDGE_TRAVELED : EDGE_DEFAULT)
  return {
    ...e,
    type: 'flow',
    animated: traveled,
    interactionWidth: 26,
    markerEnd: { type: MarkerType.ArrowClosed, color, width: 18, height: 18 },
    style: { stroke: color, strokeWidth: traveled ? 3 : 2, ...(traveled ? { strokeDasharray: '9 6' } : {}) },
    labelStyle: { fill: 'hsl(var(--foreground))', fontSize: 12, fontWeight: 600 },
    labelBgStyle: { fill: 'hsl(var(--card))', fillOpacity: 0.95 },
    labelBgPadding: [6, 3],
    labelBgBorderRadius: 4,
    className: traveled ? 'traveled' : undefined
  } as FlowEdge
}

/**
 * How much smaller than real size the canvas is drawn (1 when zoomed in, up to 3 when zoomed far out).
 * Ports, border grab zones and the connection magnet are multiplied by it, so they keep the same size on screen
 * at any zoom. Quantized so the canvas only re-renders on meaningful zoom changes.
 */
const zoomCompensation = (s: { transform: [number, number, number] }): number => Math.round(Math.min(3, Math.max(1, 1 / s.transform[2])) * 20) / 20

/**
 * `embedded`: the canvas inside the "Fluxo" panel of the virtual table. Its camera is its own (the Flow view keeps
 * the saved one), there is no minimap, and pasting only adds images while the panel has the focus.
 */
export function FlowCanvas({ embedded = false }: { embedded?: boolean }): JSX.Element {
  const boxRef = useRef<HTMLDivElement>(null)
  const rf = useReactFlow<FlowNode, FlowEdge>()
  const inv = useStore(zoomCompensation)
  const theme = useApp((s) => s.theme)
  const { nodes, edges, executionMode, viewport, focusNodeId, palette } = useFlow(
    useShallow((s) => ({ nodes: s.nodes, edges: s.edges, executionMode: s.executionMode, viewport: s.viewport, focusNodeId: s.focusNodeId, palette: s.palette }))
  )
  const act = useFlow.getState

  // Frames can only be dragged by their header, so dragging inside a frame still pans the canvas.
  const displayNodes = useMemo(() => nodes.map((n) => (n.type === 'frame' ? ({ ...n, dragHandle: '.frame-drag' } as FlowNode) : n)), [nodes])
  const displayEdges = useMemo(() => edges.map(toDisplayEdge), [edges])

  // "Seguir caminho": center the camera on the requested node.
  useEffect(() => {
    if (!focusNodeId) return
    void rf.fitView({ nodes: [{ id: focusNodeId }], duration: 350, maxZoom: 1.1, padding: 0.8 })
    act().clearFocus()
  }, [focusNodeId, rf, act])

  // Pasting an image (screenshot, copied file) drops it into the canvas as an Image node.
  useEffect(() => {
    function onPaste(e: ClipboardEvent): void {
      if (isEditableTarget(e.target)) return
      if (embedded && !boxRef.current?.contains(document.activeElement)) return
      const files = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith('image/'))
      if (files.length === 0) return
      e.preventDefault()
      void addImagesFromFiles(files, centerPosition(rf), false)
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [rf, embedded])

  return (
    <div
      ref={boxRef}
      className="h-full w-full"
      style={{ '--flow-inv': inv } as React.CSSProperties}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) e.preventDefault()
      }}
      onDrop={(e) => {
        const files = Array.from(e.dataTransfer.files)
        if (files.length === 0) return
        e.preventDefault()
        void addImagesFromFiles(files, rf.screenToFlowPosition({ x: e.clientX, y: e.clientY }), true)
      }}
    >
      <ReactFlow<FlowNode, FlowEdge>
        nodes={displayNodes}
        edges={displayEdges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={(c) => act().onNodesChange(c)}
        onEdgesChange={(c) => act().onEdgesChange(c)}
        onConnect={(c) => act().onConnect(c)}
        onNodeDragStart={() => act().beginInteraction()}
        onNodeDragStop={(_e, node) => act().reparentAfterDrag(node.id)}
        onMoveEnd={(_e, vp) => !embedded && act().setViewport(vp)}
        onDoubleClick={(e) => {
          if ((e.target as HTMLElement).closest('.react-flow__pane') && !executionMode) act().addNode('scene', rf.screenToFlowPosition({ x: e.clientX - 150, y: e.clientY - 40 }))
        }}
        deleteKeyCode={null}
        zoomOnDoubleClick={false}
        connectionMode={ConnectionMode.Loose}
        connectionRadius={36 * inv}
        nodesDraggable={!executionMode}
        nodesConnectable={!executionMode}
        selectionOnDrag={false}
        multiSelectionKeyCode="Shift"
        minZoom={0.1}
        maxZoom={2}
        defaultViewport={(!embedded && viewport) || { x: 40, y: 40, zoom: 0.9 }}
        fitView={embedded || !viewport}
        fitViewOptions={{ padding: 0.3, maxZoom: 1 }}
        colorMode={theme}
        proOptions={{ hideAttribution: true }}
        aria-label="Canvas do fluxo de campanha"
      >
        <Background variant={BackgroundVariant.Dots} gap={24} size={1.5} />
        <Controls showInteractive={false} position="bottom-left" />
        {!embedded && (
        <MiniMap
          pannable
          zoomable
          position="bottom-right"
          ariaLabel="Minimapa do fluxo"
          nodeColor={(n) => {
            const node = n as FlowNode
            const base = node.type === 'scene' ? paletteColor(palette, node.data.colorId) : node.type === 'check' ? '#f4a261' : node.type === 'note' ? node.data.color : node.type === 'frame' ? node.data.tint : '#8d99ae'
            const status = node.type === 'scene' || node.type === 'check' ? node.data.status : 'pending'
            if (status === 'discarded') return '#454c5f'
            if (status === 'done') return `${base}77`
            return base
          }}
          nodeStrokeColor={(n) => {
            const node = n as FlowNode
            return (node.type === 'scene' || node.type === 'check') && node.data.status === 'current' ? '#ffd166' : 'transparent'
          }}
          nodeStrokeWidth={6}
          maskColor="hsl(var(--background) / 0.7)"
          style={{ backgroundColor: 'hsl(var(--card))', width: 168, height: 112 }}
        />
        )}
      </ReactFlow>
    </div>
  )
}
