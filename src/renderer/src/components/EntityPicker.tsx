import { useMemo, useState, type ReactNode } from 'react'
import { Popover, PopoverContent, PopoverTrigger } from '@renderer/components/ui/popover'
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from '@renderer/components/ui/command'
import { entitySearchText, matchesQuery, typeInfo } from '@renderer/lib/entity-meta'
import { useWorld } from '@renderer/store/world-store'
import type { EntityType } from '@shared/types'

interface Props {
  /** Entities that cannot be chosen (the entity itself, already-linked ones). */
  excludeIds?: string[]
  onPick: (entityId: string) => void
  children: ReactNode
  /** Restricts the list to these entity types. */
  types?: EntityType[]
  placeholder?: string
}

/** Popover with a searchable list of the world's entities. */
export function EntityPicker({ excludeIds = [], onPick, children, types, placeholder }: Props): JSX.Element {
  const entities = useWorld((s) => s.entities)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')

  const options = useMemo(() => {
    const excluded = new Set(excludeIds)
    return entities
      .filter((e) => !excluded.has(e.id) && (!types || types.includes(e.type)) && matchesQuery(entitySearchText(e), query))
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
      .slice(0, 40)
  }, [entities, excludeIds, query, types])

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o)
        if (!o) setQuery('')
      }}
    >
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent className="w-80">
        <Command shouldFilter={false}>
          <CommandInput value={query} onValueChange={setQuery} placeholder={placeholder ?? 'Buscar entidade…'} />
          <CommandList>
            <CommandEmpty>Nenhuma entidade encontrada.</CommandEmpty>
            {options.map((e) => (
              <CommandItem
                key={e.id}
                value={e.id}
                onSelect={() => {
                  onPick(e.id)
                  setOpen(false)
                  setQuery('')
                }}
              >
                <span className="truncate">{e.name}</span>
                <span className="ml-auto shrink-0 text-xs text-muted-foreground">{typeInfo(e.type).label}</span>
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
