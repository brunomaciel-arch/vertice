import { useEffect, useState } from 'react'
import { RotateCcw } from 'lucide-react'
import type { ScenePaletteEntry } from '@shared/types'
import { DEFAULT_PALETTE } from '@shared/flow-defaults'
import { Button } from '@renderer/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@renderer/components/ui/dialog'
import { Input } from '@renderer/components/ui/input'

export interface NameDialogState {
  title: string
  description?: string
  initial: string
  confirmLabel: string
  onSubmit: (name: string) => void
}

export function NameDialog({ state, onClose }: { state: NameDialogState | null; onClose: () => void }): JSX.Element {
  const [name, setName] = useState('')
  useEffect(() => {
    if (state) setName(state.initial)
  }, [state])
  const submit = (): void => {
    if (!state || !name.trim()) return
    state.onSubmit(name.trim())
    onClose()
  }
  return (
    <Dialog open={state !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{state?.title}</DialogTitle>
          {state?.description && <DialogDescription>{state.description}</DialogDescription>}
        </DialogHeader>
        <Input autoFocus value={name} maxLength={100} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && submit()} aria-label="Nome" />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button disabled={!name.trim()} onClick={submit}>
            {state?.confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function ResetFlowDialog({ open, onOpenChange, onConfirm }: { open: boolean; onOpenChange: (o: boolean) => void; onConfirm: (clearChecklists: boolean) => void }): JSX.Element {
  const [clear, setClear] = useState(true)
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Reiniciar o fluxo?</DialogTitle>
          <DialogDescription>
            Todos os status voltam para "Pendente" e os caminhos percorridos são apagados, para reutilizar a aventura com outro grupo. O conteúdo das cenas não muda. Você ainda pode desfazer com Ctrl+Z.
          </DialogDescription>
        </DialogHeader>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={clear} onChange={(e) => setClear(e.target.checked)} className="size-4 accent-[hsl(var(--primary))]" />
          Também desmarcar as caixas de seleção (checklists) das notas
        </label>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button
            variant="destructive"
            onClick={() => {
              onConfirm(clear)
              onOpenChange(false)
            }}
          >
            <RotateCcw /> Reiniciar fluxo
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function PaletteDialog({ open, onOpenChange, palette, onChange }: { open: boolean; onOpenChange: (o: boolean) => void; palette: ScenePaletteEntry[]; onChange: (p: ScenePaletteEntry[]) => void }): JSX.Element {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Paleta de cenas</DialogTitle>
          <DialogDescription>Oito cores semânticas. Renomeie e troque as cores deste fluxo.</DialogDescription>
        </DialogHeader>
        <ul className="grid gap-2">
          {palette.map((p, i) => (
            <li key={p.id} className="flex items-center gap-2">
              <input
                type="color"
                aria-label={`Cor de ${p.label}`}
                value={p.color}
                onChange={(e) => onChange(palette.map((x, j) => (j === i ? { ...x, color: e.target.value } : x)))}
                className="h-8 w-10 shrink-0 cursor-pointer rounded border bg-transparent p-0.5"
              />
              <Input aria-label={`Nome da cor ${i + 1}`} value={p.label} maxLength={30} onChange={(e) => onChange(palette.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
            </li>
          ))}
        </ul>
        <DialogFooter>
          <Button variant="outline" onClick={() => onChange(DEFAULT_PALETTE.map((p) => ({ ...p })))}>
            Restaurar padrão
          </Button>
          <Button onClick={() => onOpenChange(false)}>Concluir</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
