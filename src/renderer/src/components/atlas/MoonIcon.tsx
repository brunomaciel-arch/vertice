import { MOON_PHASES, phaseIndex } from '@renderer/lib/calendar-math'

/** Lit part of a moon for a cycle fraction (0 = new, 0.5 = full), drawn as two arcs. */
function litPath(f: number, r: number): string {
  const cx = r
  const cy = r
  const c = Math.cos(2 * Math.PI * f)
  const rx = Math.abs(c) * r
  const waxing = f < 0.5
  const outerSweep = waxing ? 1 : 0
  const innerSweep = waxing ? (c > 0 ? 0 : 1) : c > 0 ? 1 : 0
  return `M ${cx} ${cy - r} A ${r} ${r} 0 0 ${outerSweep} ${cx} ${cy + r} A ${rx} ${r} 0 0 ${innerSweep} ${cx} ${cy - r} Z`
}

export function MoonIcon({ fraction, color, size = 14, name }: { fraction: number; color: string; size?: number; name?: string }): JSX.Element {
  const r = size / 2
  const label = `${name ? `${name}: ` : ''}${MOON_PHASES[phaseIndex(fraction)]}`
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} className="shrink-0">
      <title>{label}</title>
      <circle cx={r} cy={r} r={r - 0.5} fill="hsl(var(--muted))" stroke={color} strokeOpacity={0.5} strokeWidth={1} />
      <path d={litPath(fraction, r - 0.5)} fill={color} transform="translate(0.5 0.5)" />
    </svg>
  )
}
