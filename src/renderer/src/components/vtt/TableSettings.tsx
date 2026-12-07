import { useMemo, useRef, useState } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { ChevronRight, Copy, Dices, Download, Eye, EyeOff, GripVertical, Minus, Pencil, Plus, RotateCcw, Ruler, Trash2, Upload, X } from 'lucide-react'
import { toast } from 'sonner'
import type { TableEntry, TableEntryKind, TableProfile, TableTracker, VttTemplate } from '@shared/types'
import { activeProfile, cleanIcon, CONDITION_NAME_MAX, ENTRY_KIND_LABEL, ENTRY_KINDS, MAX_ENTRIES, MAX_PROFILES, MAX_TRACKERS } from '@shared/table-model'
import { Button } from '@renderer/components/ui/button'
import { NumField } from '@renderer/components/sheet/fields'
import { formatUnits } from '@renderer/lib/vtt-geometry'
import { resolveToken, toggleTokenCondition } from '@renderer/lib/vtt-tokens'
import { cn } from '@renderer/lib/utils'
import { useApp } from '@renderer/store/app-store'
import { useRolls } from '@renderer/store/roll-store'
import { useTable } from '@renderer/store/table-store'
import { useVtt } from '@renderer/store/vtt-store'
import { useWorld } from '@renderer/store/world-store'

/*
 * "Configurações de Mesa": a floating panel over the map with the profiles of the table. Each profile has a
 * reference (conditions, ranges, damage, rules/notes) and trackers (counters and countdowns).
 */

const uid = (): string => globalThis.crypto.randomUUID()
const fold = (s: string): string => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('pt-BR')
const inputCls = 'h-8 w-full min-w-0 rounded-md border border-input bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring'
const FILTERS: Array<{ id: TableEntryKind | 'all'; label: string }> = [{ id: 'all', label: 'Tudo' }, ...ENTRY_KINDS.map((k) => ({ id: k, label: ENTRY_KIND_LABEL[k] }))]

const ENTRY_DRAG = 'application/x-vertice-table-entry'
const TRACKER_DRAG = 'application/x-vertice-table-tracker'

/** Moves an item of a list before or after another one (order is the order everywhere: lists, token chips). */
function moveItem<T extends { id: string }>(list: T[], id: string, targetId: string, after: boolean): T[] {
  if (id === targetId) return list
  const item = list.find((x) => x.id === id)
  if (!item) return list
  const rest = list.filter((x) => x.id !== id)
  const i = rest.findIndex((x) => x.id === targetId)
  if (i < 0) return list
  rest.splice(after ? i + 1 : i, 0, item)
  return rest
}
const moveEntry = (id: string, targetId: string, after: boolean): void => useTable.getState().updateProfile((p) => ({ ...p, entries: moveItem(p.entries, id, targetId, after) }))
const moveTracker = (id: string, targetId: string, after: boolean): void => useTable.getState().updateProfile((p) => ({ ...p, trackers: moveItem(p.trackers, id, targetId, after) }))

/** Drag handle that also moves with the arrow keys (one step among the visible neighbours). */
function Grip({ label, type, id, prev, next, onMove }: { label: string; type: string; id: string; prev?: string; next?: string; onMove: (targetId: string, after: boolean) => void }): JSX.Element {
  return (
    <button
      type="button"
      draggable
      aria-label={`Mover ${label} (arraste, ou use as setas)`}
      title="Arraste para mudar a ordem (ou foque e use ↑ ↓)"
      onDragStart={(e) => {
        e.dataTransfer.setData(type, id)
        e.dataTransfer.effectAllowed = 'move'
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowUp' && prev) onMove(prev, false)
        else if (e.key === 'ArrowDown' && next) onMove(next, true)
        else return
        e.preventDefault()
        e.stopPropagation()
      }}
      className="flex w-4 shrink-0 cursor-grab touch-none items-center justify-center self-stretch rounded text-muted-foreground/50 hover:bg-accent hover:text-foreground focus-visible:text-foreground active:cursor-grabbing"
    >
      <GripVertical className="size-3.5" />
    </button>
  )
}

/** Drop target state of a row: line above or below it while something is dragged over. */
function useDropTarget(type: string, id: string, onDrop: (dragged: string, after: boolean) => void): { mark: 'before' | 'after' | null; props: React.HTMLAttributes<HTMLDivElement> } {
  const [mark, setMark] = useState<'before' | 'after' | null>(null)
  return {
    mark,
    props: {
      onDragOver: (e) => {
        if (!e.dataTransfer.types.includes(type)) return
        e.preventDefault()
        e.dataTransfer.dropEffect = 'move'
        const r = e.currentTarget.getBoundingClientRect()
        setMark(e.clientY > r.top + r.height / 2 ? 'after' : 'before')
      },
      onDragLeave: () => setMark(null),
      onDrop: (e) => {
        const dragged = e.dataTransfer.getData(type)
        const after = mark === 'after'
        setMark(null)
        if (!dragged || dragged === id) return
        e.preventDefault()
        onDrop(dragged, after)
      }
    }
  }
}

/** Renames a condition everywhere it is used: the linked characters (table) and the tokens of the open scene. */
function renameCondition(from: string, to: string): void {
  if (from === to) return
  useTable.getState().update((t) => {
    const entityConditions: Record<string, string[]> = {}
    for (const [k, list] of Object.entries(t.entityConditions)) entityConditions[k] = [...new Set(list.map((c) => (c === from ? to : c)))]
    return { ...t, entityConditions }
  })
  const vtt = useVtt.getState()
  if (vtt.scene?.tokens.some((tk) => tk.conditions.includes(from)))
    vtt.mutate((s) => ({ ...s, tokens: s.tokens.map((tk) => (tk.conditions.includes(from) ? { ...tk, conditions: [...new Set(tk.conditions.map((c) => (c === from ? to : c)))] } : tk)) }))
}

export function TableSettingsPanel(): JSX.Element | null {
  const panel = useVtt((s) => s.tablePanel)
  const table = useTable((s) => s.table)
  const loaded = useTable((s) => s.loaded)
  const askConfirm = useApp((s) => s.askConfirm)
  const [renaming, setRenaming] = useState(false)
  const [name, setName] = useState('')
  if (!panel.open) return null
  const profile = activeProfile(table)
  const st = useTable.getState
  const setPanel = useVtt.getState().setTablePanel

  const addProfile = (p: TableProfile): void => {
    if (table.profiles.length >= MAX_PROFILES) {
      toast.error(`No máximo ${MAX_PROFILES} perfis por mundo.`)
      return
    }
    st().update((t) => ({ ...t, profiles: [...t.profiles, p], activeProfileId: p.id }))
  }
  const startRename = (current: string): void => {
    setName(current)
    setRenaming(true)
  }
  const commitRename = (): void => {
    const clean = name.trim().slice(0, 60)
    if (clean) st().updateProfile((p) => ({ ...p, name: clean }))
    setRenaming(false)
  }

  return (
    <section aria-label="Configurações de Mesa" className="absolute right-3 top-3 z-40 flex max-h-[calc(100%-24px)] w-[340px] flex-col overflow-hidden rounded-lg border bg-card/95 text-sm shadow-xl backdrop-blur">
      <header className="flex items-center gap-2 border-b px-3 py-2">
        <h2 className="flex-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Configurações de Mesa</h2>
        <Button variant="ghost" size="icon" className="size-7" aria-label="Fechar Configurações de Mesa" title="Fechar (C)" onClick={() => setPanel({ open: false })}>
          <X />
        </Button>
      </header>
      {!loaded ? (
        <p className="p-4 text-muted-foreground">Carregando…</p>
      ) : (
        <>
          <div className="grid gap-2 border-b p-3">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Perfil</span>
              {renaming ? (
                <input
                  aria-label="Nome do perfil"
                  autoFocus
                  className={inputCls}
                  value={name}
                  maxLength={60}
                  onChange={(e) => setName(e.target.value)}
                  onBlur={commitRename}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitRename()
                    if (e.key === 'Escape') {
                      e.stopPropagation()
                      setRenaming(false)
                    }
                  }}
                />
              ) : (
                <select aria-label="Perfil de Mesa" className={cn(inputCls, 'flex-1')} value={profile.id} onChange={(e) => st().update((t) => ({ ...t, activeProfileId: e.target.value }))}>
                  {table.profiles.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <div className="flex flex-wrap gap-1">
              <Button variant="outline" size="sm" className="h-7 px-2 text-xs" aria-label="Renomear perfil" title="Renomear perfil" onClick={() => startRename(profile.name)}>
                <Pencil />
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="h-7 px-2 text-xs"
                onClick={() => {
                  addProfile({ id: uid(), name: 'Novo perfil', entries: [], trackers: [] })
                  startRename('Novo perfil')
                }}
              >
                <Plus /> Novo
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="h-7 px-2 text-xs"
                title="Duplicar perfil"
                aria-label="Duplicar perfil"
                onClick={() => addProfile({ ...structuredClone(profile), id: uid(), name: `${profile.name} (cópia)`.slice(0, 60), entries: profile.entries.map((e) => ({ ...e, id: uid() })), trackers: profile.trackers.map((t) => ({ ...t, id: uid() })) })}
              >
                <Copy />
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="h-7 px-2 text-xs"
                title="Exportar perfil (.json) para usar em outro mundo"
                aria-label="Exportar perfil"
                onClick={async () => {
                  try {
                    const r = await window.api.vtt.exportTableProfile(profile)
                    if (!r.canceled) toast.success('Perfil exportado.', { description: r.filePath })
                  } catch (e) {
                    toast.error(e instanceof Error ? e.message : 'Não foi possível exportar.')
                  }
                }}
              >
                <Download />
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="h-7 px-2 text-xs"
                title="Importar perfil (.json)"
                aria-label="Importar perfil"
                onClick={async () => {
                  try {
                    const p = await window.api.vtt.importTableProfile()
                    if (p) {
                      addProfile(p)
                      toast.success(`Perfil "${p.name}" importado.`)
                    }
                  } catch (e) {
                    toast.error(e instanceof Error ? e.message : 'Não foi possível importar.')
                  }
                }}
              >
                <Upload />
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="ml-auto h-7 px-2 text-xs text-destructive"
                aria-label="Excluir perfil"
                title={table.profiles.length < 2 ? 'O mundo precisa de pelo menos um perfil' : 'Excluir perfil'}
                disabled={table.profiles.length < 2}
                onClick={() =>
                  askConfirm({
                    title: `Excluir o perfil "${profile.name}"?`,
                    description: 'A referência e os contadores deste perfil serão apagados. As condições já marcadas nos tokens continuam neles.',
                    confirmLabel: 'Excluir perfil',
                    destructive: true,
                    onConfirm: () => st().update((t) => {
                      const profiles = t.profiles.filter((p) => p.id !== profile.id)
                      return { ...t, profiles, activeProfileId: profiles[0].id }
                    })
                  })
                }
              >
                <Trash2 />
              </Button>
            </div>
            <div role="tablist" aria-label="Seções da Mesa" className="grid grid-cols-2 gap-1.5">
              {(['reference', 'trackers'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  role="tab"
                  aria-selected={panel.tab === t}
                  onClick={() => setPanel({ tab: t })}
                  className={cn('rounded-md border py-1.5 text-sm font-semibold', panel.tab === t ? 'border-primary bg-primary/10 text-foreground' : 'text-muted-foreground hover:bg-accent')}
                >
                  {t === 'reference' ? 'Referência' : 'Trackers'}
                </button>
              ))}
            </div>
          </div>
          {panel.tab === 'reference' ? <ReferenceTab key={profile.id} profile={profile} /> : <TrackersTab profile={profile} />}
        </>
      )}
    </section>
  )
}

/* ================================ reference ================================ */

function ReferenceTab({ profile }: { profile: TableProfile }): JSX.Element {
  const filter = useVtt((s) => s.tablePanel.filter)
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  const [draft, setDraft] = useState<TableEntry | null>(null)
  const parentRef = useRef<HTMLDivElement>(null)

  const items = useMemo(() => {
    const q = fold(query.trim())
    return profile.entries.filter((e) => (filter === 'all' || e.kind === filter) && (!q || fold(`${e.name} ${e.description} ${e.formula ?? ''}`).includes(q)))
  }, [profile.entries, filter, query])
  const counts = useMemo(() => {
    const c: Record<string, number> = { all: profile.entries.length }
    for (const e of profile.entries) c[e.kind] = (c[e.kind] ?? 0) + 1
    return c
  }, [profile.entries])

  const rows: TableEntry[] = draft && !profile.entries.some((e) => e.id === draft.id) ? [draft, ...items] : items
  const virt = useVirtualizer({ count: rows.length, getScrollElement: () => parentRef.current, estimateSize: () => 60, overscan: 6, getItemKey: (i) => rows[i].id })

  const startNew = (): void => {
    if (profile.entries.length >= MAX_ENTRIES) {
      toast.error(`No máximo ${MAX_ENTRIES} itens por perfil.`)
      return
    }
    const kind: TableEntryKind = filter === 'all' ? 'condition' : filter
    const e: TableEntry = { id: uid(), kind, name: '', icon: '', description: '', ...(kind === 'range' ? { cells: 6 } : {}), ...(kind === 'damage' ? { formula: '1d6' } : {}) }
    setDraft(e)
    setEditing(e.id)
    setOpen(e.id)
    parentRef.current?.scrollTo({ top: 0 })
  }

  return (
    <div className="flex min-h-0 flex-auto flex-col">
      <div className="grid gap-2 border-b p-3">
        <div className="flex gap-1.5">
          <input aria-label="Buscar na referência" placeholder="Buscar (ex.: Caído)…" value={query} onChange={(e) => setQuery(e.target.value)} className={inputCls} />
          <Button size="sm" className="h-8" onClick={startNew}>
            <Plus /> Adicionar
          </Button>
        </div>
        <div role="radiogroup" aria-label="Filtrar referência" className="flex flex-wrap gap-1">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              role="radio"
              aria-checked={filter === f.id}
              onClick={() => useVtt.getState().setTablePanel({ filter: f.id })}
              className={cn('rounded-full border px-2 py-0.5 text-[11px]', filter === f.id ? 'border-primary bg-primary/10 font-semibold text-foreground' : 'text-muted-foreground hover:bg-accent')}
            >
              {f.label} <span className="tabular-nums opacity-60">{counts[f.id] ?? 0}</span>
            </button>
          ))}
        </div>
      </div>
      <div ref={parentRef} role="list" aria-label="Referência" className="min-h-0 flex-auto overflow-y-auto">
        {rows.length === 0 ? (
          <p className="p-4 text-center text-xs text-muted-foreground">{query ? 'Nada encontrado.' : 'Nada aqui ainda. Use "Adicionar".'}</p>
        ) : (
          <div style={{ height: virt.getTotalSize(), position: 'relative' }}>
            {virt.getVirtualItems().map((row) => {
              const e = rows[row.index]
              return (
                <div key={row.key} data-index={row.index} ref={virt.measureElement} role="listitem" style={{ position: 'absolute', top: 0, left: 0, width: '100%', transform: `translateY(${row.start}px)` }}>
                  {editing === e.id ? (
                    <EntryEditor
                      entry={draft?.id === e.id ? draft : e}
                      profile={profile}
                      onDone={(saved) => {
                        setEditing(null)
                        setDraft(null)
                        if (saved) setOpen(saved.id)
                      }}
                    />
                  ) : (
                    <EntryRow entry={e} prev={items[items.indexOf(e) - 1]?.id} next={items[items.indexOf(e) + 1]?.id} open={open === e.id} onToggle={() => setOpen(open === e.id ? null : e.id)} onEdit={() => setEditing(e.id)} />
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}

function KindBadge({ kind }: { kind: TableEntryKind }): JSX.Element {
  return <span className="shrink-0 rounded bg-amber-500/90 px-1.5 py-px text-[9px] font-bold uppercase tracking-wide text-black">{ENTRY_KIND_LABEL[kind]}</span>
}

function EntryRow({ entry: e, prev, next, open, onToggle, onEdit }: { entry: TableEntry; prev?: string; next?: string; open: boolean; onToggle: () => void; onEdit: () => void }): JSX.Element {
  const drop = useDropTarget(ENTRY_DRAG, e.id, (dragged, after) => moveEntry(dragged, e.id, after))
  const scene = useVtt((s) => s.scene)
  const selection = useVtt((s) => s.selection)
  const entities = useWorld((s) => s.entities)
  useTable((s) => s.table.entityConditions)
  const askConfirm = useApp((s) => s.askConfirm)
  const grid = scene?.mode === 'tactical' ? scene.grid : null
  const tokens = scene ? scene.tokens.filter((t) => selection.tokens.includes(t.id)) : []
  const emap = new Map(entities.map((x) => [x.id, x]))
  const resolved = tokens.map((t) => resolveToken(t, emap))
  const allHave = resolved.length > 0 && resolved.every((t) => t.conditions.includes(e.name))

  const applyCondition = (): void => {
    const target = !allHave
    const mutate = useVtt.getState().mutate
    tokens.forEach((t, i) => {
      if (resolved[i].conditions.includes(e.name) === target) return
      toggleTokenCondition(t, e.name, (fn) => mutate((s) => ({ ...s, tokens: s.tokens.map((x) => (x.id === t.id ? fn(x) : x)) }), `cond:${t.id}`))
    })
  }
  const showRange = (): void => {
    const tok = tokens[0]
    if (!tok || !scene) return
    const existing = scene.templates.find((x) => x.tokenId === tok.id && x.label === e.name)
    if (existing) {
      useVtt.getState().select({ templates: [existing.id] })
      return
    }
    const tpl: VttTemplate = { id: uid(), kind: 'emanation', x: tok.x, y: tok.y, size: Math.max(0.25, e.cells ?? 1), angle: 0, spread: 53, width: 1, color: '#8ecae6', hidden: true, tokenId: tok.id, label: e.name }
    const vtt = useVtt.getState()
    vtt.mutate((s) => ({ ...s, templates: [...s.templates, tpl] }))
    vtt.select({ templates: [tpl.id] })
    toast.info(`Alcance ${e.name} em volta de ${resolveToken(tok, emap).name}.`, { description: 'Só você vê. H mostra aos jogadores; Delete apaga.' })
  }

  return (
    <div className={cn('relative border-b', open && 'bg-accent/30')} data-entry={e.name} {...drop.props}>
      {drop.mark && <span aria-hidden="true" className={cn('pointer-events-none absolute inset-x-0 z-10 h-0.5 bg-primary', drop.mark === 'before' ? '-top-px' : '-bottom-px')} />}
      <div className="flex items-stretch pl-1">
      <Grip label={e.name} type={ENTRY_DRAG} id={e.id} prev={prev} next={next} onMove={(target, after) => moveEntry(e.id, target, after)} />
      <button type="button" aria-expanded={open} onClick={onToggle} className="flex min-w-0 flex-1 items-start gap-2 py-2 pl-1 pr-3 text-left hover:bg-accent/40">
        <span className="mt-0.5 w-5 shrink-0 text-center text-base leading-none" aria-hidden="true">
          {e.icon}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <KindBadge kind={e.kind} />
            <span className="truncate font-semibold">{e.name}</span>
            {e.kind === 'range' && grid && <span className="ml-auto shrink-0 text-[11px] tabular-nums text-muted-foreground">{formatUnits((e.cells ?? 0) * grid.unitsPerCell, grid.unit)}</span>}
            {e.kind === 'damage' && e.formula && <span className="ml-auto shrink-0 font-mono text-[11px] text-muted-foreground">{e.formula}</span>}
          </span>
          {e.description && <span className={cn('mt-0.5 block text-xs text-muted-foreground', open ? 'whitespace-pre-wrap' : 'line-clamp-2')}>{e.description}</span>}
        </span>
        <ChevronRight className={cn('mt-0.5 size-3.5 shrink-0 text-muted-foreground transition-transform', open && 'rotate-90')} aria-hidden="true" />
      </button>
      </div>
      {open && (
        <div className="flex flex-wrap items-center gap-1.5 px-3 pb-2 pl-10">
          {e.kind === 'range' && <span className="text-xs text-muted-foreground">{e.cells} célula{e.cells === 1 ? '' : 's'}</span>}
          {e.kind === 'condition' && tokens.length > 0 && (
            <Button size="sm" variant={allHave ? 'default' : 'outline'} className="h-7 px-2 text-xs" aria-pressed={allHave} onClick={applyCondition}>
              {allHave ? 'Tirar do token' : 'Aplicar ao token'}
              {tokens.length > 1 ? ` (${tokens.length})` : ''}
            </Button>
          )}
          {e.kind === 'range' && grid && tokens.length === 1 && (
            <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={showRange} title="Cria uma emanação com esse alcance em volta do token selecionado">
              <Ruler /> Mostrar no token
            </Button>
          )}
          {e.kind === 'damage' && e.formula && (
            <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => useRolls.getState().roll({ notation: e.formula!, label: `Dano ${e.name}` })}>
              <Dices /> Rolar {e.formula}
            </Button>
          )}
          <span className="ml-auto" />
          <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={onEdit}>
            <Pencil /> Editar
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-xs text-destructive"
            aria-label={`Excluir ${e.name}`}
            onClick={() =>
              askConfirm({
                title: `Excluir "${e.name}"?`,
                description: e.kind === 'condition' ? 'Sai da lista do perfil. Tokens que já têm essa condição continuam com ela até você desmarcar.' : 'Sai da referência deste perfil.',
                confirmLabel: 'Excluir',
                destructive: true,
                onConfirm: () => useTable.getState().updateProfile((p) => ({ ...p, entries: p.entries.filter((x) => x.id !== e.id) }))
              })
            }
          >
            <Trash2 />
          </Button>
        </div>
      )}
    </div>
  )
}

function EntryEditor({ entry, profile, onDone }: { entry: TableEntry; profile: TableProfile; onDone: (saved: TableEntry | null) => void }): JSX.Element {
  const [e, setE] = useState<TableEntry>(entry)
  const [error, setError] = useState('')
  const isNew = !profile.entries.some((x) => x.id === entry.id)
  const save = (): void => {
    const name = e.name.trim().slice(0, e.kind === 'condition' ? CONDITION_NAME_MAX : 80)
    if (!name) {
      setError('Dê um nome.')
      return
    }
    if (e.kind === 'condition' && profile.entries.some((x) => x.id !== e.id && x.kind === 'condition' && x.name.toLocaleLowerCase('pt-BR') === name.toLocaleLowerCase('pt-BR'))) {
      setError('Já existe uma condição com esse nome.')
      return
    }
    if (e.kind === 'damage' && !(e.formula ?? '').trim()) {
      setError('Informe a fórmula (ex.: 2d6+3).')
      return
    }
    const clean: TableEntry = {
      id: e.id,
      kind: e.kind,
      name,
      icon: cleanIcon(e.icon),
      description: e.description.slice(0, 4000),
      ...(e.kind === 'range' ? { cells: e.cells ?? 1 } : {}),
      ...(e.kind === 'damage' ? { formula: (e.formula ?? '').trim().slice(0, 80) } : {})
    }
    const old = profile.entries.find((x) => x.id === e.id)
    useTable.getState().updateProfile((p) => ({ ...p, entries: isNew ? [clean, ...p.entries] : p.entries.map((x) => (x.id === clean.id ? clean : x)) }))
    if (old && old.kind === 'condition' && clean.kind === 'condition' && old.name !== clean.name) renameCondition(old.name, clean.name)
    onDone(clean)
  }
  return (
    <form
      aria-label={isNew ? 'Novo item da referência' : `Editar ${entry.name}`}
      className="grid gap-2 border-b bg-accent/30 p-3"
      onSubmit={(ev) => {
        ev.preventDefault()
        save()
      }}
      onKeyDown={(ev) => {
        if (ev.key === 'Escape') {
          ev.stopPropagation()
          onDone(null)
        }
      }}
    >
      <div className="grid grid-cols-[1fr_64px] gap-2">
        <select aria-label="Tipo" className={inputCls} value={e.kind} onChange={(ev) => setE({ ...e, kind: ev.target.value as TableEntryKind, ...(ev.target.value === 'range' && e.cells === undefined ? { cells: 6 } : {}), ...(ev.target.value === 'damage' && !e.formula ? { formula: '1d6' } : {}) })}>
          {ENTRY_KINDS.map((k) => (
            <option key={k} value={k}>
              {ENTRY_KIND_LABEL[k]}
            </option>
          ))}
        </select>
        <input aria-label="Ícone" title="Um emoji ou símbolo (Win + . abre os emojis)" placeholder="🔥" value={e.icon} onChange={(ev) => setE({ ...e, icon: cleanIcon(ev.target.value) })} className={cn(inputCls, 'text-center')} />
      </div>
      <input aria-label="Nome" autoFocus placeholder={e.kind === 'condition' ? 'Ex.: Caído' : e.kind === 'range' ? 'Ex.: Curto' : e.kind === 'damage' ? 'Ex.: Moderado' : 'Ex.: Cobertura'} maxLength={e.kind === 'condition' ? CONDITION_NAME_MAX : 80} value={e.name} onChange={(ev) => setE({ ...e, name: ev.target.value })} className={inputCls} />
      {e.kind === 'range' && (
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          Alcance em células
          <NumField aria-label="Alcance em células" value={e.cells ?? 1} min={0} max={1000} step={1} onChange={(n) => setE({ ...e, cells: n })} className={cn(inputCls, 'w-24')} />
        </label>
      )}
      {e.kind === 'damage' && <input aria-label="Fórmula de dano" placeholder="2d6+3" maxLength={80} value={e.formula ?? ''} onChange={(ev) => setE({ ...e, formula: ev.target.value })} className={cn(inputCls, 'font-mono')} />}
      <textarea aria-label="Descrição" placeholder="O que faz, quanto dura, como sair…" rows={3} maxLength={4000} value={e.description} onChange={(ev) => setE({ ...e, description: ev.target.value })} className="min-h-16 w-full rounded-md border border-input bg-background px-2 py-1.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" />
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-1.5">
        <Button type="button" variant="ghost" size="sm" onClick={() => onDone(null)}>
          Cancelar
        </Button>
        <Button type="submit" size="sm">
          Salvar
        </Button>
      </div>
    </form>
  )
}

/* ================================= trackers ================================= */

function TrackersTab({ profile }: { profile: TableProfile }): JSX.Element {
  const counters = profile.trackers.filter((t) => t.kind === 'counter')
  const countdowns = profile.trackers.filter((t) => t.kind === 'countdown')
  const set = (id: string, p: Partial<TableTracker>): void => useTable.getState().updateProfile((pr) => ({ ...pr, trackers: pr.trackers.map((t) => (t.id === id ? { ...t, ...p } : t)) }))
  const remove = (id: string): void => useTable.getState().updateProfile((pr) => ({ ...pr, trackers: pr.trackers.filter((t) => t.id !== id) }))
  const add = (t: Omit<TableTracker, 'id'>): void => {
    if (profile.trackers.length >= MAX_TRACKERS) {
      toast.error(`No máximo ${MAX_TRACKERS} contadores por perfil.`)
      return
    }
    useTable.getState().updateProfile((pr) => ({ ...pr, trackers: [...pr.trackers, { ...t, id: uid() }] }))
  }
  return (
    <div className="min-h-0 flex-auto overflow-y-auto">
      <section aria-label="Contadores" className="grid gap-2 border-b p-3">
        <h3 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Contadores</h3>
        {counters.length === 0 && <p className="text-xs text-muted-foreground">Números que sobem e descem: Medo, Ameaça, Esperança, munição do grupo…</p>}
        {counters.map((t, i) => (
          <TrackerCard key={t.id} t={t} className="grid gap-1 rounded-lg border bg-background/60 p-2">
            <TrackerHeader t={t} prev={counters[i - 1]?.id} next={counters[i + 1]?.id} onName={(name) => set(t.id, { name })} onShow={() => set(t.id, { showPlayers: !t.showPlayers })} onRemove={() => remove(t.id)} />
            <div className="flex items-center justify-center gap-3">
              <Button variant="secondary" size="icon" className="size-8" aria-label={`Diminuir ${t.name}`} onClick={() => set(t.id, { value: Math.max(-99999, t.value - 1) })}>
                <Minus />
              </Button>
              <NumField aria-label={`Valor de ${t.name}`} value={t.value} min={-99999} max={99999} step={1} onChange={(n) => set(t.id, { value: Math.round(n) })} className="h-10 w-20 rounded-md border-0 bg-transparent text-center font-display text-2xl font-bold tabular-nums text-amber-500 outline-none focus-visible:ring-2 focus-visible:ring-ring" />
              <Button variant="secondary" size="icon" className="size-8" aria-label={`Aumentar ${t.name}`} onClick={() => set(t.id, { value: Math.min(99999, t.value + 1) })}>
                <Plus />
              </Button>
            </div>
          </TrackerCard>
        ))}
        <AddTracker placeholder="Nome (ex.: Medo)" initial={0} label="Adicionar contador" onAdd={(name, n) => add({ kind: 'counter', name, value: n, max: 0, showPlayers: false })} />
      </section>
      <section aria-label="Contagens regressivas" className="grid gap-2 p-3">
        <h3 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Contagens regressivas</h3>
        {countdowns.length === 0 && <p className="text-xs text-muted-foreground">Começam num número e descem até zero: um ritual, um pavio, reforços chegando.</p>}
        {countdowns.map((t, i) => (
          <TrackerCard key={t.id} t={t} className={cn('grid gap-1.5 rounded-lg border bg-background/60 p-2', t.value === 0 && 'border-destructive/60')}>
            <TrackerHeader t={t} prev={countdowns[i - 1]?.id} next={countdowns[i + 1]?.id} onName={(name) => set(t.id, { name })} onShow={() => set(t.id, { showPlayers: !t.showPlayers })} onRemove={() => remove(t.id)} />
            <div className="flex items-center gap-2">
              <div className="flex flex-1 gap-0.5" aria-hidden="true">
                {t.max <= 24 && Array.from({ length: t.max }, (_, i) => <span key={i} className={cn('h-2 flex-1 rounded-full', i < t.value ? 'bg-amber-500' : 'bg-muted')} />)}
              </div>
              <span className={cn('w-12 text-right font-display text-lg font-bold tabular-nums', t.value === 0 ? 'text-destructive' : 'text-amber-500')} aria-label={`${t.name}: ${t.value} de ${t.max}`}>
                {t.value}/{t.max}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <Button variant="secondary" size="sm" className="h-7 flex-1 text-xs" disabled={t.value === 0} onClick={() => set(t.id, { value: Math.max(0, t.value - 1) })}>
                <Minus /> Avançar (−1)
              </Button>
              <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" aria-label={`Voltar um em ${t.name}`} disabled={t.value >= t.max} onClick={() => set(t.id, { value: Math.min(t.max, t.value + 1) })}>
                <Plus />
              </Button>
              <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" aria-label={`Reiniciar ${t.name}`} title="Reiniciar" onClick={() => set(t.id, { value: t.max })}>
                <RotateCcw />
              </Button>
              {t.value === 0 && <span className="text-xs font-semibold text-destructive">Chegou a zero!</span>}
            </div>
          </TrackerCard>
        ))}
        <AddTracker placeholder="Nome (ex.: Ritual)" initial={6} label="Adicionar contagem regressiva" min={1} max={99} onAdd={(name, n) => add({ kind: 'countdown', name, value: n, max: n, showPlayers: false })} />
      </section>
    </div>
  )
}

function TrackerCard({ t, className, children }: { t: TableTracker; className: string; children: React.ReactNode }): JSX.Element {
  const drop = useDropTarget(TRACKER_DRAG, t.id, (dragged, after) => moveTracker(dragged, t.id, after))
  return (
    <div data-tracker={t.name} className={cn('relative', className)} {...drop.props}>
      {drop.mark && <span aria-hidden="true" className={cn('pointer-events-none absolute inset-x-1 h-0.5 rounded bg-primary', drop.mark === 'before' ? '-top-1.5' : '-bottom-1.5')} />}
      {children}
    </div>
  )
}

function TrackerHeader({ t, prev, next, onName, onShow, onRemove }: { t: TableTracker; prev?: string; next?: string; onName: (n: string) => void; onShow: () => void; onRemove: () => void }): JSX.Element {
  const [name, setName] = useState(t.name)
  return (
    <div className="flex items-center gap-1">
      <Grip label={t.name} type={TRACKER_DRAG} id={t.id} prev={prev} next={next} onMove={(target, after) => moveTracker(t.id, target, after)} />
      <input
        aria-label="Nome do contador"
        value={name}
        maxLength={60}
        onChange={(e) => setName(e.target.value)}
        onBlur={() => (name.trim() ? onName(name.trim()) : setName(t.name))}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        className="min-w-0 flex-1 rounded bg-transparent px-1 text-xs font-semibold uppercase tracking-wide outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
      <Button variant="ghost" size="icon" className={cn('size-7', t.showPlayers && 'text-primary')} aria-pressed={t.showPlayers} aria-label={`Mostrar ${t.name} aos jogadores`} title={t.showPlayers ? 'Os jogadores veem' : 'Só você vê'} onClick={onShow}>
        {t.showPlayers ? <Eye /> : <EyeOff />}
      </Button>
      <Button variant="ghost" size="icon" className="size-7 text-muted-foreground" aria-label={`Excluir ${t.name}`} onClick={onRemove}>
        <Trash2 />
      </Button>
    </div>
  )
}

function AddTracker({ placeholder, initial, label, min = -99999, max = 99999, onAdd }: { placeholder: string; initial: number; label: string; min?: number; max?: number; onAdd: (name: string, n: number) => void }): JSX.Element {
  const [name, setName] = useState('')
  const [n, setN] = useState(initial)
  const submit = (): void => {
    if (!name.trim()) return
    onAdd(name.trim().slice(0, 60), n)
    setName('')
    setN(initial)
  }
  return (
    <form
      className="flex gap-1.5"
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
    >
      <input aria-label={`${label}: nome`} placeholder={placeholder} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} className={inputCls} />
      <NumField aria-label={`${label}: valor`} value={n} min={min} max={max} step={1} onChange={(v) => setN(Math.round(v))} className={cn(inputCls, 'w-16 text-center')} />
      <Button type="submit" variant="outline" size="icon" className="size-8 shrink-0" aria-label={label} disabled={!name.trim()}>
        <Plus />
      </Button>
    </form>
  )
}
