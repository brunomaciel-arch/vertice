import dagre from '@dagrejs/dagre'
import type { FlowEdge, FlowNode } from '@renderer/lib/flow-model'

export type LayoutDirection = 'LR' | 'TB'

const DEFAULT_SIZE: Record<string, { w: number; h: number }> = {
  scene: { w: 300, h: 190 },
  check: { w: 260, h: 150 },
  note: { w: 240, h: 90 },
  image: { w: 320, h: 220 },
  frame: { w: 520, h: 340 }
}

const FRAME_PAD = 40
const FRAME_HEADER = 44

function sizeOf(n: FlowNode): { w: number; h: number } {
  const d = DEFAULT_SIZE[n.type ?? 'scene']
  return { w: n.measured?.width ?? n.width ?? d.w, h: n.measured?.height ?? n.height ?? d.h }
}

interface Item {
  id: string
  w: number
  h: number
}

function layoutGroup(items: Item[], links: Array<[string, string]>, direction: LayoutDirection): { pos: Map<string, { x: number; y: number }>; width: number; height: number } {
  const g = new dagre.graphlib.Graph()
  g.setGraph({ rankdir: direction, nodesep: 60, ranksep: 100, marginx: 0, marginy: 0 })
  g.setDefaultEdgeLabel(() => ({}))
  const known = new Set(items.map((i) => i.id))
  for (const it of items) g.setNode(it.id, { width: it.w, height: it.h })
  const seen = new Set<string>()
  for (const [a, b] of links) {
    if (a === b || !known.has(a) || !known.has(b) || seen.has(`${a}>${b}`)) continue
    seen.add(`${a}>${b}`)
    g.setEdge(a, b)
  }
  dagre.layout(g)

  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  const raw = new Map<string, { x: number; y: number }>()
  for (const it of items) {
    const p = g.node(it.id)
    const x = p.x - it.w / 2
    const y = p.y - it.h / 2
    raw.set(it.id, { x, y })
    minX = Math.min(minX, x)
    minY = Math.min(minY, y)
    maxX = Math.max(maxX, x + it.w)
    maxY = Math.max(maxY, y + it.h)
  }
  const pos = new Map<string, { x: number; y: number }>()
  for (const [id, p] of raw) pos.set(id, { x: p.x - minX, y: p.y - minY })
  return { pos, width: Number.isFinite(maxX) ? maxX - minX : 0, height: Number.isFinite(maxY) ? maxY - minY : 0 }
}

/**
 * Automatic layout that respects frames: nodes inside a frame are arranged inside it (and the frame is resized to fit),
 * then frames and free nodes are arranged together. Notes docked into scenes are part of the scene node, so they
 * can never be separated from it.
 */
export function autoLayout(nodes: FlowNode[], edges: FlowEdge[], direction: LayoutDirection, adjustHandles: boolean): { nodes: FlowNode[]; edges: FlowEdge[] } {
  if (nodes.length === 0) return { nodes, edges }
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const topOf = (id: string): string => byId.get(id)?.parentId ?? id

  const next = new Map<string, FlowNode>()
  const frameSize = new Map<string, { w: number; h: number }>()

  for (const frame of nodes.filter((n) => n.type === 'frame')) {
    const children = nodes.filter((n) => n.parentId === frame.id)
    if (children.length === 0) {
      frameSize.set(frame.id, sizeOf(frame))
      continue
    }
    const ids = new Set(children.map((c) => c.id))
    const links = edges.filter((e) => ids.has(e.source) && ids.has(e.target)).map((e) => [e.source, e.target] as [string, string])
    const { pos, width, height } = layoutGroup(children.map((c) => ({ id: c.id, ...sizeOf(c) })), links, direction)
    for (const c of children) {
      const p = pos.get(c.id)!
      next.set(c.id, { ...c, position: { x: p.x + FRAME_PAD, y: p.y + FRAME_PAD + FRAME_HEADER } } as FlowNode)
    }
    const size = { w: Math.max(240, width + FRAME_PAD * 2), h: Math.max(160, height + FRAME_PAD * 2 + FRAME_HEADER) }
    frameSize.set(frame.id, size)
    next.set(frame.id, { ...frame, width: size.w, height: size.h } as FlowNode)
  }

  const top = nodes.filter((n) => !n.parentId)
  const items: Item[] = top.map((n) => (n.type === 'frame' ? { id: n.id, w: frameSize.get(n.id)!.w, h: frameSize.get(n.id)!.h } : { id: n.id, ...sizeOf(n) }))
  const links = edges.map((e) => [topOf(e.source), topOf(e.target)] as [string, string])
  const { pos } = layoutGroup(items, links, direction)

  // keep the diagram where it was instead of jumping to the origin
  const originX = Math.min(...top.map((n) => n.position.x))
  const originY = Math.min(...top.map((n) => n.position.y))
  for (const n of top) {
    const p = pos.get(n.id)!
    const base = next.get(n.id) ?? n
    next.set(n.id, { ...base, position: { x: Math.round(p.x + originX), y: Math.round(p.y + originY) } } as FlowNode)
  }

  const outputs = direction === 'LR' ? 'right' : 'bottom'
  const laidOut = nodes.map((n) => {
    const placed = next.get(n.id) ?? n
    return adjustHandles && placed.type === 'check' ? ({ ...placed, data: { ...placed.data, outputDirection: outputs } } as FlowNode) : placed
  })
  const handled = adjustHandles
    ? edges.map((e) => {
        const source = byId.get(e.source)
        const fromCheckOutput = source?.type === 'check' && (e.sourceHandle === 'success' || e.sourceHandle === 'fail')
        return { ...e, sourceHandle: fromCheckOutput ? e.sourceHandle : direction === 'LR' ? 'right' : 'bottom', targetHandle: direction === 'LR' ? 'left' : 'top' }
      })
    : edges
  // manual bends were drawn for the old positions
  const straightened = handled.map((e) => {
    if (!e.data?.bend) return e
    const { bend: _old, ...data } = e.data // eslint-disable-line @typescript-eslint/no-unused-vars
    return { ...e, data } as FlowEdge
  })
  return { nodes: laidOut, edges: straightened }
}
