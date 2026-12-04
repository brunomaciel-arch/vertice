import { useEffect, useMemo, useState } from 'react'
import {
  Archive,
  BookOpen,
  Download,
  FolderOpen,
  Globe,
  HardDrive,
  LayoutDashboard,
  Lightbulb,
  LogOut,
  Moon,
  NotebookPen,
  PackageOpen,
  Plus,
  TextSearch,
  Workflow,
  Share2,
  Network,
  Map as MapIcon,
  Hourglass,
  CalendarDays,
  ScrollText,
  Skull,
  Dices,
  Grid3x3,
  PanelLeft
} from 'lucide-react'
import { toast } from 'sonner'
import type { SearchHit } from '@shared/types'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@renderer/components/ui/dialog'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@renderer/components/ui/command'
import { entitySearchText, fold, matchesQuery, typeInfo } from '@renderer/lib/entity-meta'
import { useApp } from '@renderer/store/app-store'
import { useFlow } from '@renderer/store/flow-store'
import { useSheets } from '@renderer/store/sheets-store'
import { DOC_KIND_LABEL, openDoc } from '@renderer/lib/navigate'
import { useWorld } from '@renderer/store/world-store'

interface Action {
  id: string
  label: string
  keywords?: string
  icon: JSX.Element
  run: () => unknown
}

export function CommandPalette(): JSX.Element {
  const open = useApp((s) => s.paletteOpen)
  const setOpen = useApp((s) => s.setPaletteOpen)
  const worlds = useApp((s) => s.worlds)
  const currentWorldId = useApp((s) => s.currentWorldId)
  const entities = useWorld((s) => s.entities)
  const journal = useWorld((s) => s.journal)
  const flows = useFlow((s) => s.index.flows)
  const sheetIndex = useSheets((s) => s.index)
  const [query, setQuery] = useState('')
  const [textHits, setTextHits] = useState<SearchHit[]>([])
  const app = useApp.getState

  const current = worlds.find((w) => w.id === currentWorldId) ?? null

  useEffect(() => {
    if (!open) {
      setQuery('')
      setTextHits([])
    }
  }, [open])

  // Full-text search in page and note bodies (main process index), debounced.
  useEffect(() => {
    const q = query.trim()
    if (!current || q.length < 3) {
      setTextHits([])
      return
    }
    let cancelled = false
    const timer = setTimeout(() => {
      window.api.search
        .fullText(current.id, q)
        .then((hits) => !cancelled && setTextHits(hits))
        .catch(() => undefined)
    }, 200)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [query, current])

  function run(action: () => unknown): void {
    setOpen(false)
    // Let the dialog close before native dialogs or navigation start.
    setTimeout(() => void action(), 60)
  }



  const actions = useMemo<Action[]>(() => {
    const list: Action[] = [{ id: 'nav-worlds', label: 'Todos os mundos', keywords: 'inicio dashboard', icon: <Globe />, run: () => app().go('worlds') }]
    if (current) {
      list.push(
        { id: 'nav-home', label: `Painel de ${current.name}`, icon: <LayoutDashboard />, run: () => app().go('world-home') },
        { id: 'nav-graph', label: 'Grafo de entidades', keywords: 'rede conexoes pontas soltas', icon: <Share2 />, run: () => app().go('graph') },
        { id: 'nav-genealogy', label: 'Genealogia', keywords: 'arvore familia casa linhagem', icon: <Network />, run: () => app().go('genealogy') },
        { id: 'nav-cartography', label: 'Cartografia', keywords: 'mapas pinos regioes rotas', icon: <MapIcon />, run: () => app().go('cartography') },
        { id: 'nav-chronos', label: 'Cronos (linha do tempo)', keywords: 'eventos eras historia', icon: <Hourglass />, run: () => app().go('chronos') },
        { id: 'nav-calendar', label: 'Calendário', keywords: 'luas estacoes feriados data', icon: <CalendarDays />, run: () => app().go('calendar') },
        { id: 'nav-sheets', label: 'Fichas', keywords: 'ficha personagem template sistema', icon: <ScrollText />, run: () => app().go('sheets') },
        { id: 'nav-bestiary', label: 'Bestiário', keywords: 'criaturas monstros', icon: <Skull />, run: () => app().go('bestiary') },
        { id: 'nav-vtt', label: 'Mesa virtual', keywords: 'vtt mapa tatico tokens nevoa iniciativa jogadores', icon: <Grid3x3 />, run: () => app().go('vtt') },
        { id: 'nav-roller', label: 'Rolador de dados', keywords: 'dados rolar d20 historico', icon: <Dices />, run: () => app().go('roller') },
        { id: 'nav-flow', label: 'Fluxo de Campanha', keywords: 'canvas cenas aventura', icon: <Workflow />, run: () => app().go('flow') },
        { id: 'nav-wiki', label: 'Wiki', keywords: 'entidades personagens locais', icon: <BookOpen />, run: () => app().go('wiki') },
        { id: 'nav-ideas', label: 'Caixa de ideias', icon: <Lightbulb />, run: () => app().go('ideas') },
        { id: 'nav-journal', label: 'Diário de sessão', keywords: 'sessoes', icon: <NotebookPen />, run: () => app().go('journal') },
        { id: 'nav-files', label: 'Arquivos', keywords: 'imagens audio pdf assets', icon: <FolderOpen />, run: () => app().go('files') },
        { id: 'nav-storage', label: 'Backup e armazenamento', keywords: 'espaco orfaos', icon: <HardDrive />, run: () => app().go('storage') },
        { id: 'new-entity', label: 'Nova entidade', keywords: 'criar personagem local faccao item', icon: <Plus />, run: () => useWorld.getState().setNewEntityOpen(true) },
        {
          id: 'new-session',
          label: 'Nova sessão no diário',
          keywords: 'criar',
          icon: <Plus />,
          run: async () => {
            const sessions = useWorld.getState().journal.filter((m) => m.kind === 'session')
            const next = Math.max(0, ...sessions.map((s) => s.sessionNumber ?? 0)) + 1
            const created = await useWorld.getState().createJournal({ kind: 'session', title: `Sessão ${next}`, sessionNumber: next })
            if (created) app().go('journal')
          }
        },
        { id: 'export', label: `Exportar ${current.name} (.zip)`, keywords: 'backup', icon: <Download />, run: () => app().exportWorld(current.id) },
        {
          id: 'reveal',
          label: `Abrir pasta de ${current.name}`,
          keywords: 'explorer',
          icon: <FolderOpen />,
          run: () => window.api.worlds.reveal(current.id).catch((e: Error) => toast.error(e.message))
        },
        { id: 'archive', label: `${current.archived ? 'Restaurar' : 'Arquivar'} ${current.name}`, icon: <Archive />, run: () => app().setArchived(current.id, !current.archived) }
      )
    }
    list.push(
      { id: 'new-world', label: 'Novo mundo', keywords: 'criar', icon: <Plus />, run: () => app().openWorldDialog({ mode: 'create' }) },
      { id: 'import', label: 'Importar mundo (.zip)', keywords: 'backup', icon: <PackageOpen />, run: () => app().importWorld() },
      { id: 'theme', label: 'Alternar tema claro/escuro', keywords: 'aparencia', icon: <Moon />, run: () => app().toggleTheme() },
      { id: 'sidebar', label: 'Recolher/expandir menu lateral (Ctrl+\\)', keywords: 'barra lateral sidebar esconder', icon: <PanelLeft />, run: () => app().toggleSidebar() },
      { id: 'vault-open', label: 'Abrir pasta do Vault', icon: <FolderOpen />, run: () => window.api.vault.reveal().catch((e: Error) => toast.error(e.message)) },
      { id: 'vault-switch', label: 'Trocar de Vault', icon: <LogOut />, run: () => app().closeVault() }
    )
    return list
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current])

  const q = query.trim()
  const entityIndex = useMemo(() => entities.map((e) => ({ e, text: entitySearchText(e) })), [entities])
  const entityMatches = useMemo(
    () => (q ? entityIndex.filter((x) => matchesQuery(x.text, q)).slice(0, 8).map((x) => x.e) : []),
    [entityIndex, q]
  )
  const docMatches = useMemo(() => {
    if (!q) return []
    const tokens = fold(q).split(/\s+/).filter(Boolean)
    return journal.filter((m) => tokens.every((t) => fold(`${m.title} ${m.tags.join(' ')}`).includes(t))).slice(0, 6)
  }, [journal, q])
  const flowMatches = useMemo(() => (q ? flows.filter((f) => matchesQuery(fold(f.name), q)).slice(0, 5) : []), [flows, q])
  const sheetMatches = useMemo(() => {
    if (!q) return []
    const linked = new Map(entities.filter((e) => e.linkedSheetId).map((e) => [e.linkedSheetId!, e.name]))
    return sheetIndex
      .map((m) => ({ ...m, name: linked.get(m.id) ?? m.name }))
      .filter((m) => matchesQuery(fold(m.name), q))
      .slice(0, 5)
  }, [sheetIndex, entities, q])
  const actionMatches = useMemo(() => {
    if (!q) return actions
    const tokens = fold(q).split(/\s+/).filter(Boolean)
    return actions.filter((a) => tokens.every((t) => fold(`${a.label} ${a.keywords ?? ''}`).includes(t)))
  }, [actions, q])
  const worldMatches = useMemo(
    () => (q ? worlds.filter((w) => !w.archived && matchesQuery(fold(w.name), q)).slice(0, 5) : worlds.filter((w) => !w.archived).slice(0, 5)),
    [worlds, q]
  )
  const shownTextHits = useMemo(() => {
    const shown = new Set([...entityMatches.map((e) => `entity:${e.id}`), ...docMatches.map((d) => `journal:${d.id}`), ...flowMatches.map((f) => `flow:${f.id}`), ...sheetMatches.map((m) => `sheet:${m.id}`)])
    return textHits.filter((h) => !shown.has(`${h.kind}:${h.id}`)).slice(0, 8)
  }, [textHits, entityMatches, docMatches, flowMatches, sheetMatches])

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent hideClose className="top-[18%] max-w-xl translate-y-0 gap-0 overflow-hidden p-0">
        <DialogTitle className="sr-only">Busca global e comandos</DialogTitle>
        <DialogDescription className="sr-only">Busque entidades, notas, mundos e execute ações.</DialogDescription>
        <Command shouldFilter={false}>
          <CommandInput value={query} onValueChange={setQuery} placeholder="Buscar entidades, notas, mundos ou comandos…" />
          <CommandList>
            <CommandEmpty>Nada encontrado.</CommandEmpty>

            {entityMatches.length > 0 && (
              <CommandGroup heading="Entidades">
                {entityMatches.map((e) => (
                  <CommandItem key={e.id} value={`entity-${e.id}`} onSelect={() => run(() => openDoc('entity', e.id))}>
                    <BookOpen />
                    <span className="truncate">{e.name}</span>
                    <span className="ml-auto shrink-0 text-xs text-muted-foreground">{typeInfo(e.type).label}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}

            {docMatches.length > 0 && (
              <CommandGroup heading="Diário e ideias">
                {docMatches.map((m) => (
                  <CommandItem key={m.id} value={`doc-${m.id}`} onSelect={() => run(() => openDoc('journal', m.id, m.kind))}>
                    {m.kind === 'idea' ? <Lightbulb /> : <NotebookPen />}
                    <span className="truncate">{m.title}</span>
                    <span className="ml-auto shrink-0 text-xs text-muted-foreground">{m.kind === 'idea' ? 'Ideia' : 'Sessão'}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}

            {flowMatches.length > 0 && (
              <CommandGroup heading="Fluxos de campanha">
                {flowMatches.map((f) => (
                  <CommandItem key={f.id} value={`flow-${f.id}`} onSelect={() => run(() => openDoc('flow', f.id))}>
                    <Workflow />
                    <span className="truncate">{f.name}</span>
                    <span className="ml-auto shrink-0 text-xs text-muted-foreground">Fluxo</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}

            {sheetMatches.length > 0 && (
              <CommandGroup heading="Fichas">
                {sheetMatches.map((m) => (
                  <CommandItem key={m.id} value={`sheet-${m.id}`} onSelect={() => run(() => openDoc('sheet', m.id))}>
                    {m.category === 'creature' ? <Skull /> : <ScrollText />}
                    <span className="truncate">{m.name}</span>
                    <span className="ml-auto shrink-0 text-xs text-muted-foreground">{m.kind === 'template' ? 'Template' : m.category === 'creature' ? 'Bestiário' : 'Ficha'}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}

            {shownTextHits.length > 0 && (
              <CommandGroup heading="Dentro dos textos">
                {shownTextHits.map((h) => (
                  <CommandItem key={`${h.kind}-${h.id}`} value={`hit-${h.kind}-${h.id}`} onSelect={() => run(() => openDoc(h.kind, h.id, h.journalKind))}>
                    <TextSearch />
                    <span className="min-w-0">
                      <span className="block truncate">{h.title}</span>
                      <span className="block truncate text-xs text-muted-foreground">{h.snippet}</span>
                    </span>
                    <span className="ml-auto shrink-0 text-xs text-muted-foreground">{DOC_KIND_LABEL[h.kind]}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}

            {worldMatches.length > 0 && (
              <CommandGroup heading="Abrir mundo">
                {worldMatches.map((w) => (
                  <CommandItem key={w.id} value={`world-${w.id}`} onSelect={() => run(() => app().enterWorld(w.id))}>
                    <Globe /> {w.name}
                  </CommandItem>
                ))}
              </CommandGroup>
            )}

            {actionMatches.length > 0 && (
              <CommandGroup heading="Ir para e ações">
                {actionMatches.map((a) => (
                  <CommandItem key={a.id} value={`action-${a.id}`} onSelect={() => run(a.run)}>
                    {a.icon} {a.label}
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  )
}
