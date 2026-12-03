import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react'
import { formatNumber } from '@renderer/lib/formula'
import { foldName } from '@renderer/lib/formula'
import { cn } from '@renderer/lib/utils'

const inputBase = 'h-8 w-full min-w-0 rounded-md border border-input bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring'

/** Plain text field that keeps the cursor stable while the store updates. */
export function TextField({ value, onChange, className, ...rest }: { value: string; onChange: (v: string) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>): JSX.Element {
  return <input {...rest} value={value} onChange={(e) => onChange(e.target.value)} className={cn(inputBase, className)} />
}

/** Number field: typing "-" or "" is allowed while editing; only valid numbers reach the sheet. */
export function NumField({
  value,
  onChange,
  min,
  max,
  step,
  className,
  ...rest
}: { value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'min' | 'max'>): JSX.Element {
  const [text, setText] = useState(String(value))
  const focused = useRef(false)
  // numbers only: digits, one decimal separator and, when the range allows it, a leading minus
  const allowNeg = min === undefined || min < 0
  const isNumeric = (t: string): boolean => (allowNeg ? /^-?\d*([.,]\d*)?$/ : /^\d*([.,]\d*)?$/).test(t)
  useEffect(() => {
    if (!focused.current) setText(String(value))
  }, [value])
  const commit = (t: string): void => {
    const n = Number(t.replace(',', '.'))
    if (t.trim() === '' || !Number.isFinite(n)) return
    onChange(Math.min(max ?? Infinity, Math.max(min ?? -Infinity, n)))
  }
  return (
    <input
      {...rest}
      inputMode="decimal"
      value={text}
      onFocus={(e) => {
        focused.current = true
        rest.onFocus?.(e)
      }}
      onBlur={(e) => {
        focused.current = false
        setText(String(value))
        rest.onBlur?.(e)
      }}
      onChange={(e) => {
        if (!isNumeric(e.target.value)) return // pasted text with letters is refused
        setText(e.target.value)
        commit(e.target.value)
      }}
      onKeyDown={(e) => {
        if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && !(allowNeg ? /[\d.,-]/ : /[\d.,]/).test(e.key)) {
          e.preventDefault()
          return
        }
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault()
          const next = Math.min(max ?? Infinity, Math.max(min ?? -Infinity, value + (e.key === 'ArrowUp' ? 1 : -1) * (step ?? 1)))
          setText(String(next))
          onChange(next)
        }
        rest.onKeyDown?.(e)
      }}
      className={cn(inputBase, 'tabular-nums', className)}
    />
  )
}

/**
 * Formula editor: monospaced, shows the computed value (or the error) and suggests sheet names after "@{".
 * `preview` is the evaluation done by the caller (so locals such as @{valor} work).
 */
export function FormulaField({
  value,
  onChange,
  names,
  preview,
  placeholder,
  ariaLabel,
  className,
  dice = false
}: {
  value: string
  onChange: (v: string) => void
  names: string[]
  preview?: { value?: number; error?: string } | null
  placeholder?: string
  ariaLabel: string
  className?: string
  /** Roll formulas: the preview is not a number. */
  dice?: boolean
}): JSX.Element {
  const ref = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState<string | null>(null)
  const [active, setActive] = useState(0)
  const suggestions = useMemo(() => {
    if (query === null) return []
    const q = foldName(query)
    return names.filter((n) => foldName(n).includes(q)).slice(0, 8)
  }, [names, query])

  const sync = (el: HTMLInputElement): void => {
    const before = el.value.slice(0, el.selectionStart ?? el.value.length)
    const open = before.lastIndexOf('@{')
    if (open >= 0 && !before.slice(open).includes('}')) {
      setQuery(before.slice(open + 2))
      setActive(0)
    } else setQuery(null)
  }
  const insert = (name: string): void => {
    const el = ref.current
    if (!el) return
    const caret = el.selectionStart ?? el.value.length
    const before = el.value.slice(0, caret)
    const open = before.lastIndexOf('@{')
    const after = el.value.slice(caret).replace(/^[^}\s]*\}?/, '')
    const next = `${el.value.slice(0, open)}@{${name}}${after}`
    onChange(next)
    setQuery(null)
    requestAnimationFrame(() => {
      const pos = open + name.length + 3
      el.focus()
      el.setSelectionRange(pos, pos)
    })
  }

  const err = preview?.error
  return (
    <div className={cn('relative min-w-0', className)}>
      <div className="flex items-center gap-1.5">
        <input
          ref={ref}
          aria-label={ariaLabel}
          aria-invalid={err ? true : undefined}
          spellCheck={false}
          value={value}
          placeholder={placeholder}
          onChange={(e) => {
            onChange(e.target.value)
            sync(e.target)
          }}
          onClick={(e) => sync(e.currentTarget)}
          onBlur={() => setTimeout(() => setQuery(null), 150)}
          onKeyDown={(e) => {
            if (suggestions.length === 0) return
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              setActive((a) => (a + 1) % suggestions.length)
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              setActive((a) => (a - 1 + suggestions.length) % suggestions.length)
            } else if (e.key === 'Enter' || e.key === 'Tab') {
              e.preventDefault()
              insert(suggestions[active])
            } else if (e.key === 'Escape') setQuery(null)
          }}
          className={cn(inputBase, 'font-mono text-[13px]', err && 'border-destructive')}
        />
        {preview && !dice && (
          <span className={cn('shrink-0 rounded px-1.5 text-xs font-semibold tabular-nums', err ? 'bg-destructive/15 text-destructive' : 'bg-secondary')} title={err}>
            {err ? '!' : `= ${formatNumber(preview.value!)}`}
          </span>
        )}
      </div>
      {err && <p className="mt-0.5 text-[11px] leading-tight text-destructive">{err}</p>}
      {suggestions.length > 0 && (
        <ul role="listbox" aria-label="Valores da ficha" className="absolute left-0 top-9 z-50 max-h-56 w-64 overflow-y-auto rounded-md border bg-popover p-1 text-sm shadow-lg">
          {suggestions.map((n, i) => (
            <li key={n}>
              <button
                type="button"
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => {
                  e.preventDefault()
                  insert(n)
                }}
                className={cn('w-full truncate rounded px-2 py-1 text-left font-mono text-xs', i === active ? 'bg-accent' : 'hover:bg-accent/60')}
              >
                @{'{'}
                {n}
                {'}'}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** Reorder / remove buttons for one row in edit mode. */
export function RowTools({ index, count, onMove, onRemove, label, className }: { index: number; count: number; onMove: (to: number) => void; onRemove: () => void; label: string; className?: string }): JSX.Element {
  const btn = 'rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-30'
  return (
    <span className={cn('flex shrink-0 items-center', className)}>
      <button type="button" className={btn} aria-label={`Subir ${label}`} disabled={index === 0} onClick={() => onMove(index - 1)}>
        <ArrowUp className="size-3.5" />
      </button>
      <button type="button" className={btn} aria-label={`Descer ${label}`} disabled={index === count - 1} onClick={() => onMove(index + 1)}>
        <ArrowDown className="size-3.5" />
      </button>
      <button type="button" className={cn(btn, 'hover:text-destructive')} aria-label={`Remover ${label}`} onClick={onRemove}>
        <Trash2 className="size-3.5" />
      </button>
    </span>
  )
}

export function move<T>(list: T[], from: number, to: number): T[] {
  if (to < 0 || to >= list.length || from === to) return list
  const next = [...list]
  const [x] = next.splice(from, 1)
  next.splice(to, 0, x)
  return next
}
