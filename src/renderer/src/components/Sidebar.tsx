import { Globe, PanelLeftClose, PanelLeftOpen, Settings } from 'lucide-react'
import { Logo } from '@renderer/components/Logo'
import { WorldCover } from '@renderer/components/WorldCover'
import { NAV_GROUPS } from '@renderer/lib/modules'
import { cn } from '@renderer/lib/utils'
import { useApp } from '@renderer/store/app-store'

export function Sidebar(): JSX.Element {
  const collapsed = useApp((s) => s.sidebarCollapsed)
  const toggleSidebar = useApp((s) => s.toggleSidebar)
  const view = useApp((s) => s.view)
  const go = useApp((s) => s.go)
  const worlds = useApp((s) => s.worlds)
  const currentWorldId = useApp((s) => s.currentWorldId)
  const vault = useApp((s) => s.vault)
  const setSettingsOpen = useApp((s) => s.setSettingsOpen)

  const world = worlds.find((w) => w.id === currentWorldId) ?? null

  return (
    <aside
      aria-label="Navegação principal"
      className={cn(
        'flex shrink-0 flex-col border-r bg-card transition-[width] duration-150',
        collapsed ? 'w-14' : 'w-72'
      )}
    >
      <div className={cn('flex h-12 items-center border-b px-3', collapsed ? 'justify-center' : 'justify-between')}>
        {!collapsed && (
          <span className="flex items-center gap-2 font-display text-base font-semibold tracking-wide">
            <Logo className="size-6" />
            Vértice
          </span>
        )}
        <button
          onClick={toggleSidebar}
          aria-label={collapsed ? 'Expandir barra lateral' : 'Recolher barra lateral'}
          title={collapsed ? 'Expandir menu (Ctrl+\\)' : 'Recolher menu (Ctrl+\\)'}
          className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          {collapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto p-2">
        <button
          onClick={() => go('worlds')}
          title="Todos os mundos"
          aria-current={view === 'worlds' ? 'page' : undefined}
          className={cn(
            'mb-2 flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left transition-colors hover:bg-accent',
            view === 'worlds' && 'bg-accent text-accent-foreground',
            collapsed && 'justify-center px-0'
          )}
        >
          <Globe className="size-4 shrink-0" />
          {!collapsed && <span>Todos os mundos</span>}
        </button>

        {world ? (
          <>
            <button
              onClick={() => go('world-home')}
              title={world.name}
              className={cn(
                'mb-3 flex w-full items-center gap-2.5 rounded-md border p-1.5 text-left transition-colors hover:border-primary/60',
                collapsed && 'justify-center border-transparent p-0.5'
              )}
            >
              <WorldCover
                world={world}
                className="size-9 shrink-0 rounded-sm"
                letterClassName="text-lg"
              />
              {!collapsed && (
                <span className="min-w-0">
                  <span className="block truncate font-medium">{world.name}</span>
                  <span className="block text-xs text-muted-foreground">Mundo aberto</span>
                </span>
              )}
            </button>

            {NAV_GROUPS.map((group) => (
              <div key={group.label} className="mb-3">
                {!collapsed && <p className="px-2.5 pb-1 text-xs text-muted-foreground">{group.label}</p>}
                <ul className="grid gap-0.5">
                  {group.items.map((item) => {
                    const Icon = item.icon
                    const active = view === item.view
                    return (
                      <li key={item.id}>
                        <button
                          onClick={() => go(item.view)}
                          title={item.label}
                          aria-current={active ? 'page' : undefined}
                          className={cn(
                            'flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left transition-colors hover:bg-accent',
                            active && 'bg-accent text-accent-foreground',
                            collapsed && 'justify-center px-0 py-2'
                          )}
                        >
                          <Icon className="size-4 shrink-0" />
                          {!collapsed && <span className="truncate">{item.label}</span>}
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </div>
            ))}
          </>
        ) : (
          !collapsed && (
            <p className="px-2.5 py-2 text-xs leading-relaxed text-muted-foreground">
              Abra um mundo para ver os módulos de worldbuilding, campanha e mesa.
            </p>
          )
        )}
      </nav>

      <div className="border-t p-2">
        <button
          onClick={() => setSettingsOpen(true)}
          title="Configurações e Vault"
          className={cn(
            'flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left transition-colors hover:bg-accent',
            collapsed && 'justify-center px-0'
          )}
        >
          <Settings className="size-4 shrink-0" />
          {!collapsed && (
            <span className="min-w-0">
              <span className="block truncate text-sm">{vault?.name}</span>
              <span className="block text-xs text-muted-foreground">Configurações</span>
            </span>
          )}
        </button>
      </div>
    </aside>
  )
}
