import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import type { FogOp, TrailStroke, VttDrawing, VttScene, VttTemplate, VttToken, VttWall } from '@shared/types'
import { connectedWalls, distToSegment, formatUnits, measure, snap } from '@renderer/lib/vtt-geometry'
import { pinPlayersView, sendPing, sendRuler, sendTrails, setGmView, tableForPlayers } from '@renderer/lib/vtt-sync'
import { hitDrawing, pointInTemplate, simplifyStroke, templateHandle } from '@renderer/lib/vtt-shapes'
import { TRAIL_LIFE } from './MarksLayer'
import { resolveScene, tokenFromEntity } from '@renderer/lib/vtt-tokens'
import { deleteSelection } from '@renderer/lib/vtt-selection'
import { NO_SELECTION, selectionSize, useVtt, type VttSelection } from '@renderer/store/vtt-store'
import { useSheets } from '@renderer/store/sheets-store'
import { useTable } from '@renderer/store/table-store'
import { useWorld } from '@renderer/store/world-store'
import { TheaterStage, VttStage, type Camera, type Ping } from './VttStage'
import { SelectionPopup } from './SelectionPopup'
import { activeLayout, withLayout } from '@shared/vtt-model'

export const ENTITY_DRAG_TYPE = 'application/x-vertice-entity'
const MIN_Z = 0.03
const MAX_Z = 8
const uid = (): string => globalThis.crypto.randomUUID()

/** Fields where keys type text (checkboxes, sliders and buttons do not count: shortcuts keep working on them). */
export function isTypingTarget(el: HTMLElement | null): boolean {
  if (!el) return false
  if (el.isContentEditable || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') return true
  if (el.tagName !== 'INPUT') return false
  return !['checkbox', 'radio', 'range', 'button', 'submit', 'reset', 'color', 'file'].includes((el as HTMLInputElement).type)
}

/** Topmost fog area under a map point (the last painted wins, as on screen). */
function fogAt(ops: FogOp[], x: number, y: number): FogOp | null {
  for (let i = ops.length - 1; i >= 0; i--) {
    const o = ops[i]
    if (o.shape === 'rect') {
      const [x0, y0, x1, y1] = o.points
      if (x >= Math.min(x0, x1) && x <= Math.max(x0, x1) && y >= Math.min(y0, y1) && y <= Math.max(y0, y1)) return o
    } else if (o.points.length === 2) {
      if (Math.hypot(x - o.points[0], y - o.points[1]) <= o.radius) return o
    } else {
      for (let k = 2; k < o.points.length; k += 2)
        if (distToSegment(x, y, [o.points[k - 2], o.points[k - 1], o.points[k], o.points[k + 1]]) <= o.radius) return o
    }
  }
  return null
}

type Moving = {
  tokens: Array<{ id: string; x: number; y: number }>
  lights: Array<{ id: string; x: number; y: number }>
  walls: Array<{ id: string; c: VttWall['c'] }>
  templates: Array<{ id: string; x: number; y: number }>
  drawings: Array<{ id: string; points: number[] }>
}
type Gesture =
  | { kind: 'pan'; sx: number; sy: number; cx: number; cy: number }
  | ({ kind: 'move'; sx: number; sy: number; moved: boolean; key: string; collapse: Hit | null; lead: VttToken | null; card?: boolean } & Moving)
  | { kind: 'box'; sx: number; sy: number; x0: number; y0: number; x1: number; y1: number; base: VttSelection; moved: boolean }
  | { kind: 'fog'; op: FogOp; sx: number; sy: number; moved: boolean; wx: number; wy: number; add: boolean }
  | { kind: 'ruler'; sx: number; sy: number; moved: boolean; started: boolean }
  | { kind: 'calibrate'; x0: number; y0: number; x1: number; y1: number }
  | { kind: 'aoe'; tpl: VttTemplate; sx: number; sy: number; moved: boolean }
  | { kind: 'aim'; id: string; card?: boolean }
  | { kind: 'draw'; stroke: VttDrawing }
  | { kind: 'trail' }

/** Something under the cursor that the select tool can pick. */
type Hit = { kind: 'tokens' | 'walls' | 'lights' | 'templates' | 'drawings'; id: string; door?: boolean }

/** Screen-pixel pick radii: door handles and lights are small, so they get generous targets. */
const DOOR_HIT = 12
const LIGHT_HIT = 16
const WALL_HIT = 8
const DRAG_THRESHOLD = 4
const MULTI_CLICK_MS = 450

/** GM stage: camera, tools and drops. Changes go through useVtt().mutate (undo + autosave + players sync). */
export function VttCanvas({ worldId, scene, onOpenEntity }: { worldId: string; scene: VttScene; onOpenEntity: (entityId: string) => void }): JSX.Element {
  const tool = useVtt((s) => s.tool)
  const selection = useVtt((s) => s.selection)
  const fogBrush = useVtt((s) => s.fogBrush)
  const entities = useWorld((s) => s.entities)
  const boxRef = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [cam, setCam] = useState<Camera>({ x: 0, y: 0, z: 1 })
  const camRef = useRef(cam)
  camRef.current = cam
  const gesture = useRef<Gesture | null>(null)
  const [draftFog, setDraftFog] = useState<FogOp | null>(null)
  const [draftTemplate, setDraftTemplate] = useState<VttTemplate | null>(null)
  const [draftDrawing, setDraftDrawing] = useState<VttDrawing | null>(null)
  const [trails, setTrails] = useState<TrailStroke[]>([])
  /** Laser pointer: points with their timestamps; a frame loop ages them and mirrors them to the players. */
  const trailData = useRef<Array<{ id: string; color: string; width: number; pts: number[] }>>([])
  const trailLoop = useRef<number | null>(null)
  const [ruler, setRuler] = useState<{ points: number[]; label: string } | null>(null)
  const [draftWall, setDraftWall] = useState<number[] | null>(null)
  const [calib, setCalib] = useState<number[] | null>(null)
  const [pings, setPings] = useState<Ping[]>([])
  const [box, setBox] = useState<number[] | null>(null)
  const [panning, setPanning] = useState(false)
  /** Token under the pointer: set by the token's own pointerdown, read by the stage handler right after (bubbling). */
  const tokenHit = useRef<VttToken | null>(null)
  const rightHit = useRef<VttToken | null>(null)
  const lastClick = useRef<{ id: string; n: number; t: number; x: number; y: number } | null>(null)
  const altDown = useRef(false)
  // the selection card hides while something is being dragged
  const [busy, setBusy] = useState(false)
  const v = useVtt.getState

  // resolved scene: linked tokens show live name / avatar / bars / conditions
  const docs = useSheets((s) => s.docs)
  const table = useTable((s) => s.table)
  const shown = useMemo(() => resolveScene(scene), [scene, entities, docs, table.entityConditions]) // eslint-disable-line react-hooks/exhaustive-deps
  const conditionIcons = tableForPlayers(table).icons

  useEffect(() => {
    const el = boxRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }))
    ro.observe(el)
    setSize({ w: el.clientWidth, h: el.clientHeight })
    return () => ro.disconnect()
  }, [scene.mode])

  const fit = useCallback(() => {
    const el = boxRef.current
    if (!el) return
    const w = el.clientWidth
    const h = el.clientHeight
    const rect = scene.mapWidth > 0 ? { x: 0, y: 0, w: scene.mapWidth, h: scene.mapHeight } : { x: -scene.grid.size * 8, y: -scene.grid.size * 5, w: scene.grid.size * 16, h: scene.grid.size * 10 }
    const z = Math.min(MAX_Z, Math.max(MIN_Z, Math.min(w / rect.w, h / rect.h) * 0.95))
    setCam({ z, x: w / 2 - (rect.x + rect.w / 2) * z, y: h / 2 - (rect.y + rect.h / 2) * z })
  }, [scene.mapWidth, scene.mapHeight, scene.grid.size])

  // frame the map when a scene opens or its map changes
  useEffect(() => {
    const t = setTimeout(fit, 0)
    return () => clearTimeout(t)
  }, [scene.id, scene.mapPath, fit])

  useEffect(() => {
    if (size.w > 0) setGmView({ x: -cam.x / cam.z, y: -cam.y / cam.z, w: size.w / cam.z, h: size.h / cam.z })
  }, [cam, size])

  // fit request from the toolbar
  useEffect(() => {
    const onFit = (): void => fit()
    window.addEventListener('vtt:fit', onFit)
    return () => window.removeEventListener('vtt:fit', onFit)
  }, [fit])

  const toWorld = (clientX: number, clientY: number): [number, number] => {
    const r = boxRef.current!.getBoundingClientRect()
    const c = camRef.current
    return [(clientX - r.left - c.x) / c.z, (clientY - r.top - c.y) / c.z]
  }

  // wheel zoom at the cursor (non-passive)
  useEffect(() => {
    const el = boxRef.current
    if (!el) return
    const onWheel = (e: WheelEvent): void => {
      e.preventDefault()
      const r = el.getBoundingClientRect()
      const px = e.clientX - r.left
      const py = e.clientY - r.top
      setCam((c) => {
        const z = Math.min(MAX_Z, Math.max(MIN_Z, c.z * Math.exp(-e.deltaY * 0.0015)))
        return { z, x: px - ((px - c.x) / c.z) * z, y: py - ((py - c.y) / c.z) * z }
      })
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [scene.mode])

  const ping = (x: number, y: number): void => {
    const id = uid()
    setPings((p) => [...p, { id, x, y, color: '#ffd166' }])
    setTimeout(() => setPings((p) => p.filter((q) => q.id !== id)), 2600)
    sendPing(x, y, '#ffd166')
  }

  const rulerLabel = (pts: number[]): string => {
    const fmt = (m: { cells: number; units: number }): string =>
      scene.grid.type === 'none' ? formatUnits(m.units, scene.grid.unit) : `${formatUnits(m.units, scene.grid.unit)} · ${m.cells} casa${m.cells === 1 ? '' : 's'}`
    const total = fmt(measure(scene.grid, pts))
    // with waypoints: the total plus the segment being drawn
    if (pts.length <= 4) return total
    return `${total} (trecho: ${formatUnits(measure(scene.grid, pts.slice(-4)).units, scene.grid.unit)})`
  }

  /*
   * Ruler with waypoints. Drag = one measurement (A→B) that fades out. Click = start; every further click adds a
   * waypoint and the total keeps adding up; double click, right click or Enter ends; Backspace removes the last
   * point; Esc clears.
   */
  const rulerPath = useRef<number[] | null>(null)
  const rulerCursor = useRef<[number, number] | null>(null)
  const rulerPoint = (wx: number, wy: number): [number, number] => (scene.grid.type === 'none' ? [wx, wy] : snap(scene.grid, wx, wy, 1))
  const showRuler = (pts: number[]): void => {
    const label = rulerLabel(pts)
    setRuler({ points: pts, label })
    sendRuler(pts, label)
  }
  const rulerWithCursor = (): number[] => {
    const path = rulerPath.current ?? []
    const c = rulerCursor.current
    return c ? [...path, c[0], c[1]] : path.length === 2 ? [...path, ...path] : path
  }
  const clearRuler = (): void => {
    rulerPath.current = null
    rulerCursor.current = null
    setRuler(null)
    sendRuler(null, '')
  }
  const fadeTimer = useRef<number | undefined>(undefined)
  const finishRuler = (): void => {
    if (!rulerPath.current) return
    // the point under the mouse closes the path (already there after a double click)
    const path = rulerWithCursor()
    const n = path.length
    if (n >= 4 && path[n - 1] === path[n - 3] && path[n - 2] === path[n - 4]) path.splice(n - 2, 2)
    rulerPath.current = null
    rulerCursor.current = null
    if (path.length >= 4) showRuler(path)
    window.clearTimeout(fadeTimer.current)
    fadeTimer.current = window.setTimeout(() => {
      if (!rulerPath.current) {
        setRuler(null)
        sendRuler(null, '')
      }
    }, 2500)
  }
  // leaving the ruler tool ends any measurement in progress
  useEffect(() => {
    if (tool !== 'ruler' && rulerPath.current) clearRuler()
  }, [tool]) // eslint-disable-line react-hooks/exhaustive-deps

  /** Distance a dragged token has travelled (start → where it would land). Shown to the players unless hidden. */
  const showDragDistance = (t: VttToken, x: number, y: number, final: boolean): void => {
    const [ax, ay] = snap(scene.grid, t.x, t.y, t.size)
    const [bx, by] = final ? [x, y] : snap(scene.grid, x, y, t.size)
    const pts = [ax, ay, bx, by]
    const label = rulerLabel(pts)
    setRuler({ points: pts, label })
    if (!t.hidden) sendRuler(pts, label)
  }

  const finishWall = (): void => {
    setDraftWall(null)
  }

  const snapPoint = (x: number, y: number, free: boolean): [number, number] => {
    if (free || scene.grid.type !== 'square') return [x, y]
    const s = scene.grid.size
    const sx = scene.grid.offsetX + Math.round((x - scene.grid.offsetX) / (s / 2)) * (s / 2)
    const sy = scene.grid.offsetY + Math.round((y - scene.grid.offsetY) / (s / 2)) * (s / 2)
    return Math.hypot(sx - x, sy - y) < s * 0.2 ? [sx, sy] : [x, y]
  }

  /** What the select tool would pick at a map point (door handle → free light → token → wall). */
  const pick = (wx: number, wy: number, token: VttToken | null): Hit | null => {
    const z = camRef.current.z
    let best: Hit | null = null
    let bestD = Infinity
    for (const w of scene.walls) {
      if (!w.door) continue
      const d = Math.hypot((w.c[0] + w.c[2]) / 2 - wx, (w.c[1] + w.c[3]) / 2 - wy) * z
      if (d < DOOR_HIT && d < bestD) [best, bestD] = [{ kind: 'walls', id: w.id, door: true }, d]
    }
    if (best) return best
    for (const l of scene.lights) {
      if (l.tokenId) continue
      const d = Math.hypot(l.x - wx, l.y - wy) * z
      if (d < LIGHT_HIT && d < bestD) [best, bestD] = [{ kind: 'lights', id: l.id }, d]
    }
    if (best) return best
    if (token) return { kind: 'tokens', id: token.id }
    for (const w of scene.walls) {
      const d = distToSegment(wx, wy, w.c) * z
      if (d < WALL_HIT && d < bestD) [best, bestD] = [{ kind: 'walls', id: w.id, door: w.door }, d]
    }
    if (best) return best
    // marks on top of areas; the most recent first (as drawn)
    for (let i = scene.drawings.length - 1; i >= 0; i--) if (hitDrawing(scene.drawings[i], wx, wy, 6 / z)) return { kind: 'drawings', id: scene.drawings[i].id }
    for (let i = scene.templates.length - 1; i >= 0; i--) if (pointInTemplate(scene.templates[i], wx, wy, scene.grid.size, tokenMap)) return { kind: 'templates', id: scene.templates[i].id }
    return null
  }
  const tokenMap = useMemo(() => new Map(scene.tokens.map((t) => [t.id, t])), [scene.tokens])

  /** Pixels → whole cells (Alt: free, to a quarter cell). */
  const cellsOf = (px: number, free: boolean): number => {
    const c = px / scene.grid.size
    return free ? Math.max(0.25, Math.round(c * 4) / 4) : Math.max(1, Math.round(c))
  }
  /** Direction in degrees; Shift snaps to 15°. */
  const angleOf = (dx: number, dy: number, snapAngle: boolean): number => {
    const a = (Math.atan2(dy, dx) * 180) / Math.PI
    return Math.round((snapAngle ? Math.round(a / 15) * 15 : a) * 10) / 10
  }

  /* Laser pointer: points age out after TRAIL_LIFE; while any is alive, a frame loop redraws and mirrors them. */
  const lastTrailSend = useRef(0)
  const tickTrails = (): void => {
    const now = performance.now()
    const live: TrailStroke[] = []
    trailData.current = trailData.current.filter((st) => {
      let k = 0
      while (k < st.pts.length && now - st.pts[k + 2] > TRAIL_LIFE) k += 3
      // keep one expired point so the oldest visible segment still has its start
      if (k > 3) st.pts = st.pts.slice(k - 3)
      const drawing = gesture.current?.kind === 'trail' && st === trailData.current[trailData.current.length - 1]
      if (st.pts.length < 3 || (!drawing && now - st.pts[st.pts.length - 1] > TRAIL_LIFE)) return drawing
      const pts: number[] = []
      for (let i = 0; i < st.pts.length; i += 3) pts.push(Math.round(st.pts[i]), Math.round(st.pts[i + 1]), Math.round(now - st.pts[i + 2]))
      live.push({ id: st.id, color: st.color, width: st.width, points: pts })
      return true
    })
    setTrails(live)
    if (now - lastTrailSend.current > 33 || live.length === 0) {
      lastTrailSend.current = now
      sendTrails(live)
    }
    trailLoop.current = live.length > 0 || gesture.current?.kind === 'trail' ? requestAnimationFrame(tickTrails) : null
  }
  useEffect(() => () => {
    if (trailLoop.current) cancelAnimationFrame(trailLoop.current)
  }, [])

  /** The aim/resize handle of the (single) selected template under the cursor, if any. */
  const handleAt = (wx: number, wy: number): string | null => {
    const sel = v().selection.templates
    if (sel.length !== 1) return null
    const t = scene.templates.find((x) => x.id === sel[0])
    const h = t && templateHandle(t, scene.grid.size, tokenMap)
    return h && Math.hypot(h[0] - wx, h[1] - wy) * camRef.current.z < 12 ? t.id : null
  }

  /** Snapshot of what a drag would move: selected tokens, free lights and walls. */
  const movingOf = (sel: VttSelection): Moving => {
    const t = new Set(sel.tokens)
    const l = new Set(sel.lights)
    const w = new Set(sel.walls)
    const tp = new Set(sel.templates)
    const dr = new Set(sel.drawings)
    return {
      tokens: scene.tokens.filter((x) => t.has(x.id)).map((x) => ({ id: x.id, x: x.x, y: x.y })),
      lights: scene.lights.filter((x) => l.has(x.id) && !x.tokenId).map((x) => ({ id: x.id, x: x.x, y: x.y })),
      walls: scene.walls.filter((x) => w.has(x.id)).map((x) => ({ id: x.id, c: x.c })),
      templates: scene.templates.filter((x) => tp.has(x.id) && !x.tokenId).map((x) => ({ id: x.id, x: x.x, y: x.y })),
      drawings: scene.drawings.filter((x) => dr.has(x.id)).map((x) => ({ id: x.id, points: x.points }))
    }
  }

  const selectDown = (e: React.PointerEvent, wx: number, wy: number, token: VttToken | null): void => {
    const aim = handleAt(wx, wy)
    if (aim) {
      gesture.current = { kind: 'aim', id: aim, card: true }
      return
    }
    const hit = pick(wx, wy, token)
    const cur = v().selection
    if (!hit) {
      // empty space: rubber-band selection (Shift adds to the current one)
      lastClick.current = null
      gesture.current = { kind: 'box', sx: e.clientX, sy: e.clientY, x0: wx, y0: wy, x1: wx, y1: wy, base: e.shiftKey ? cur : NO_SELECTION, moved: false }
      return
    }
    // click counting (pointer events carry no reliable click count): the 3rd click on a wall takes the whole chain
    const now = performance.now()
    const lc = lastClick.current
    const n = lc && lc.id === hit.id && now - lc.t < MULTI_CLICK_MS && Math.hypot(lc.x - e.clientX, lc.y - e.clientY) < 6 ? lc.n + 1 : 1
    lastClick.current = { id: hit.id, n, t: now, x: e.clientX, y: e.clientY }
    let next: VttSelection
    const has = cur[hit.kind].includes(hit.id)
    if (hit.kind === 'walls' && n >= 3) {
      const chain = connectedWalls(scene.walls, hit.id)
      next = e.shiftKey ? { ...cur, walls: [...new Set([...cur.walls, ...chain])] } : { ...NO_SELECTION, walls: chain }
      v().select(next)
      return
    }
    if (e.shiftKey) {
      next = { ...cur, [hit.kind]: has ? cur[hit.kind].filter((x) => x !== hit.id) : [...cur[hit.kind], hit.id] }
      v().select(next)
      if (has) return
    } else if (has) next = cur
    else {
      next = { ...NO_SELECTION, [hit.kind]: [hit.id] }
      v().select(next)
    }
    const moving = movingOf(next)
    const key = `move:${[...moving.tokens, ...moving.lights, ...moving.walls, ...moving.templates, ...moving.drawings].map((x) => x.id).join(',')}`
    // pressing an already-selected item without dragging narrows the selection to it (on release)
    const lead = hit.kind === 'tokens' ? (scene.tokens.find((t) => t.id === hit.id) ?? null) : null
    // dragging what the open card is about keeps the card (hidden during the drag, back on release)
    gesture.current = { kind: 'move', sx: e.clientX, sy: e.clientY, moved: false, key, collapse: has && !e.shiftKey && selectionSize(cur) > 1 ? hit : null, lead, card: has && !e.shiftKey, ...moving }
  }

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>): void => {
    const token = tokenHit.current
    tokenHit.current = null
    // the camera moves only with the middle button, whatever the tool
    if (e.button === 1) {
      v().setPopup(false)
      e.preventDefault()
      e.currentTarget.setPointerCapture(e.pointerId)
      gesture.current = { kind: 'pan', sx: e.clientX, sy: e.clientY, cx: camRef.current.x, cy: camRef.current.y }
      setPanning(true)
      return
    }
    if (e.button === 2) {
      rightHit.current = token
      return
    }
    if (e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    leftDown(e, token)
    // any other press on the map closes the card
    const g = gesture.current
    if (v().popupOpen && !(g && (g.kind === 'move' || g.kind === 'aim') && g.card)) v().setPopup(false)
  }

  const leftDown = (e: React.PointerEvent<HTMLDivElement>, token: VttToken | null): void => {
    const [wx, wy] = toWorld(e.clientX, e.clientY)
    if (e.altKey || tool === 'ping') {
      if (token) ping(token.x, token.y)
      else ping(wx, wy)
      return
    }
    switch (tool) {
      case 'select':
        selectDown(e, wx, wy, token)
        return
      case 'fog': {
        const op: FogOp = { id: uid(), op: fogBrush.mode, shape: fogBrush.shape, points: fogBrush.shape === 'rect' ? [wx, wy, wx, wy] : [wx, wy], radius: fogBrush.radius }
        gesture.current = { kind: 'fog', op, sx: e.clientX, sy: e.clientY, moved: false, wx, wy, add: e.shiftKey }
        setDraftFog(op)
        return
      }
      case 'ruler': {
        window.clearTimeout(fadeTimer.current)
        const [px, py] = rulerPoint(wx, wy)
        const path = rulerPath.current
        if (!path) {
          rulerPath.current = [px, py]
          rulerCursor.current = [px, py]
          gesture.current = { kind: 'ruler', sx: e.clientX, sy: e.clientY, moved: false, started: true }
        } else {
          // a new waypoint (a double click lands twice on the same point: kept once)
          const n = path.length
          if (path[n - 2] !== px || path[n - 1] !== py) rulerPath.current = [...path, px, py]
          rulerCursor.current = [px, py]
          gesture.current = { kind: 'ruler', sx: e.clientX, sy: e.clientY, moved: false, started: false }
        }
        showRuler(rulerWithCursor())
        return
      }
      case 'wall':
      case 'door': {
        const [px, py] = snapPoint(wx, wy, e.altKey)
        if (tool === 'door') {
          if (!draftWall) setDraftWall([px, py, px, py])
          else {
            const [ax, ay] = draftWall
            if (Math.hypot(px - ax, py - ay) > 2) v().mutate((s) => ({ ...s, walls: [...s.walls, { id: uid(), c: [ax, ay, px, py], door: true, open: false }] }))
            setDraftWall(null)
          }
          return
        }
        if (!draftWall) setDraftWall([px, py, px, py])
        else {
          const n = draftWall.length
          const ax = draftWall[n - 4]
          const ay = draftWall[n - 3]
          if (Math.hypot(px - ax, py - ay) > 2) {
            v().mutate((s) => ({ ...s, walls: [...s.walls, { id: uid(), c: [ax, ay, px, py], door: false, open: false }] }), `walls:${draftWall[0]}:${draftWall[1]}`)
            setDraftWall([...draftWall.slice(0, -2), px, py, px, py])
          }
        }
        return
      }
      case 'light': {
        // an existing free light is picked (and can be dragged) instead of stacking a new one on it
        const hit = pick(wx, wy, null)
        if (hit?.kind === 'lights') {
          selectDown(e, wx, wy, null)
          return
        }
        const id = uid()
        // clicking a token attaches the new light to it
        const light = token ? { id, x: token.x, y: token.y, radius: 6, color: '#ffd166', tokenId: token.id } : { id, x: wx, y: wy, radius: 6, color: '#ffd166' }
        v().mutate((s) => ({ ...s, lights: [...s.lights, light], lighting: { ...s.lighting, enabled: true } }))
        v().select(token ? { tokens: [token.id] } : { lights: [id] })
        return
      }
      case 'aoe': {
        const { kind, color } = v().aoeBrush
        // areas start at the center of the clicked cell (square or hex); an emanation clicked on a token wraps it and follows it
        const attach = kind === 'emanation' && token ? token : null
        const [ox, oy] = attach ? [attach.x, attach.y] : snap(scene.grid, wx, wy, 1)
        const tpl: VttTemplate = {
          id: uid(),
          kind,
          x: ox,
          y: oy,
          size: 1, // one cell; dragging grows it
          angle: 0,
          spread: 53,
          width: 1,
          color,
          hidden: false,
          ...(attach ? { tokenId: attach.id } : {})
        }
        gesture.current = { kind: 'aoe', tpl, sx: e.clientX, sy: e.clientY, moved: false }
        setDraftTemplate(tpl)
        return
      }
      case 'draw': {
        const { color, width } = v().drawBrush
        const stroke: VttDrawing = { id: uid(), points: [Math.round(wx * 10) / 10, Math.round(wy * 10) / 10], color, width: Math.round((width / camRef.current.z) * 10) / 10, hidden: false }
        gesture.current = { kind: 'draw', stroke }
        setDraftDrawing({ ...stroke, points: [...stroke.points, stroke.points[0] + 0.5, stroke.points[1]] })
        return
      }
      case 'trail': {
        const { color, width } = v().trailBrush
        trailData.current.push({ id: uid(), color, width, pts: [wx, wy, performance.now()] })
        gesture.current = { kind: 'trail' }
        if (!trailLoop.current) trailLoop.current = requestAnimationFrame(tickTrails)
        return
      }
      case 'calibrate':
        gesture.current = { kind: 'calibrate', x0: wx, y0: wy, x1: wx, y1: wy }
        setCalib([wx, wy, wx, wy])
        return
    }
  }

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>): void => {
    // pointer events always carry the real modifier state (a key-up lost to Alt+Tab would leave it stuck)
    altDown.current = e.altKey
    const g = gesture.current
    if (g && !busy && (g.kind === 'aim' || ((g.kind === 'move' || g.kind === 'box') && Math.hypot(e.clientX - g.sx, e.clientY - g.sy) >= DRAG_THRESHOLD))) setBusy(true)
    const [wx, wy] = toWorld(e.clientX, e.clientY)
    // waypoint ruler: the last segment follows the mouse between clicks
    if (tool === 'ruler' && rulerPath.current && (!g || g.kind === 'ruler')) {
      if (g && !g.moved && Math.hypot(e.clientX - g.sx, e.clientY - g.sy) >= 6) g.moved = true
      const [px, py] = rulerPoint(wx, wy)
      const c = rulerCursor.current
      if (!c || c[0] !== px || c[1] !== py) {
        rulerCursor.current = [px, py]
        showRuler(rulerWithCursor())
      }
      return
    }
    if (!g) {
      if (draftWall && (tool === 'wall' || tool === 'door')) {
        const [px, py] = snapPoint(wx, wy, e.altKey)
        setDraftWall((d) => (d ? [...d.slice(0, -2), px, py] : d))
      }
      return
    }
    switch (g.kind) {
      case 'pan':
        setCam((c) => ({ ...c, x: g.cx + e.clientX - g.sx, y: g.cy + e.clientY - g.sy }))
        return
      case 'move': {
        if (!g.moved && Math.hypot(e.clientX - g.sx, e.clientY - g.sy) < DRAG_THRESHOLD) return
        g.moved = true
        lastClick.current = null
        const z = camRef.current.z
        const dx = (e.clientX - g.sx) / z
        const dy = (e.clientY - g.sy) / z
        const t = new Map(g.tokens.map((x) => [x.id, x]))
        const l = new Map(g.lights.map((x) => [x.id, x]))
        const w = new Map(g.walls.map((x) => [x.id, x]))
        const tp = new Map(g.templates.map((x) => [x.id, x]))
        const dr = new Map(g.drawings.map((x) => [x.id, x]))
        if (g.lead && v().measureOnDrag) showDragDistance(g.lead, g.lead.x + dx, g.lead.y + dy, false)
        v().mutate(
          (s) => ({
            ...s,
            tokens: t.size ? s.tokens.map((x) => (t.has(x.id) ? { ...x, x: t.get(x.id)!.x + dx, y: t.get(x.id)!.y + dy } : x)) : s.tokens,
            lights: l.size ? s.lights.map((x) => (l.has(x.id) ? { ...x, x: l.get(x.id)!.x + dx, y: l.get(x.id)!.y + dy } : x)) : s.lights,
            walls: w.size ? s.walls.map((x) => (w.has(x.id) ? (((c) => ({ ...x, c: [c[0] + dx, c[1] + dy, c[2] + dx, c[3] + dy] as VttWall['c'] }))(w.get(x.id)!.c)) : x)) : s.walls,
            templates: tp.size ? s.templates.map((x) => (tp.has(x.id) ? { ...x, x: tp.get(x.id)!.x + dx, y: tp.get(x.id)!.y + dy } : x)) : s.templates,
            drawings: dr.size ? s.drawings.map((x) => (dr.has(x.id) ? { ...x, points: dr.get(x.id)!.points.map((n, i) => (i % 2 === 0 ? n + dx : n + dy)) } : x)) : s.drawings
          }),
          g.key
        )
        return
      }
      case 'aim': {
        // drag the tip: cones and lines turn and stretch, circles grow
        const t = scene.templates.find((x) => x.id === g.id)
        if (!t) return
        const ox = t.tokenId ? (tokenMap.get(t.tokenId)?.x ?? t.x) : t.x
        const oy = t.tokenId ? (tokenMap.get(t.tokenId)?.y ?? t.y) : t.y
        const extra = t.kind === 'emanation' && t.tokenId ? ((tokenMap.get(t.tokenId)?.size ?? 0) * scene.grid.size) / 2 : 0
        const cells = cellsOf(Math.hypot(wx - ox, wy - oy) - extra, e.altKey)
        const angle = t.kind === 'cone' || t.kind === 'line' ? angleOf(wx - ox, wy - oy, e.shiftKey) : t.angle
        v().mutate((s) => ({ ...s, templates: s.templates.map((x) => (x.id === g.id ? { ...x, size: cells, angle } : x)) }), `aim:${g.id}`)
        return
      }
      case 'aoe': {
        if (!g.moved && Math.hypot(e.clientX - g.sx, e.clientY - g.sy) < DRAG_THRESHOLD * 2) return
        g.moved = true
        const t = g.tpl
        const extra = t.kind === 'emanation' && t.tokenId ? ((tokenMap.get(t.tokenId)?.size ?? 0) * scene.grid.size) / 2 : 0
        const ox = t.tokenId ? (tokenMap.get(t.tokenId)?.x ?? t.x) : t.x
        const oy = t.tokenId ? (tokenMap.get(t.tokenId)?.y ?? t.y) : t.y
        g.tpl = { ...t, size: cellsOf(Math.hypot(wx - ox, wy - oy) - extra, e.altKey), angle: t.kind === 'cone' || t.kind === 'line' ? angleOf(wx - ox, wy - oy, e.shiftKey) : t.angle }
        setDraftTemplate(g.tpl)
        return
      }
      case 'draw': {
        const p = g.stroke.points
        const n = p.length
        if (Math.hypot(wx - p[n - 2], wy - p[n - 1]) * camRef.current.z < 2) return
        g.stroke = { ...g.stroke, points: [...p, Math.round(wx * 10) / 10, Math.round(wy * 10) / 10] }
        setDraftDrawing(g.stroke)
        return
      }
      case 'trail': {
        const cur = trailData.current[trailData.current.length - 1]
        if (cur) cur.pts.push(wx, wy, performance.now())
        return
      }
      case 'box':
        if (!g.moved && Math.hypot(e.clientX - g.sx, e.clientY - g.sy) < DRAG_THRESHOLD) return
        g.moved = true
        g.x1 = wx
        g.y1 = wy
        setBox([g.x0, g.y0, wx, wy])
        return
      case 'fog': {
        if (!g.moved && Math.hypot(e.clientX - g.sx, e.clientY - g.sy) >= DRAG_THRESHOLD) g.moved = true
        const op = g.op
        if (op.shape === 'rect') op.points = [op.points[0], op.points[1], wx, wy]
        else {
          const n = op.points.length
          if (Math.hypot(wx - op.points[n - 2], wy - op.points[n - 1]) < op.radius / 4) return
          op.points = [...op.points, Math.round(wx), Math.round(wy)]
        }
        setDraftFog({ ...op })
        return
      }
      case 'ruler':
        return
      case 'calibrate':
        g.x1 = wx
        g.y1 = wy
        setCalib([g.x0, g.y0, wx, wy])
        return
    }
  }

  const onPointerUp = (): void => {
    const g = gesture.current
    gesture.current = null
    if (busy) setBusy(false)
    if (!g) return
    if (g.kind === 'pan') setPanning(false)
    if (g.kind === 'aoe') {
      setDraftTemplate(null)
      const tpl = g.tpl
      v().mutate((s) => ({ ...s, templates: [...s.templates, tpl] }))
      v().select({ templates: [tpl.id] })
      return
    }
    if (g.kind === 'draw') {
      setDraftDrawing(null)
      const pts = simplifyStroke(g.stroke.points, 1.5 / camRef.current.z)
      // a click without moving leaves a dot
      const stroke = { ...g.stroke, points: pts.length >= 4 ? pts : [pts[0], pts[1], pts[0] + 0.5, pts[1]] }
      v().mutate((s) => ({ ...s, drawings: [...s.drawings, stroke] }))
      return
    }
    if (g.kind === 'box') {
      setBox(null)
      if (!g.moved) {
        v().select(g.base)
        return
      }
      const x0 = Math.min(g.x0, g.x1)
      const x1 = Math.max(g.x0, g.x1)
      const y0 = Math.min(g.y0, g.y1)
      const y1 = Math.max(g.y0, g.y1)
      const inside = (x: number, y: number): boolean => x >= x0 && x <= x1 && y >= y0 && y <= y1
      const add = (base: string[], ids: string[]): string[] => [...new Set([...base, ...ids])]
      v().select({
        tokens: add(g.base.tokens, scene.tokens.filter((t) => inside(t.x, t.y)).map((t) => t.id)),
        lights: add(g.base.lights, scene.lights.filter((l) => !l.tokenId && inside(l.x, l.y)).map((l) => l.id)),
        walls: add(g.base.walls, scene.walls.filter((w) => inside(w.c[0], w.c[1]) && inside(w.c[2], w.c[3])).map((w) => w.id)),
        templates: add(g.base.templates, scene.templates.filter((t) => !t.tokenId && inside(t.x, t.y)).map((t) => t.id)),
        drawings: add(g.base.drawings, scene.drawings.filter((d) => d.points.every((n, i) => (i % 2 === 0 ? n >= x0 && n <= x1 : n >= y0 && n <= y1))).map((d) => d.id)),
        fog: g.base.fog
      })
      return
    }
    if (g.kind === 'move') {
      // a click (no drag) on the card's item counts as a click outside the card
      if (!g.moved && g.card) v().setPopup(false)
      if (!g.moved) {
        if (g.collapse) v().select({ [g.collapse.kind]: [g.collapse.id] })
        return
      }
      // snap the dragged tokens to the grid (Alt keeps them free)
      if (g.tokens.length && !altDown.current) {
        const ids = new Set(g.tokens.map((t) => t.id))
        v().mutate((s) => ({ ...s, tokens: s.tokens.map((t) => (ids.has(t.id) ? (([x, y]) => ({ ...t, x, y }))(snap(s.grid, t.x, t.y, t.size)) : t)) }), g.key)
      }
      // dragged areas land on a cell center too (Alt keeps them free; emanations follow their token)
      if (g.templates.length && !altDown.current) {
        const ids = new Set(g.templates.map((t) => t.id))
        v().mutate((s) => ({ ...s, templates: s.templates.map((t) => (ids.has(t.id) && !t.tokenId ? (([x, y]) => ({ ...t, x, y }))(snap(s.grid, t.x, t.y, 1)) : t)) }), g.key)
      }
      // smart ruler: the final distance stays a moment on screen
      if (g.lead && v().measureOnDrag) {
        const now = v().scene?.tokens.find((t) => t.id === g.lead!.id)
        if (now) showDragDistance(g.lead, now.x, now.y, true)
        window.clearTimeout(fadeTimer.current)
        fadeTimer.current = window.setTimeout(() => {
          if (!rulerPath.current && !gesture.current) {
            setRuler(null)
            sendRuler(null, '')
          }
        }, 1500)
      }
    }
    if (g.kind === 'fog') {
      setDraftFog(null)
      // a click (no drag) on an area already painted selects it instead of painting
      if (!g.moved) {
        const hit = fogAt(scene.fog.ops, g.wx, g.wy)
        if (hit) {
          const cur = v().selection.fog
          v().select({ fog: g.add ? (cur.includes(hit.id) ? cur.filter((x) => x !== hit.id) : [...cur, hit.id]) : [hit.id] })
          return
        }
        if (g.op.shape === 'rect') {
          v().select(NO_SELECTION)
          return
        }
      }
      const op = g.op
      const valid = op.shape === 'rect' ? Math.abs(op.points[2] - op.points[0]) > 2 && Math.abs(op.points[3] - op.points[1]) > 2 : true
      if (valid) v().mutate((s) => ({ ...s, fog: { ...s.fog, enabled: true, ops: [...s.fog.ops, op] } }))
    }
    // a drag from the first point is a quick A→B measurement; a click keeps adding waypoints
    if (g.kind === 'ruler' && g.started && g.moved) finishRuler()
    if (g.kind === 'calibrate') {
      setCalib(null)
      const w = Math.abs(g.x1 - g.x0)
      const h = Math.abs(g.y1 - g.y0)
      if (w < 6 || h < 6) {
        toast.info('Arraste um retângulo sobre exatamente uma célula do mapa.')
        return
      }
      const sizePx = Math.round(((w + h) / 2) * 10) / 10
      const ox = Math.min(g.x0, g.x1) % sizePx
      const oy = Math.min(g.y0, g.y1) % sizePx
      v().mutate((s) => ({ ...s, grid: { ...s.grid, size: sizePx, offsetX: Math.round(ox * 10) / 10, offsetY: Math.round(oy * 10) / 10 } }))
      v().setTool('select')
      toast.success(`Grade calibrada: célula de ${sizePx} px.`)
    }
  }

  /** Tokens only report themselves; the stage handler (which runs next) decides what the press means. */
  // stable: memoized tokens do not re-render when the canvas does
  /** Right click: finishes a wall or ruler being drawn; otherwise opens the configuration card of what is under it. */
  const onContextMenu = (e: React.MouseEvent<HTMLDivElement>): void => {
    e.preventDefault()
    const token = rightHit.current
    rightHit.current = null
    const s = v()
    if (draftWall) {
      s.setPopup(false)
      finishWall()
      return
    }
    if (rulerPath.current) {
      s.setPopup(false)
      finishRuler()
      return
    }
    if (gesture.current) return
    const [wx, wy] = toWorld(e.clientX, e.clientY)
    if (s.tool === 'fog') {
      const area = fogAt(scene.fog.ops, wx, wy)
      if (area) {
        if (!s.selection.fog.includes(area.id)) s.select({ fog: [area.id] })
        s.setPopup(true)
        return
      }
    }
    const hit = pick(wx, wy, token)
    if (!hit) {
      s.setPopup(false)
      return
    }
    // right click on something already selected keeps the whole selection (the card then covers all of it)
    if (!s.selection[hit.kind].includes(hit.id)) s.select({ [hit.kind]: [hit.id] })
    s.setPopup(true)
  }

  const onTokenPointerDown = useCallback((_e: React.PointerEvent, token: VttToken): void => {
    tokenHit.current = token
  }, [])
  const openEntityRef = useRef(onOpenEntity)
  openEntityRef.current = onOpenEntity
  const onTokenDoubleClick = useCallback((t: VttToken): void => {
    if (t.entityId) openEntityRef.current(t.entityId)
  }, [])

  /** Double click: a door opens/closes; a token opens its Wiki page (TokenView); the wall tool finishes the chain. */
  const onDoubleClick = (e: React.MouseEvent): void => {
    if (tool === 'wall') return finishWall()
    if (tool === 'ruler') return finishRuler()
    if (tool !== 'select') return
    const [wx, wy] = toWorld(e.clientX, e.clientY)
    const hit = pick(wx, wy, null)
    if (hit?.kind === 'walls' && hit.door) v().mutate((s) => ({ ...s, walls: s.walls.map((w) => (w.id === hit.id ? { ...w, open: !w.open } : w)) }))
  }

  // keyboard: tools, delete, undo, nudge, escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      altDown.current = e.altKey
      if (e.type !== 'keydown' || document.querySelector('[role=dialog]')) return
      const el = e.target as HTMLElement | null
      // keys typed in the flow panel belong to the flow
      if (el?.closest?.('[data-flow-panel]')) return
      if (isTypingTarget(el)) {
        // Esc leaves the field so the shortcuts work again without clicking elsewhere
        if (e.key === 'Escape') {
          e.preventDefault()
          el!.blur()
        }
        return
      }
      // a focused slider keeps its arrow keys
      if (el instanceof HTMLInputElement && el.type === 'range' && e.key.startsWith('Arrow')) return
      const s = v()
      if (e.key === ' ' || e.code === 'Space') {
        // Space pins the current view for the players; Shift+Space toggles "follow my camera".
        // preventDefault also stops a focused button/checkbox from being clicked by the same key.
        e.preventDefault()
        if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
        if (e.shiftKey) {
          const follow = !s.followCamera
          s.setPlayers({ followCamera: follow })
          toast.info(follow ? 'Jogadores seguem sua câmera.' : 'Jogadores veem o enquadramento fixado.')
        } else if (pinPlayersView()) toast.success('Visão atual fixada para os jogadores.')
        return
      }
      const mod = e.ctrlKey || e.metaKey
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) s.redo()
        else s.undo()
        return
      }
      if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault()
        s.redo()
        return
      }
      if (mod) return
      if (rulerPath.current) {
        if (e.key === 'Enter') {
          e.preventDefault()
          finishRuler()
          return
        }
        if (e.key === 'Backspace') {
          e.preventDefault()
          const path = rulerPath.current
          if (path.length <= 2) clearRuler()
          else {
            rulerPath.current = path.slice(0, -2)
            showRuler(rulerWithCursor())
          }
          return
        }
      }
      // Esc first closes the card; a second Esc clears the selection
      if (e.key === 'Escape' && s.popupOpen && !draftWall && !rulerPath.current) {
        s.setPopup(false)
        return
      }
      if (e.key === 'Escape') {
        setDraftWall(null)
        clearRuler()
        s.select(NO_SELECTION)
        if (s.tool !== 'select') s.setTool('select')
        return
      }
      if (e.key === 'Enter' && draftWall) {
        finishWall()
        return
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectionSize(s.selection)) {
          e.preventDefault()
          deleteSelection()
        }
        return
      }
      if (e.key.startsWith('Arrow') && selectionSize(s.selection)) {
        e.preventDefault()
        const step = scene.grid.size
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0
        const t = new Set(s.selection.tokens)
        const l = new Set(s.selection.lights)
        const w = new Set(s.selection.walls)
        const tp = new Set(s.selection.templates)
        const dr = new Set(s.selection.drawings)
        s.mutate(
          (sc) => ({
            ...sc,
            templates: sc.templates.map((x) => (tp.has(x.id) && !x.tokenId ? { ...x, x: x.x + dx, y: x.y + dy } : x)),
            drawings: sc.drawings.map((x) => (dr.has(x.id) ? { ...x, points: x.points.map((n, i) => (i % 2 === 0 ? n + dx : n + dy)) } : x)),
            tokens: sc.tokens.map((x) => (t.has(x.id) ? { ...x, x: x.x + dx, y: x.y + dy } : x)),
            lights: sc.lights.map((x) => (l.has(x.id) && !x.tokenId ? { ...x, x: x.x + dx, y: x.y + dy } : x)),
            walls: sc.walls.map((x) => (w.has(x.id) ? { ...x, c: [x.c[0] + dx, x.c[1] + dy, x.c[2] + dx, x.c[3] + dy] as VttWall['c'] } : x))
          }),
          'nudge'
        )
        return
      }
      if (e.key.toLowerCase() === 'h' && (s.selection.tokens.length || s.selection.templates.length || s.selection.drawings.length)) {
        const ids = new Set([...s.selection.tokens, ...s.selection.templates, ...s.selection.drawings])
        s.mutate((sc) => ({
          ...sc,
          tokens: sc.tokens.map((t) => (ids.has(t.id) ? { ...t, hidden: !t.hidden } : t)),
          templates: sc.templates.map((t) => (ids.has(t.id) ? { ...t, hidden: !t.hidden } : t)),
          drawings: sc.drawings.map((d) => (ids.has(d.id) ? { ...d, hidden: !d.hidden } : d))
        }))
        return
      }
      const keys: Record<string, Parameters<typeof s.setTool>[0]> = { v: 'select', m: 'ruler', f: 'fog', w: 'wall', d: 'door', l: 'light', p: 'ping', a: 'aoe', t: 'trail', r: 'draw' }
      const t = e.shiftKey ? undefined : keys[e.key.toLowerCase()]
      if (t) {
        setDraftWall(null)
        s.setTool(t)
      }
    }
    // leaving the window (Alt+Tab) loses the key-up: forget the modifier
    const onBlur = (): void => {
      altDown.current = false
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('keyup', onKey)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('keyup', onKey)
      window.removeEventListener('blur', onBlur)
    }
  }, [draftWall, scene.grid.size, v])

  useEffect(() => {
    if (tool !== 'wall' && tool !== 'door') setDraftWall(null)
  }, [tool])

  const onDrop = (e: React.DragEvent<HTMLDivElement>): void => {
    const entityId = e.dataTransfer.getData(ENTITY_DRAG_TYPE)
    if (!entityId) return
    e.preventDefault()
    const entity = useWorld.getState().entities.find((x) => x.id === entityId)
    if (!entity) return
    if (scene.mode === 'theater') {
      if (activeLayout(scene).portraits.some((p) => p.entityId === entityId)) return
      v().mutate((s) => withLayout(s, (l) => ({ ...l, portraits: [...l.portraits, { id: uid(), entityId, name: entity.name }].slice(0, 12) })))
      return
    }
    const [wx, wy] = toWorld(e.clientX, e.clientY)
    const [x, y] = snap(scene.grid, wx, wy, 1)
    // the sheet must be loaded so creature tokens copy its bars
    const place = (): void => {
      const token = tokenFromEntity(entity, x, y, v().scene?.tokens.length ?? 0)
      v().mutate((s) => ({ ...s, tokens: [...s.tokens, token] }))
      v().select({ tokens: [token.id] })
      v().setTool('select')
    }
    if (entity.linkedSheetId && useSheets.getState().index.some((m) => m.id === entity.linkedSheetId)) void useSheets.getState().ensure(entity.linkedSheetId).then(place)
    else place()
  }

  const ini = scene.initiative
  const currentTokenId = ini.entries.length > 0 ? (ini.entries[Math.min(ini.turn, ini.entries.length - 1)]?.tokenId ?? null) : null
  const cursor = panning ? 'grabbing' : tool === 'select' ? 'default' : tool === 'ping' ? 'pointer' : 'crosshair'

  if (scene.mode === 'theater') {
    return (
      <div className="relative h-full w-full" onDragOver={(e) => e.dataTransfer.types.includes(ENTITY_DRAG_TYPE) && e.preventDefault()} onDrop={onDrop}>
        <TheaterStage
          worldId={worldId}
          scene={shown}
          viewer="gm"
          onPortraitClick={(id) => v().mutate((s) => withLayout(s, (l) => ({ ...l, spotlightId: l.spotlightId === id ? undefined : id })))}
          onFrame={(f) => v().mutate((s) => withLayout(s, (l) => ({ ...l, framing: f.zoom === 1 && f.focusX === 50 && f.focusY === 50 ? null : f })), `frame:${activeLayout(scene).id}`)}
        />
      </div>
    )
  }

  return (
    <>
    <VttStage
      ref={boxRef}
      viewer="gm"
      worldId={worldId}
      scene={shown}
      cam={cam}
      size={size}
      selectedTokens={selection.tokens}
      selectedWalls={selection.walls}
      selectedLights={selection.lights}
      selectedFog={selection.fog}
      selectedTemplates={selection.templates}
      selectedDrawings={selection.drawings}
      draftTemplate={draftTemplate}
      draftDrawing={draftDrawing}
      trails={trails}
      selectionBox={box}
      currentTokenId={currentTokenId}
      conditionIcons={conditionIcons}
      draftFog={draftFog}
      ruler={ruler ?? (calib ? { points: [calib[0], calib[1], calib[2], calib[1], calib[2], calib[3], calib[0], calib[3], calib[0], calib[1]], label: 'uma célula' } : null)}
      pings={pings}
      draftWall={draftWall}
      showEditing
      role="application"
      aria-label="Mesa virtual"
      data-tool={tool}
      style={{ cursor }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => {
        gesture.current = null
        setBox(null)
        setPanning(false)
        setBusy(false)
      }}
      // no browser auto-scroll on the middle button: it pans the map
      onMouseDown={(e) => e.button === 1 && e.preventDefault()}
      onAuxClick={(e) => e.button === 1 && e.preventDefault()}
      onDoubleClick={onDoubleClick}
      onContextMenu={onContextMenu}
      onDragOver={(e) => e.dataTransfer.types.includes(ENTITY_DRAG_TYPE) && e.preventDefault()}
      onDrop={onDrop}
      onTokenPointerDown={onTokenPointerDown}
      onTokenDoubleClick={onTokenDoubleClick}
    />
    <SelectionPopup scene={scene} shown={shown} cam={cam} size={size} hidden={busy} onOpenEntity={onOpenEntity} />
    </>
  )
}

/** Toolbar asks the stage to frame the map. */
export const requestFit = (): boolean => window.dispatchEvent(new Event('vtt:fit'))
