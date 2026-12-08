import { promises as fs } from 'node:fs'
import path from 'node:path'
import type { BacklinkSource, Backlinks, ChronosDoc, DocKind, Entity, FlowDoc, GenealogyTree, JournalKind, MapDoc, MentionEdge, SearchHit, SheetDoc, VttScene } from '@shared/types'
import { normalizeSheetDoc } from '@shared/sheet-model'
import { normalizeScene } from '@shared/vtt-model'
import { pathExists, readJson } from './fs-utils'
import { parseDocument } from './frontmatter'
import { worldDir } from './worlds'

/** Mentions are stored in Markdown as [@Name](entity:<uuid>). */
export const MENTION_RE = /\[@([^\]]*)\]\(entity:([a-f0-9-]{36})\)/g

interface DocInfo {
  kind: DocKind
  id: string
  journalKind?: JournalKind
  /** Journal / flow title (entity titles are read from entities.json at query time). */
  title: string
  mentions: Set<string>
  raw: string
  norm: string
}

const indexes = new Map<string, Map<string, DocInfo>>()
const building = new Map<string, Promise<Map<string, DocInfo>>>()

/** Length-preserving fold: lowercase and strip accents so snippet offsets stay valid. */
export function fold(s: string): string {
  return s.replace(/[\u00C0-\u024F]/g, (ch) => ch.normalize('NFD')[0]).toLowerCase()
}

export function plainText(markdown: string): string {
  return markdown
    .replace(MENTION_RE, '@$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^>\s?\[![\w-]+\][^\n]*/gm, '')
    .replace(/[#>*_`~]|^\s*[-+]\s+(\[[ xX]\]\s+)?/gm, '')
    // entities written by the Markdown serializer (&nbsp; for empty lines, &amp;…)
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

const key = (kind: DocKind, id: string): string => `${kind}:${id}`

function makeDoc(
  kind: DocKind,
  id: string,
  title: string,
  body: string,
  journalKind?: JournalKind,
  extraMentions: string[] = []
): DocInfo {
  const mentions = new Set<string>(extraMentions)
  for (const m of body.matchAll(MENTION_RE)) mentions.add(m[2])
  const raw = plainText(body)
  return { kind, id, journalKind, title, mentions, raw, norm: fold(raw) }
}

/** Every text field of a flow, as one Markdown-ish string, plus the entities linked by hand. */
function flowContent(doc: FlowDoc): { text: string; linked: string[] } {
  const parts: string[] = []
  const linked = new Set<string>()
  const addNotes = (notes: unknown): void => {
    if (Array.isArray(notes)) for (const n of notes) if (typeof n?.text === 'string') parts.push(n.text)
  }
  for (const node of doc.nodes) {
    const d = node.data as Record<string, unknown>
    for (const field of ['title', 'summary', 'condition', 'consequence', 'text', 'caption']) {
      if (typeof d[field] === 'string') parts.push(d[field] as string)
    }
    addNotes(d.notesAbove)
    addNotes(d.notesBelow)
    if (Array.isArray(d.linkedEntityIds)) for (const id of d.linkedEntityIds) if (typeof id === 'string') linked.add(id)
  }
  for (const edge of doc.edges) if (edge.label) parts.push(edge.label)
  return { text: parts.join('\n\n'), linked: [...linked] }
}

export async function indexFlow(worldId: string, doc: FlowDoc): Promise<void> {
  const map = await ensure(worldId)
  const { text, linked } = flowContent(doc)
  map.set(key('flow', doc.id), makeDoc('flow', doc.id, doc.name, text, undefined, linked))
}

function mapContent(doc: MapDoc): { text: string; linked: string[] } {
  const parts = [doc.name]
  const linked = new Set<string>()
  for (const p of doc.pins) {
    if (p.label) parts.push(p.label)
    if (p.entityId) linked.add(p.entityId)
  }
  for (const s of [...doc.regions, ...doc.routes]) {
    if (s.name) parts.push(s.name)
    if (s.entityId) linked.add(s.entityId)
  }
  return { text: parts.join('\n'), linked: [...linked] }
}

export async function indexMap(worldId: string, doc: MapDoc): Promise<void> {
  const map = await ensure(worldId)
  const { text, linked } = mapContent(doc)
  map.set(key('map', doc.id), makeDoc('map', doc.id, doc.name, text, undefined, linked))
}

export async function indexTree(worldId: string, tree: GenealogyTree): Promise<void> {
  const map = await ensure(worldId)
  map.set(key('tree', tree.id), makeDoc('tree', tree.id, tree.name, tree.name, undefined, tree.memberIds))
}

function putEvents(map: Map<string, DocInfo>, doc: ChronosDoc): void {
  for (const k of [...map.keys()]) if (k.startsWith('event:')) map.delete(k)
  for (const ev of doc.events) map.set(key('event', ev.id), makeDoc('event', ev.id, ev.title, `${ev.title}\n\n${ev.description}`, undefined, ev.entityIds))
}

/** The timeline is one file; every event is indexed as its own document so backlinks can point at it. */
export async function indexChronos(worldId: string, doc: ChronosDoc): Promise<void> {
  putEvents(await ensure(worldId), doc)
}

/** Searchable text of a sheet: names of blocks and items, notes, card texts and free-text blocks (with @mentions). */
function sheetContent(doc: SheetDoc): string {
  const parts: string[] = [doc.name]
  for (const b of doc.blocks) {
    if (b.title) parts.push(b.title)
    if (b.type === 'text') parts.push(b.text)
    else if (b.type === 'portrait') parts.push(b.caption)
    else
      for (const it of b.items as Array<{ name: string; notes?: string; description?: string }>) {
        parts.push(it.name)
        if (it.notes) parts.push(it.notes)
        if (it.description) parts.push(it.description)
      }
  }
  return parts.filter(Boolean).join('\n\n')
}

export async function indexSheet(worldId: string, doc: SheetDoc): Promise<void> {
  const map = await ensure(worldId)
  map.set(key('sheet', doc.id), makeDoc('sheet', doc.id, doc.name, sheetContent(doc)))
}

/** VTT scene: names of tokens and portraits, caption; tokens and portraits of Wiki entities link the scene to them. */
function vttContent(scene: VttScene): { text: string; linked: string[] } {
  const portraits = scene.theater.layouts.flatMap((l) => l.portraits)
  const parts = [scene.name, ...scene.theater.layouts.flatMap((l) => [l.name, l.caption]), ...scene.tokens.map((t) => t.name), ...portraits.map((p) => p.name)]
  const linked = [...scene.tokens.map((t) => t.entityId), ...portraits.map((p) => p.entityId)].filter((x): x is string => !!x)
  return { text: parts.filter(Boolean).join('\n'), linked: [...new Set(linked)] }
}

export async function indexVttScene(worldId: string, scene: VttScene): Promise<void> {
  const map = await ensure(worldId)
  const { text, linked } = vttContent(scene)
  map.set(key('vtt', scene.id), makeDoc('vtt', scene.id, scene.name, text, undefined, linked))
}

/** Entity → entity links made by @mentions inside wiki pages. */
export async function mentionGraph(worldId: string): Promise<MentionEdge[]> {
  const map = await ensure(worldId)
  const out: MentionEdge[] = []
  for (const doc of map.values()) {
    if (doc.kind !== 'entity') continue
    for (const target of doc.mentions) if (target !== doc.id) out.push({ from: doc.id, to: target, count: 1 })
  }
  return out
}

async function readDir(dir: string): Promise<string[]> {
  try {
    return (await fs.readdir(dir)).filter((f) => f.endsWith('.md'))
  } catch {
    return []
  }
}

async function build(worldId: string): Promise<Map<string, DocInfo>> {
  const root = worldDir(worldId)
  const map = new Map<string, DocInfo>()
  for (const file of await readDir(path.join(root, 'wiki'))) {
    const id = file.slice(0, -3)
    try {
      const { body } = parseDocument(await fs.readFile(path.join(root, 'wiki', file), 'utf8'))
      map.set(key('entity', id), makeDoc('entity', id, '', body))
    } catch {
      /* unreadable files are skipped */
    }
  }
  for (const file of await readDir(path.join(root, 'journal'))) {
    const id = file.slice(0, -3)
    try {
      const { fields, body } = parseDocument(await fs.readFile(path.join(root, 'journal', file), 'utf8'))
      const kind = fields.kind === 'idea' ? 'idea' : 'session'
      map.set(key('journal', id), makeDoc('journal', id, String(fields.title ?? 'Sem título'), body, kind))
    } catch {
      /* skipped */
    }
  }
  for (const [dir, kind] of [
    ['maps', 'map'],
    ['genealogy', 'tree']
  ] as const) {
    try {
      for (const file of await fs.readdir(path.join(root, dir))) {
        if (!file.endsWith('.json')) continue
        const id = file.slice(0, -5)
        try {
          const raw = await readJson<Record<string, unknown>>(path.join(root, dir, file))
          if (kind === 'map' && Array.isArray(raw.pins)) {
            const { text, linked } = mapContent(raw as unknown as MapDoc)
            map.set(key('map', id), makeDoc('map', id, String(raw.name ?? 'Mapa'), text, undefined, linked))
          } else if (kind === 'tree' && Array.isArray(raw.memberIds)) {
            const members = (raw.memberIds as unknown[]).filter((x): x is string => typeof x === 'string')
            map.set(key('tree', id), makeDoc('tree', id, String(raw.name ?? 'Árvore'), String(raw.name ?? ''), undefined, members))
          }
        } catch {
          /* skipped */
        }
      }
    } catch {
      /* folder not created yet */
    }
  }
  try {
    const chronos = await readJson<ChronosDoc>(path.join(root, 'chronos.json'))
    if (Array.isArray(chronos.events)) putEvents(map, { schemaVersion: 1, tracks: [], eras: [], events: chronos.events.filter((e) => e && typeof e.id === 'string').map((e) => ({ ...e, description: String(e.description ?? ''), title: String(e.title ?? 'Evento'), entityIds: Array.isArray(e.entityIds) ? e.entityIds : [] })) })
  } catch {
    /* no timeline yet */
  }
  try {
    for (const file of await fs.readdir(path.join(root, 'vtt'))) {
      if (!file.endsWith('.json') || file.startsWith('_')) continue
      try {
        const id = file.slice(0, -5)
        const scene = normalizeScene(await readJson(path.join(root, 'vtt', file)), id)
        const { text, linked } = vttContent(scene)
        map.set(key('vtt', id), makeDoc('vtt', id, scene.name, text, undefined, linked))
      } catch {
        /* skipped */
      }
    }
  } catch {
    /* no vtt folder yet */
  }
  try {
    for (const file of await fs.readdir(path.join(root, 'sheets'))) {
      if (!file.endsWith('.json')) continue
      try {
        const id = file.slice(0, -5)
        const doc = normalizeSheetDoc(await readJson(path.join(root, 'sheets', file)), id)
        map.set(key('sheet', id), makeDoc('sheet', id, doc.name, sheetContent(doc)))
      } catch {
        /* skipped */
      }
    }
  } catch {
    /* no sheets folder yet */
  }
  try {
    for (const file of await fs.readdir(path.join(root, 'flows'))) {
      if (!file.endsWith('.json') || file === '_folders.json') continue
      try {
        const doc = await readJson<FlowDoc>(path.join(root, 'flows', file))
        if (!Array.isArray(doc.nodes)) continue
        const { text, linked } = flowContent(doc)
        const id = file.slice(0, -5)
        map.set(key('flow', id), makeDoc('flow', id, String(doc.name ?? 'Fluxo'), text, undefined, linked))
      } catch {
        /* skipped */
      }
    }
  } catch {
    /* no flows folder yet */
  }
  return map
}

async function ensure(worldId: string): Promise<Map<string, DocInfo>> {
  const existing = indexes.get(worldId)
  if (existing) return existing
  let pending = building.get(worldId)
  if (!pending) {
    pending = build(worldId).then((m) => {
      indexes.set(worldId, m)
      building.delete(worldId)
      return m
    })
    building.set(worldId, pending)
  }
  return pending
}

/** Called when a world is opened: files may have changed through cloud sync. */
export function invalidateIndex(worldId: string): void {
  indexes.delete(worldId)
}

export async function indexEntityBody(worldId: string, id: string, body: string): Promise<void> {
  const map = await ensure(worldId)
  map.set(key('entity', id), makeDoc('entity', id, '', body))
}

export async function indexJournalBody(
  worldId: string,
  id: string,
  title: string,
  kind: JournalKind,
  body: string
): Promise<void> {
  const map = await ensure(worldId)
  map.set(key('journal', id), makeDoc('journal', id, title, body, kind))
}

export async function updateJournalTitle(worldId: string, id: string, title: string, kind: JournalKind): Promise<void> {
  const map = await ensure(worldId)
  const doc = map.get(key('journal', id))
  if (doc) {
    doc.title = title
    doc.journalKind = kind
  }
}

export async function removeFromIndex(worldId: string, kind: DocKind, id: string): Promise<void> {
  const map = await ensure(worldId)
  map.delete(key(kind, id))
}

async function readEntities(worldId: string): Promise<Entity[]> {
  const file = path.join(worldDir(worldId), 'entities.json')
  if (!(await pathExists(file))) return []
  const data = await readJson<{ entities?: Entity[] }>(file)
  return Array.isArray(data.entities) ? data.entities : []
}

export async function backlinks(worldId: string, entityId: string): Promise<Backlinks> {
  const [map, entities] = await Promise.all([ensure(worldId), readEntities(worldId)])
  const names = new Map(entities.map((e) => [e.id, e.name]))

  const mentions: BacklinkSource[] = []
  for (const doc of map.values()) {
    if (!doc.mentions.has(entityId)) continue
    if (doc.kind === 'entity' && doc.id === entityId) continue
    if (doc.kind === 'entity') {
      const name = names.get(doc.id)
      if (name) mentions.push({ kind: 'entity', id: doc.id, title: name })
    } else if (doc.kind === 'journal') {
      mentions.push({ kind: 'journal', id: doc.id, title: doc.title, journalKind: doc.journalKind })
    } else {
      mentions.push({ kind: doc.kind, id: doc.id, title: doc.title })
    }
  }
  mentions.sort((a, b) => a.title.localeCompare(b.title, 'pt-BR'))

  const relations = entities
    .filter((e) => e.id !== entityId)
    .flatMap((e) =>
      e.relations
        .filter((r) => r.targetEntityId === entityId)
        .map((r) => ({ fromEntityId: e.id, fromName: e.name, label: r.label, category: r.category }))
    )
    .sort((a, b) => a.fromName.localeCompare(b.fromName, 'pt-BR'))

  return { mentions, relations }
}

export async function fullText(worldId: string, query: string, limit = 30): Promise<SearchHit[]> {
  const tokens = fold(query).split(/\s+/).filter(Boolean)
  if (tokens.length === 0) return []
  const [map, entities] = await Promise.all([ensure(worldId), readEntities(worldId)])
  const names = new Map(entities.map((e) => [e.id, e.name]))

  const hits: SearchHit[] = []
  for (const doc of map.values()) {
    if (!tokens.every((t) => doc.norm.includes(t))) continue
    const title = doc.kind === 'entity' ? names.get(doc.id) : doc.title
    if (!title) continue
    const at = doc.norm.indexOf(tokens[0])
    const from = Math.max(0, at - 40)
    const snippet = (from > 0 ? '…' : '') + doc.raw.slice(from, at + tokens[0].length + 80) + '…'
    hits.push({ kind: doc.kind, id: doc.id, title, snippet, journalKind: doc.journalKind })
    if (hits.length >= limit) break
  }
  return hits
}
