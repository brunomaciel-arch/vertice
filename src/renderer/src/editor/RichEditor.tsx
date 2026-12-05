import { useEffect, useMemo, useRef, useState } from 'react'
import { pickImage } from '@renderer/components/ImagePicker'
import { EditorContent, useEditor, type Editor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { Markdown } from '@tiptap/markdown'
import Placeholder from '@tiptap/extension-placeholder'
import { TaskItem, TaskList } from '@tiptap/extension-list'
import {
  AtSign,
  Bold,
  Code,
  Code2,
  Heading1,
  Heading2,
  Heading3,
  ImagePlus,
  Italic,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  Megaphone,
  Minus,
  Quote,
  Redo2,
  Strikethrough,
  Undo2
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@renderer/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@renderer/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@renderer/components/ui/dropdown-menu'
import { Input } from '@renderer/components/ui/input'
import { EntityHoverCard, type HoverTarget } from '@renderer/components/EntityHoverCard'
import { cn } from '@renderer/lib/utils'
import { Callout, CALLOUT_KINDS } from './callout'
import { createImage } from './image'
import { EntityMention } from './mention'

interface Props {
  worldId: string
  initialMarkdown: string
  /** Called on every edit. Serialize lazily: getMarkdown() is O(document size). */
  onChange: (getMarkdown: () => string) => void
  onOpenEntity: (id: string) => void
  placeholder?: string
  className?: string
  /** Smaller toolbar for side panels (inspector fields). */
  compact?: boolean
}

function ToolButton(props: {
  label: string
  active?: boolean
  disabled?: boolean
  onClick: () => void
  children: React.ReactNode
}): JSX.Element {
  return (
    <Button
      variant="ghost"
      size="icon"
      className={cn('h-8 w-8', props.active && 'bg-accent text-accent-foreground')}
      aria-label={props.label}
      title={props.label}
      aria-pressed={props.active}
      disabled={props.disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={props.onClick}
    >
      {props.children}
    </Button>
  )
}

const Divider = (): JSX.Element => <span className="mx-1 h-5 w-px bg-border" aria-hidden="true" />

function Toolbar({ editor, worldId, compact }: { editor: Editor; worldId: string; compact?: boolean }): JSX.Element {
  const [, force] = useState(0)
  const [linkOpen, setLinkOpen] = useState(false)
  const [linkUrl, setLinkUrl] = useState('')

  // Re-render so the active state of the buttons follows the cursor.
  useEffect(() => {
    const update = (): void => force((n) => n + 1)
    editor.on('transaction', update)
    return () => {
      editor.off('transaction', update)
    }
  }, [editor])

  function openLinkDialog(): void {
    setLinkUrl((editor.getAttributes('link').href as string | undefined) ?? '')
    setLinkOpen(true)
  }

  function applyLink(): void {
    const url = linkUrl.trim()
    const chain = editor.chain().focus().extendMarkRange('link')
    if (!url) chain.unsetLink().run()
    else chain.setLink({ href: /^[a-z][a-z0-9+.-]*:/i.test(url) ? url : `https://${url}` }).run()
    setLinkOpen(false)
  }

  async function insertImage(): Promise<void> {
    try {
      const rel = await pickImage(worldId, 'images')
      if (rel) editor.chain().focus().setImage({ src: rel }).run()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não foi possível inserir a imagem.')
    }
  }

  return (
    <div role="toolbar" aria-label="Formatação" className="flex flex-wrap items-center gap-0.5 border-b bg-card/60 px-2 py-1">
      <ToolButton label="Negrito" active={editor.isActive('bold')} onClick={() => editor.chain().focus().toggleBold().run()}>
        <Bold />
      </ToolButton>
      <ToolButton label="Itálico" active={editor.isActive('italic')} onClick={() => editor.chain().focus().toggleItalic().run()}>
        <Italic />
      </ToolButton>
      <ToolButton label="Tachado" active={editor.isActive('strike')} onClick={() => editor.chain().focus().toggleStrike().run()}>
        <Strikethrough />
      </ToolButton>
      <ToolButton label="Código em linha" active={editor.isActive('code')} onClick={() => editor.chain().focus().toggleCode().run()}>
        <Code />
      </ToolButton>
      {!compact && (
        <>
      <Divider />
      <ToolButton label="Título 1" active={editor.isActive('heading', { level: 1 })} onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}>
        <Heading1 />
      </ToolButton>
      <ToolButton label="Título 2" active={editor.isActive('heading', { level: 2 })} onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}>
        <Heading2 />
      </ToolButton>
      <ToolButton label="Título 3" active={editor.isActive('heading', { level: 3 })} onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}>
        <Heading3 />
      </ToolButton>
        </>
      )}
      <Divider />
      <ToolButton label="Lista com marcadores" active={editor.isActive('bulletList')} onClick={() => editor.chain().focus().toggleBulletList().run()}>
        <List />
      </ToolButton>
      <ToolButton label="Lista numerada" active={editor.isActive('orderedList')} onClick={() => editor.chain().focus().toggleOrderedList().run()}>
        <ListOrdered />
      </ToolButton>
      <ToolButton label="Lista de tarefas" active={editor.isActive('taskList')} onClick={() => editor.chain().focus().toggleTaskList().run()}>
        <ListChecks />
      </ToolButton>
      {!compact && (
        <>
      <Divider />
      <ToolButton label="Citação" active={editor.isActive('blockquote')} onClick={() => editor.chain().focus().toggleBlockquote().run()}>
        <Quote />
      </ToolButton>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className={cn('h-8 w-8', editor.isActive('callout') && 'bg-accent text-accent-foreground')}
            aria-label="Destaque (callout)"
            title="Destaque (callout)"
            onMouseDown={(e) => e.preventDefault()}
          >
            <Megaphone />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" onCloseAutoFocus={(e) => e.preventDefault()}>
          {editor.isActive('callout') && (
            <DropdownMenuItem onSelect={() => editor.chain().focus().toggleCallout().run()}>Remover destaque</DropdownMenuItem>
          )}
          {CALLOUT_KINDS.map((k) => (
            <DropdownMenuItem
              key={k.value}
              onSelect={() =>
                editor.isActive('callout')
                  ? editor.chain().focus().updateAttributes('callout', { kind: k.value }).run()
                  : editor.chain().focus().toggleCallout(k.value).run()
              }
            >
              {k.label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <ToolButton label="Bloco de código" active={editor.isActive('codeBlock')} onClick={() => editor.chain().focus().toggleCodeBlock().run()}>
        <Code2 />
      </ToolButton>
      <ToolButton label="Linha divisória" onClick={() => editor.chain().focus().setHorizontalRule().run()}>
        <Minus />
      </ToolButton>
        </>
      )}
      <Divider />
      <ToolButton label="Mencionar entidade (@)" onClick={() => editor.chain().focus().insertContent('@').run()}>
        <AtSign />
      </ToolButton>
      <ToolButton label="Link" active={editor.isActive('link')} onClick={openLinkDialog}>
        <Link2 />
      </ToolButton>
      {!compact && (
        <ToolButton label="Inserir imagem" onClick={() => void insertImage()}>
          <ImagePlus />
        </ToolButton>
      )}
      <Divider />
      <ToolButton label="Desfazer" disabled={!editor.can().undo()} onClick={() => editor.chain().focus().undo().run()}>
        <Undo2 />
      </ToolButton>
      <ToolButton label="Refazer" disabled={!editor.can().redo()} onClick={() => editor.chain().focus().redo().run()}>
        <Redo2 />
      </ToolButton>

      <Dialog open={linkOpen} onOpenChange={setLinkOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Link</DialogTitle>
            <DialogDescription>Deixe o endereço vazio para remover o link do trecho selecionado.</DialogDescription>
          </DialogHeader>
          <Input
            autoFocus
            value={linkUrl}
            placeholder="https://exemplo.com"
            onChange={(e) => setLinkUrl(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && applyLink()}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setLinkOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={applyLink}>Aplicar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export function RichEditor({ worldId, initialMarkdown, onChange, onOpenEntity, placeholder, className, compact }: Props): JSX.Element {
  const extensions = useMemo(
    () => [
      StarterKit.configure({ link: { openOnClick: false, autolink: true, HTMLAttributes: { rel: 'noopener noreferrer' } } }),
      Markdown,
      TaskList,
      TaskItem.configure({ nested: true }),
      Callout,
      createImage(worldId),
      EntityMention,
      Placeholder.configure({ placeholder: placeholder ?? 'Escreva aqui. Digite @ para mencionar uma entidade da Wiki.' })
    ],
    [worldId, placeholder]
  )

  // Hover preview for @mentions: appears after a short rest, hides as soon as the pointer leaves.
  const [hover, setHover] = useState<HoverTarget | null>(null)
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(hoverTimer.current), [])

  const editor = useEditor({
    extensions,
    content: initialMarkdown,
    contentType: 'markdown',
    editorProps: {
      attributes: { class: cn('rich-editor', compact && 'rich-editor-compact'), spellcheck: 'true', 'aria-label': 'Editor de texto' },
      handleDOMEvents: {
        mouseover: (_view, event) => {
          const mention = (event.target as HTMLElement).closest('[data-mention-id]')
          if (!mention) return false
          clearTimeout(hoverTimer.current)
          hoverTimer.current = setTimeout(
            () => setHover({ entityId: mention.getAttribute('data-mention-id') ?? '', rect: mention.getBoundingClientRect() }),
            250
          )
          return false
        },
        mouseout: (_view, event) => {
          if (!(event.target as HTMLElement).closest('[data-mention-id]')) return false
          clearTimeout(hoverTimer.current)
          setHover(null)
          return false
        },
        click: (_view, event) => {
          const target = event.target as HTMLElement
          const mention = target.closest('[data-mention-id]')
          if (mention) {
            clearTimeout(hoverTimer.current)
            setHover(null)
            event.preventDefault()
            onOpenEntity(mention.getAttribute('data-mention-id') ?? '')
            return true
          }
          const link = target.closest('a[href]')
          if (link && (event.ctrlKey || event.metaKey)) {
            window.open(link.getAttribute('href') ?? '', '_blank')
            return true
          }
          return false
        }
      }
    },
    onUpdate: ({ editor: ed }) => onChange(() => ed.getMarkdown())
  })

  if (!editor) return <div className={className} />
  return (
    <div className={cn('flex min-h-0 flex-col overflow-hidden rounded-lg border bg-card', className)}>
      <Toolbar editor={editor} worldId={worldId} compact={compact} />
      <EditorContent editor={editor} className="min-h-0 flex-1 overflow-y-auto" onScroll={() => setHover(null)} />
      <EntityHoverCard target={hover} />
    </div>
  )
}
