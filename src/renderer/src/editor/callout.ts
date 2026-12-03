import { Node, mergeAttributes } from '@tiptap/core'

export const CALLOUT_KINDS = [
  { value: 'info', label: 'Nota' },
  { value: 'tip', label: 'Dica' },
  { value: 'warning', label: 'Aviso' },
  { value: 'danger', label: 'Perigo' }
] as const

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    callout: {
      toggleCallout: (kind?: string) => ReturnType
    }
  }
}

/** Callout block, stored as an Obsidian-style callout:  > [!warning]  followed by quoted lines. */
export const Callout = Node.create({
  name: 'callout',
  group: 'block',
  content: 'block+',
  defining: true,

  addAttributes() {
    return {
      kind: {
        default: 'info',
        parseHTML: (el) => el.getAttribute('data-callout') ?? 'info',
        renderHTML: (attrs) => ({ 'data-callout': attrs.kind })
      }
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-callout]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes({ class: 'callout' }, HTMLAttributes), 0]
  },

  addCommands() {
    return {
      toggleCallout:
        (kind = 'info') =>
        ({ commands, editor }) =>
          editor.isActive('callout') ? commands.lift('callout') : commands.wrapIn('callout', { kind })
    }
  },

  markdownTokenizer: {
    name: 'callout',
    level: 'block',
    start: (src: string) => src.search(/^> \[!/m),
    tokenize(src, _tokens, lexer) {
      const match = /^> \[!([A-Za-z-]+)\][^\n]*(?:\n>[^\n]*)*/.exec(src)
      if (!match) return undefined
      const lines = match[0].split('\n')
      const title = lines[0].replace(/^> \[![A-Za-z-]+\]\s*/, '')
      const inner = lines
        .slice(1)
        .map((l) => l.replace(/^>\s?/, ''))
        .join('\n')
      const content = (title ? `**${title}**\n\n` : '') + inner
      return { type: 'callout', raw: match[0], kind: match[1].toLowerCase(), tokens: lexer.blockTokens(content) }
    }
  },

  parseMarkdown: (token, helpers) =>
    helpers.createNode('callout', { kind: token.kind ?? 'info' }, helpers.parseChildren(token.tokens ?? [])),

  renderMarkdown: (node, helpers) => {
    const inner = node.content ? helpers.renderChildren(node.content, '\n\n') : ''
    const lines = inner.split('\n').map((l: string) => (l ? `> ${l}` : '>'))
    return [`> [!${node.attrs?.kind ?? 'info'}]`, ...lines].join('\n')
  }
})
