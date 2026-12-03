import { forwardRef, useEffect, useImperativeHandle, useState } from 'react'
import { mergeAttributes } from '@tiptap/core'
import Mention from '@tiptap/extension-mention'
import { ReactRenderer } from '@tiptap/react'
import type { SuggestionKeyDownProps, SuggestionProps } from '@tiptap/suggestion'
import { fold, typeInfo } from '@renderer/lib/entity-meta'
import { cn } from '@renderer/lib/utils'
import { useWorld } from '@renderer/store/world-store'

interface MentionItem {
  id: string
  label: string
  type: string
  hint: string
}

interface ListHandle {
  onKeyDown: (props: SuggestionKeyDownProps) => boolean
}

const MentionList = forwardRef<ListHandle, SuggestionProps<MentionItem, { id: string; label: string }>>((props, ref) => {
  const [selected, setSelected] = useState(0)
  useEffect(() => setSelected(0), [props.items])

  const pick = (index: number): void => {
    const item = props.items[index]
    if (item) props.command({ id: item.id, label: item.label })
  }

  useImperativeHandle(ref, () => ({
    onKeyDown: ({ event }) => {
      if (props.items.length === 0) return false
      if (event.key === 'ArrowUp') {
        setSelected((i) => (i + props.items.length - 1) % props.items.length)
        return true
      }
      if (event.key === 'ArrowDown') {
        setSelected((i) => (i + 1) % props.items.length)
        return true
      }
      if (event.key === 'Enter' || event.key === 'Tab') {
        pick(selected)
        return true
      }
      return false
    }
  }))

  if (props.items.length === 0) return null
  return (
    <ul
      role="listbox"
      aria-label="Entidades"
      className="max-h-64 w-72 overflow-y-auto rounded-md border bg-popover p-1 text-popover-foreground shadow-xl"
    >
      {props.items.map((item, index) => (
        <li key={item.id} role="option" aria-selected={index === selected}>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault()
              pick(index)
            }}
            onMouseEnter={() => setSelected(index)}
            className={cn('flex w-full items-baseline gap-2 rounded-sm px-2 py-1.5 text-left text-sm', index === selected && 'bg-accent text-accent-foreground')}
          >
            <span className="truncate font-medium">{item.label}</span>
            <span className="ml-auto shrink-0 text-xs text-muted-foreground">{item.type}</span>
          </button>
          {item.hint && index === selected && (
            <p className="truncate px-2 pb-1 text-xs text-muted-foreground">{item.hint}</p>
          )}
        </li>
      ))}
    </ul>
  )
})
MentionList.displayName = 'MentionList'

function searchEntities(query: string): MentionItem[] {
  const q = fold(query.trim())
  const scored: Array<{ score: number; item: MentionItem }> = []
  for (const e of useWorld.getState().entities) {
    const names = [e.name, ...e.aliases].map(fold)
    let score = -1
    if (!q) score = 3
    else if (names.some((n) => n.startsWith(q))) score = 0
    else if (names.some((n) => n.split(/\s+/).some((w) => w.startsWith(q)))) score = 1
    else if (names.some((n) => n.includes(q))) score = 2
    if (score < 0) continue
    scored.push({ score, item: { id: e.id, label: e.name, type: typeInfo(e.type).label, hint: e.summary } })
  }
  return scored
    .sort((a, b) => a.score - b.score || a.item.label.localeCompare(b.item.label, 'pt-BR'))
    .slice(0, 8)
    .map((s) => s.item)
}

function entityOf(id: string): { name: string; summary: string } | null {
  const e = useWorld.getState().entities.find((x) => x.id === id)
  return e ? { name: e.name, summary: e.summary } : null
}

/** @mentions bound to wiki entities. Stored in Markdown as [@Name](entity:<id>). */
export const EntityMention = Mention.extend({
  renderHTML({ node }) {
    const id = String(node.attrs.id ?? '')
    const label = String(node.attrs.label ?? '')
    const entity = entityOf(id)
    return [
      'span',
      mergeAttributes(
        { 'data-type': 'mention', 'data-id': id, 'data-label': label },
        {
          class: entity ? 'mention' : 'mention mention-missing',
          'data-mention-id': id
        }
      ),
      entity ? `@${entity.name}` : `@${label} (removida)`
    ]
  },

  renderText({ node }) {
    return `@${entityOf(String(node.attrs.id))?.name ?? node.attrs.label ?? ''}`
  },

  markdownTokenizer: {
    name: 'mention',
    level: 'inline',
    start: (src: string) => src.indexOf('[@'),
    tokenize(src) {
      const match = /^\[@([^\]]*)\]\(entity:([a-f0-9-]{36})\)/.exec(src)
      if (!match) return undefined
      return { type: 'mention', raw: match[0], attributes: { id: match[2], label: match[1] } }
    }
  },

  parseMarkdown: (token, helpers) => helpers.createNode('mention', { id: token.attributes?.id, label: token.attributes?.label }),

  renderMarkdown: (node) => {
    const id = String(node.attrs?.id ?? '')
    const label = String(entityOf(id)?.name ?? node.attrs?.label ?? '').replace(/[[\]]/g, '')
    return `[@${label}](entity:${id})`
  }
}).configure({
  suggestion: {
    char: '@',
    allowSpaces: true,
    items: ({ query }: { query: string }) => searchEntities(query),
    render: () => {
      let component: ReactRenderer<ListHandle, SuggestionProps<MentionItem, { id: string; label: string }>> | null = null

      const place = (props: SuggestionProps<MentionItem, { id: string; label: string }>): void => {
        const rect = props.clientRect?.()
        const el = component?.element
        if (!rect || !el) return
        el.style.position = 'fixed'
        el.style.zIndex = '60'
        el.style.left = `${Math.min(rect.left, window.innerWidth - 300)}px`
        const below = rect.bottom + 6
        el.style.top = below + 260 > window.innerHeight ? `${Math.max(8, rect.top - 6 - el.offsetHeight)}px` : `${below}px`
      }

      return {
        onStart: (props) => {
          component = new ReactRenderer(MentionList, { props, editor: props.editor })
          document.body.appendChild(component.element)
          place(props)
        },
        onUpdate: (props) => {
          component?.updateProps(props)
          place(props)
        },
        onKeyDown: (props) => {
          if (props.event.key === 'Escape') {
            component?.element.remove()
            return true
          }
          return component?.ref?.onKeyDown(props) ?? false
        },
        onExit: () => {
          component?.element.remove()
          component?.destroy()
          component = null
        }
      }
    }
  }
})
