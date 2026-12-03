import { useState } from 'react'
import { X } from 'lucide-react'
import { cn } from '@renderer/lib/utils'

interface Props {
  label: string
  values: string[]
  onChange: (values: string[]) => void
  placeholder?: string
  maxLength?: number
}

/** Free-form list of short strings (aliases, tags). Enter or comma adds; Backspace on empty removes the last. */
export function ChipsInput({ label, values, onChange, placeholder, maxLength = 60 }: Props): JSX.Element {
  const [draft, setDraft] = useState('')

  function commit(): void {
    const text = draft.trim().replace(/\s+/g, ' ')
    setDraft('')
    if (!text || values.some((v) => v.toLowerCase() === text.toLowerCase())) return
    onChange([...values, text])
  }

  return (
    <div className="grid gap-1.5">
      <span className="text-xs text-muted-foreground">{label}</span>
      <div className="flex flex-wrap items-center gap-1.5 rounded-md border border-input px-2 py-1.5 focus-within:border-ring">
        {values.map((v) => (
          <span key={v} className="flex items-center gap-1 rounded-sm bg-secondary py-0.5 pl-2 pr-1 text-xs">
            {v}
            <button
              type="button"
              aria-label={`Remover ${v}`}
              onClick={() => onChange(values.filter((x) => x !== v))}
              className="rounded-sm p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              <X className="size-3" />
            </button>
          </span>
        ))}
        <input
          value={draft}
          maxLength={maxLength}
          aria-label={label}
          placeholder={values.length === 0 ? placeholder : ''}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ',') {
              e.preventDefault()
              commit()
            } else if (e.key === 'Backspace' && !draft && values.length > 0) {
              onChange(values.slice(0, -1))
            }
          }}
          className={cn('min-w-[6rem] flex-1 bg-transparent py-0.5 text-sm outline-none placeholder:text-muted-foreground')}
        />
      </div>
    </div>
  )
}
