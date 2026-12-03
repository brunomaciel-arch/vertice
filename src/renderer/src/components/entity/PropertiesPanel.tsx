import { Plus, Trash2 } from 'lucide-react'
import type { PropertyValue } from '@shared/types'
import { Button } from '@renderer/components/ui/button'
import { Input } from '@renderer/components/ui/input'

type Kind = 'text' | 'number' | 'boolean'
const kindOf = (v: PropertyValue): Kind => (typeof v === 'boolean' ? 'boolean' : typeof v === 'number' ? 'number' : 'text')

interface Props {
  properties: Record<string, PropertyValue>
  onChange: (next: Record<string, PropertyValue>) => void
}

/** Notion-style custom fields. Order of insertion is the order of display. */
export function PropertiesPanel({ properties, onChange }: Props): JSX.Element {
  const entries = Object.entries(properties)

  function rename(oldKey: string, newKey: string): void {
    const key = newKey.trimStart()
    if (key === oldKey || (key in properties && key !== oldKey)) return
    onChange(Object.fromEntries(entries.map(([k, v]) => [k === oldKey ? key : k, v])))
  }

  function setValue(key: string, value: PropertyValue): void {
    onChange({ ...properties, [key]: value })
  }

  function setKind(key: string, kind: Kind): void {
    const current = properties[key]
    const next: PropertyValue = kind === 'boolean' ? false : kind === 'number' ? Number(current) || 0 : String(current ?? '')
    setValue(key, next)
  }

  function add(): void {
    let n = 1
    while (`Campo ${n}` in properties) n += 1
    onChange({ ...properties, [`Campo ${n}`]: '' })
  }

  return (
    <div className="grid gap-2">
      {entries.length === 0 && <p className="text-xs text-muted-foreground">Nenhum campo. Use para idade, título, população, clima…</p>}
      {entries.map(([key, value]) => {
        const kind = kindOf(value)
        return (
          <div key={key} className="grid grid-cols-[1fr_auto] gap-1.5 rounded-md border p-2">
            <Input aria-label="Nome do campo" value={key} maxLength={60} onChange={(e) => rename(key, e.target.value)} className="h-8 font-medium" />
            <div className="flex gap-1">
              <select
                aria-label={`Tipo do campo ${key}`}
                value={kind}
                onChange={(e) => setKind(key, e.target.value as Kind)}
                className="h-8 rounded-md border border-input bg-card px-1.5 text-xs"
              >
                <option value="text">Texto</option>
                <option value="number">Número</option>
                <option value="boolean">Sim/Não</option>
              </select>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                aria-label={`Remover campo ${key}`}
                onClick={() => onChange(Object.fromEntries(entries.filter(([k]) => k !== key)))}
              >
                <Trash2 />
              </Button>
            </div>
            <div className="col-span-2">
              {kind === 'boolean' ? (
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="size-4 accent-[hsl(var(--primary))]"
                    checked={value === true}
                    onChange={(e) => setValue(key, e.target.checked)}
                  />
                  {value === true ? 'Sim' : 'Não'}
                </label>
              ) : kind === 'number' ? (
                <Input
                  aria-label={`Valor de ${key}`}
                  type="number"
                  className="h-8"
                  value={String(value)}
                  onChange={(e) => setValue(key, e.target.value === '' ? 0 : Number(e.target.value))}
                />
              ) : (
                <Input
                  aria-label={`Valor de ${key}`}
                  className="h-8"
                  value={String(value)}
                  maxLength={2000}
                  onChange={(e) => setValue(key, e.target.value)}
                />
              )}
            </div>
          </div>
        )
      })}
      <Button variant="outline" size="sm" className="justify-self-start" onClick={add}>
        <Plus /> Adicionar campo
      </Button>
    </div>
  )
}
