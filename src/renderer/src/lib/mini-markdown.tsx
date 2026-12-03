import { useEffect, useRef, useState, type ReactNode } from 'react'
import { EntityAvatar } from '@renderer/components/EntityAvatar'
import { EntityHoverCard, type HoverTarget } from '@renderer/components/EntityHoverCard'
import { assetUrl, cn } from '@renderer/lib/utils'
import { useWorld } from '@renderer/store/world-store'

const MENTION = /\[@([^\]]*)\]\(entity:([a-f0-9-]{36})\)/g

export function extractMentionIds(text: string): string[] {
  return [...text.matchAll(MENTION)].map((m) => m[2])
}

/** Flips [ ] / [x] on one line of a Markdown string. */
export function toggleTaskLine(markdown: string, lineIndex: number): string {
  const lines = markdown.split('\n')
  const line = lines[lineIndex]
  if (line === undefined) return markdown
  lines[lineIndex] = line.replace(/\[( |x|X)\]/, (_m, c: string) => (c === ' ' ? '[x]' : '[ ]'))
  return lines.join('\n')
}

/* ----------------------------- entity chips ------------------------------ */

function useHoverCard(entityId: string): { handlers: { onMouseEnter: (e: React.MouseEvent) => void; onMouseLeave: () => void; onClick: () => void }; card: JSX.Element } {
  const [target, setTarget] = useState<HoverTarget | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  return {
    handlers: {
      onMouseEnter: (e) => {
        const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
        clearTimeout(timer.current)
        timer.current = setTimeout(() => setTarget({ entityId, rect }), 250)
      },
      onMouseLeave: () => {
        clearTimeout(timer.current)
        setTarget(null)
      },
      onClick: () => {
        clearTimeout(timer.current)
        setTarget(null)
      }
    },
    card: <EntityHoverCard target={target} />
  }
}

/** Inline @mention inside a node text: clickable, with hover preview. */
export function MentionChip({ id, label, onOpen }: { id: string; label: string; onOpen?: (id: string) => void }): JSX.Element {
  const entity = useWorld((s) => s.entities.find((e) => e.id === id) ?? null)
  const { handlers, card } = useHoverCard(id)
  return (
    <>
      <button
        type="button"
        {...handlers}
        onClick={() => {
          handlers.onClick()
          if (entity) onOpen?.(id)
        }}
        className={cn('nodrag nopan mention cursor-pointer border-0 font-[inherit]', !entity && 'mention-missing')}
      >
        @{entity ? entity.name : `${label} (removida)`}
      </button>
      {card}
    </>
  )
}

/** Badge for a linked entity (avatar + name), used in the footer of scenes. */
export function EntityChip({ id, onOpen, onRemove }: { id: string; onOpen: (id: string) => void; onRemove?: () => void }): JSX.Element | null {
  const entity = useWorld((s) => s.entities.find((e) => e.id === id) ?? null)
  const { handlers, card } = useHoverCard(id)
  if (!entity) return null
  return (
    <>
      <span className="nodrag nopan inline-flex items-center overflow-hidden rounded-full border bg-secondary text-xs">
        <button
          type="button"
          {...handlers}
          onClick={() => {
            handlers.onClick()
            onOpen(id)
          }}
          className="flex items-center gap-1.5 py-0.5 pl-0.5 pr-2 hover:bg-accent"
        >
          <EntityAvatar entity={entity} className="size-5 rounded-full" />
          <span className="max-w-[120px] truncate">{entity.name}</span>
        </button>
        {onRemove && (
          <button type="button" aria-label={`Desvincular ${entity.name}`} onClick={onRemove} className="px-1.5 py-0.5 text-muted-foreground hover:bg-accent hover:text-foreground">
            ×
          </button>
        )}
      </span>
      {card}
    </>
  )
}

/* ------------------------------ inline parse ------------------------------ */

const NAMED_ENTITIES: Record<string, string> = { nbsp: '\u00a0', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'" }

/** The Markdown serializer writes some characters as HTML entities (&nbsp; for empty lines, &amp;, &lt;…). */
export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+|#39);/gi, (m, code: string) => {
    const lower = code.toLowerCase()
    if (lower in NAMED_ENTITIES) return NAMED_ENTITIES[lower]
    const n = lower.startsWith('#x') ? parseInt(lower.slice(2), 16) : lower.startsWith('#') ? parseInt(lower.slice(1), 10) : NaN
    return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m
  })
}

/** An empty paragraph kept by the editor (several Enters in a row). */
const BLANK_LINE = /^\s*(&nbsp;|&#160;|&#xa0;|\u00a0|<br\s*\/?>)+\s*$/i
const plain = (t: string): string => decodeEntities(t.replace(/\\([_*[\]~`])/g, '$1'))

const INLINE = /\[@([^\]]*)\]\(entity:([a-f0-9-]{36})\)|\[([^\]]+)\]\((https?:[^)\s]+)\)|\*\*(.+?)\*\*|~~(.+?)~~|`([^`]+)`|(?<![*\w])\*([^*\n]+?)\*(?!\*)|(?<![\w_])_([^_\n]+?)_(?![\w_])/g

function renderInline(text: string, onOpen?: (id: string) => void, keyPrefix = 'i'): ReactNode[] {
  const out: ReactNode[] = []
  let last = 0
  let n = 0
  for (const m of text.matchAll(INLINE)) {
    const idx = m.index ?? 0
    if (idx > last) out.push(plain(text.slice(last, idx)))
    const key = `${keyPrefix}${n++}`
    if (m[2]) out.push(<MentionChip key={key} id={m[2]} label={m[1]} onOpen={onOpen} />)
    else if (m[4]) out.push(<a key={key} href={m[4]} target="_blank" rel="noopener noreferrer" className="nodrag text-primary underline">{m[3]}</a>)
    else if (m[5]) out.push(<strong key={key}>{renderInline(m[5], onOpen, key)}</strong>)
    else if (m[6]) out.push(<s key={key}>{renderInline(m[6], onOpen, key)}</s>)
    else if (m[7]) out.push(<code key={key} className="rounded bg-muted px-1 font-mono text-[0.85em]">{decodeEntities(m[7])}</code>)
    else if (m[8] || m[9]) out.push(<em key={key}>{renderInline(m[8] ?? m[9], onOpen, key)}</em>)
    last = idx + m[0].length
  }
  if (last < text.length) out.push(plain(text.slice(last)))
  return out
}

/* ------------------------------- block parse ------------------------------ */

interface Props {
  text: string
  onOpenEntity?: (id: string) => void
  /** When given, task checkboxes become clickable and report the new Markdown. */
  onChangeText?: (markdown: string) => void
  className?: string
  empty?: string
}

/**
 * Read-only rendering of the Markdown subset used in canvas nodes: paragraphs, headings, lists, tasks,
 * quotes/callouts, images, bold/italic/strike/code, links and @mentions.
 */
export function MiniMarkdown({ text, onOpenEntity, onChangeText, className, empty }: Props): JSX.Element {
  const worldId = useWorld((s) => s.worldId)
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  const blocks: ReactNode[] = []
  let i = 0
  let k = 0

  while (i < lines.length) {
    const line = lines[i]
    if (!line.trim()) {
      i++
      continue
    }
    const key = `b${k++}`

    // extra Enters in the editor: keep the empty line, never show "&nbsp;"
    if (BLANK_LINE.test(line)) {
      blocks.push(<div key={key} aria-hidden="true" className="h-[1.1em]" />)
      i++
      continue
    }

    const heading = /^(#{1,6})\s+(.*)$/.exec(line)
    if (heading) {
      const size = heading[1].length === 1 ? 'text-base font-bold' : heading[1].length === 2 ? 'text-[0.95rem] font-semibold' : 'font-semibold'
      blocks.push(<p key={key} className={size}>{renderInline(heading[2], onOpenEntity)}</p>)
      i++
      continue
    }

    if (/^\s*[-*+]\s+\[( |x|X)\]\s/.test(line)) {
      const items: ReactNode[] = []
      while (i < lines.length && /^\s*[-*+]\s+\[( |x|X)\]\s/.test(lines[i])) {
        const idx = i
        const m = /^\s*[-*+]\s+\[( |x|X)\]\s+(.*)$/.exec(lines[i])!
        const checked = m[1] !== ' '
        items.push(
          <li key={idx} className="flex items-start gap-1.5">
            <input
              type="checkbox"
              checked={checked}
              disabled={!onChangeText}
              aria-label={m[2] || 'Item'}
              onChange={() => onChangeText?.(toggleTaskLine(text, idx))}
              className="nodrag nopan mt-[3px] size-3.5 shrink-0 cursor-pointer accent-[hsl(var(--primary))]"
            />
            <span className={cn(checked && 'text-muted-foreground line-through')}>{renderInline(m[2], onOpenEntity)}</span>
          </li>
        )
        i++
      }
      blocks.push(<ul key={key} className="grid gap-0.5">{items}</ul>)
      continue
    }

    if (/^\s*[-*+]\s+/.test(line)) {
      const items: ReactNode[] = []
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i]) && !/^\s*[-*+]\s+\[( |x|X)\]\s/.test(lines[i])) {
        items.push(<li key={i}>{renderInline(lines[i].replace(/^\s*[-*+]\s+/, ''), onOpenEntity)}</li>)
        i++
      }
      blocks.push(<ul key={key} className="list-disc pl-5">{items}</ul>)
      continue
    }

    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items: ReactNode[] = []
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        items.push(<li key={i}>{renderInline(lines[i].replace(/^\s*\d+[.)]\s+/, ''), onOpenEntity)}</li>)
        i++
      }
      blocks.push(<ol key={key} className="list-decimal pl-5">{items}</ol>)
      continue
    }

    if (/^>/.test(line)) {
      const quoted: string[] = []
      while (i < lines.length && /^>/.test(lines[i])) {
        quoted.push(lines[i].replace(/^>\s?/, ''))
        i++
      }
      const callout = /^\[!([A-Za-z-]+)\]\s*(.*)$/.exec(quoted[0] ?? '')
      const body = (callout ? [callout[2], ...quoted.slice(1)] : quoted).filter((l) => l.trim())
      const accent = callout?.[1] === 'warning' ? 'hsl(var(--warning))' : callout?.[1] === 'danger' ? 'hsl(var(--destructive))' : callout?.[1] === 'tip' ? 'hsl(var(--success))' : 'hsl(var(--primary))'
      blocks.push(
        <blockquote key={key} className="rounded-r border-l-[3px] bg-muted/50 px-2.5 py-1" style={{ borderColor: callout ? accent : 'hsl(var(--border))' }}>
          {body.map((l, j) => (
            <p key={j}>{renderInline(l, onOpenEntity)}</p>
          ))}
        </blockquote>
      )
      continue
    }

    const image = /^!\[([^\]]*)\]\((assets\/[^)]+)\)\s*$/.exec(line)
    if (image && worldId) {
      blocks.push(<img key={key} src={assetUrl(worldId, image[2])} alt={image[1]} className="max-h-48 max-w-full rounded" draggable={false} />)
      i++
      continue
    }

    if (/^(-{3,}|\*{3,})\s*$/.test(line)) {
      blocks.push(<hr key={key} className="border-border" />)
      i++
      continue
    }

    const para: string[] = []
    while (i < lines.length && lines[i].trim() && !BLANK_LINE.test(lines[i]) && !/^(#{1,6}\s|\s*[-*+]\s|\s*\d+[.)]\s|>|!\[)/.test(lines[i])) {
      para.push(lines[i])
      i++
    }
    if (para.length === 0) {
      para.push(lines[i])
      i++
    }
    blocks.push(<p key={key}>{renderInline(para.join(' '), onOpenEntity)}</p>)
  }

  if (blocks.length === 0) {
    return empty ? <p className={cn('text-muted-foreground/70 italic', className)}>{empty}</p> : <></>
  }
  return <div className={cn('grid gap-1.5 text-[13px] leading-snug', className)}>{blocks}</div>
}
