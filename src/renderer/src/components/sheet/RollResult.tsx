import { Dices } from 'lucide-react'
import type { DiceRecord, RollRecord } from '@shared/types'
import { formatNumber } from '@renderer/lib/formula'
import { cn } from '@renderer/lib/utils'

const FUDGE = (v: number): string => (v > 0 ? '+' : v < 0 ? '−' : '0')

function DiceChips({ d }: { d: DiceRecord }): JSX.Element {
  return (
    <span className="inline-flex flex-wrap items-center gap-0.5 align-middle">
      <span className="mr-0.5 text-muted-foreground">{d.notation}</span>
      {d.rolls.map((r, i) => {
        const max = d.sides > 0 && r.value === d.sides
        const min = d.sides > 0 && r.value === 1
        return (
          <span
            key={i}
            title={!r.kept ? 'descartado' : r.exploded ? 'explodiu' : r.success ? 'sucesso' : undefined}
            className={cn(
              'inline-flex h-5 min-w-5 items-center justify-center rounded border px-1 text-[11px] font-semibold tabular-nums',
              !r.kept && 'border-dashed text-muted-foreground line-through opacity-60',
              r.kept && r.success === true && 'border-emerald-500 bg-emerald-500/15 text-emerald-500',
              r.kept && r.success === false && 'text-muted-foreground',
              r.kept && r.success === undefined && max && 'border-emerald-500/70 text-emerald-500',
              r.kept && r.success === undefined && min && 'border-red-500/70 text-red-500',
              r.exploded && 'ring-1 ring-amber-400'
            )}
          >
            {d.sides === 0 ? FUDGE(r.value) : r.value}
          </span>
        )
      })}
      {d.successes !== undefined && <span className="ml-0.5 text-muted-foreground">= {d.successes} suc.</span>}
    </span>
  )
}

/** One roll: label, total, outcome and the breakdown with every die. Used in toasts and in the history. */
export function RollResultView({ record, compact = false }: { record: RollRecord; compact?: boolean }): JSX.Element {
  return (
    <div className={cn('flex w-full items-start gap-3', compact ? 'text-sm' : '')} data-roll={record.id}>
      <div
        className={cn(
          'flex shrink-0 items-center justify-center rounded-lg border-2 font-display font-bold tabular-nums',
          compact ? 'size-12 text-xl' : 'size-14 text-2xl',
          record.tone === 'good' ? 'border-emerald-500 text-emerald-500' : record.tone === 'bad' ? 'border-red-500 text-red-500' : 'border-primary text-primary'
        )}
        aria-label={`Total ${formatNumber(record.total)}`}
      >
        {formatNumber(record.total)}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <span className="font-semibold">{record.label || 'Rolagem'}</span>
          {record.outcome && <span className={cn('text-xs font-semibold', record.tone === 'good' ? 'text-emerald-500' : record.tone === 'bad' ? 'text-red-500' : 'text-muted-foreground')}>{record.outcome}</span>}
        </div>
        <div className="truncate font-mono text-[11px] text-muted-foreground" title={record.notation}>
          <Dices className="mr-1 inline size-3" />
          {record.notation}
          {record.sheetName && <span className="font-sans"> · {record.sheetName}</span>}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-1 gap-y-0.5 text-xs">
          {record.segments.map((s, i) => ('dice' in s ? <DiceChips key={i} d={s.dice} /> : <span key={i} className="whitespace-pre text-muted-foreground">{s.text}</span>))}
        </div>
      </div>
    </div>
  )
}
