import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type Simulation, type SimulationLinkDatum, type SimulationNodeDatum } from 'd3-force'
import { CircleDashed, Maximize2, RefreshCw, Search, Share2 } from 'lucide-react'
import { Button } from '@renderer/components/ui/button'
import { Input } from '@renderer/components/ui/input'
import { EntityAvatar } from '@renderer/components/EntityAvatar'
import { ReferenceDrawer } from '@renderer/components/ReferenceDrawer'
import { ENTITY_TYPES, entitySearchText, matchesQuery, RELATION_CATEGORIES } from '@renderer/lib/entity-meta'
import { saveQueue } from '@renderer/lib/save-queue'
import { cn } from '@renderer/lib/utils'
import { useWorld } from '@renderer/store/world-store'
import type { Entity, EntityType, MentionEdge, RelationCategory } from '@shared/types'

export const TYPE_COLOR: Record<EntityType, string> = {
  character: '#b385ff',
  creature: '#ef476f',
  location: '#06d6a0',
  faction: '#f4a261',
  item: '#ffd166',
  concept: '#4cc9f0',
  custom: '#8d99ae'
}
export const CATEGORY_COLOR: Record<RelationCategory, string> = { social: '#4cc9f0', family: '#f78fb3', spatial: '#06d6a0', causal: '#f4a261' }
const MENTION_COLOR = '#a0a8c0'

interface GNode extends SimulationNodeDatum {
  id: string
  entity: Entity
  r: number
  color: string
  loose: boolean
}
interface GLink extends SimulationLinkDatum<GNode> {
  key: string
  kind: 'relation' | 'mention'
  category?: RelationCategory
  label: string
  source: GNode | string
  target: GNode | string
}
interface Transform {
  x: number
  y: number
  k: number
}

const endpoint = (v: GNode | string | number): GNode | null => (typeof v === 'object' ? v : null)

function themeColors(): { fg: string; muted: string; bg: string; primary: string } {
  const cs = getComputedStyle(document.documentElement)
  const v = (name: string): string => `hsl(${cs.getPropertyValue(name).trim().replace(/\s+/g, ', ')})`
  return { fg: v('--foreground'), muted: v('--muted-foreground'), bg: v('--background'), primary: v('--primary') }
}

export function GraphView(): JSX.Element {
  const worldId = useWorld((s) => s.worldId)
  const entities = useWorld((s) => s.entities)
  const openEntity = useWorld((s) => s.openEntity)
  const [mentions, setMentions] = useState<MentionEdge[]>([])
  const [types, setTypes] = useState<Set<EntityType>>(() => new Set(ENTITY_TYPES.map((t) => t.value)))
  const [categories, setCategories] = useState<Set<RelationCategory>>(() => new Set(RELATION_CATEGORIES.map((c) => c.value)))
  const [tag, setTag] = useState('')
  const [query, setQuery] = useState('')
  const [showRelations, setShowRelations] = useState(true)
  const [showMentions, setShowMentions] = useState(true)
  const [onlyLoose, setOnlyLoose] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(null)

  useEffect(() => {
    if (!worldId) return
    let cancelled = false
    void (async () => {
      await saveQueue.flushAll() // page bodies written a moment ago must be indexed
      try {
        const m = await window.api.links.mentionGraph(worldId)
        if (!cancelled) setMentions(m)
      } catch {
        if (!cancelled) setMentions([])
      }
    })()
    return () => {
      cancelled = true
    }
  }, [worldId])

  const allTags = useMemo(() => [...new Set(entities.flatMap((e) => e.tags))].sort((a, b) => a.localeCompare(b, 'pt-BR')), [entities])

  /** Loose ends: entities with no relation and no @mention in any direction. */
  const looseIds = useMemo(() => {
    const linked = new Set<string>()
    const ids = new Set(entities.map((e) => e.id))
    for (const e of entities)
      for (const r of e.relations)
        if (ids.has(r.targetEntityId) && r.targetEntityId !== e.id) {
          linked.add(e.id)
          linked.add(r.targetEntityId)
        }
    for (const m of mentions)
      if (ids.has(m.from) && ids.has(m.to)) {
        linked.add(m.from)
        linked.add(m.to)
      }
    return new Set(entities.filter((e) => !linked.has(e.id)).map((e) => e.id))
  }, [entities, mentions])

  const { gNodes, gLinks } = useMemo(() => {
    const visible = entities.filter((e) => types.has(e.type) && (!tag || e.tags.includes(tag)) && (!onlyLoose || looseIds.has(e.id)))
    const vis = new Set(visible.map((e) => e.id))
    const links: GLink[] = []
    if (showRelations)
      for (const e of visible)
        for (const r of e.relations)
          if (vis.has(r.targetEntityId) && r.targetEntityId !== e.id && categories.has(r.category))
            links.push({ key: `r:${e.id}>${r.targetEntityId}:${r.label}`, kind: 'relation', category: r.category, label: r.label, source: e.id, target: r.targetEntityId })
    if (showMentions) {
      const seen = new Set<string>()
      for (const m of mentions) {
        const k = `m:${m.from}>${m.to}`
        if (!vis.has(m.from) || !vis.has(m.to) || seen.has(k)) continue
        seen.add(k)
        links.push({ key: k, kind: 'mention', label: 'menciona', source: m.from, target: m.to })
      }
    }
    const degree = new Map<string, number>()
    for (const l of links) {
      degree.set(l.source as string, (degree.get(l.source as string) ?? 0) + 1)
      degree.set(l.target as string, (degree.get(l.target as string) ?? 0) + 1)
    }
    const nodes: GNode[] = visible.map((e) => ({
      id: e.id,
      entity: e,
      r: 6 + Math.min(18, Math.sqrt(degree.get(e.id) ?? 0) * 3.2),
      color: e.color ?? TYPE_COLOR[e.type],
      loose: looseIds.has(e.id)
    }))
    return { gNodes: nodes, gLinks: links }
  }, [entities, types, tag, onlyLoose, looseIds, showRelations, showMentions, categories, mentions])

  const matchIds = useMemo(() => {
    if (!query.trim()) return null
    return new Set(entities.filter((e) => matchesQuery(entitySearchText(e), query)).map((e) => e.id))
  }, [entities, query])

  const canvasRef = useRef<HTMLCanvasElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const simRef = useRef<Simulation<GNode, GLink> | null>(null)
  const nodesRef = useRef<GNode[]>([])
  const linksRef = useRef<GLink[]>([])
  const posRef = useRef(new Map<string, { x: number; y: number }>())
  const tRef = useRef<Transform>({ x: 0, y: 0, k: 1 })
  const hoverRef = useRef<string | null>(null)
  const interactedRef = useRef(false)
  const frameRef = useRef(0)
  const colorsRef = useRef(themeColors())
  const viewRef = useRef({ matchIds, selectedId })
  viewRef.current = { matchIds, selectedId }

  const draw = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const dpr = window.devicePixelRatio || 1
    const { x, y, k } = tRef.current
    const c = colorsRef.current
    const { matchIds: matches, selectedId: sel } = viewRef.current
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * x, dpr * y)

    const focusId = hoverRef.current ?? sel
    let focus: Set<string> | null = null
    if (focusId) {
      focus = new Set([focusId])
      for (const l of linksRef.current) {
        const s = endpoint(l.source)
        const t = endpoint(l.target)
        if (!s || !t) continue
        if (s.id === focusId) focus.add(t.id)
        if (t.id === focusId) focus.add(s.id)
      }
    }
    const lit = (id: string): boolean => (focus ? focus.has(id) : matches ? matches.has(id) : true)

    ctx.lineCap = 'round'
    for (const l of linksRef.current) {
      const s = endpoint(l.source)
      const t = endpoint(l.target)
      if (!s || !t || s.x === undefined || t.x === undefined) continue
      const on = focus ? s.id === focusId || t.id === focusId : matches ? matches.has(s.id) && matches.has(t.id) : true
      ctx.globalAlpha = on ? (focus ? 0.95 : 0.6) : 0.08
      ctx.strokeStyle = l.kind === 'mention' ? MENTION_COLOR : CATEGORY_COLOR[l.category!]
      ctx.lineWidth = (l.kind === 'mention' ? 1 : 1.6) / k
      ctx.setLineDash(l.kind === 'mention' ? [4 / k, 4 / k] : [])
      ctx.beginPath()
      ctx.moveTo(s.x, s.y!)
      ctx.lineTo(t.x, t.y!)
      ctx.stroke()
      // arrowhead at the target's border
      if (k > 0.35) {
        const dx = t.x - s.x
        const dy = t.y! - s.y!
        const len = Math.hypot(dx, dy) || 1
        const ux = dx / len
        const uy = dy / len
        const tipX = t.x - ux * (t.r + 2 / k)
        const tipY = t.y! - uy * (t.r + 2 / k)
        const size = 6 / k
        ctx.setLineDash([])
        ctx.fillStyle = ctx.strokeStyle
        ctx.beginPath()
        ctx.moveTo(tipX, tipY)
        ctx.lineTo(tipX - ux * size - uy * size * 0.5, tipY - uy * size + ux * size * 0.5)
        ctx.lineTo(tipX - ux * size + uy * size * 0.5, tipY - uy * size - ux * size * 0.5)
        ctx.closePath()
        ctx.fill()
      }
    }
    ctx.setLineDash([])

    // relation labels for the hovered/selected node
    if (focusId && k > 0.4) {
      ctx.font = `${11 / k}px Inter, system-ui, sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      for (const l of linksRef.current) {
        const s = endpoint(l.source)
        const t = endpoint(l.target)
        if (!s || !t || (s.id !== focusId && t.id !== focusId) || l.kind === 'mention') continue
        const mx = (s.x! + t.x!) / 2
        const my = (s.y! + t.y!) / 2
        ctx.globalAlpha = 0.9
        const w = ctx.measureText(l.label).width + 8 / k
        ctx.fillStyle = c.bg
        ctx.fillRect(mx - w / 2, my - 8 / k, w, 16 / k)
        ctx.fillStyle = CATEGORY_COLOR[l.category!]
        ctx.fillText(l.label, mx, my)
      }
    }

    for (const n of nodesRef.current) {
      if (n.x === undefined) continue
      const on = lit(n.id)
      ctx.globalAlpha = on ? 1 : 0.15
      ctx.beginPath()
      ctx.arc(n.x, n.y!, n.r, 0, Math.PI * 2)
      ctx.fillStyle = n.color
      ctx.fill()
      ctx.lineWidth = 2 / k
      ctx.strokeStyle = c.bg
      ctx.stroke()
      if (n.loose && !onlyLooseRef.current) {
        ctx.setLineDash([3 / k, 3 / k])
        ctx.strokeStyle = '#ffd166'
        ctx.lineWidth = 1.5 / k
        ctx.beginPath()
        ctx.arc(n.x, n.y!, n.r + 4 / k, 0, Math.PI * 2)
        ctx.stroke()
        ctx.setLineDash([])
      }
      if (n.id === sel || n.id === hoverRef.current) {
        ctx.strokeStyle = c.primary
        ctx.lineWidth = 3 / k
        ctx.beginPath()
        ctx.arc(n.x, n.y!, n.r + 3 / k, 0, Math.PI * 2)
        ctx.stroke()
      }
    }

    ctx.font = `${12 / k}px Inter, system-ui, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'top'
    for (const n of nodesRef.current) {
      if (n.x === undefined) continue
      const on = lit(n.id)
      const show = (focus && focus.has(n.id)) || (matches && matches.has(n.id)) || k > 0.85 || n.r * k > 14
      if (!show) continue
      ctx.globalAlpha = on ? 1 : 0.2
      ctx.lineWidth = 3 / k
      ctx.strokeStyle = c.bg
      ctx.strokeText(n.entity.name, n.x, n.y! + n.r + 3 / k)
      ctx.fillStyle = c.fg
      ctx.fillText(n.entity.name, n.x, n.y! + n.r + 3 / k)
    }
    ctx.globalAlpha = 1
  }, [])

  const onlyLooseRef = useRef(onlyLoose)
  onlyLooseRef.current = onlyLoose

  const schedule = useCallback(() => {
    if (frameRef.current) return
    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = 0
      draw()
    })
  }, [draw])

  const fit = useCallback(
    (animate = false) => {
      const wrap = wrapRef.current
      const ns = nodesRef.current.filter((n) => n.x !== undefined)
      if (!wrap || ns.length === 0) return
      const minX = Math.min(...ns.map((n) => n.x! - n.r))
      const maxX = Math.max(...ns.map((n) => n.x! + n.r))
      const minY = Math.min(...ns.map((n) => n.y! - n.r))
      const maxY = Math.max(...ns.map((n) => n.y! + n.r + 18))
      const w = wrap.clientWidth
      const h = wrap.clientHeight
      const k = Math.max(0.05, Math.min(2, Math.min(w / (maxX - minX + 80), h / (maxY - minY + 80))))
      const target = { k, x: w / 2 - ((minX + maxX) / 2) * k, y: h / 2 - ((minY + maxY) / 2) * k }
      if (!animate) {
        tRef.current = target
        schedule()
        return
      }
      const from = { ...tRef.current }
      const start = performance.now()
      const step = (now: number): void => {
        const p = Math.min(1, (now - start) / 300)
        const e = 1 - Math.pow(1 - p, 3)
        tRef.current = { x: from.x + (target.x - from.x) * e, y: from.y + (target.y - from.y) * e, k: from.k + (target.k - from.k) * e }
        draw()
        if (p < 1) requestAnimationFrame(step)
      }
      requestAnimationFrame(step)
    },
    [draw, schedule]
  )

  // (re)build the simulation whenever the visible graph changes; positions survive filter changes
  useEffect(() => {
    const nodes = gNodes.map((n) => {
      const p = posRef.current.get(n.id)
      return p ? { ...n, x: p.x, y: p.y } : { ...n }
    })
    const links = gLinks.map((l) => ({ ...l }))
    nodesRef.current = nodes
    linksRef.current = links
    const fresh = nodes.filter((n) => n.x === undefined).length
    simRef.current?.stop()
    const sim = forceSimulation<GNode, GLink>(nodes)
      .force(
        'link',
        forceLink<GNode, GLink>(links)
          .id((d) => d.id)
          .distance((l) => (l.kind === 'mention' ? 110 : 80))
          .strength((l) => (l.kind === 'mention' ? 0.15 : 0.45))
      )
      .force('charge', forceManyBody<GNode>().strength(-260).distanceMax(700))
      .force('x', forceX<GNode>(0).strength(0.045))
      .force('y', forceY<GNode>(0).strength(0.045))
      .force('collide', forceCollide<GNode>((n) => n.r + 6))
      .alpha(fresh > nodes.length / 3 ? 1 : 0.35)
      .alphaDecay(0.035)
      .on('tick', () => {
        for (const n of nodes) if (n.x !== undefined) posRef.current.set(n.id, { x: n.x, y: n.y! })
        schedule()
      })
      .on('end', () => {
        if (!interactedRef.current) {
          interactedRef.current = true
          fit(true)
        }
      })
    simRef.current = sim
    return () => {
      sim.stop()
    }
  }, [gNodes, gLinks, schedule, fit])

  useEffect(schedule, [matchIds, selectedId, onlyLoose, schedule])

  // canvas size + theme changes
  useEffect(() => {
    const canvas = canvasRef.current
    const wrap = wrapRef.current
    if (!canvas || !wrap) return
    const resize = (): void => {
      const dpr = window.devicePixelRatio || 1
      canvas.width = Math.max(1, Math.round(wrap.clientWidth * dpr))
      canvas.height = Math.max(1, Math.round(wrap.clientHeight * dpr))
      draw()
    }
    const ro = new ResizeObserver(resize)
    ro.observe(wrap)
    resize()
    const mo = new MutationObserver(() => {
      colorsRef.current = themeColors()
      draw()
    })
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-theme', 'style'] })
    return () => {
      ro.disconnect()
      mo.disconnect()
      cancelAnimationFrame(frameRef.current)
      frameRef.current = 0
    }
  }, [draw])

  const toWorld = (clientX: number, clientY: number): [number, number] => {
    const rect = canvasRef.current!.getBoundingClientRect()
    const t = tRef.current
    return [(clientX - rect.left - t.x) / t.k, (clientY - rect.top - t.y) / t.k]
  }
  const pick = (clientX: number, clientY: number): GNode | null => {
    const [wx, wy] = toWorld(clientX, clientY)
    const slack = 4 / tRef.current.k
    const ns = nodesRef.current
    for (let i = ns.length - 1; i >= 0; i--) {
      const n = ns[i]
      if (n.x !== undefined && Math.hypot(n.x - wx, n.y! - wy) <= n.r + slack) return n
    }
    return null
  }

  const gestureRef = useRef<{ kind: 'node' | 'pan'; node?: GNode; sx: number; sy: number; tx: number; ty: number; moved: boolean } | null>(null)

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>): void => {
    if (e.button !== 0 && e.button !== 1) return
    e.currentTarget.setPointerCapture(e.pointerId)
    interactedRef.current = true
    const n = e.button === 0 ? pick(e.clientX, e.clientY) : null
    gestureRef.current = { kind: n ? 'node' : 'pan', node: n ?? undefined, sx: e.clientX, sy: e.clientY, tx: tRef.current.x, ty: tRef.current.y, moved: false }
  }
  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>): void => {
    const g = gestureRef.current
    if (!g) {
      const n = pick(e.clientX, e.clientY)
      if ((n?.id ?? null) !== hoverRef.current) {
        hoverRef.current = n?.id ?? null
        e.currentTarget.style.cursor = n ? 'pointer' : 'grab'
        e.currentTarget.title = n ? `${n.entity.name}${n.loose ? ' (ponta solta)' : ''}` : ''
        schedule()
      }
      return
    }
    if (!g.moved && Math.hypot(e.clientX - g.sx, e.clientY - g.sy) < 4) return
    g.moved = true
    if (g.kind === 'pan') {
      tRef.current = { ...tRef.current, x: g.tx + e.clientX - g.sx, y: g.ty + e.clientY - g.sy }
      e.currentTarget.style.cursor = 'grabbing'
      schedule()
    } else if (g.node) {
      const [wx, wy] = toWorld(e.clientX, e.clientY)
      g.node.fx = wx
      g.node.fy = wy
      simRef.current?.alphaTarget(0.25).restart()
    }
  }
  const onPointerUp = (e: React.PointerEvent<HTMLCanvasElement>): void => {
    const g = gestureRef.current
    gestureRef.current = null
    if (!g) return
    if (g.node) {
      g.node.fx = null
      g.node.fy = null
      simRef.current?.alphaTarget(0)
    }
    if (!g.moved) setSelectedId(g.node ? g.node.id : null)
    e.currentTarget.style.cursor = g.node ? 'pointer' : 'grab'
  }
  const onWheel = (e: React.WheelEvent<HTMLCanvasElement>): void => {
    interactedRef.current = true
    const rect = e.currentTarget.getBoundingClientRect()
    const px = e.clientX - rect.left
    const py = e.clientY - rect.top
    const t = tRef.current
    const k = Math.max(0.05, Math.min(6, t.k * Math.exp(-e.deltaY * 0.0015)))
    tRef.current = { k, x: px - ((px - t.x) / t.k) * k, y: py - ((py - t.y) / t.k) * k }
    schedule()
  }

  const centerOn = (id: string): void => {
    setSelectedId(id)
    const n = nodesRef.current.find((x) => x.id === id)
    const wrap = wrapRef.current
    if (!n || n.x === undefined || !wrap) return
    const k = Math.max(tRef.current.k, 1)
    tRef.current = { k, x: wrap.clientWidth / 2 - n.x * k, y: wrap.clientHeight / 2 - n.y! * k }
    interactedRef.current = true
    schedule()
  }

  const reorganize = (): void => {
    posRef.current.clear()
    for (const n of nodesRef.current) {
      n.x = (Math.random() - 0.5) * 400
      n.y = (Math.random() - 0.5) * 400
      n.vx = 0
      n.vy = 0
    }
    interactedRef.current = false
    simRef.current?.alpha(1).restart()
  }

  const toggle = <T,>(set: Set<T>, v: T): Set<T> => {
    const next = new Set(set)
    if (next.has(v)) next.delete(v)
    else next.add(v)
    return next
  }

  const looseList = useMemo(() => entities.filter((e) => looseIds.has(e.id)).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')), [entities, looseIds])

  return (
    <div className="flex h-full">
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="grid gap-2 border-b px-3 py-2">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="mr-2 flex items-center gap-2 text-xl font-bold">
              <Share2 className="size-5" /> Grafo
            </h1>
            <div className="relative w-56">
              <Search className="pointer-events-none absolute left-2 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                aria-label="Destacar entidades"
                className="h-8 pl-7"
                placeholder="Destacar…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && matchIds) {
                    const first = gNodes.find((n) => matchIds.has(n.id))
                    if (first) centerOn(first.id)
                  }
                }}
              />
            </div>
            <select aria-label="Filtrar por tag" value={tag} onChange={(e) => setTag(e.target.value)} className="h-8 rounded-md border bg-background px-2 text-sm">
              <option value="">Todas as tags</option>
              {allTags.map((t) => (
                <option key={t} value={t}>
                  #{t}
                </option>
              ))}
            </select>
            <Button size="sm" variant={onlyLoose ? 'default' : 'outline'} aria-pressed={onlyLoose} onClick={() => setOnlyLoose((v) => !v)} title="Entidades sem nenhuma relação nem menção">
              <CircleDashed /> Só pontas soltas ({looseIds.size})
            </Button>
            <span className="ml-auto text-xs text-muted-foreground" aria-live="polite">
              {gNodes.length} entidade(s) · {gLinks.length} conexão(ões)
            </span>
            <Button size="sm" variant="ghost" onClick={reorganize} title="Recalcula o arranjo do zero">
              <RefreshCw /> Reorganizar
            </Button>
            <Button size="icon" variant="ghost" aria-label="Enquadrar grafo" title="Enquadrar grafo" onClick={() => fit(true)}>
              <Maximize2 />
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-muted-foreground">Tipos:</span>
            {ENTITY_TYPES.map((t) => {
              const on = types.has(t.value)
              const Icon = t.icon
              return (
                <button
                  key={t.value}
                  aria-pressed={on}
                  onClick={() => setTypes((s) => toggle(s, t.value))}
                  onDoubleClick={() => setTypes(new Set([t.value]))}
                  title="Clique para alternar; dois cliques para ver só este tipo"
                  className={cn('flex items-center gap-1 rounded-full border px-2 py-0.5', on ? 'bg-accent' : 'opacity-50')}
                >
                  <span className="size-2 rounded-full" style={{ background: TYPE_COLOR[t.value] }} />
                  <Icon className="size-3" /> {t.plural}
                </button>
              )
            })}
            <span className="mx-1 h-4 w-px bg-border" aria-hidden="true" />
            <button aria-pressed={showRelations} onClick={() => setShowRelations((v) => !v)} className={cn('rounded-full border px-2 py-0.5', showRelations ? 'bg-accent' : 'opacity-50')}>
              Relações
            </button>
            {RELATION_CATEGORIES.map((c) => {
              const on = categories.has(c.value) && showRelations
              return (
                <button
                  key={c.value}
                  aria-pressed={categories.has(c.value)}
                  disabled={!showRelations}
                  onClick={() => setCategories((s) => toggle(s, c.value))}
                  className={cn('flex items-center gap-1 rounded-full border px-2 py-0.5', on ? 'bg-accent' : 'opacity-50')}
                >
                  <span className="h-0.5 w-3 rounded" style={{ background: CATEGORY_COLOR[c.value] }} /> {c.label}
                </button>
              )
            })}
            <button aria-pressed={showMentions} onClick={() => setShowMentions((v) => !v)} className={cn('flex items-center gap-1 rounded-full border px-2 py-0.5', showMentions ? 'bg-accent' : 'opacity-50')}>
              <span className="w-3 border-t border-dashed" style={{ borderColor: MENTION_COLOR }} /> Menções @
            </button>
          </div>
        </div>
        <div ref={wrapRef} className="relative min-h-0 flex-1 overflow-hidden">
          <canvas
            ref={canvasRef}
            role="img"
            aria-label={`Grafo com ${gNodes.length} entidades e ${gLinks.length} conexões. Clique num nó para ver a ficha; dois cliques abrem na Wiki.`}
            className="absolute inset-0 h-full w-full touch-none"
            style={{ cursor: 'grab' }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={() => (gestureRef.current = null)}
            onPointerLeave={() => {
              if (!gestureRef.current && hoverRef.current) {
                hoverRef.current = null
                schedule()
              }
            }}
            onDoubleClick={(e) => {
              const n = pick(e.clientX, e.clientY)
              if (n) openEntity(n.id)
            }}
            onWheel={onWheel}
          />
          {entities.length === 0 && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-center text-muted-foreground">
              <p className="max-w-sm">Crie entidades na Wiki. Relações e menções @ aparecem aqui como conexões.</p>
            </div>
          )}
          {entities.length > 0 && gNodes.length === 0 && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-muted-foreground">
              <p>{onlyLoose ? 'Nenhuma ponta solta com esses filtros. Tudo está conectado!' : 'Nenhuma entidade com esses filtros.'}</p>
            </div>
          )}
        </div>
      </div>
      {selectedId && entities.some((e) => e.id === selectedId) ? (
        <ReferenceDrawer entityId={selectedId} onNavigate={centerOn} onClose={() => setSelectedId(null)} className="w-80 shrink-0 border-l" />
      ) : (
        <aside aria-label="Pontas soltas" className="hidden w-64 shrink-0 flex-col border-l lg:flex">
          <div className="border-b px-3 py-2">
            <h2 className="text-sm font-semibold">Pontas soltas ({looseList.length})</h2>
            <p className="text-[11px] text-muted-foreground">Sem relações nem menções @. Marcadas com anel tracejado no grafo.</p>
          </div>
          <ul className="min-h-0 flex-1 overflow-y-auto p-1.5">
            {looseList.length === 0 && <li className="px-2 py-4 text-center text-xs text-muted-foreground">Nenhuma. Tudo está conectado.</li>}
            {looseList.map((e) => (
              <li key={e.id}>
                <button className="flex w-full items-center gap-2 rounded-md px-1.5 py-1 text-left text-sm hover:bg-accent/60" onClick={() => centerOn(e.id)}>
                  <EntityAvatar entity={e} className="size-6" />
                  <span className="truncate">{e.name}</span>
                </button>
              </li>
            ))}
          </ul>
        </aside>
      )}
    </div>
  )
}
