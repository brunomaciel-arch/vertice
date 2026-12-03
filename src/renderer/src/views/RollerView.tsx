import { useEffect, useMemo, useState } from 'react'
import { Dices, Minus, Plus, RotateCcw, Trash2 } from 'lucide-react'
import type { RollRecord } from '@shared/types'
import { Button } from '@renderer/components/ui/button'
import { VirtualList } from '@renderer/components/VirtualList'
import { RollResultView } from '@renderer/components/sheet/RollResult'
import { evaluateSheet } from '@renderer/lib/sheet-eval'
import { timeAgo } from '@renderer/lib/utils'
import { useApp } from '@renderer/store/app-store'
import { useRolls } from '@renderer/store/roll-store'
import { useSheets } from '@renderer/store/sheets-store'
import { useWorld } from '@renderer/store/world-store'

const DICE = [4, 6, 8, 10, 12, 20, 100]
const EXAMPLES: Array<[string, string]> = [
  ['2d20kh1', 'Vantagem'],
  ['2d20kl1', 'Desvantagem'],
  ['4d6dl1', 'Atributo (4d6, descarta o menor)'],
  ['6d10>=8', 'Parada: conta sucessos 8+'],
  ['3d6!', 'Dados que explodem no máximo'],
  ['4dF', 'Dados Fudge (−, 0, +)'],
  ['1d100', 'Percentual']
]

export function RollerView(): JSX.Element {
  const history = useRolls((s) => s.history)
  const loaded = useRolls((s) => s.loaded)
  const index = useSheets((s) => s.index)
  const docs = useSheets((s) => s.docs)
  const entities = useWorld((s) => s.entities)
  const askConfirm = useApp((s) => s.askConfirm)
  const [notation, setNotation] = useState('')
  const [label, setLabel] = useState('')
  const [sheetId, setSheetId] = useState('')
  const [count, setCount] = useState(1)
  const [mod, setMod] = useState(0)
  const [filter, setFilter] = useState<'all' | 'sheet'>('all')
  const [last, setLast] = useState<RollRecord | null>(null)

  const nameOf = useMemo(() => {
    const linked = new Map(entities.filter((e) => e.linkedSheetId).map((e) => [e.linkedSheetId!, e.name]))
    return (id: string): string => linked.get(id) ?? index.find((m) => m.id === id)?.name ?? 'Ficha'
  }, [entities, index])
  const sheets = useMemo(() => index.filter((m) => m.kind === 'sheet').sort((a, b) => nameOf(a.id).localeCompare(nameOf(b.id), 'pt-BR')), [index, nameOf])

  useEffect(() => {
    if (sheetId) void useSheets.getState().ensure(sheetId)
  }, [sheetId])

  const doRoll = (n: string, l: string): void => {
    const doc = sheetId ? docs[sheetId] : undefined
    const rec = useRolls.getState().roll({
      notation: n,
      label: l,
      sheet: doc ? evaluateSheet(doc) : null,
      ...(doc ? { sheetId: doc.id, sheetName: nameOf(doc.id) } : {}),
      silent: true
    })
    if (rec) setLast(rec)
  }
  const submit = (): void => {
    if (notation.trim()) doRoll(notation.trim(), label.trim())
  }
  const quick = (sides: number): void => doRoll(`${count}d${sides}${mod ? (mod > 0 ? ` + ${mod}` : ` - ${-mod}`) : ''}`, '')

  const shown = filter === 'sheet' && sheetId ? history.filter((r) => r.sheetId === sheetId) : history

  return (
    <div className="flex h-full">
      <div className="flex min-w-0 flex-1 flex-col overflow-y-auto">
        <div className="mx-auto grid w-full max-w-3xl gap-5 p-6">
          <h1 className="flex items-center gap-2 text-2xl font-bold">
            <Dices className="size-6 text-primary" /> Rolador de dados
          </h1>

          <section className="grid gap-3 rounded-lg border bg-card/60 p-4">
            <div className="flex flex-wrap gap-2">
              <input
                aria-label="Notação da rolagem"
                autoFocus
                spellCheck={false}
                value={notation}
                onChange={(e) => setNotation(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && submit()}
                placeholder="2d6 + @{Força.mod}, 4d10kh2, 6d10>=8…"
                className="h-11 min-w-[14rem] flex-1 rounded-md border border-input bg-background px-3 font-mono text-lg outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
              <Button className="h-11 px-6 text-base" disabled={!notation.trim()} onClick={submit}>
                <Dices /> Rolar
              </Button>
            </div>
            <div className="flex flex-wrap gap-2">
              <input aria-label="Rótulo da rolagem" value={label} onChange={(e) => setLabel(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && submit()} placeholder="Rótulo (opcional): Ataque do ogro" className="h-8 min-w-[12rem] flex-1 rounded-md border border-input bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" />
              <select aria-label="Ficha para as referências" value={sheetId} onChange={(e) => setSheetId(e.target.value)} className="h-8 max-w-[16rem] rounded-md border bg-background px-2 text-sm">
                <option value="">Sem ficha (só números e dados)</option>
                {sheets.map((m) => (
                  <option key={m.id} value={m.id}>
                    @{'{…}'} de {nameOf(m.id)}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Dados rápidos">
              <span className="flex items-center rounded-md border">
                <button type="button" aria-label="Menos dados" className="px-1.5 py-1 hover:bg-accent" onClick={() => setCount((c) => Math.max(1, c - 1))}>
                  <Minus className="size-3.5" />
                </button>
                <span className="w-8 text-center text-sm font-semibold tabular-nums" aria-label="Quantidade de dados">
                  {count}
                </span>
                <button type="button" aria-label="Mais dados" className="px-1.5 py-1 hover:bg-accent" onClick={() => setCount((c) => Math.min(100, c + 1))}>
                  <Plus className="size-3.5" />
                </button>
              </span>
              {DICE.map((d) => (
                <Button key={d} variant="outline" size="sm" className="min-w-[3.25rem] font-mono" onClick={() => quick(d)}>
                  d{d}
                </Button>
              ))}
              <span className="ml-1 flex items-center rounded-md border">
                <button type="button" aria-label="Diminuir modificador" className="px-1.5 py-1 hover:bg-accent" onClick={() => setMod((m) => m - 1)}>
                  <Minus className="size-3.5" />
                </button>
                <span className="w-10 text-center text-sm font-semibold tabular-nums" aria-label="Modificador">
                  {mod >= 0 ? `+${mod}` : mod}
                </span>
                <button type="button" aria-label="Aumentar modificador" className="px-1.5 py-1 hover:bg-accent" onClick={() => setMod((m) => m + 1)}>
                  <Plus className="size-3.5" />
                </button>
              </span>
            </div>
          </section>

          {last && (
            <section aria-label="Último resultado" aria-live="polite" className="rounded-lg border-2 border-primary/40 bg-card p-4">
              <RollResultView record={last} />
            </section>
          )}

          <section className="grid gap-2">
            <h2 className="text-sm font-semibold">Exemplos</h2>
            <div className="flex flex-wrap gap-1.5">
              {EXAMPLES.map(([n, d]) => (
                <button key={n} type="button" title={d} onClick={() => setNotation(n)} className="rounded-full border px-2.5 py-0.5 font-mono text-xs hover:bg-accent">
                  {n}
                </button>
              ))}
            </div>
            <details className="rounded-md border p-3 text-sm">
              <summary className="cursor-pointer font-medium">Guia da notação</summary>
              <ul className="mt-2 grid gap-1 text-muted-foreground">
                <li>
                  <code className="text-foreground">NdX</code> rola N dados de X lados (<code>d%</code> = d100, <code>dF</code> = Fudge).
                </li>
                <li>
                  <code className="text-foreground">kh2 / kl1</code> mantém os maiores / menores; <code className="text-foreground">dh1 / dl1</code> descarta.
                </li>
                <li>
                  <code className="text-foreground">!</code> explode: cada dado no valor máximo rola de novo e soma.
                </li>
                <li>
                  <code className="text-foreground">&gt;=8</code> logo depois do dado conta sucessos (paradas): <code>6d10&gt;=8</code>.
                </li>
                <li>
                  <code className="text-foreground">@{'{Nome}'}</code>, <code>@{'{Nome.mod}'}</code>, <code>@{'{Nome.max}'}</code> usam valores da ficha escolhida. A quantidade pode vir da ficha: <code>@{'{Agilidade}'}d6&gt;=5</code>.
                </li>
                <li>
                  Contas: <code>+ − × ÷ ( )</code> e funções <code>floor, ceil, round, min, max, abs, clamp, if</code>.
                </li>
              </ul>
            </details>
          </section>
        </div>
      </div>

      <aside aria-label="Histórico de rolagens" className="flex w-96 shrink-0 flex-col border-l">
        <div className="flex flex-wrap items-center gap-2 border-b p-3">
          <h2 className="text-sm font-semibold">Histórico</h2>
          <span className="text-xs text-muted-foreground">{history.length} de até 500</span>
          {sheetId && (
            <select aria-label="Filtrar histórico" value={filter} onChange={(e) => setFilter(e.target.value as 'all' | 'sheet')} className="h-7 rounded-md border bg-background px-1.5 text-xs">
              <option value="all">Todas</option>
              <option value="sheet">Só desta ficha</option>
            </select>
          )}
          <Button
            variant="ghost"
            size="sm"
            className="ml-auto h-7 text-muted-foreground"
            disabled={history.length === 0}
            onClick={() =>
              askConfirm({
                title: 'Limpar o histórico de rolagens?',
                description: 'Todas as rolagens deste mundo serão apagadas de rolls.json. Fichas não são afetadas.',
                confirmLabel: 'Limpar histórico',
                destructive: true,
                onConfirm: async () => {
                  await useRolls.getState().clear()
                  setLast(null)
                }
              })
            }
          >
            <Trash2 /> Limpar
          </Button>
        </div>
        {loaded && shown.length === 0 ? (
          <p className="p-6 text-center text-sm text-muted-foreground">Nenhuma rolagem ainda.</p>
        ) : (
          <VirtualList
            className="min-h-0 flex-1 p-2"
            items={shown}
            rowHeight={104}
            getKey={(r) => r.id}
            renderRow={(r) => (
              <div className="group h-[100px] overflow-hidden rounded-md border bg-card/60 p-2">
                <RollResultView record={r} compact />
                <div className="mt-1 flex items-center text-[10px] text-muted-foreground">
                  {timeAgo(r.at)}
                  <button type="button" className="ml-auto flex items-center gap-1 rounded px-1 opacity-0 hover:bg-accent group-hover:opacity-100 focus-visible:opacity-100" onClick={() => doRoll(r.notation, r.label)} aria-label={`Rolar de novo ${r.notation}`}>
                    <RotateCcw className="size-3" /> Rolar de novo
                  </button>
                </div>
              </div>
            )}
          />
        )}
      </aside>
    </div>
  )
}
