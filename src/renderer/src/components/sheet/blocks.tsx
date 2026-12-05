import { useState } from 'react'
import { pickImage } from '@renderer/components/ImagePicker'
import { AlertTriangle, Check, Dices, ImagePlus, Minus, Plus, RotateCcw, Shield, Sparkles, Swords, X } from 'lucide-react'
import { toast } from 'sonner'
import type { ActionItem, CardItem, ConditionItem, CounterItem, InventoryListItem, ResourceItem, SheetBlock, SkillItem, TagItem, ValueItem } from '@shared/types'
import { RESOURCE_COLORS } from '@shared/sheet-model'
import { Button } from '@renderer/components/ui/button'
import { SyncedEditor } from '@renderer/components/SyncedEditor'
import { MiniMarkdown } from '@renderer/lib/mini-markdown'
import { formatNumber } from '@renderer/lib/formula'
import { assetUrl, cn } from '@renderer/lib/utils'
import { checkRoll, refName, useSheetCtx, type BlockOf } from './context'
import { FormulaField, move, NumField, RowTools, TextField } from './fields'
import { InventoryGridBlockView } from './InventoryGrid'
import { Clock } from './Clock'
import { PortraitFrame } from './PortraitFrame'

const uid = (): string => globalThis.crypto.randomUUID()
type Items<B> = B extends { items: Array<infer I> } ? I : never

/** Shared helpers to edit the item list of a block. */
function useItems<T extends SheetBlock & { items: Array<{ id: string; name: string }> }>(block: T) {
  const { patch } = useSheetCtx()
  const set = (fn: (items: Items<T>[]) => Items<T>[]): void => patch<T>(block.id, (b) => ({ ...b, items: fn(b.items as Items<T>[]) }))
  return {
    set,
    edit: (id: string, p: Partial<Items<T>>): void => set((items) => items.map((it) => ((it as { id: string }).id === id ? { ...it, ...p } : it))),
    add: (item: Items<T>): void => set((items) => [...items, item]),
    remove: (id: string): void => set((items) => items.filter((it) => (it as { id: string }).id !== id)),
    moveTo: (from: number, to: number): void => set((items) => move(items, from, to))
  }
}

function AddRow({ label, onAdd }: { label: string; onAdd: () => void }): JSX.Element {
  return (
    <Button variant="ghost" size="sm" className="mt-1 h-7 w-full justify-start text-muted-foreground" onClick={onAdd}>
      <Plus /> {label}
    </Button>
  )
}

function Empty({ children }: { children: React.ReactNode }): JSX.Element {
  return <p className="py-2 text-center text-xs text-muted-foreground">{children}</p>
}

/* --------------------------------- attributes -------------------------------- */

/** Play mode of the attributes block (edit mode is AttributesBlockView). */
function AttributesView({ block }: { block: BlockOf<'attributes'> }): JSX.Element {
  const { ev, roll } = useSheetCtx()
  if (block.items.length === 0) return <Empty>Sem atributos. Use Editar para adicionar.</Empty>
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(88px,1fr))] gap-2">
      {block.items.map((it) => {
        const v = ev.get(it.name)
        const m = block.modFormula ? ev.get(it.name, 'mod') : null
        const canRoll = !!block.rollFormula && v.error === undefined
        const doRoll = (): void => roll(block.rollFormula, it.name, { locals: { valor: v.value ?? 0, mod: m?.value ?? 0 } })
        return (
          <button
            key={it.id}
            type="button"
            disabled={!canRoll}
            onClick={doRoll}
            title={v.error ?? (canRoll ? `Rolar ${it.name}: ${block.rollFormula}` : undefined)}
            className={cn('flex flex-col items-center rounded-lg border bg-background/60 px-1 py-2 text-center transition-colors', canRoll && 'hover:border-primary hover:bg-accent/40')}
            aria-label={`${it.name}: ${v.error ? 'erro' : formatNumber(v.value!)}${m && m.value !== undefined ? `, modificador ${formatNumber(m.value)}` : ''}`}
          >
            <span className="w-full truncate text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{it.name}</span>
            <span className={cn('font-display text-2xl font-bold tabular-nums', v.error && 'text-destructive')}>{v.error ? '!' : formatNumber(v.value!)}</span>
            {m && (
              <span className={cn('rounded-full border px-2 text-xs font-semibold tabular-nums', m.error && 'text-destructive')}>
                {m.error ? '!' : `${m.value! >= 0 ? '+' : ''}${formatNumber(m.value!)}`}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}

/* ----------------------------------- skills ---------------------------------- */

const SKILL_MODES = [
  { value: 'sum', label: 'Soma', help: (d: number) => `1d${d} + valor` },
  { value: 'pool', label: 'Parada de dados', help: (d: number, t: number) => `valor × d${d}, sucesso em ${t}+` },
  { value: 'rollUnder', label: 'Role abaixo', help: (d: number) => `1d${d} ≤ valor` }
] as const

export function skillNotation(block: BlockOf<'skills'>, it: SkillItem, value: number): { notation: string; under?: number } {
  const ref = refName(it.name)
  const v = ref ? `@{${ref}}` : String(value)
  if (block.mode === 'pool') return { notation: `${ref ? `(${v})` : `(${value})`}d${block.die}>=${block.target}` }
  if (block.mode === 'rollUnder') return { notation: `1d${block.die}`, under: value }
  return { notation: `1d${block.die} + ${v}` }
}

function SkillsView({ block }: { block: BlockOf<'skills'> }): JSX.Element {
  const { mode, ev, roll, patch } = useSheetCtx()
  const items = useItems(block)
  const modeInfo = SKILL_MODES.find((m) => m.value === block.mode)!
  if (mode === 'edit') {
    return (
      <div className="grid gap-2">
        <div className="flex flex-wrap items-end gap-2 text-xs">
          <label className="grid gap-1">
            <span className="font-medium text-muted-foreground">Como rolar</span>
            <select
              aria-label="Modo das perícias"
              value={block.mode}
              onChange={(e) => {
                const m = e.target.value as BlockOf<'skills'>['mode']
                patch<BlockOf<'skills'>>(block.id, (b) => ({ ...b, mode: m, die: m === 'pool' ? 6 : m === 'rollUnder' ? 100 : 20 }))
              }}
              className="h-8 rounded-md border bg-background px-2 text-sm"
            >
              {SKILL_MODES.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>
          <label className="grid w-20 gap-1">
            <span className="font-medium text-muted-foreground">Lados do dado</span>
            <NumField aria-label="Lados do dado" value={block.die} min={2} max={1000} onChange={(v) => patch<BlockOf<'skills'>>(block.id, (b) => ({ ...b, die: Math.round(v) }))} />
          </label>
          {block.mode === 'pool' && (
            <label className="grid w-24 gap-1">
              <span className="font-medium text-muted-foreground">Sucesso em</span>
              <NumField aria-label="Sucesso a partir de" value={block.target} min={1} max={1000} onChange={(v) => patch<BlockOf<'skills'>>(block.id, (b) => ({ ...b, target: Math.round(v) }))} />
            </label>
          )}
          <span className="pb-2 text-muted-foreground">{modeInfo.help(block.die, block.target)}</span>
        </div>
        {block.items.map((it, i) => (
          <div key={it.id} className="edit-row">
            <TextField aria-label="Nome da perícia" className="er-name" value={it.name} onChange={(v) => items.edit(it.id, { name: v })} />
            <FormulaField className="er-main" ariaLabel={`Valor de ${it.name}`} value={it.value} names={ev.names} preview={ev.get(it.name)} onChange={(v) => items.edit(it.id, { value: v })} />
            <RowTools className="er-tools" index={i} count={block.items.length} label={it.name} onMove={(to) => items.moveTo(i, to)} onRemove={() => items.remove(it.id)} />
          </div>
        ))}
        <AddRow label="Adicionar perícia" onAdd={() => items.add({ id: uid(), name: `Perícia ${block.items.length + 1}`, value: '0' } as SkillItem)} />
      </div>
    )
  }
  if (block.items.length === 0) return <Empty>Sem perícias.</Empty>
  return (
    <ul className="grid gap-0.5">
      {block.items.map((it) => {
        const v = ev.get(it.name)
        const n = v.value ?? 0
        const r = skillNotation(block, it, n)
        return (
          <li key={it.id}>
            <button
              type="button"
              disabled={v.error !== undefined}
              onClick={() => roll(r.notation, it.name, { under: r.under })}
              title={v.error ?? `Rolar: ${r.notation}${r.under !== undefined ? ` (alvo ${n})` : ''}`}
              className="group flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-sm hover:bg-accent/60"
            >
              <Dices className="size-3.5 shrink-0 text-muted-foreground group-hover:text-primary" />
              <span className="min-w-0 flex-1 truncate">{it.name}</span>
              <span className={cn('rounded bg-secondary px-1.5 text-xs font-semibold tabular-nums', v.error && 'bg-destructive/15 text-destructive')}>
                {v.error ? '!' : block.mode === 'sum' ? `${n >= 0 ? '+' : ''}${formatNumber(n)}` : block.mode === 'pool' ? `${formatNumber(n)}d${block.die}` : `${formatNumber(n)}%`}
              </span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}

/* --------------------------------- resources --------------------------------- */

function ResourceBar({ it, max, onSet }: { it: ResourceItem; max: number; onSet: (v: number) => void }): JSX.Element {
  const pct = max > 0 ? Math.min(100, Math.max(0, (it.current / max) * 100)) : 0
  const full = max > 0 && it.current >= max
  const empty = it.current <= 0
  return (
    <div className="grid gap-1">
      <div className="flex items-center gap-1.5 text-sm">
        <span className="min-w-0 flex-1 truncate font-medium">{it.name}</span>
        {it.inverted && full && (
          <span className="flex items-center gap-1 rounded bg-red-500/15 px-1.5 text-[11px] font-semibold text-red-500">
            <AlertTriangle className="size-3" /> No limite!
          </span>
        )}
        {!it.inverted && empty && <span className="rounded bg-red-500/15 px-1.5 text-[11px] font-semibold text-red-500">Esgotado</span>}
        <button type="button" aria-label={`Diminuir ${it.name}`} className="rounded border p-0.5 hover:bg-accent" onClick={() => onSet(it.current - 1)}>
          <Minus className="size-3" />
        </button>
        <NumField aria-label={`${it.name} atual`} className="h-7 w-14 px-1 text-center" value={it.current} onChange={onSet} />
        <span className="text-xs tabular-nums text-muted-foreground">/ {formatNumber(max)}</span>
        <button type="button" aria-label={`Aumentar ${it.name}`} className="rounded border p-0.5 hover:bg-accent" onClick={() => onSet(it.current + 1)}>
          <Plus className="size-3" />
        </button>
      </div>
      <div
        role="meter"
        aria-label={`${it.name}${it.inverted ? ' (cheio = ruim)' : ''}`}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={it.current}
        title={it.inverted ? 'Barra invertida: cheia é ruim. Clique para definir o valor.' : 'Clique para definir o valor.'}
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect()
          onSet(Math.round(((e.clientX - r.left) / r.width) * max))
        }}
        className={cn('relative h-3 cursor-pointer overflow-hidden rounded-full bg-muted', it.inverted && 'bg-[repeating-linear-gradient(135deg,hsl(var(--muted))_0_6px,hsl(var(--background))_6px_8px)]')}
      >
        <div className={cn('h-full rounded-full transition-[width]', it.inverted && full && 'animate-pulse')} style={{ width: `${pct}%`, background: it.color }} />
        {max > 0 && max <= 30 && (
          <div className="pointer-events-none absolute inset-0 flex">
            {Array.from({ length: max - 1 }, (_, i) => (
              <span key={i} className="h-full border-r border-background/60" style={{ width: `${100 / max}%` }} />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

function ResourcesView({ block }: { block: BlockOf<'resources'> }): JSX.Element {
  const { mode, ev } = useSheetCtx()
  const items = useItems(block)
  if (mode === 'edit') {
    return (
      <div className="grid gap-3">
        {block.items.map((it, i) => (
          <div key={it.id} className="grid gap-1.5 rounded-md border p-2">
            <div className="flex items-center gap-1.5">
              <TextField aria-label="Nome do recurso" className="flex-1" value={it.name} onChange={(v) => items.edit(it.id, { name: v })} />
              <RowTools className="er-tools" index={i} count={block.items.length} label={it.name} onMove={(to) => items.moveTo(i, to)} onRemove={() => items.remove(it.id)} />
            </div>
            <div className="flex items-start gap-1.5 text-xs">
              <label className="grid w-20 gap-1">
                <span className="text-muted-foreground">Atual</span>
                <NumField aria-label={`${it.name} atual`} value={it.current} onChange={(v) => items.edit(it.id, { current: v })} />
              </label>
              <label className="grid flex-1 gap-1">
                <span className="text-muted-foreground">Máximo (fórmula)</span>
                <FormulaField ariaLabel={`Máximo de ${it.name}`} value={it.max} names={ev.names} preview={ev.get(it.name, 'max')} onChange={(v) => items.edit(it.id, { max: v })} />
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {RESOURCE_COLORS.map((c) => (
                <button key={c} type="button" aria-label={`Cor ${c}`} aria-pressed={it.color === c} onClick={() => items.edit(it.id, { color: c })} className={cn('size-5 rounded-full border-2', it.color === c ? 'border-foreground' : 'border-transparent')} style={{ background: c }} />
              ))}
              <label className="ml-auto flex items-center gap-1.5 text-xs" title="Para Estresse, Corrupção, Fadiga: encher a barra é ruim">
                <input type="checkbox" checked={it.inverted} onChange={(e) => items.edit(it.id, { inverted: e.target.checked })} className="accent-[hsl(var(--primary))]" />
                Barra invertida (cheia = ruim)
              </label>
            </div>
          </div>
        ))}
        <AddRow label="Adicionar recurso" onAdd={() => items.add({ id: uid(), name: `Recurso ${block.items.length + 1}`, current: 10, max: '10', color: RESOURCE_COLORS[block.items.length % RESOURCE_COLORS.length], inverted: false } as ResourceItem)} />
      </div>
    )
  }
  if (block.items.length === 0) return <Empty>Sem recursos.</Empty>
  return (
    <div className="grid gap-3">
      {block.items.map((it) => {
        const mx = ev.get(it.name, 'max')
        const max = mx.value ?? 0
        return (
          <div key={it.id}>
            <ResourceBar it={it} max={max} onSet={(v) => items.edit(it.id, { current: Math.max(it.inverted ? 0 : -1e6, Math.min(max > 0 ? max : 1e6, Math.round(v))) })} />
            {mx.error && <p className="text-[11px] text-destructive">Máximo: {mx.error}</p>}
          </div>
        )
      })}
    </div>
  )
}

/* ----------------------------------- values ---------------------------------- */

function ValuesView({ block }: { block: BlockOf<'values'> }): JSX.Element {
  const { mode, ev } = useSheetCtx()
  const items = useItems(block)
  if (mode === 'edit') {
    return (
      <div className="grid gap-2">
        {block.items.map((it, i) => (
          <div key={it.id} className="edit-row">
            <TextField aria-label="Nome do valor" className="er-name" value={it.name} onChange={(v) => items.edit(it.id, { name: v })} />
            <FormulaField className="er-main" ariaLabel={`Fórmula de ${it.name}`} value={it.value} names={ev.names} preview={ev.get(it.name)} onChange={(v) => items.edit(it.id, { value: v })} />
            <RowTools className="er-tools" index={i} count={block.items.length} label={it.name} onMove={(to) => items.moveTo(i, to)} onRemove={() => items.remove(it.id)} />
          </div>
        ))}
        <AddRow label="Adicionar valor" onAdd={() => items.add({ id: uid(), name: `Valor ${block.items.length + 1}`, value: '0' } as ValueItem)} />
      </div>
    )
  }
  if (block.items.length === 0) return <Empty>Sem valores.</Empty>
  return (
    <dl className="grid grid-cols-[repeat(auto-fill,minmax(110px,1fr))] gap-2">
      {block.items.map((it) => {
        const v = ev.get(it.name)
        return (
          <div key={it.id} className="rounded-md border bg-background/60 px-2 py-1.5 text-center" title={v.error ?? it.value}>
            <dt className="truncate text-[11px] text-muted-foreground">{it.name}</dt>
            <dd className={cn('font-display text-xl font-bold tabular-nums', v.error && 'text-destructive')}>{v.error ? '!' : formatNumber(v.value!)}</dd>
          </div>
        )
      })}
    </dl>
  )
}

/* ---------------------------------- actions ---------------------------------- */

function ActionsView({ block }: { block: BlockOf<'actions'> }): JSX.Element {
  const { mode, ev, roll } = useSheetCtx()
  const items = useItems(block)
  if (mode === 'edit') {
    return (
      <div className="grid gap-2">
        {block.items.map((it, i) => (
          <div key={it.id} className="grid gap-1.5 rounded-md border p-2">
            <div className="flex items-center gap-1.5">
              <TextField aria-label="Nome da ação" className="flex-1" value={it.name} onChange={(v) => items.edit(it.id, { name: v })} />
              <RowTools className="er-tools" index={i} count={block.items.length} label={it.name} onMove={(to) => items.moveTo(i, to)} onRemove={() => items.remove(it.id)} />
            </div>
            <div className="er-split">
              <FormulaField ariaLabel={`Acerto de ${it.name}`} dice value={it.attack} names={ev.names} placeholder="Acerto: 1d20 + @{Força.mod}" preview={checkRoll(it.attack, ev)} onChange={(v) => items.edit(it.id, { attack: v })} />
              <FormulaField ariaLabel={`Dano de ${it.name}`} dice value={it.damage} names={ev.names} placeholder="Dano: 1d8 + @{Força.mod}" preview={checkRoll(it.damage, ev)} onChange={(v) => items.edit(it.id, { damage: v })} />
            </div>
            <TextField aria-label={`Notas de ${it.name}`} placeholder="Alcance, propriedades, efeitos…" value={it.notes} onChange={(v) => items.edit(it.id, { notes: v })} />
          </div>
        ))}
        <AddRow label="Adicionar ação ou ataque" onAdd={() => items.add({ id: uid(), name: `Ação ${block.items.length + 1}`, attack: '1d20', damage: '', notes: '' } as ActionItem)} />
      </div>
    )
  }
  if (block.items.length === 0) return <Empty>Sem ações.</Empty>
  const RollBtn = ({ f, label, icon }: { f: string; label: string; icon: JSX.Element }): JSX.Element =>
    f ? (
      <button type="button" onClick={() => roll(f, label)} title={`Rolar ${f}`} className="flex max-w-full items-center gap-1 rounded-md border px-1.5 py-0.5 font-mono text-xs hover:border-primary hover:bg-accent/40">
        {icon}
        <span className="truncate">{f.replace(/\s+/g, '')}</span>
      </button>
    ) : (
      <span className="text-xs text-muted-foreground">—</span>
    )
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-[11px] uppercase tracking-wide text-muted-foreground">
            <th className="py-1 pr-2 font-medium">Nome</th>
            <th className="py-1 pr-2 font-medium">Acerto</th>
            <th className="py-1 pr-2 font-medium">Dano</th>
            <th className="py-1 font-medium">Notas</th>
          </tr>
        </thead>
        <tbody>
          {block.items.map((it) => (
            <tr key={it.id} className="border-t align-top">
              <td className="py-1.5 pr-2 font-medium">{it.name}</td>
              <td className="max-w-[12rem] py-1.5 pr-2">
                <RollBtn f={it.attack} label={`${it.name} (acerto)`} icon={<Swords className="size-3 shrink-0" />} />
              </td>
              <td className="max-w-[12rem] py-1.5 pr-2">
                <RollBtn f={it.damage} label={`${it.name} (dano)`} icon={<Dices className="size-3 shrink-0" />} />
              </td>
              <td className="py-1.5 text-xs text-muted-foreground">{it.notes}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/* -------------------------------- conditions --------------------------------- */

function ConditionsView({ block }: { block: BlockOf<'conditions'> }): JSX.Element {
  const { mode } = useSheetCtx()
  const items = useItems(block)
  if (mode === 'edit') {
    return (
      <div className="grid gap-2">
        {block.items.map((it, i) => (
          <div key={it.id} className="edit-row">
            <TextField aria-label="Nome da condição" className="er-name" value={it.name} onChange={(v) => items.edit(it.id, { name: v })} />
            <TextField aria-label={`Efeito de ${it.name}`} className="er-main" placeholder="Efeito (aparece ao passar o mouse)" value={it.description} onChange={(v) => items.edit(it.id, { description: v })} />
            <RowTools className="er-tools" index={i} count={block.items.length} label={it.name} onMove={(to) => items.moveTo(i, to)} onRemove={() => items.remove(it.id)} />
          </div>
        ))}
        <AddRow label="Adicionar condição" onAdd={() => items.add({ id: uid(), name: `Condição ${block.items.length + 1}`, description: '', active: false } as ConditionItem)} />
      </div>
    )
  }
  if (block.items.length === 0) return <Empty>Sem condições.</Empty>
  const active = block.items.filter((c) => c.active)
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap gap-1.5">
        {block.items.map((c) => (
          <button
            key={c.id}
            type="button"
            aria-pressed={c.active}
            title={c.description || undefined}
            onClick={() => items.edit(c.id, { active: !c.active })}
            className={cn('flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs', c.active ? 'border-amber-500 bg-amber-500/15 font-semibold text-amber-500' : 'text-muted-foreground hover:bg-accent')}
          >
            {c.active && <Check className="size-3" />}
            {c.name}
          </button>
        ))}
      </div>
      {active.some((c) => c.description) && (
        <ul className="grid gap-0.5 text-xs">
          {active
            .filter((c) => c.description)
            .map((c) => (
              <li key={c.id}>
                <span className="font-semibold text-amber-500">{c.name}:</span> {c.description}
              </li>
            ))}
        </ul>
      )}
    </div>
  )
}

/* --------------------------------- counters ---------------------------------- */

function CountersView({ block }: { block: BlockOf<'counters'> }): JSX.Element {
  const { mode } = useSheetCtx()
  const items = useItems(block)
  if (mode === 'edit') {
    return (
      <div className="grid gap-2">
        {block.items.map((it, i) => (
          <div key={it.id} className="flex flex-wrap items-center gap-1.5">
            <TextField aria-label="Nome do contador" className="min-w-[8rem] flex-1" value={it.name} onChange={(v) => items.edit(it.id, { name: v })} />
            <select aria-label={`Tipo de ${it.name}`} value={it.kind} onChange={(e) => items.edit(it.id, { kind: e.target.value as CounterItem['kind'], max: e.target.value === 'clock' ? Math.min(24, Math.max(2, it.max)) : it.max, value: 0 })} className="h-8 rounded-md border bg-background px-1.5 text-sm">
              <option value="counter">Contador</option>
              <option value="clock">Relógio</option>
            </select>
            <label className="flex items-center gap-1 text-xs text-muted-foreground">
              {it.kind === 'clock' ? 'Segmentos' : 'Máx.'}
              <NumField aria-label={`Máximo de ${it.name}`} className="w-16" value={it.max} min={1} max={it.kind === 'clock' ? 24 : 1e6} onChange={(v) => items.edit(it.id, { max: Math.round(v), value: Math.min(it.value, Math.round(v)) })} />
            </label>
            <RowTools className="er-tools" index={i} count={block.items.length} label={it.name} onMove={(to) => items.moveTo(i, to)} onRemove={() => items.remove(it.id)} />
          </div>
        ))}
        <div className="flex gap-1">
          <AddRow label="Contador" onAdd={() => items.add({ id: uid(), name: `Contador ${block.items.length + 1}`, kind: 'counter', value: 0, max: 10 } as CounterItem)} />
          <AddRow label="Relógio" onAdd={() => items.add({ id: uid(), name: `Relógio ${block.items.length + 1}`, kind: 'clock', value: 0, max: 4 } as CounterItem)} />
        </div>
      </div>
    )
  }
  if (block.items.length === 0) return <Empty>Sem contadores nem relógios.</Empty>
  return (
    <div className="flex flex-wrap gap-3">
      {block.items.map((it) =>
        it.kind === 'clock' ? (
          <div key={it.id} className="flex w-24 flex-col items-center gap-1 text-center">
            <Clock segments={it.max} filled={it.value} label={it.name} onSet={(v) => items.edit(it.id, { value: v })} />
            <span className="w-full truncate text-xs font-medium">{it.name}</span>
            <span className="text-[11px] tabular-nums text-muted-foreground">
              {it.value}/{it.max}
              {it.value >= it.max && ' · completo'}
            </span>
          </div>
        ) : (
          <div key={it.id} className="flex min-w-[8rem] flex-col items-center gap-1 rounded-md border px-2 py-1.5">
            <span className="w-full truncate text-center text-xs font-medium">{it.name}</span>
            <div className="flex items-center gap-1.5">
              <button type="button" aria-label={`Diminuir ${it.name}`} className="rounded border p-0.5 hover:bg-accent" onClick={() => items.edit(it.id, { value: it.value - 1 })}>
                <Minus className="size-3" />
              </button>
              <span className="min-w-[2.5rem] text-center font-display text-xl font-bold tabular-nums">{it.value}</span>
              <button type="button" aria-label={`Aumentar ${it.name}`} className="rounded border p-0.5 hover:bg-accent" onClick={() => items.edit(it.id, { value: Math.min(it.max, it.value + 1) })}>
                <Plus className="size-3" />
              </button>
            </div>
            <span className="text-[11px] text-muted-foreground">máx. {it.max}</span>
          </div>
        )
      )}
    </div>
  )
}

/* ------------------------------ inventory (list) ------------------------------ */

function InventoryListView({ block }: { block: BlockOf<'inventoryList'> }): JSX.Element {
  const { mode, ev, patch } = useSheetCtx()
  const items = useItems(block)
  const [newName, setNewName] = useState('')
  const total = block.items.reduce((s, i) => s + i.qty * i.weight, 0)
  const cap = block.capacity ? ev.calc(block.capacity) : null
  const over = cap?.value !== undefined && total > cap.value
  const add = (): void => {
    const name = newName.trim()
    if (!name) return
    items.add({ id: uid(), name, qty: 1, weight: 0, notes: '', equipped: false } as InventoryListItem)
    setNewName('')
  }
  return (
    <div className="grid gap-2">
      {mode === 'edit' && (
        <label className="grid gap-1 text-xs">
          <span className="font-medium text-muted-foreground">Capacidade de carga (fórmula, opcional){block.title ? ` — o total fica em @{${block.title}.total}` : ''}</span>
          <FormulaField ariaLabel="Capacidade de carga" value={block.capacity} names={ev.names} placeholder="@{Força} * 7" preview={cap} onChange={(v) => patch<BlockOf<'inventoryList'>>(block.id, (b) => ({ ...b, capacity: v }))} />
        </label>
      )}
      {block.items.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                <th className="w-6 py-1 font-medium" title="Equipado">
                  <Shield className="size-3" />
                </th>
                <th className="py-1 pr-1 font-medium">Item</th>
                <th className="w-16 py-1 pr-1 font-medium">Qtd.</th>
                <th className="w-16 py-1 pr-1 font-medium">Peso</th>
                <th className="py-1 pr-1 font-medium">Notas</th>
                <th className="w-6" />
              </tr>
            </thead>
            <tbody>
              {block.items.map((it) => (
                <tr key={it.id} className="border-t">
                  <td className="py-1">
                    <input type="checkbox" aria-label={`${it.name} equipado`} checked={it.equipped} onChange={(e) => items.edit(it.id, { equipped: e.target.checked })} className="accent-[hsl(var(--primary))]" />
                  </td>
                  <td className="py-1 pr-1">
                    <TextField aria-label="Nome do item" className="h-7" value={it.name} onChange={(v) => items.edit(it.id, { name: v })} />
                  </td>
                  <td className="py-1 pr-1">
                    <NumField aria-label={`Quantidade de ${it.name}`} className="h-7 px-1" min={0} value={it.qty} onChange={(v) => items.edit(it.id, { qty: v })} />
                  </td>
                  <td className="py-1 pr-1">
                    <NumField aria-label={`Peso de ${it.name}`} className="h-7 px-1" min={0} step={0.5} value={it.weight} onChange={(v) => items.edit(it.id, { weight: v })} />
                  </td>
                  <td className="py-1 pr-1">
                    <TextField aria-label={`Notas de ${it.name}`} className="h-7" value={it.notes} onChange={(v) => items.edit(it.id, { notes: v })} />
                  </td>
                  <td>
                    <button type="button" aria-label={`Remover ${it.name}`} className="rounded p-1 text-muted-foreground hover:text-destructive" onClick={() => items.remove(it.id)}>
                      <X className="size-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="flex gap-1.5">
        <TextField aria-label="Novo item" placeholder="Novo item…" value={newName} onChange={setNewName} onKeyDown={(e) => e.key === 'Enter' && add()} />
        <Button size="sm" variant="outline" className="h-8" disabled={!newName.trim()} onClick={add}>
          <Plus /> Adicionar
        </Button>
      </div>
      <p className={cn('text-xs tabular-nums text-muted-foreground', over && 'font-semibold text-red-500')}>
        Carga: {formatNumber(total)}
        {cap?.value !== undefined && ` / ${formatNumber(cap.value)}`}
        {over && ' — sobrecarregado!'}
      </p>
    </div>
  )
}

/* ----------------------------------- cards ----------------------------------- */

function CardsView({ block }: { block: BlockOf<'cards'> }): JSX.Element {
  const { mode, ev, roll, onOpenEntity } = useSheetCtx()
  const items = useItems(block)
  if (mode === 'edit') {
    return (
      <div className="er-split">
        {block.items.map((it, i) => (
          <div key={it.id} className="grid gap-1.5 rounded-md border p-2">
            <div className="flex items-center gap-1.5">
              <TextField aria-label="Nome da habilidade" className="flex-1" value={it.name} onChange={(v) => items.edit(it.id, { name: v })} />
              <RowTools className="er-tools" index={i} count={block.items.length} label={it.name} onMove={(to) => items.moveTo(i, to)} onRemove={() => items.remove(it.id)} />
            </div>
            <div className="flex gap-1.5">
              <TextField aria-label={`Custo de ${it.name}`} placeholder="Custo (ex.: 2 PM)" value={it.cost} onChange={(v) => items.edit(it.id, { cost: v })} />
              <label className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
                Usos
                <NumField aria-label={`Usos de ${it.name}`} className="w-14" min={0} max={99} value={it.maxUses} onChange={(v) => items.edit(it.id, { maxUses: Math.round(v), uses: Math.round(v) })} />
              </label>
            </div>
            <TextField aria-label={`Tags de ${it.name}`} placeholder="Tags separadas por vírgula" value={it.tags.join(', ')} onChange={(v) => items.edit(it.id, { tags: v.split(',').map((t) => t.trim()).filter(Boolean) })} />
            <FormulaField ariaLabel={`Rolagem de ${it.name}`} dice value={it.roll} names={ev.names} placeholder="Rolagem (opcional): 2d6 + @{Mente}" preview={checkRoll(it.roll, ev)} onChange={(v) => items.edit(it.id, { roll: v })} />
            <textarea aria-label={`Descrição de ${it.name}`} value={it.description} onChange={(e) => items.edit(it.id, { description: e.target.value })} rows={3} placeholder="O que a habilidade faz (Markdown e @menções)" className="min-h-[4rem] rounded-md border border-input bg-background px-2 py-1 text-sm" />
          </div>
        ))}
        <AddRow label="Adicionar carta" onAdd={() => items.add({ id: uid(), name: `Habilidade ${block.items.length + 1}`, cost: '', tags: [], description: '', uses: 0, maxUses: 0, roll: '' } as CardItem)} />
      </div>
    )
  }
  if (block.items.length === 0) return <Empty>Sem cartas de habilidade.</Empty>
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-2">
      {block.items.map((it) => {
        const spent = it.maxUses > 0 && it.uses === 0
        return (
          <article key={it.id} aria-label={`Carta ${it.name}`} className={cn('flex flex-col gap-1.5 rounded-lg border bg-gradient-to-b from-card to-background p-2.5 shadow-sm', spent && 'opacity-60')}>
            <header className="flex items-start gap-1.5">
              <Sparkles className="mt-0.5 size-3.5 shrink-0 text-primary" />
              <h4 className="min-w-0 flex-1 text-sm font-semibold leading-tight">{it.name}</h4>
              {it.cost && <span className="shrink-0 rounded bg-primary/15 px-1.5 text-[11px] font-semibold text-primary">{it.cost}</span>}
            </header>
            {it.tags.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {it.tags.map((t) => (
                  <span key={t} className="rounded-full border px-1.5 text-[10px] text-muted-foreground">
                    {t}
                  </span>
                ))}
              </div>
            )}
            {it.description && <MiniMarkdown text={it.description} onOpenEntity={onOpenEntity} className="text-xs leading-snug" />}
            <footer className="mt-auto flex items-center gap-1.5 pt-1">
              {it.maxUses > 0 && (
                <div className="flex items-center gap-0.5" role="group" aria-label={`Usos de ${it.name}: ${it.uses} de ${it.maxUses}`}>
                  {Array.from({ length: it.maxUses }, (_, i) => (
                    <button
                      key={i}
                      type="button"
                      aria-label={`Uso ${i + 1}`}
                      onClick={() => items.edit(it.id, { uses: i < it.uses ? i : i + 1 })}
                      className={cn('size-3 rounded-full border border-primary', i < it.uses && 'bg-primary')}
                    />
                  ))}
                </div>
              )}
              <span className="ml-auto flex gap-1">
                {it.maxUses > 0 && (
                  <>
                    <button type="button" title="Recuperar todos os usos" aria-label={`Recuperar usos de ${it.name}`} className="rounded p-1 text-muted-foreground hover:bg-accent" onClick={() => items.edit(it.id, { uses: it.maxUses })}>
                      <RotateCcw className="size-3.5" />
                    </button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-6 px-2 text-xs"
                      disabled={spent}
                      onClick={() => {
                        items.edit(it.id, { uses: it.uses - 1 })
                        if (it.roll) roll(it.roll, it.name)
                        else toast.success(`${it.name} usada (${it.uses - 1}/${it.maxUses}).`)
                      }}
                    >
                      Usar
                    </Button>
                  </>
                )}
                {it.roll && it.maxUses === 0 && (
                  <Button size="sm" variant="outline" className="h-6 px-2 text-xs" onClick={() => roll(it.roll, it.name)} title={it.roll}>
                    <Dices /> Rolar
                  </Button>
                )}
              </span>
            </footer>
          </article>
        )
      })}
    </div>
  )
}

/* ------------------------------------ tags ----------------------------------- */

function TagsView({ block }: { block: BlockOf<'tags'> }): JSX.Element {
  const { mode } = useSheetCtx()
  const items = useItems(block)
  if (mode === 'edit') {
    return (
      <div className="grid gap-2">
        {block.items.map((it, i) => (
          <div key={it.id} className="flex items-center gap-1.5">
            <TextField aria-label="Nome da tag" className="flex-1" value={it.name} onChange={(v) => items.edit(it.id, { name: v })} />
            <NumField aria-label={`Grau de ${it.name}`} className="w-16" value={it.degree} min={-99} max={99} onChange={(v) => items.edit(it.id, { degree: Math.round(v) })} />
            <RowTools className="er-tools" index={i} count={block.items.length} label={it.name} onMove={(to) => items.moveTo(i, to)} onRemove={() => items.remove(it.id)} />
          </div>
        ))}
        <AddRow label="Adicionar tag" onAdd={() => items.add({ id: uid(), name: `Tag ${block.items.length + 1}`, degree: 1 } as TagItem)} />
        <p className="text-[11px] text-muted-foreground">O grau vira valor em fórmulas: @{'{Nome da tag}'}.</p>
      </div>
    )
  }
  if (block.items.length === 0) return <Empty>Sem tags.</Empty>
  return (
    <div className="flex flex-wrap gap-1.5">
      {block.items.map((t) => (
        <span key={t.id} className="flex items-center overflow-hidden rounded-full border text-xs">
          <span className="py-0.5 pl-2.5 pr-1.5 font-medium">{t.name}</span>
          <button type="button" aria-label={`Diminuir ${t.name}`} className="px-1 py-0.5 text-muted-foreground hover:bg-accent" onClick={() => items.edit(t.id, { degree: t.degree - 1 })}>
            <Minus className="size-3" />
          </button>
          <span className="min-w-[1.25rem] bg-primary/15 px-1 py-0.5 text-center font-bold tabular-nums text-primary" aria-label={`grau ${t.degree}`}>
            {t.degree}
          </span>
          <button type="button" aria-label={`Aumentar ${t.name}`} className="px-1 py-0.5 text-muted-foreground hover:bg-accent" onClick={() => items.edit(t.id, { degree: t.degree + 1 })}>
            <Plus className="size-3" />
          </button>
        </span>
      ))}
    </div>
  )
}

/* ----------------------------------- text ------------------------------------ */

function TextView({ block }: { block: BlockOf<'text'> }): JSX.Element {
  const { worldId, patch, onOpenEntity } = useSheetCtx()
  return (
    <SyncedEditor
      value={block.text}
      worldId={worldId}
      onOpenEntity={onOpenEntity}
      placeholder="Escreva aqui. Use @ para citar entidades."
      className="min-h-[6rem] text-sm"
      onChange={(md) => patch<BlockOf<'text'>>(block.id, (b) => ({ ...b, text: md }))}
    />
  )
}

/* ---------------------------------- portrait --------------------------------- */

function PortraitView({ block }: { block: BlockOf<'portrait'> }): JSX.Element {
  const { worldId, mode, patch, entityAvatar, displayName } = useSheetCtx()
  const src = block.imagePath ? assetUrl(worldId, block.imagePath) : entityAvatar ? assetUrl(entityAvatar.worldId, entityAvatar.path) : null
  const pick = async (): Promise<void> => {
    try {
      const p = await pickImage(worldId, 'images')
      if (p) patch<BlockOf<'portrait'>>(block.id, (b) => ({ ...b, imagePath: p }))
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não foi possível usar a imagem.')
    }
  }
  const set = (p: Partial<BlockOf<'portrait'>>): void => patch<BlockOf<'portrait'>>(block.id, (b) => ({ ...b, ...p }))
  const framed = block.zoom !== 1 || block.focusX !== 50 || block.focusY !== 50
  return (
    <figure className="grid gap-2">
      <div className={cn('mx-auto w-full', block.aspect === 'wide' ? 'max-w-[360px]' : 'max-w-[280px]')}>
        {src ? (
          <PortraitFrame
            src={src}
            alt={`Retrato de ${displayName}`}
            aspect={block.aspect}
            framing={{ zoom: block.zoom, focusX: block.focusX, focusY: block.focusY }}
            editable={mode === 'edit'}
            onChange={(f) => set(f)}
          />
        ) : (
          <div className="flex aspect-square w-full items-center justify-center rounded-lg border bg-muted">
            <ImagePlus className="size-10 text-muted-foreground" />
          </div>
        )}
      </div>
      {mode === 'edit' ? (
        <div className="grid gap-1.5">
          {src && (
            <div className="grid gap-1.5 rounded-md border p-2 text-xs">
              <div className="flex items-center gap-2">
                <span className="w-10 shrink-0 text-muted-foreground">Zoom</span>
                <input
                  type="range"
                  aria-label="Zoom do retrato"
                  min={1}
                  max={5}
                  step={0.05}
                  value={block.zoom}
                  onChange={(e) => set({ zoom: Number(e.target.value) })}
                  className="min-w-0 flex-1 accent-[hsl(var(--primary))]"
                />
                <span className="w-9 text-right tabular-nums">{Math.round(block.zoom * 100)}%</span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <div role="radiogroup" aria-label="Formato do retrato" className="flex rounded-md border p-0.5">
                  {(
                    [
                      ['square', 'Quadrado'],
                      ['tall', 'Vertical'],
                      ['wide', 'Horizontal']
                    ] as const
                  ).map(([v, label]) => (
                    <button key={v} type="button" role="radio" aria-checked={block.aspect === v} onClick={() => set({ aspect: v })} className={cn('rounded px-2 py-0.5', block.aspect === v ? 'bg-primary text-primary-foreground' : 'hover:bg-accent')}>
                      {label}
                    </button>
                  ))}
                </div>
                <button type="button" disabled={!framed} onClick={() => set({ zoom: 1, focusX: 50, focusY: 50 })} className="ml-auto flex items-center gap-1 rounded px-1.5 py-0.5 text-muted-foreground hover:bg-accent disabled:opacity-40">
                  <RotateCcw className="size-3" /> Centralizar
                </button>
              </div>
              <p className="text-[11px] text-muted-foreground">Arraste a imagem para escolher o enquadramento. A roda do mouse também dá zoom.</p>
            </div>
          )}
          <div className="flex gap-1.5">
            <Button size="sm" variant="outline" className="flex-1" onClick={() => void pick()}>
              <ImagePlus /> {block.imagePath ? 'Trocar imagem' : 'Escolher imagem'}
            </Button>
            {block.imagePath && (
              <Button size="sm" variant="ghost" onClick={() => set({ imagePath: undefined })} title={entityAvatar ? 'Volta a usar o avatar da entidade' : 'Remove a imagem'}>
                <X />
              </Button>
            )}
          </div>
          <TextField aria-label="Legenda do retrato" placeholder="Legenda (opcional)" value={block.caption} onChange={(v) => set({ caption: v })} />
          {!block.imagePath && entityAvatar && <p className="text-[11px] text-muted-foreground">Usando o avatar da página da Wiki.</p>}
        </div>
      ) : (
        block.caption && <figcaption className="text-center text-xs text-muted-foreground">{block.caption}</figcaption>
      )}
    </figure>
  )
}

/* ---------------------------------- dispatch --------------------------------- */

export function BlockBody({ block }: { block: SheetBlock }): JSX.Element {
  switch (block.type) {
    case 'attributes':
      return <AttributesBlockView block={block} />
    case 'skills':
      return <SkillsView block={block} />
    case 'resources':
      return <ResourcesView block={block} />
    case 'values':
      return <ValuesView block={block} />
    case 'actions':
      return <ActionsView block={block} />
    case 'conditions':
      return <ConditionsView block={block} />
    case 'counters':
      return <CountersView block={block} />
    case 'inventoryList':
      return <InventoryListView block={block} />
    case 'inventoryGrid':
      return <InventoryGridBlockView block={block} />
    case 'cards':
      return <CardsView block={block} />
    case 'tags':
      return <TagsView block={block} />
    case 'text':
      return <TextView block={block} />
    case 'portrait':
      return <PortraitView block={block} />
  }
}

/** Attributes with the two block-level formula fields wired to the block. */
function AttributesBlockView({ block }: { block: BlockOf<'attributes'> }): JSX.Element {
  const ctx = useSheetCtx()
  if (ctx.mode !== 'edit') return <AttributesView block={block} />
  const set = (p: Partial<BlockOf<'attributes'>>): void => ctx.patch<BlockOf<'attributes'>>(block.id, (b) => ({ ...b, ...p }))
  const items = block.items
  const modPreview = block.modFormula ? ctx.ev.calc(block.modFormula, { valor: 10 }) : null
  return (
    <div className="grid gap-2">
      <div className="er-split">
        <label className="grid gap-1 text-xs">
          <span className="font-medium text-muted-foreground">Modificador — use @{'{valor}'} (vazio = sem .mod)</span>
          <FormulaField ariaLabel="Fórmula do modificador" value={block.modFormula} names={['valor', ...ctx.ev.names]} placeholder="floor((@{valor} - 10) / 2)" preview={modPreview} onChange={(v) => set({ modFormula: v })} />
        </label>
        <label className="grid gap-1 text-xs">
          <span className="font-medium text-muted-foreground">Rolagem ao clicar — @{'{valor}'}, @{'{mod}'} (opcional)</span>
          <FormulaField ariaLabel="Rolagem dos atributos" dice value={block.rollFormula} names={['valor', 'mod', ...ctx.ev.names]} placeholder="1d20 + @{mod}" preview={checkRoll(block.rollFormula, ctx.ev, ['valor', 'mod'])} onChange={(v) => set({ rollFormula: v })} />
        </label>
      </div>
      {items.map((it, i) => (
        <div key={it.id} className="edit-row">
          <TextField aria-label="Nome do atributo" className="er-name" value={it.name} onChange={(v) => set({ items: items.map((x) => (x.id === it.id ? { ...x, name: v } : x)) })} />
          <FormulaField className="er-main" ariaLabel={`Valor de ${it.name}`} value={it.value} names={ctx.ev.names} preview={ctx.ev.get(it.name)} onChange={(v) => set({ items: items.map((x) => (x.id === it.id ? { ...x, value: v } : x)) })} />
          <RowTools className="er-tools" index={i} count={items.length} label={it.name} onMove={(to) => set({ items: move(items, i, to) })} onRemove={() => set({ items: items.filter((x) => x.id !== it.id) })} />
        </div>
      ))}
      <AddRow label="Adicionar atributo" onAdd={() => set({ items: [...items, { id: uid(), name: `Atributo ${items.length + 1}`, value: '10' }] })} />
    </div>
  )
}
