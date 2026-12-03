import type { FlowNote } from '@shared/types'
import { extractMentionIds } from '@renderer/lib/mini-markdown'

interface Texty {
  title?: unknown
  summary?: unknown
  condition?: unknown
  consequence?: unknown
  notesAbove?: FlowNote[]
  notesBelow?: FlowNote[]
  linkedEntityIds?: string[]
}

/** Entities a scene/check refers to: the ones linked by hand plus every @mention in its texts and notes. */
export function entityIdsOfNode(data: Texty): string[] {
  const ids = new Set<string>(data.linkedEntityIds ?? [])
  const texts = [data.title, data.summary, data.condition, data.consequence].filter((t): t is string => typeof t === 'string')
  for (const n of [...(data.notesAbove ?? []), ...(data.notesBelow ?? [])]) texts.push(n.text)
  for (const t of texts) for (const id of extractMentionIds(t)) ids.add(id)
  return [...ids]
}
