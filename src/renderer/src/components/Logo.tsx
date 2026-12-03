import logoUrl from '@renderer/assets/vertice.svg'
import { cn } from '@renderer/lib/utils'

/** The Vértice mark (same artwork as the app icon). */
export function Logo({ className }: { className?: string }): JSX.Element {
  return <img src={logoUrl} alt="" aria-hidden="true" draggable={false} className={cn('size-8 shrink-0 select-none', className)} />
}
