import type { VttScene } from '@shared/types'

/*
 * The players window gets a fresh copy of the whole scene many times per second (every token step of a drag).
 * Reusing the parts that did not change keeps their object identity, so the stage only redraws what changed:
 * dragging one token no longer recomputes every light, repaints the fog or re-renders the other tokens. Lists of
 * things with an id (tokens, walls, lights, templates, drawings, fog areas) are reused item by item: moving one door
 * only redoes the lights near it, and a new fog area is painted on top instead of repainting all of them.
 */

type Item = { id: string }
type Memo = { json: string; value: unknown }

/** Sections compared as a whole. */
const SECTIONS = ['lighting', 'grid', 'theater', 'initiative', 'playersView'] as const
/** Sections that are lists of items with an id. */
const LISTS = ['tokens', 'walls', 'lights', 'templates', 'drawings'] as const

/** Reuses the items of a list that did not change (same id and content). */
class ListMemo {
  private items = new Map<string, { json: string; item: Item }>()
  private list: Item[] | null = null
  private json = ''

  clear(): void {
    this.items.clear()
    this.list = null
    this.json = ''
  }

  /** `next` with unchanged items replaced by the previous objects (the previous list itself if nothing changed). */
  apply(next: Item[] | undefined): Item[] | undefined {
    if (!Array.isArray(next)) {
      this.clear()
      return next
    }
    const seen = new Set<string>()
    const jsons: string[] = []
    const prev = this.list
    let same = !!prev && prev.length === next.length
    const out = next.map((item, i) => {
      const json = JSON.stringify(item)
      jsons.push(json)
      const id = item?.id
      if (typeof id !== 'string') {
        same = false
        return item
      }
      seen.add(id)
      const old = this.items.get(id)
      if (old && old.json === json) {
        if (!prev || prev[i] !== old.item) same = false
        return old.item
      }
      same = false
      this.items.set(id, { json, item })
      return item
    })
    for (const id of [...this.items.keys()]) if (!seen.has(id)) this.items.delete(id)
    const json = `[${jsons.join(',')}]`
    if (same && prev && json === this.json) return prev
    this.list = out
    this.json = json
    return out
  }
}

export class SceneReconciler {
  private prev: VttScene | null = null
  private sections = new Map<string, Memo>()
  private lists = new Map<string, ListMemo>(LISTS.map((k) => [k, new ListMemo()]))
  private fogOps = new ListMemo()
  private fog: Memo | null = null

  reset(): void {
    this.prev = null
    this.sections.clear()
    for (const l of this.lists.values()) l.clear()
    this.fogOps.clear()
    this.fog = null
  }

  /** `next` with every unchanged part replaced by the previous object (the previous scene itself if nothing changed). */
  apply(next: VttScene | null): VttScene | null {
    if (!next || !this.prev || this.prev.id !== next.id) this.reset()
    if (!next) return next
    const prev = this.prev
    const src = next as unknown as Record<string, unknown>
    const out = { ...next } as Record<string, unknown>
    let changed = !prev
    for (const key of SECTIONS) {
      const value = src[key]
      const json = JSON.stringify(value) ?? ''
      const old = this.sections.get(key)
      if (old && old.json === json) out[key] = old.value
      else {
        changed = true
        this.sections.set(key, { json, value })
      }
    }
    for (const key of LISTS) {
      const value = this.lists.get(key)!.apply(src[key] as Item[] | undefined)
      out[key] = value
      if (!prev || value !== (prev as unknown as Record<string, unknown>)[key]) changed = true
    }
    // fog: its areas one by one (appending an area keeps the others)
    const fog = next.fog
    if (fog && typeof fog === 'object') {
      const ops = this.fogOps.apply(fog.ops as unknown as Item[]) as unknown as VttScene['fog']['ops']
      const json = JSON.stringify({ ...fog, ops: undefined })
      const old = this.fog
      if (old && old.json === json && (old.value as VttScene['fog']).ops === ops) out.fog = old.value
      else {
        changed = true
        out.fog = { ...fog, ops }
        this.fog = { json, value: out.fog }
      }
    } else {
      this.fogOps.clear()
      this.fog = null
      if (!prev || prev.fog !== fog) changed = true
    }
    // anything else (name, map, mode, timestamps...)
    if (prev) {
      const known = new Set<string>([...SECTIONS, ...LISTS, 'fog'])
      for (const k of new Set([...Object.keys(src), ...Object.keys(prev)])) {
        if (known.has(k)) continue
        if (JSON.stringify(src[k]) !== JSON.stringify((prev as unknown as Record<string, unknown>)[k])) changed = true
      }
    }
    const result = changed ? (out as unknown as VttScene) : prev!
    this.prev = result
    return result
  }
}
