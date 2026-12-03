import dagre from '@dagrejs/dagre'
import type { Entity, RelationCategory } from '@shared/types'
import { fold } from '@renderer/lib/entity-meta'

/* Family structure is never stored twice: it is read from the entities' relations (SSOT). */

export type FamilyKind = 'parent' | 'child' | 'spouse' | 'sibling' | 'ally'

const norm = (label: string): string => fold(label).replace(/\s+/g, ' ').trim()

const LABELS: Record<FamilyKind, string[]> = {
  parent: ['pai de', 'mae de', 'pai/mae de', 'genitor de', 'genitora de', 'progenitor de', 'progenitora de', 'pai(mae) de'],
  child: ['filho de', 'filha de', 'filho(a) de', 'filhe de', 'filho/filha de'],
  spouse: ['conjuge de', 'casado com', 'casada com', 'casado(a) com', 'esposo de', 'esposa de', 'marido de', 'mulher de', 'consorte de'],
  sibling: ['irmao de', 'irma de', 'irmao(a) de', 'irma(o) de', 'irmao/irma de', 'meio-irmao de', 'meia-irma de', 'gemeo de', 'gemea de'],
  ally: ['aliado de', 'aliada de', 'aliado(a) de', 'alianca com', 'aliados com']
}
const LOOKUP = new Map<string, FamilyKind>(Object.entries(LABELS).flatMap(([k, list]) => list.map((l) => [l, k as FamilyKind] as [string, FamilyKind])))

export function classify(label: string): FamilyKind | null {
  return LOOKUP.get(norm(label)) ?? null
}

export interface RelationRef {
  ownerId: string
  targetEntityId: string
  label: string
  category: RelationCategory
}

export interface FamilyLink {
  key: string
  kind: 'parent' | 'spouse' | 'sibling' | 'ally' | 'other'
  /** parent links: a = parent, b = child. other links: a = owner. */
  a: string
  b: string
  label: string
  refs: RelationRef[]
}

/** Every family link between the given entities, merged when both sides recorded it. */
export function familyLinks(entities: Entity[], memberIds: Set<string>): FamilyLink[] {
  const out = new Map<string, FamilyLink>()
  const put = (link: Omit<FamilyLink, 'refs'>, ref: RelationRef): void => {
    const cur = out.get(link.key)
    if (cur) cur.refs.push(ref)
    else out.set(link.key, { ...link, refs: [ref] })
  }
  for (const e of entities) {
    if (!memberIds.has(e.id)) continue
    for (const r of e.relations) {
      if (!memberIds.has(r.targetEntityId) || r.targetEntityId === e.id) continue
      const ref = { ownerId: e.id, targetEntityId: r.targetEntityId, label: r.label, category: r.category }
      const kind = classify(r.label)
      if (kind === 'parent') put({ key: `p:${e.id}>${r.targetEntityId}`, kind: 'parent', a: e.id, b: r.targetEntityId, label: 'pai/mãe' }, ref)
      else if (kind === 'child') put({ key: `p:${r.targetEntityId}>${e.id}`, kind: 'parent', a: r.targetEntityId, b: e.id, label: 'pai/mãe' }, ref)
      else if (kind) {
        const [a, b] = [e.id, r.targetEntityId].sort()
        put({ key: `${kind}:${a}|${b}`, kind, a, b, label: kind }, ref)
      } else if (r.category === 'family') put({ key: `o:${e.id}>${r.targetEntityId}:${norm(r.label)}`, kind: 'other', a: e.id, b: r.targetEntityId, label: r.label }, ref)
    }
  }
  return [...out.values()]
}

/** Direct relatives of one entity across the whole world (not only the tree). */
export function relativesOf(entities: Entity[], id: string): Record<'parents' | 'children' | 'spouses' | 'siblings', string[]> {
  const all = new Set(entities.map((e) => e.id))
  const res = { parents: new Set<string>(), children: new Set<string>(), spouses: new Set<string>(), siblings: new Set<string>() }
  for (const link of familyLinks(entities, all)) {
    if (link.kind === 'parent') {
      if (link.b === id) res.parents.add(link.a)
      if (link.a === id) res.children.add(link.b)
    } else if (link.kind === 'spouse' || link.kind === 'sibling') {
      const other = link.a === id ? link.b : link.b === id ? link.a : null
      if (other) (link.kind === 'spouse' ? res.spouses : res.siblings).add(other)
    }
  }
  return { parents: [...res.parents], children: [...res.children], spouses: [...res.spouses], siblings: [...res.siblings] }
}

export const CARD_W = 220
export const CARD_H = 92
const GAP = 40

/**
 * Generational layout: spouses are packed side by side into one unit, units are ranked top-down by parent → child
 * links (dagre), then each unit is unpacked. Cycles in bad data are tolerated by dagre.
 */
export function layoutFamily(memberIds: string[], links: FamilyLink[]): Record<string, { x: number; y: number }> {
  if (memberIds.length === 0) return {}
  const parent = new Map(memberIds.map((id) => [id, id]))
  const find = (x: string): string => {
    while (parent.get(x) !== x) x = parent.get(x)!
    return x
  }
  for (const l of links) if (l.kind === 'spouse' && parent.has(l.a) && parent.has(l.b)) parent.set(find(l.a), find(l.b))

  const units = new Map<string, string[]>()
  for (const id of memberIds) {
    const root = find(id)
    units.set(root, [...(units.get(root) ?? []), id])
  }
  const g = new dagre.graphlib.Graph()
  g.setGraph({ rankdir: 'TB', nodesep: 60, ranksep: 110 })
  g.setDefaultEdgeLabel(() => ({}))
  for (const [root, ms] of units) g.setNode(root, { width: ms.length * CARD_W + (ms.length - 1) * GAP, height: CARD_H })
  for (const l of links) {
    if (l.kind !== 'parent') continue
    const ua = find(l.a)
    const ub = find(l.b)
    if (ua !== ub) g.setEdge(ua, ub)
  }
  dagre.layout(g)

  const out: Record<string, { x: number; y: number }> = {}
  for (const [root, ms] of units) {
    const n = g.node(root)
    const left = n.x - n.width / 2
    ms.forEach((id, i) => {
      out[id] = { x: Math.round(left + i * (CARD_W + GAP)), y: Math.round(n.y - CARD_H / 2) }
    })
  }
  return out
}

/** The label stored on the entity when a link is created in the tree. */
export const LINK_CHOICES: Array<{ id: string; text: (a: string, b: string) => string; label: string; category: RelationCategory }> = [
  { id: 'father', text: (a, b) => `${a} é pai de ${b}`, label: 'pai de', category: 'family' },
  { id: 'mother', text: (a, b) => `${a} é mãe de ${b}`, label: 'mãe de', category: 'family' },
  { id: 'child', text: (a, b) => `${a} é filho(a) de ${b}`, label: 'filho(a) de', category: 'family' },
  { id: 'spouse', text: (a, b) => `${a} e ${b} são cônjuges`, label: 'cônjuge de', category: 'family' },
  { id: 'sibling', text: (a, b) => `${a} e ${b} são irmãos`, label: 'irmão(ã) de', category: 'family' },
  { id: 'ally', text: (a, b) => `${a} e ${b} são aliados`, label: 'aliado de', category: 'social' }
]
