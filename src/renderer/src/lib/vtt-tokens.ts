import type { Entity, SheetBlock, SheetDoc, TokenBar, VttScene, VttToken } from '@shared/types'
import { TOKEN_COLORS } from '@shared/vtt-model'
import { evaluateSheet } from '@renderer/lib/sheet-eval'
import { useSheets } from '@renderer/store/sheets-store'
import { useTable } from '@renderer/store/table-store'
import { useWorld } from '@renderer/store/world-store'

/*
 * Tokens and the Wiki. A "linked" token is a window onto its entity: name, avatar and bars (resource blocks) come
 * live from the page and the sheet, and editing the bars in the VTT edits the sheet. Its conditions belong to the
 * table ("Configurações de Mesa", by entity), so they follow the character from scene to scene.
 * An "instance" token keeps its own bars and conditions (three goblins of one Bestiário sheet).
 */

type ResourceBlock = Extract<SheetBlock, { type: 'resources' }>

export function sheetOf(entity: Entity | undefined): SheetDoc | undefined {
  if (!entity?.linkedSheetId) return undefined
  const st = useSheets.getState()
  const doc = st.docs[entity.linkedSheetId]
  if (!doc && st.index.some((m) => m.id === entity.linkedSheetId)) void st.ensure(entity.linkedSheetId)
  return doc
}

/** The first two resource bars of a sheet, with max computed by the sheet's formulas. */
export function sheetBars(doc: SheetDoc): TokenBar[] {
  const ev = evaluateSheet(doc)
  const out: TokenBar[] = []
  for (const b of doc.blocks) {
    if (b.type !== 'resources') continue
    for (const it of (b as ResourceBlock).items) {
      if (out.length >= 2) return out
      out.push({ name: it.name, current: it.current, max: ev.get(it.name, 'max').value ?? 0, color: it.color, inverted: it.inverted })
    }
  }
  return out
}

/** Token as it is drawn: linked data filled in. */
export function resolveToken(t: VttToken, entities: Map<string, Entity>): VttToken {
  const e = t.entityId ? entities.get(t.entityId) : undefined
  if (!e) return t
  const image = t.imagePath ? { imagePath: t.imagePath, framing: t.framing ?? null } : e.avatarAssetPath ? { imagePath: e.avatarAssetPath, framing: e.avatarFraming ?? null } : {}
  if (t.linkMode === 'instance') return { ...t, ...image }
  const doc = sheetOf(e)
  return {
    ...t,
    ...image,
    name: e.name,
    conditions: useTable.getState().table.entityConditions[e.id] ?? [],
    ...(doc ? { bars: sheetBars(doc) } : {})
  }
}

let cache: { scene: VttScene; entities: unknown; docs: unknown; conds: unknown; out: VttScene } | null = null
/**
 * Resolved copy of each stored token, reused while the token and what it reads (pages, sheets, table conditions)
 * are unchanged: dragging one token then re-renders that token only, and sheets are not re-evaluated.
 */
const tokenCache = new WeakMap<VttToken, { entities: unknown; docs: unknown; conds: unknown; out: VttToken }>()

export function resolveScene(scene: VttScene): VttScene {
  const entities = useWorld.getState().entities
  const docs = useSheets.getState().docs
  const conds = useTable.getState().table.entityConditions
  if (cache && cache.scene === scene && cache.entities === entities && cache.docs === docs && cache.conds === conds) return cache.out
  const map = new Map(entities.map((e) => [e.id, e]))
  const out: VttScene = {
    ...scene,
    tokens: scene.tokens.map((t) => {
      if (!t.entityId) return t
      const hit = tokenCache.get(t)
      if (hit && hit.entities === entities && hit.docs === docs && hit.conds === conds) return hit.out
      const out = resolveToken(t, map)
      tokenCache.set(t, { entities, docs, conds, out })
      return out
    }),
    theater: {
      ...scene.theater,
      layouts: scene.theater.layouts.map((l) => ({
        ...l,
        portraits: l.portraits.map((p) => {
          const e = p.entityId ? map.get(p.entityId) : undefined
          if (!e) return p
          return { ...p, name: e.name, ...(p.imagePath ? {} : e.avatarAssetPath ? { imagePath: e.avatarAssetPath, framing: e.avatarFraming ?? null } : {}) }
        })
      }))
    },
    initiative: {
      ...scene.initiative,
      entries: scene.initiative.entries.map((en) => {
        const tok = en.tokenId ? scene.tokens.find((t) => t.id === en.tokenId) : undefined
        const e = tok?.entityId ? map.get(tok.entityId) : en.entityId ? map.get(en.entityId) : undefined
        return e && (!tok || tok.linkMode === 'linked') ? { ...en, name: e.name } : tok ? { ...en, name: tok.name } : en
      })
    }
  }
  cache = { scene, entities, docs, conds, out }
  return out
}

/** New token for an entity dropped on the map. Creatures become instances (own PV), the rest stay linked. */
export function tokenFromEntity(e: Entity, x: number, y: number, index: number): VttToken {
  const doc = sheetOf(e)
  const instance = e.type === 'creature'
  return {
    id: globalThis.crypto.randomUUID(),
    name: e.name,
    entityId: e.id,
    linkMode: instance ? 'instance' : 'linked',
    x,
    y,
    size: 1,
    color: e.color ?? TOKEN_COLORS[index % TOKEN_COLORS.length],
    hidden: false,
    light: 0,
    bars: instance && doc ? sheetBars(doc).map((b) => ({ ...b, current: b.inverted ? 0 : b.max })) : [],
    conditions: [],
    showBars: true
  }
}

/** Changes a bar of a token: linked tokens write into the sheet, instances into the scene. */
export function setTokenBar(token: VttToken, index: number, value: number, mutateScene: (fn: (t: VttToken) => VttToken) => void): void {
  const e = token.entityId ? useWorld.getState().entities.find((x) => x.id === token.entityId) : undefined
  const doc = token.linkMode === 'linked' ? sheetOf(e) : undefined
  if (doc) {
    let n = -1
    useSheets.getState().update(doc.id, (d) => ({
      ...d,
      blocks: d.blocks.map((b) => {
        if (b.type !== 'resources') return b
        return { ...b, items: b.items.map((it) => (++n === index ? { ...it, current: value } : it)) }
      })
    }))
    return
  }
  mutateScene((t) => ({ ...t, bars: t.bars.map((b, i) => (i === index ? { ...b, current: value } : b)) }))
}

/** Turns a condition on or off: linked tokens keep theirs in the table (by entity), instances in the scene. */
export function toggleTokenCondition(token: VttToken, name: string, mutateScene: (fn: (t: VttToken) => VttToken) => void): void {
  const flip = (list: string[]): string[] => (list.includes(name) ? list.filter((c) => c !== name) : [...list, name].slice(-20))
  if (token.linkMode === 'linked' && token.entityId) {
    const eid = token.entityId
    useTable.getState().update((t) => {
      const next = flip(t.entityConditions[eid] ?? [])
      const entityConditions = { ...t.entityConditions }
      if (next.length) entityConditions[eid] = next
      else delete entityConditions[eid]
      return { ...t, entityConditions }
    })
    return
  }
  mutateScene((t) => ({ ...t, conditions: flip(t.conditions) }))
}

/** Removes tokens and their initiative entries; their attached lights stay where the token was, as free lights. */
export function removeTokens(scene: VttScene, ids: Set<string>): VttScene {
  const pos = new Map(scene.tokens.filter((t) => ids.has(t.id)).map((t) => [t.id, t]))
  return {
    ...scene,
    tokens: scene.tokens.filter((t) => !ids.has(t.id)),
    lights: scene.lights.map((l) => {
      const t = l.tokenId ? pos.get(l.tokenId) : undefined
      if (!t) return l
      const { tokenId: _drop, ...free } = l // eslint-disable-line @typescript-eslint/no-unused-vars
      return { ...free, x: t.x, y: t.y }
    }),
    // an emanation around a removed token stays where the token was, as a free circle
    templates: scene.templates.map((t) => {
      const tok = t.tokenId ? pos.get(t.tokenId) : undefined
      if (!tok) return t
      const { tokenId: _drop, ...free } = t // eslint-disable-line @typescript-eslint/no-unused-vars
      return { ...free, x: tok.x, y: tok.y }
    }),
    initiative: { ...scene.initiative, entries: scene.initiative.entries.filter((e) => !e.tokenId || !ids.has(e.tokenId)) }
  }
}
