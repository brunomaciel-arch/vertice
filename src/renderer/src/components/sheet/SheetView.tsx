import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  Backpack,
  BookText,
  Copy,
  Gauge,
  GripVertical,
  Grid3x3,
  Image as ImageIcon,
  LayoutGrid,
  ListChecks,
  MoreHorizontal,
  Sigma,
  Sparkles,
  Swords,
  Tags,
  Timer,
  Trash2,
  Trophy,
  ArrowDown,
  ArrowUp,
  Plus,
  type LucideIcon
} from 'lucide-react'
import type { SheetBlock, SheetBlockType, SheetDoc } from '@shared/types'
import { cloneBlocks, newBlock } from '@shared/sheet-model'
import { Button } from '@renderer/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@renderer/components/ui/dropdown-menu'
import { evaluateSheet } from '@renderer/lib/sheet-eval'
import { cn } from '@renderer/lib/utils'
import { useApp } from '@renderer/store/app-store'
import { useRolls } from '@renderer/store/roll-store'
import { useLinkedEntity, useSheets } from '@renderer/store/sheets-store'
import { BlockBody } from './blocks'
import { SheetCtx, type SheetCtxValue } from './context'
import { move } from './fields'

export const BLOCK_INFO: Record<SheetBlockType, { label: string; icon: LucideIcon; hint: string }> = {
  attributes: { label: 'Atributos', icon: Trophy, hint: 'Valores base com modificador opcional (@{Nome}, @{Nome.mod})' },
  skills: { label: 'Perícias', icon: ListChecks, hint: 'Soma, parada de dados ou role abaixo' },
  resources: { label: 'Barras de recurso', icon: Gauge, hint: 'PV, mana, estresse (pode ser invertida)' },
  values: { label: 'Valores e fórmulas', icon: Sigma, hint: 'Defesa, iniciativa, qualquer número calculado' },
  actions: { label: 'Ações e ataques', icon: Swords, hint: 'Tabela com rolagens de acerto e dano' },
  conditions: { label: 'Condições (antigo)', icon: AlertTriangle, hint: 'Agora ficam na Mesa virtual' },
  counters: { label: 'Contadores e relógios', icon: Timer, hint: 'Contadores numéricos e relógios em segmentos' },
  inventoryList: { label: 'Inventário em lista', icon: Backpack, hint: 'Itens com quantidade, peso e carga' },
  inventoryGrid: { label: 'Inventário em grade', icon: Grid3x3, hint: 'Grade 2D: itens ocupam espaço' },
  cards: { label: 'Cartas de habilidade', icon: Sparkles, hint: 'Poderes com custo, tags, usos e rolagem' },
  tags: { label: 'Tags com grau', icon: Tags, hint: 'Traços com número, usáveis em fórmulas' },
  text: { label: 'Texto livre', icon: BookText, hint: 'Anotações com @menções' },
  portrait: { label: 'Retrato', icon: ImageIcon, hint: 'Imagem do personagem ou criatura' }
}

/** Blocks offered in "Adicionar bloco" (conditions now belong to the VTT table settings). */
export const BLOCK_ORDER: SheetBlockType[] = ['attributes', 'skills', 'resources', 'values', 'actions', 'counters', 'inventoryList', 'inventoryGrid', 'cards', 'tags', 'text', 'portrait']

/** "Adicionar bloco" menu (edit mode). */
export function AddBlockMenu({ sheetId, children }: { sheetId: string; children: React.ReactNode }): JSX.Element {
  const update = useSheets((s) => s.update)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        {BLOCK_ORDER.map((t) => {
          const info = BLOCK_INFO[t]
          const Icon = info.icon
          return (
            <DropdownMenuItem key={t} onSelect={() => update(sheetId, (d) => ({ ...d, blocks: [...d.blocks, newBlock(t, info.label)] }))}>
              <Icon />
              <span className="grid">
                <span>{info.label}</span>
                <span className="text-[11px] text-muted-foreground">{info.hint}</span>
              </span>
            </DropdownMenuItem>
          )
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

interface Props {
  doc: SheetDoc
  mode: 'edit' | 'play'
  /** Drawer / narrow use: one column, no block chrome. */
  compact?: boolean
  onOpenEntity: (entityId: string) => void
}

/** Renders a sheet: blocks in a 1–3 column grid, reorderable by drag in edit mode. */
export function SheetView({ doc, mode, compact = false, onOpenEntity }: Props): JSX.Element {
  const update = useSheets((s) => s.update)
  const entity = useLinkedEntity(doc.id)
  const askConfirm = useApp((s) => s.askConfirm)
  const ev = useMemo(() => evaluateSheet(doc), [doc])
  const [dragId, setDragId] = useState<string | null>(null)
  const [dropAt, setDropAt] = useState<{ id: string; after: boolean } | null>(null)
  const displayName = entity?.name ?? doc.name

  const patch = useCallback(
    <T extends SheetBlock>(blockId: string, fn: (b: T) => T) => update(doc.id, (d) => ({ ...d, blocks: d.blocks.map((b) => (b.id === blockId ? fn(b as T) : b)) })),
    [update, doc.id]
  )
  const roll = useCallback(
    (notation: string, label: string, extra?: { locals?: Record<string, number>; under?: number }) => {
      useRolls.getState().roll({ notation, label, sheet: ev, sheetId: doc.id, sheetName: displayName, locals: extra?.locals, under: extra?.under })
    },
    [ev, doc.id, displayName]
  )
  const ctx: SheetCtxValue = useMemo(
    () => ({
      sheetId: doc.id,
      worldId: entity?.worldId ?? useSheets.getState().worldId ?? '',
      displayName,
      mode,
      compact,
      ev,
      patch,
      roll,
      onOpenEntity,
      ...(entity?.avatarAssetPath ? { entityAvatar: { worldId: entity.worldId, path: entity.avatarAssetPath } } : {})
    }),
    [doc.id, entity, displayName, mode, compact, ev, patch, roll, onOpenEntity]
  )

  // never squeeze blocks below ~250px: a 3-column sheet shows 2 or 1 columns in a narrow window
  const gridRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const el = gridRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setWidth(el.clientWidth))
    ro.observe(el)
    setWidth(el.clientWidth)
    return () => ro.disconnect()
  }, [])
  const fit = width > 0 ? Math.max(1, Math.floor((width + 12) / (mode === 'edit' ? 290 : 230))) : doc.columns
  const cols = compact ? 1 : Math.min(doc.columns, fit)
  const setBlocks = (fn: (b: SheetBlock[]) => SheetBlock[]): void => update(doc.id, (d) => ({ ...d, blocks: fn(d.blocks) }))

  const drop = (targetId: string, after: boolean): void => {
    if (!dragId || dragId === targetId) return
    setBlocks((blocks) => {
      const from = blocks.findIndex((b) => b.id === dragId)
      const rest = blocks.filter((b) => b.id !== dragId)
      let to = rest.findIndex((b) => b.id === targetId)
      if (from < 0 || to < 0) return blocks
      if (after) to += 1
      rest.splice(to, 0, blocks[from])
      return rest
    })
  }

  return (
    <SheetCtx.Provider value={ctx}>
      <div ref={gridRef} className="w-full">
      {mode === 'edit' && cols < doc.columns && (
        <p className="mb-3 text-xs text-muted-foreground">
          A janela está estreita: mostrando {cols} de {doc.columns} colunas. Amplie a janela ou oculte painéis para ver o layout completo.
        </p>
      )}
      {mode === 'edit' && ev.duplicates.length > 0 && (
        <p className="mb-3 flex items-center gap-2 rounded-md border border-amber-500/50 bg-amber-500/10 px-3 py-2 text-sm text-amber-500">
          <AlertTriangle className="size-4 shrink-0" /> Nomes repetidos (as fórmulas usam só o primeiro): {ev.duplicates.join(', ')}
        </p>
      )}
      {doc.blocks.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed p-10 text-center text-muted-foreground">
          <LayoutGrid className="size-8" />
          <p>Ficha vazia. Adicione blocos: atributos, perícias, barras, inventário…</p>
          {mode === 'edit' && (
            <AddBlockMenu sheetId={doc.id}>
              <Button>
                <Plus /> Adicionar bloco
              </Button>
            </AddBlockMenu>
          )}
        </div>
      ) : (
        <div className="grid items-start gap-3" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
          {doc.blocks.map((block, i) => {
            const span = Math.min(block.span, cols)
            const info = BLOCK_INFO[block.type]
            const Icon = info.icon
            const isTarget = dropAt?.id === block.id && dragId && dragId !== block.id
            return (
              <section
                key={block.id}
                aria-label={block.title || info.label}
                data-block-type={block.type}
                style={{ gridColumn: `span ${span} / span ${span}` }}
                onDragOver={(e) => {
                  if (!dragId) return
                  e.preventDefault()
                  const r = e.currentTarget.getBoundingClientRect()
                  const after = cols > 1 && span < cols ? e.clientX > r.left + r.width / 2 : e.clientY > r.top + r.height / 2
                  setDropAt({ id: block.id, after })
                }}
                onDragLeave={() => setDropAt((d) => (d?.id === block.id ? null : d))}
                onDrop={(e) => {
                  e.preventDefault()
                  if (dropAt) drop(block.id, dropAt.after)
                  setDragId(null)
                  setDropAt(null)
                }}
                className={cn(
                  'sheet-block relative min-w-0 rounded-lg border bg-card/70',
                  compact ? 'p-2.5' : 'p-3',
                  dragId === block.id && 'opacity-40',
                  isTarget && (dropAt!.after ? (cols > 1 && span < cols ? 'shadow-[4px_0_0_0_hsl(var(--primary))]' : 'shadow-[0_4px_0_0_hsl(var(--primary))]') : cols > 1 && span < cols ? 'shadow-[-4px_0_0_0_hsl(var(--primary))]' : 'shadow-[0_-4px_0_0_hsl(var(--primary))]')
                )}
              >
                <header className="mb-2 flex items-center gap-1.5">
                  {mode === 'edit' ? (
                    <>
                      <span
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.effectAllowed = 'move'
                          e.dataTransfer.setData('text/plain', block.id)
                          setDragId(block.id)
                        }}
                        onDragEnd={() => {
                          setDragId(null)
                          setDropAt(null)
                        }}
                        title="Arraste para reordenar"
                        aria-label={`Arrastar ${block.title || info.label}`}
                        className="cursor-grab rounded p-0.5 text-muted-foreground hover:bg-accent active:cursor-grabbing"
                      >
                        <GripVertical className="size-4" />
                      </span>
                      <Icon className="size-4 shrink-0 text-primary" />
                      <input
                        aria-label="Título do bloco"
                        value={block.title}
                        placeholder={info.label}
                        maxLength={80}
                        onChange={(e) => patch(block.id, (b) => ({ ...b, title: e.target.value }))}
                        className="h-7 min-w-0 flex-1 rounded border border-transparent bg-transparent px-1 text-sm font-semibold outline-none hover:border-input focus:border-input"
                      />
                      {cols > 1 && (
                        <div role="radiogroup" aria-label="Largura do bloco" className="flex shrink-0 rounded border p-0.5">
                          {Array.from({ length: cols }, (_, n) => n + 1).map((n) => (
                            <button
                              key={n}
                              type="button"
                              role="radio"
                              aria-checked={span === n}
                              aria-label={`${n} coluna${n > 1 ? 's' : ''}`}
                              onClick={() => patch(block.id, (b) => ({ ...b, span: n as 1 | 2 | 3 }))}
                              className={cn('h-5 w-5 rounded text-[11px] tabular-nums', span === n ? 'bg-primary text-primary-foreground' : 'hover:bg-accent')}
                            >
                              {n}
                            </button>
                          ))}
                        </div>
                      )}
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <button type="button" aria-label={`Ações do bloco ${block.title || info.label}`} className="rounded p-1 text-muted-foreground hover:bg-accent">
                            <MoreHorizontal className="size-4" />
                          </button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem disabled={i === 0} onSelect={() => setBlocks((b) => move(b, i, i - 1))}>
                            <ArrowUp /> Mover para antes
                          </DropdownMenuItem>
                          <DropdownMenuItem disabled={i === doc.blocks.length - 1} onSelect={() => setBlocks((b) => move(b, i, i + 1))}>
                            <ArrowDown /> Mover para depois
                          </DropdownMenuItem>
                          <DropdownMenuItem onSelect={() => setBlocks((b) => [...b.slice(0, i + 1), ...cloneBlocks([block]), ...b.slice(i + 1)])}>
                            <Copy /> Duplicar bloco
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            destructive
                            onSelect={() =>
                              askConfirm({
                                title: `Remover o bloco "${block.title || info.label}"?`,
                                description: 'O conteúdo do bloco será apagado desta ficha. Fórmulas que usam os valores dele passam a mostrar erro.',
                                confirmLabel: 'Remover bloco',
                                destructive: true,
                                onConfirm: () => setBlocks((b) => b.filter((x) => x.id !== block.id))
                              })
                            }
                          >
                            <Trash2 /> Remover bloco
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </>
                  ) : (
                    <h3 className="flex min-w-0 items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      <Icon className="size-3.5 shrink-0 text-primary" />
                      <span className="truncate">{block.title || info.label}</span>
                    </h3>
                  )}
                </header>
                <BlockBody block={block} />
              </section>
            )
          })}
        </div>
      )}
      </div>
    </SheetCtx.Provider>
  )
}
