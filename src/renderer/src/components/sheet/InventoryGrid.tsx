import { useEffect, useRef, useState } from 'react'
import { PackageOpen, Plus, RotateCw, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import type { InventoryGridItem } from '@shared/types'
import { GRID_MAX, RESOURCE_COLORS } from '@shared/sheet-model'
import { Button } from '@renderer/components/ui/button'
import { cn } from '@renderer/lib/utils'
import { useSheetCtx, type BlockOf } from './context'
import { NumField, TextField } from './fields'

const CELL = 36

type Rect = { x: number; y: number; w: number; h: number }

export function fitsAt(items: InventoryGridItem[], cols: number, rows: number, r: Rect, ignoreId?: string): boolean {
  if (r.x < 0 || r.y < 0 || r.x + r.w > cols || r.y + r.h > rows) return false
  return !items.some((it) => it.placed && it.id !== ignoreId && r.x < it.x + it.w && it.x < r.x + r.w && r.y < it.y + it.h && it.y < r.y + r.h)
}

/** First free spot, scanning rows top to bottom (also tries the item rotated). */
export function findSpot(items: InventoryGridItem[], cols: number, rows: number, w: number, h: number, ignoreId?: string): Rect | null {
  for (const [ww, hh] of w === h ? [[w, h]] : [[w, h], [h, w]])
    for (let y = 0; y + hh <= rows; y++) for (let x = 0; x + ww <= cols; x++) if (fitsAt(items, cols, rows, { x, y, w: ww, h: hh }, ignoreId)) return { x, y, w: ww, h: hh }
  return null
}

interface Drag {
  id: string
  w: number
  h: number
  /** Grab offset inside the item, in cells. */
  ox: number
  oy: number
  px: number
  py: number
  moved: boolean
  target: Rect | null
}

/** Tetris-style 2D inventory: items occupy w×h cells, drag to move, R rotates while dragging. */
export function InventoryGridBlockView({ block }: { block: BlockOf<'inventoryGrid'> }): JSX.Element {
  const { mode, patch } = useSheetCtx()
  const boardRef = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState<Drag | null>(null)
  const dragRef = useRef<Drag | null>(null)
  dragRef.current = drag
  const [selected, setSelected] = useState<string | null>(null)
  const [newItem, setNewItem] = useState({ name: '', w: 1, h: 1 })
  const set = (fn: (b: BlockOf<'inventoryGrid'>) => BlockOf<'inventoryGrid'>): void => patch<BlockOf<'inventoryGrid'>>(block.id, fn)
  const editItem = (id: string, p: Partial<InventoryGridItem>): void => set((b) => ({ ...b, items: b.items.map((it) => (it.id === id ? { ...it, ...p } : it)) }))

  const cellAt = (clientX: number, clientY: number, d: Drag): Rect => {
    const rect = boardRef.current!.getBoundingClientRect()
    return { x: Math.floor((clientX - rect.left) / CELL) - d.ox, y: Math.floor((clientY - rect.top) / CELL) - d.oy, w: d.w, h: d.h }
  }

  // global listeners while dragging (the pointer may leave the item)
  useEffect(() => {
    if (!drag) return
    const onMove = (e: PointerEvent): void => {
      const d = dragRef.current
      if (!d) return
      const moved = d.moved || Math.hypot(e.clientX - d.px, e.clientY - d.py) > 4
      const rect = boardRef.current?.getBoundingClientRect()
      const inside = rect && e.clientX >= rect.left - CELL && e.clientX <= rect.right + CELL && e.clientY >= rect.top - CELL && e.clientY <= rect.bottom + CELL
      setDrag({ ...d, moved, target: moved && inside ? cellAt(e.clientX, e.clientY, d) : null })
    }
    const onUp = (): void => {
      const d = dragRef.current
      setDrag(null)
      if (!d) return
      if (!d.moved) {
        setSelected((s) => (s === d.id ? null : d.id))
        return
      }
      if (!d.target) return
      const t = d.target
      if (fitsAt(block.items, block.cols, block.rows, t, d.id)) editItem(d.id, { x: t.x, y: t.y, w: t.w, h: t.h, placed: true })
      else toast.error('Não cabe aí: o espaço está ocupado ou sai da grade.')
    }
    const onKey = (e: KeyboardEvent): void => {
      if (e.key.toLowerCase() !== 'r') return
      e.preventDefault()
      const d = dragRef.current
      if (d) setDrag({ ...d, w: d.h, h: d.w, ox: Math.min(d.oy, d.h - 1), oy: Math.min(d.ox, d.w - 1), target: d.target ? { ...d.target, w: d.h, h: d.w } : null })
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('keydown', onKey)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drag !== null, block.items, block.cols, block.rows])

  const startDrag = (e: React.PointerEvent, it: InventoryGridItem, fromGrid: boolean): void => {
    if (e.button !== 0) return
    e.preventDefault()
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const ox = fromGrid ? Math.min(it.w - 1, Math.floor((e.clientX - r.left) / CELL)) : 0
    const oy = fromGrid ? Math.min(it.h - 1, Math.floor((e.clientY - r.top) / CELL)) : 0
    setDrag({ id: it.id, w: it.w, h: it.h, ox, oy, px: e.clientX, py: e.clientY, moved: false, target: null })
  }

  const add = (): void => {
    const name = newItem.name.trim()
    if (!name) return
    const w = Math.min(block.cols, newItem.w)
    const h = Math.min(block.rows, newItem.h)
    const spot = findSpot(block.items, block.cols, block.rows, w, h)
    const item: InventoryGridItem = { id: globalThis.crypto.randomUUID(), name, w: spot?.w ?? w, h: spot?.h ?? h, x: spot?.x ?? 0, y: spot?.y ?? 0, color: RESOURCE_COLORS[block.items.length % RESOURCE_COLORS.length], notes: '', placed: !!spot }
    set((b) => ({ ...b, items: [...b.items, item] }))
    if (!spot) toast.warning(`Sem espaço para "${name}". Ele ficou fora da grade.`)
    setNewItem({ name: '', w: 1, h: 1 })
  }

  const resize = (cols: number, rows: number): void =>
    set((b) => {
      const kept: InventoryGridItem[] = []
      for (const it of b.items) {
        const ok = it.placed && it.x + it.w <= cols && it.y + it.h <= rows
        kept.push(ok || !it.placed ? it : { ...it, placed: false })
      }
      return { ...b, cols, rows, items: kept }
    })

  const sel = block.items.find((i) => i.id === selected) ?? null
  const outside = block.items.filter((i) => !i.placed)
  const used = block.items.filter((i) => i.placed).reduce((s, i) => s + i.w * i.h, 0)
  const targetOk = drag?.target ? fitsAt(block.items, block.cols, block.rows, drag.target, drag.id) : false

  return (
    <div className="grid gap-2">
      {mode === 'edit' && (
        <div className="flex items-center gap-2 text-xs">
          <span className="text-muted-foreground">Tamanho da grade</span>
          <NumField aria-label="Colunas da grade" className="w-14" value={block.cols} min={1} max={GRID_MAX} onChange={(v) => resize(Math.round(v), block.rows)} />
          ×
          <NumField aria-label="Linhas da grade" className="w-14" value={block.rows} min={1} max={GRID_MAX} onChange={(v) => resize(block.cols, Math.round(v))} />
        </div>
      )}
      <div className="overflow-x-auto pb-1">
        <div
          ref={boardRef}
          role="grid"
          aria-label={`Inventário em grade ${block.cols} por ${block.rows}`}
          className="relative select-none rounded-md border bg-muted/40"
          style={{
            width: block.cols * CELL + 1,
            height: block.rows * CELL + 1,
            backgroundImage: 'linear-gradient(to right, hsl(var(--border)) 1px, transparent 1px), linear-gradient(to bottom, hsl(var(--border)) 1px, transparent 1px)',
            backgroundSize: `${CELL}px ${CELL}px`
          }}
        >
          {block.items
            .filter((it) => it.placed)
            .map((it) => (
              <div
                key={it.id}
                role="gridcell"
                aria-label={`${it.name} (${it.w}×${it.h}) na coluna ${it.x + 1}, linha ${it.y + 1}`}
                title={it.notes || it.name}
                onPointerDown={(e) => startDrag(e, it, true)}
                className={cn(
                  'absolute flex cursor-grab items-center justify-center overflow-hidden rounded border-2 p-0.5 text-center text-[10px] font-semibold leading-tight text-white shadow-sm active:cursor-grabbing',
                  selected === it.id ? 'border-foreground' : 'border-black/30',
                  drag?.id === it.id && drag.moved && 'opacity-30'
                )}
                style={{ left: it.x * CELL + 1, top: it.y * CELL + 1, width: it.w * CELL - 1, height: it.h * CELL - 1, background: it.color, textShadow: '0 1px 2px rgb(0 0 0 / 0.6)' }}
              >
                <span className="line-clamp-3 break-words">{it.name}</span>
              </div>
            ))}
          {drag?.target && (
            <div
              aria-hidden="true"
              className={cn('pointer-events-none absolute rounded border-2 border-dashed', targetOk ? 'border-emerald-500 bg-emerald-500/20' : 'border-red-500 bg-red-500/20')}
              style={{ left: drag.target.x * CELL + 1, top: drag.target.y * CELL + 1, width: drag.target.w * CELL - 1, height: drag.target.h * CELL - 1 }}
            />
          )}
        </div>
      </div>
      <p className="text-[11px] text-muted-foreground">
        {used}/{block.cols * block.rows} espaços usados · arraste para mover · <kbd className="rounded border px-1">R</kbd> gira enquanto arrasta · clique para editar
      </p>
      {outside.length > 0 && (
        <div className="grid gap-1">
          <span className="flex items-center gap-1 text-xs font-medium text-amber-500">
            <PackageOpen className="size-3.5" /> Fora da grade (arraste para dentro)
          </span>
          <div className="flex flex-wrap gap-1.5">
            {outside.map((it) => (
              <button
                key={it.id}
                type="button"
                onPointerDown={(e) => startDrag(e, it, false)}
                className={cn('cursor-grab rounded border-2 px-2 py-0.5 text-xs font-semibold text-white', selected === it.id ? 'border-foreground' : 'border-black/30')}
                style={{ background: it.color }}
              >
                {it.name} ({it.w}×{it.h})
              </button>
            ))}
          </div>
        </div>
      )}
      {sel && (
        <div className="grid gap-1.5 rounded-md border p-2" aria-label={`Editar ${sel.name}`}>
          <div className="flex items-center gap-1.5">
            <TextField aria-label="Nome do item da grade" className="flex-1" value={sel.name} onChange={(v) => editItem(sel.id, { name: v })} />
            <button type="button" aria-label="Fechar edição do item" className="rounded p-1 text-muted-foreground hover:bg-accent" onClick={() => setSelected(null)}>
              <X className="size-4" />
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-muted-foreground">Tamanho</span>
            <NumField
              aria-label="Largura do item"
              className="w-12"
              value={sel.w}
              min={1}
              max={block.cols}
              onChange={(v) => {
                const w = Math.round(v)
                const ok = !sel.placed || fitsAt(block.items, block.cols, block.rows, { x: sel.x, y: sel.y, w, h: sel.h }, sel.id)
                editItem(sel.id, { w, placed: sel.placed && ok })
              }}
            />
            ×
            <NumField
              aria-label="Altura do item"
              className="w-12"
              value={sel.h}
              min={1}
              max={block.rows}
              onChange={(v) => {
                const h = Math.round(v)
                const ok = !sel.placed || fitsAt(block.items, block.cols, block.rows, { x: sel.x, y: sel.y, w: sel.w, h }, sel.id)
                editItem(sel.id, { h, placed: sel.placed && ok })
              }}
            />
            <Button
              size="sm"
              variant="outline"
              className="h-7"
              onClick={() => {
                const r = { x: sel.x, y: sel.y, w: sel.h, h: sel.w }
                if (!sel.placed || fitsAt(block.items, block.cols, block.rows, r, sel.id)) editItem(sel.id, { w: r.w, h: r.h })
                else toast.error('Girado, o item não cabe onde está.')
              }}
            >
              <RotateCw /> Girar
            </Button>
            <span className="ml-auto flex gap-1">
              {RESOURCE_COLORS.map((c) => (
                <button key={c} type="button" aria-label={`Cor ${c}`} onClick={() => editItem(sel.id, { color: c })} className={cn('size-4 rounded-full border-2', sel.color === c ? 'border-foreground' : 'border-transparent')} style={{ background: c }} />
              ))}
            </span>
          </div>
          <TextField aria-label="Notas do item da grade" placeholder="Notas" value={sel.notes} onChange={(v) => editItem(sel.id, { notes: v })} />
          <div className="flex gap-1.5">
            {sel.placed && (
              <Button size="sm" variant="ghost" className="h-7" onClick={() => editItem(sel.id, { placed: false })}>
                <PackageOpen /> Tirar da grade
              </Button>
            )}
            <Button
              size="sm"
              variant="ghost"
              className="ml-auto h-7 text-destructive"
              onClick={() => {
                set((b) => ({ ...b, items: b.items.filter((i) => i.id !== sel.id) }))
                setSelected(null)
              }}
            >
              <Trash2 /> Remover
            </Button>
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-1.5">
        <TextField aria-label="Novo item da grade" className="min-w-[8rem] flex-1" placeholder="Novo item…" value={newItem.name} onChange={(v) => setNewItem((n) => ({ ...n, name: v }))} onKeyDown={(e) => e.key === 'Enter' && add()} />
        <NumField aria-label="Largura do novo item" className="w-12" value={newItem.w} min={1} max={block.cols} onChange={(v) => setNewItem((n) => ({ ...n, w: Math.round(v) }))} />
        ×
        <NumField aria-label="Altura do novo item" className="w-12" value={newItem.h} min={1} max={block.rows} onChange={(v) => setNewItem((n) => ({ ...n, h: Math.round(v) }))} />
        <Button size="sm" variant="outline" className="h-8" disabled={!newItem.name.trim()} onClick={add}>
          <Plus /> Adicionar
        </Button>
      </div>
    </div>
  )
}
