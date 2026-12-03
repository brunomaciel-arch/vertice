import { Fragment } from 'react'
import type { LucideIcon } from 'lucide-react'
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuLabel, ContextMenuSeparator, ContextMenuTrigger } from '@renderer/components/ui/context-menu'
import { DropdownMenuItem, DropdownMenuSeparator } from '@renderer/components/ui/dropdown-menu'

/** One action of a list item. The same list feeds the right-click menu and the "⋯" menu, so both always match. */
export interface MenuAction {
  label: string
  icon?: LucideIcon
  onSelect: () => void
  destructive?: boolean
  disabled?: boolean
  /** Draws a separator before this action. */
  separator?: boolean
}

/** Wraps a list row: right click opens its actions. */
export function ActionsContextMenu({ actions, title, children }: { actions: MenuAction[]; title?: string; children: React.ReactNode }): JSX.Element {
  if (actions.length === 0) return <>{children}</>
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
      <ContextMenuContent>
        {title && <ContextMenuLabel>{title}</ContextMenuLabel>}
        {actions.map((a, i) => {
          const Icon = a.icon
          return (
            <Fragment key={`${a.label}-${i}`}>
              {a.separator && (i > 0 || title) && <ContextMenuSeparator />}
              <ContextMenuItem destructive={a.destructive} disabled={a.disabled} onSelect={a.onSelect}>
                {Icon && <Icon />}
                {a.label}
              </ContextMenuItem>
            </Fragment>
          )
        })}
      </ContextMenuContent>
    </ContextMenu>
  )
}

/** The same actions as items of a DropdownMenuContent. */
export function ActionsDropdownItems({ actions }: { actions: MenuAction[] }): JSX.Element {
  return (
    <>
      {actions.map((a, i) => {
        const Icon = a.icon
        return (
          <Fragment key={`${a.label}-${i}`}>
            {a.separator && i > 0 && <DropdownMenuSeparator />}
            <DropdownMenuItem destructive={a.destructive} disabled={a.disabled} onSelect={a.onSelect}>
              {Icon && <Icon />}
              {a.label}
            </DropdownMenuItem>
          </Fragment>
        )
      })}
    </>
  )
}
