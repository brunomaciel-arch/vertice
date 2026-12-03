import { useRef, useState } from 'react'
import { RichEditor } from '@renderer/editor/RichEditor'

interface Props {
  value: string
  onChange: (markdown: string) => void
  onOpenEntity: (entityId: string) => void
  worldId: string
  placeholder?: string
  className?: string
}

/**
 * Compact rich editor bound to a value that can also change outside it (a checkbox ticked on a canvas, Ctrl+Z).
 * When the stored text differs from what this editor last produced, the editor reloads with the new text,
 * so typing never overwrites a change made elsewhere.
 */
export function SyncedEditor({ value, onChange, onOpenEntity, worldId, placeholder, className }: Props): JSX.Element {
  const lastEmitted = useRef(value)
  const [version, setVersion] = useState(0)
  if (value !== lastEmitted.current) {
    lastEmitted.current = value
    setVersion((v) => v + 1)
  }
  return (
    <RichEditor
      key={version}
      compact
      worldId={worldId}
      initialMarkdown={value}
      onChange={(get) => {
        const md = get()
        lastEmitted.current = md
        onChange(md)
      }}
      onOpenEntity={onOpenEntity}
      placeholder={placeholder}
      className={className}
    />
  )
}
