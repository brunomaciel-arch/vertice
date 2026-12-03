import type { CalendarConfig, WorldDate } from '@shared/types'
import { clampDate } from '@renderer/lib/calendar-math'
import { cn } from '@renderer/lib/utils'

interface Props {
  calendar: CalendarConfig
  value: WorldDate
  onChange: (date: WorldDate) => void
  label: string
  className?: string
}

/** Day / month / year picker that follows the world's own calendar. */
export function DateInput({ calendar, value, onChange, label, className }: Props): JSX.Element {
  const d = clampDate(calendar, value)
  const field = 'h-8 rounded-md border border-input bg-card px-2 text-sm'
  return (
    <div role="group" aria-label={label} className={cn('flex items-center gap-1.5', className)}>
      <input
        type="number"
        aria-label={`${label}: dia`}
        min={1}
        max={calendar.months[d.month].days}
        value={d.day}
        onChange={(e) => e.target.value !== '' && onChange(clampDate(calendar, { ...d, day: Number(e.target.value) }))}
        className={cn(field, 'w-16')}
      />
      <select aria-label={`${label}: mês`} value={d.month} onChange={(e) => onChange(clampDate(calendar, { ...d, month: Number(e.target.value) }))} className={cn(field, 'min-w-0 flex-1')}>
        {calendar.months.map((m, i) => (
          <option key={m.id} value={i}>
            {m.name}
          </option>
        ))}
      </select>
      <input
        type="number"
        aria-label={`${label}: ano`}
        value={d.year}
        onChange={(e) => e.target.value !== '' && Number.isFinite(Number(e.target.value)) && onChange({ ...d, year: Math.round(Number(e.target.value)) })}
        className={cn(field, 'w-24')}
      />
    </div>
  )
}
