import type { PlayersMessage, PlayersTable, TableSettings, TrailStroke, VttScene, VttView } from '@shared/types'
import { activeProfile, profileConditions } from '@shared/table-model'
import { resolveScene } from '@renderer/lib/vtt-tokens'
import { useSheets } from '@renderer/store/sheets-store'
import { useTable } from '@renderer/store/table-store'
import { useApp } from '@renderer/store/app-store'
import { useVtt } from '@renderer/store/vtt-store'
import { useWorld } from '@renderer/store/world-store'

/* ---------------------------- players window sync ---------------------------- */

/** What the players may see: hidden tokens and hidden initiative entries are removed here, in the GM window. */
export function sceneForPlayers(raw: VttScene | null): VttScene | null {
  if (!raw) return null
  // linked tokens carry the live name, avatar, bars and conditions of their Wiki page / sheet
  const scene = resolveScene(raw)
  const hidden = new Set(scene.tokens.filter((t) => t.hidden).map((t) => t.id))
  return {
    ...scene,
    tokens: scene.tokens.filter((t) => !t.hidden).map((t) => (t.showBars ? t : { ...t, bars: [] })),
    // a hidden token's own light would give it away
    lights: scene.lights.filter((l) => !l.tokenId || !hidden.has(l.tokenId)),
    // areas and marks the GM keeps to themself (and auras of hidden tokens)
    templates: scene.templates.filter((t) => !t.hidden && (!t.tokenId || !hidden.has(t.tokenId))),
    drawings: scene.drawings.filter((d) => !d.hidden),
    initiative: { ...scene.initiative, entries: scene.initiative.visible ? scene.initiative.entries.filter((e) => !e.hidden) : [] }
  }
}

/** Trackers the GM chose to show, and the condition icons drawn on tokens. */
let tableCache: { table: TableSettings; out: PlayersTable } | null = null
export function tableForPlayers(table: TableSettings): PlayersTable {
  if (tableCache?.table === table) return tableCache.out
  const p = activeProfile(table)
  const icons: Record<string, string> = {}
  for (const e of profileConditions(p)) if (e.icon) icons[e.name] = e.icon
  const out = { trackers: p.trackers.filter((t) => t.showPlayers), icons }
  tableCache = { table, out }
  return out
}

let gmView: VttView | null = null
let sceneTimer: ReturnType<typeof setTimeout> | null = null
let cameraFrame = 0

function send(message: PlayersMessage): void {
  if (useVtt.getState().playersOpen) window.api.vtt.broadcast(message)
}

/** Full scene for the players (throttled: dragging a token sends at most ~25 updates per second). */
export function broadcastScene(now = false): void {
  const flush = (): void => {
    sceneTimer = null
    const s = useVtt.getState()
    if (!s.worldId) return
    send({ type: 'scene', worldId: s.worldId, scene: sceneForPlayers(s.scene), blackout: s.blackout, table: tableForPlayers(useTable.getState().table) })
    const view = s.followCamera ? gmView : (s.scene?.playersView ?? null)
    if (view) send({ type: 'camera', view })
  }
  if (now) {
    if (sceneTimer) clearTimeout(sceneTimer)
    flush()
  } else if (!sceneTimer) sceneTimer = setTimeout(flush, 40)
}

/** The GM camera moved (world rectangle on screen). Followed by the players when "Seguir minha câmera" is on. */
export function setGmView(view: VttView): void {
  gmView = view
  if (!useVtt.getState().followCamera || !useVtt.getState().playersOpen) return
  if (cameraFrame) return
  cameraFrame = requestAnimationFrame(() => {
    cameraFrame = 0
    if (gmView) send({ type: 'camera', view: gmView })
  })
}

export const getGmView = (): VttView | null => gmView

/** Pins what the GM sees right now as the players' framing (and stops following the GM camera). */
export function pinPlayersView(): boolean {
  const s = useVtt.getState()
  if (!gmView || !s.scene) return false
  const view = gmView
  s.mutate((sc) => ({ ...sc, playersView: view }))
  s.setPlayers({ followCamera: false })
  return true
}

export function sendPing(x: number, y: number, color: string): void {
  send({ type: 'ping', x, y, color })
}

export function sendRuler(points: number[] | null, label: string): void {
  send({ type: 'ruler', points, label })
}

export function sendTrails(trails: TrailStroke[]): void {
  send({ type: 'trail', trails })
}

// any change that players can see is pushed to their window
useVtt.subscribe((s, prev) => {
  if (s.scene !== prev.scene || s.blackout !== prev.blackout || s.followCamera !== prev.followCamera || (s.playersOpen && !prev.playersOpen) || s.worldId !== prev.worldId) broadcastScene()
})
// a linked token changes when its page (name, avatar) or its sheet (PV, conditions) changes
useWorld.subscribe((s, prev) => {
  if (s.entities !== prev.entities && useVtt.getState().scene?.tokens.some((t) => t.entityId)) broadcastScene()
})
// trackers shown to the players, condition icons and the conditions of linked tokens
useTable.subscribe((s, prev) => {
  if (s.table !== prev.table) broadcastScene()
})
useSheets.subscribe((s, prev) => {
  if (s.docs !== prev.docs && useVtt.getState().scene?.tokens.some((t) => t.entityId)) broadcastScene()
})

// the players window opens (asks for a snapshot) or closes
if (typeof window !== 'undefined' && window.api?.vtt && location.hash !== '#players') {
  window.api.vtt.onPlayersEvent((event) => {
    useVtt.setState({ playersOpen: event === 'joined' })
    if (event === 'joined') broadcastScene(true)
  })
}

/** Flow trigger: opens the scene in the VTT; the players window (if open) follows it. */
export function activateVttScene(sceneId: string): void {
  void useVtt
    .getState()
    .openScene(sceneId)
    .then(() => {
      useVtt.getState().setPlayers({ blackout: false })
      broadcastScene(true)
    })
  useApp.getState().go('vtt')
}
