import { memo, useRef } from 'react'
import { BaseEdge, EdgeLabelRenderer, getBezierPath, getSmoothStepPath, getStraightPath, Position, useReactFlow, type EdgeProps } from '@xyflow/react'
import type { FlowEdge } from '@renderer/lib/flow-model'
import { useFlow } from '@renderer/store/flow-store'

const DIR: Record<Position, [number, number]> = {
  [Position.Left]: [-1, 0],
  [Position.Right]: [1, 0],
  [Position.Top]: [0, -1],
  [Position.Bottom]: [0, 1]
}

/** A smooth curve that leaves and enters along the ports' directions and passes through the bend point. */
function curveThrough(sx: number, sy: number, sp: Position, bx: number, by: number, tx: number, ty: number, tp: Position): string {
  const reach = (ax: number, ay: number, cx: number, cy: number): number => Math.min(160, Math.max(24, Math.hypot(cx - ax, cy - ay) * 0.45))
  const k1 = reach(sx, sy, bx, by)
  const k2 = reach(bx, by, tx, ty)
  const [dsx, dsy] = DIR[sp]
  const [dtx, dty] = DIR[tp]
  // tangent at the bend follows the general direction of the line
  const mx = (tx - sx) * 0.22
  const my = (ty - sy) * 0.22
  return `M${sx},${sy} C${sx + dsx * k1},${sy + dsy * k1} ${bx - mx},${by - my} ${bx},${by} C${bx + mx},${by + my} ${tx + dtx * k2},${ty + dty * k2} ${tx},${ty}`
}

/**
 * Connection line with four styles (curve, orthogonal, straight, right-angle steps). When selected it shows a
 * handle in the middle: dragging it bends the line (the offset is stored, so it follows when the cards move);
 * a double click on it returns to the automatic route.
 */
export const FlowEdgeView = memo(function FlowEdgeView(props: EdgeProps<FlowEdge>): JSX.Element {
  const { id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data, selected, markerEnd, style, label, labelStyle, labelBgStyle, labelBgPadding, labelBgBorderRadius, interactionWidth } = props
  const rf = useReactFlow()
  const executionMode = useFlow((s) => s.executionMode)
  const dragging = useRef(false)
  const lineStyle = data?.lineStyle ?? 'curve'
  const bend = data?.bend
  const midX = (sourceX + targetX) / 2
  const midY = (sourceY + targetY) / 2
  const bx = midX + (bend?.dx ?? 0)
  const by = midY + (bend?.dy ?? 0)

  let path: string
  let lx: number
  let ly: number
  if (lineStyle === 'straight') {
    if (bend) {
      path = `M${sourceX},${sourceY} L${bx},${by} L${targetX},${targetY}`
      ;[lx, ly] = [bx, by]
    } else [path, lx, ly] = getStraightPath({ sourceX, sourceY, targetX, targetY })
  } else if (lineStyle === 'orthogonal' || lineStyle === 'step') {
    ;[path, lx, ly] = getSmoothStepPath({
      sourceX,
      sourceY,
      targetX,
      targetY,
      sourcePosition,
      targetPosition,
      borderRadius: lineStyle === 'step' ? 0 : 10,
      ...(bend ? { centerX: bx, centerY: by } : {})
    })
  } else if (bend) {
    path = curveThrough(sourceX, sourceY, sourcePosition, bx, by, targetX, targetY, targetPosition)
    ;[lx, ly] = [bx, by]
  } else [path, lx, ly] = getBezierPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition })

  // the handle sits where the bend is (or where it would start for an automatic route)
  const hx = bend ? bx : lx
  const hy = bend ? by : ly

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (e.button !== 0) return
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    dragging.current = false
  }
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
    const p = rf.screenToFlowPosition({ x: e.clientX, y: e.clientY })
    if (!dragging.current) {
      dragging.current = true
      useFlow.getState().beginInteraction()
    }
    useFlow.getState().updateEdgeSilently(id, { bend: { dx: Math.round(p.x - midX), dy: Math.round(p.y - midY) } })
  }
  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
    dragging.current = false
  }

  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        markerEnd={markerEnd}
        style={style}
        interactionWidth={interactionWidth}
        label={label}
        labelX={lx}
        labelY={ly}
        labelStyle={labelStyle}
        labelShowBg
        labelBgStyle={labelBgStyle}
        labelBgPadding={labelBgPadding}
        labelBgBorderRadius={labelBgBorderRadius}
      />
      {selected && !executionMode && (
        <EdgeLabelRenderer>
          <div
            role="slider"
            aria-label="Ajustar o caminho da conexão"
            aria-valuetext={bend ? 'Caminho ajustado' : 'Caminho automático'}
            title="Arraste para ajustar o caminho · dois cliques: caminho automático"
            data-edge-bend={id}
            className="nodrag nopan absolute size-3.5 cursor-move rounded-full border-2 border-background bg-primary shadow-md ring-2 ring-primary/40"
            style={{ transform: `translate(-50%, -50%) translate(${hx}px, ${hy}px) scale(var(--flow-inv, 1))`, pointerEvents: 'all' }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onDoubleClick={(e) => {
              e.stopPropagation()
              if (bend) useFlow.getState().updateEdge(id, { data: { bend: undefined } })
            }}
          />
        </EdgeLabelRenderer>
      )}
    </>
  )
})

export const edgeTypes = { flow: FlowEdgeView }
