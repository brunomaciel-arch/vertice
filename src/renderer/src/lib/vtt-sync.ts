import type { PlayersMessage, PlayersTable, TableSettings, TrailStroke, VttScene, VttView } from '@shared/types'
import { activeProfile, profileConditions } from '@shared/table-model'
import { resolveScene } from '@renderer/lib/vtt-tokens'
import { useSheets } from '@renderer/store/sheets-store'
import { useTable } from '@renderer/store/table-store'
import { useApp } from '@renderer/store/app-store'
import { liveOf, sameLive, useVtt } from '@renderer/store/vtt-store'
import { useWorld } from '@renderer/store/world-store'

/* ---------------------------- players window sync ---------------------------- */

/** What the players may see: hidden tokens and hidden initiative entries are removed here, in the GM window. */
export function sceneForPlayers(raw: VttScene | null): VttScene | null {
  // linked tokens carry the live name, avatar, bars and conditions of their Wiki page / sheet
  return raw ? filterForPlayers(resolveScene(raw)) : null
}

/** sceneForPlayers for a scene whose tokens are already resolved. */
function filterForPlayers(scene: VttScene): VttScene {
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

/** The scene the players see, in the mode and quadro chosen for them (other quadros are not sent). */
function playersScene(): VttScene | null {
  const s = useVtt.getState()
  const live = s.followCamera && s.scene ? liveOf(s.scene) : s.live
  const base = s.followCamera ? s.scene : s.liveScene
  if (!live || !base || base.id !== live.sceneId) return null
  // resolved first (the GM canvas already resolved this very scene: cached), then cut down for the players
  const resolved = resolveScene(base)
  const layout = resolved.theater.layouts.find((l) => l.id === live.layoutId) ?? resolved.theater.layouts.find((l) => l.id === resolved.theater.activeLayoutId) ?? resolved.theater.layouts[0]
  const scene = filterForPlayers({ ...resolved, mode: live.mode, theater: { layouts: [{ ...layout, portraits: layout.portraits.filter((p) => !p.hidden) }], activeLayoutId: layout.id } })
  return scene
}

/** True when what the GM has open is what the players see (pings, rulers and trails only go there). */
export function gmOnPlayersScene(): boolean {
  const s = useVtt.getState()
  return !!s.scene && (s.followCamera || sameLive(s.live, liveOf(s.scene)))
}

/** Full scene for the players (throttled: dragging a token sends at most ~25 updates per second). */
export function broadcastScene(now = false): void {
  const flush = (): void => {
    sceneTimer = null
    const s = useVtt.getState()
    if (!s.worldId) return
    const scene = playersScene()
    send({ type: 'scene', worldId: s.worldId, scene, blackout: s.blackout, table: tableForPlayers(useTable.getState().table) })
    const view = s.followCamera ? gmView : (scene?.playersView ?? null)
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
  if (!useVtt.getState().followCamera || !useVtt.getState().playersOpen || useVtt.getState().scene?.mode !== 'tactical') return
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
  // pinning a view shows this scene too
  useVtt.getState().showToPlayers()
  return true
}

export function sendPing(x: number, y: number, color: string): void {
  if (gmOnPlayersScene()) send({ type: 'ping', x, y, color })
}

export function sendRuler(points: number[] | null, label: string): void {
  if (gmOnPlayersScene() || points === null) send({ type: 'ruler', points, label })
}

export function sendTrails(trails: TrailStroke[]): void {
  if (gmOnPlayersScene() || trails.length === 0) send({ type: 'trail', trails })
}

// any change that players can see is pushed to their window
useVtt.subscribe((s, prev) => {
  // keep "what the players see" up to date: following the GM, or edits to the scene they are looking at
  if (s.scene && s.scene !== prev.scene) {
    if (s.followCamera) {
      const live = liveOf(s.scene)
      useVtt.setState({ live: sameLive(live, s.live) ? s.live : live, liveScene: s.scene })
      return
    }
    if (s.live?.sceneId === s.scene.id && s.liveScene !== s.scene) {
      useVtt.setState({ liveScene: s.scene })
      return
    }
  }
  if (s.followCamera && !prev.followCamera && s.scene) {
    useVtt.setState({ live: liveOf(s.scene), liveScene: s.scene })
    return
  }
  if (s.playersOpen && !prev.playersOpen && !s.live && s.scene) {
    useVtt.setState({ live: liveOf(s.scene), liveScene: s.scene })
    return
  }
  if (s.scene !== prev.scene || s.live !== prev.live || s.liveScene !== prev.liveScene || s.blackout !== prev.blackout || s.followCamera !== prev.followCamera || (s.playersOpen && !prev.playersOpen) || s.worldId !== prev.worldId) broadcastScene()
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
      // a Flow trigger is the GM asking for it: the players see this scene
      useVtt.getState().showToPlayers()
      broadcastScene(true)
    })
  useApp.getState().go('vtt')
}
