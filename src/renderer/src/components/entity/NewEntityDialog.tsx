import { useEffect, useState, type FormEvent } from 'react'
import { Button } from '@renderer/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@renderer/components/ui/dialog'
import { Input } from '@renderer/components/ui/input'
import { ENTITY_TYPES } from '@renderer/lib/entity-meta'
import { cn } from '@renderer/lib/utils'
import { useApp } from '@renderer/store/app-store'
import { useWorld } from '@renderer/store/world-store'
import type { EntityType } from '@shared/types'

export function NewEntityDialog(): JSX.Element {
  const open = useWorld((s) => s.newEntityOpen)
  const setOpen = useWorld((s) => s.setNewEntityOpen)
  const createEntity = useWorld((s) => s.createEntity)
  const go = useApp((s) => s.go)
  const [name, setName] = useState('')
  const [type, setType] = useState<EntityType>('character')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (open) {
      setName('')
      setSaving(false)
    }
  }, [open])

  async function submit(e: FormEvent): Promise<void> {
    e.preventDefault()
    if (!name.trim()) return
    setSaving(true)
    const created = await createEntity(type, name)
    setSaving(false)
    if (created) {
      setOpen(false)
      go('wiki')
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !saving && setOpen(o)}>
      <DialogContent>
        <form onSubmit={(e) => void submit(e)} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Nova entidade</DialogTitle>
            <DialogDescription>Cada entidade tem uma página, propriedades, relações e aparece nas @menções.</DialogDescription>
          </DialogHeader>
          <div role="radiogroup" aria-label="Tipo" className="grid grid-cols-4 gap-2">
            {ENTITY_TYPES.map((t) => {
              const Icon = t.icon
              return (
                <button
                  key={t.value}
                  type="button"
                  role="radio"
                  aria-checked={type === t.value}
                  onClick={() => setType(t.value)}
                  className={cn(
                    'flex flex-col items-center gap-1 rounded-md border px-2 py-2.5 text-xs transition-colors hover:bg-accent',
                    type === t.value && 'border-primary bg-accent'
                  )}
                >
                  <Icon className="size-4" />
                  {t.label}
                </button>
              )
            })}
          </div>
          <label className="grid gap-1.5">
            <span className="text-sm font-medium">Nome</span>
            <Input autoFocus value={name} maxLength={120} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Capitã Vael" />
          </label>
          <DialogFooter>
            <Button variant="outline" disabled={saving} onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={saving || !name.trim()}>
              Criar entidade
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
