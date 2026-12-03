import { useRef, type ReactNode } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { cn } from '@renderer/lib/utils'

interface Props<T> {
  items: T[]
  rowHeight: number
  getKey: (item: T) => string
  renderRow: (item: T) => ReactNode
  className?: string
  overscan?: number
}

/** Windowed list: only the visible rows are mounted, so thousands of entries stay fast. */
export function VirtualList<T>({ items, rowHeight, getKey, renderRow, className, overscan = 8 }: Props<T>): JSX.Element {
  const parentRef = useRef<HTMLDivElement>(null)
  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => rowHeight,
    overscan,
    getItemKey: (index) => getKey(items[index])
  })

  return (
    <div ref={parentRef} className={cn('overflow-y-auto', className)}>
      <div style={{ height: virtualizer.getTotalSize(), position: 'relative' }}>
        {virtualizer.getVirtualItems().map((row) => (
          <div
            key={row.key}
            style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: rowHeight, transform: `translateY(${row.start}px)` }}
          >
            {renderRow(items[row.index])}
          </div>
        ))}
      </div>
    </div>
  )
}
