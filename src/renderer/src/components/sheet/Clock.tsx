import { cn } from '@renderer/lib/utils'

/** Progress clock with clickable segments (click the last filled one to empty it). Arrow keys also work. */
export function Clock({ segments, filled, label, onSet, size = 72 }: { segments: number; filled: number; label: string; onSet: (v: number) => void; size?: number }): JSX.Element {
  const r = size / 2 - 3
  const c = size / 2
  const n = Math.max(1, segments)
  const wedge = (i: number): string => {
    if (n === 1) return `M ${c} ${c - r} A ${r} ${r} 0 1 1 ${c - 0.01} ${c - r} Z`
    const a0 = (i / n) * Math.PI * 2 - Math.PI / 2
    const a1 = ((i + 1) / n) * Math.PI * 2 - Math.PI / 2
    const large = a1 - a0 > Math.PI ? 1 : 0
    return `M ${c} ${c} L ${c + r * Math.cos(a0)} ${c + r * Math.sin(a0)} A ${r} ${r} 0 ${large} 1 ${c + r * Math.cos(a1)} ${c + r * Math.sin(a1)} Z`
  }
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      role="slider"
      tabIndex={0}
      aria-label={`Relógio ${label}`}
      aria-valuemin={0}
      aria-valuemax={n}
      aria-valuenow={filled}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
          e.preventDefault()
          onSet(Math.min(n, filled + 1))
        } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
          e.preventDefault()
          onSet(Math.max(0, filled - 1))
        }
      }}
      className="rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {Array.from({ length: n }, (_, i) => (
        <path
          key={i}
          d={wedge(i)}
          data-segment={i}
          onClick={() => onSet(filled === i + 1 ? i : i + 1)}
          className={cn('cursor-pointer stroke-background transition-colors', i < filled ? (filled >= n ? 'fill-red-500' : 'fill-primary') : 'fill-muted hover:fill-accent')}
          strokeWidth={2}
        />
      ))}
      <circle cx={c} cy={c} r={r} fill="none" className="stroke-foreground/40" strokeWidth={1.5} />
    </svg>
  )
}
