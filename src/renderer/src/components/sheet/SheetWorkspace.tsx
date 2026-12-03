import { useEffect, useState } from 'react'
import { Dices, Link2, Loader2, MoreHorizontal, Pencil, PanelRightClose, PanelRightOpen, Play, Plus, Trash2 } from 'lucide-react'
import type { SheetCategory } from '@shared/types'
import { Button } from '@renderer/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '@renderer/components/ui/dropdown-menu'
import { ActionsDropdownItems } from '@renderer/components/ItemMenu'
import { sheetActions } from '@renderer/lib/item-actions'
import { EntityAvatar } from '@renderer/components/EntityAvatar'
import { EntityPicker } from '@renderer/components/EntityPicker'
import { ReferenceDrawer } from '@renderer/components/ReferenceDrawer'
import { evaluateSheet } from '@renderer/lib/sheet-eval'
import { cn } from '@renderer/lib/utils'
import { useApp } from '@renderer/store/app-store'
import { useRolls } from '@renderer/store/roll-store'
import { useLinkedEntity, useSheets } from '@renderer/store/sheets-store'
import { RollResultView } from './RollResult'
import { AddBlockMenu, SheetView } from './SheetView'

/** Header + sheet + roll panel. Used by Fichas and Bestiário. */
export function SheetWorkspace({ sheetId, onNewFromTemplate, defaultMode = 'play' }: { sheetId: string; onNewFromTemplate: (templateId: string, category: SheetCategory) => void; defaultMode?: 'edit' | 'play' }): JSX.Element {
  const doc = useSheets((s) => s.docs[sheetId])
  const entity = useLinkedEntity(sheetId)
  const askConfirm = useApp((s) => s.askConfirm)
  const [mode, setMode] = useState<'edit' | 'play'>(defaultMode)
  const [drawerId, setDrawerId] = useState<string | null>(null)
  const [panelOpen, setPanelOpen] = useState(true)
  const [quick, setQuick] = useState('')
  const history = useRolls((s) => s.history)
  const st = useSheets.getState

  useEffect(() => {
    void st().ensure(sheetId)
    setDrawerId(null)
  }, [sheetId, st])
  useEffect(() => {
    if (doc?.kind === 'template') setMode('edit')
  }, [doc?.kind, sheetId])

  if (!doc) {
    return (
      <div className="flex flex-1 items-center justify-center text-muted-foreground">
        <Loader2 className="size-6 animate-spin" />
      </div>
    )
  }
  const isTemplate = doc.kind === 'template'
  const displayName = entity?.name ?? doc.name
  const meta = { id: doc.id, name: doc.name, kind: doc.kind, category: doc.category, blockCount: doc.blocks.length, updatedAt: doc.updatedAt }
  const recent = history.filter((r) => r.sheetId === doc.id).slice(0, 30)

  const quickRoll = (): void => {
    if (!quick.trim()) return
    const ev = evaluateSheet(doc)
    if (useRolls.getState().roll({ notation: quick.trim(), label: 'Rolagem livre', sheet: ev, sheetId: doc.id, sheetName: displayName })) setQuick('')
  }

  return (
    <div className="flex min-h-0 flex-1">
      <div className="flex min-w-0 flex-1 flex-col">
        <div role="toolbar" aria-label="Ações da ficha" className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
          {entity ? (
            <button type="button" onClick={() => setDrawerId(entity.id)} className="flex min-w-0 items-center gap-2 rounded-md px-1 py-0.5 hover:bg-accent" title="Ver a página da Wiki ao lado">
              <EntityAvatar entity={entity} className="size-7" />
              <span className="truncate font-display text-lg font-bold">{entity.name}</span>
            </button>
          ) : (
            <input
              aria-label="Nome da ficha"
              value={doc.name}
              maxLength={120}
              onChange={(e) => st().update(doc.id, (d) => ({ ...d, name: e.target.value }))}
              className="h-8 min-w-0 max-w-xs flex-1 rounded border border-transparent bg-transparent px-1 font-display text-lg font-bold outline-none hover:border-input focus:border-input"
            />
          )}
          {isTemplate && <span className="rounded-full border border-primary px-2 text-xs font-semibold text-primary">Template</span>}
          {!isTemplate && (
            <div role="radiogroup" aria-label="Modo" className="flex rounded-md border p-0.5">
              {(
                [
                  ['play', 'Jogar', <Play key="i" />],
                  ['edit', 'Editar', <Pencil key="i" />]
                ] as const
              ).map(([m, label, icon]) => (
                <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => setMode(m)} className={cn('flex items-center gap-1.5 rounded px-2.5 py-1 text-sm [&_svg]:size-3.5', mode === m ? 'bg-primary text-primary-foreground' : 'hover:bg-accent')}>
                  {icon}
                  {label}
                </button>
              ))}
            </div>
          )}
          {mode === 'edit' && (
            <>
              <div role="radiogroup" aria-label="Colunas da ficha" className="flex items-center gap-1 rounded-md border p-0.5 text-sm">
                <span className="px-1 text-xs text-muted-foreground">Colunas</span>
                {([1, 2, 3] as const).map((n) => (
                  <button key={n} type="button" role="radio" aria-checked={doc.columns === n} aria-label={`${n} coluna${n > 1 ? 's' : ''}`} onClick={() => st().update(doc.id, (d) => ({ ...d, columns: n }))} className={cn('h-6 w-6 rounded tabular-nums', doc.columns === n ? 'bg-primary text-primary-foreground' : 'hover:bg-accent')}>
                    {n}
                  </button>
                ))}
              </div>
              <AddBlockMenu sheetId={doc.id}>
                <Button size="sm">
                  <Plus /> Adicionar bloco
                </Button>
              </AddBlockMenu>
            </>
          )}
          {isTemplate && (
            <Button size="sm" variant="outline" onClick={() => onNewFromTemplate(doc.id, doc.category)}>
              <Plus /> Nova ficha com este template
            </Button>
          )}
          <span className="ml-auto" />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" aria-label="Mais ações da ficha">
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <ActionsDropdownItems actions={sheetActions(meta, entity, { onNewFromTemplate: () => onNewFromTemplate(doc.id, doc.category) }).filter((x) => x.label !== 'Abrir')} />
            </DropdownMenuContent>
          </DropdownMenu>
          {!entity && !isTemplate && (
            <EntityPicker types={['character', 'creature']} placeholder="Vincular a qual página?" onPick={(id) => st().link(doc.id, id)}>
              <Button size="sm" variant="outline">
                <Link2 /> Vincular à Wiki
              </Button>
            </EntityPicker>
          )}
          {mode === 'play' && !isTemplate && (
            <Button variant="ghost" size="icon" aria-label={panelOpen ? 'Ocultar rolagens' : 'Mostrar rolagens'} onClick={() => setPanelOpen((v) => !v)}>
              {panelOpen ? <PanelRightClose /> : <PanelRightOpen />}
            </Button>
          )}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {isTemplate && <p className="mb-3 text-sm text-muted-foreground">Templates são modelos: o que você monta aqui vira o ponto de partida de novas fichas. Fichas já criadas não mudam.</p>}
          <SheetView doc={doc} mode={isTemplate ? 'edit' : mode} onOpenEntity={setDrawerId} />
        </div>
      </div>
      {drawerId ? (
        <ReferenceDrawer entityId={drawerId} onNavigate={setDrawerId} onClose={() => setDrawerId(null)} className="w-80 shrink-0 border-l" />
      ) : (
        panelOpen &&
        mode === 'play' &&
        !isTemplate && (
          <aside aria-label="Rolagens da ficha" className="flex w-72 shrink-0 flex-col border-l">
            <div className="grid gap-2 border-b p-3">
              <div className="flex items-center gap-2">
                <h2 className="flex items-center gap-2 text-sm font-semibold">
                  <Dices className="size-4 text-primary" /> Rolagens
                </h2>
                <Button
                  variant="ghost"
                  size="sm"
                  className="ml-auto h-7 px-2 text-xs text-muted-foreground"
                  disabled={recent.length === 0}
                  title="Apaga do histórico as rolagens desta ficha"
                  onClick={() =>
                    askConfirm({
                      title: `Limpar as rolagens de ${displayName}?`,
                      description: 'As rolagens desta ficha saem do histórico do mundo (rolls.json). As de outras fichas e do Rolador continuam.',
                      confirmLabel: 'Limpar rolagens',
                      destructive: true,
                      onConfirm: () => useRolls.getState().clear(doc.id)
                    })
                  }
                >
                  <Trash2 /> Limpar
                </Button>
              </div>
              <div className="flex gap-1.5">
                <input
                  aria-label="Rolagem livre com esta ficha"
                  value={quick}
                  onChange={(e) => setQuick(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && quickRoll()}
                  placeholder="2d6 + @{Força.mod}"
                  spellCheck={false}
                  className="h-8 min-w-0 flex-1 rounded-md border border-input bg-background px-2 font-mono text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
                <Button size="sm" className="h-8" onClick={quickRoll} disabled={!quick.trim()}>
                  Rolar
                </Button>
              </div>
              <p className="text-[11px] text-muted-foreground">Clique em atributos, perícias, ataques e cartas para rolar.</p>
            </div>
            <ul className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
              {recent.length === 0 && <li className="text-center text-xs text-muted-foreground">Nenhuma rolagem desta ficha ainda.</li>}
              {recent.map((r) => (
                <li key={r.id} className="rounded-md border bg-card/60 p-2">
                  <RollResultView record={r} compact />
                </li>
              ))}
            </ul>
          </aside>
        )
      )}
    </div>
  )
}
