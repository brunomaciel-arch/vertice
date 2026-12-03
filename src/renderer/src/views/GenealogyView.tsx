import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  applyNodeChanges,
  Background,
  BackgroundVariant,
  ConnectionMode,
  Controls,
  MarkerType,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  useStore,
  type Connection,
  type Edge,
  type NodeChange
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import {
  BookOpen,
  GitFork,
  Loader2,
  Maximize2,
  MoreHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRight,
  Plus,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
  Wand2,
  X
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@renderer/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@renderer/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '@renderer/components/ui/dropdown-menu'
import { ActionsContextMenu, ActionsDropdownItems } from '@renderer/components/ItemMenu'
import { treeActions } from '@renderer/lib/item-actions'
import { Input } from '@renderer/components/ui/input'
import { EntityAvatar } from '@renderer/components/EntityAvatar'
import { EntityPicker } from '@renderer/components/EntityPicker'
import { ReferenceDrawer } from '@renderer/components/ReferenceDrawer'
import { PersonNode, type PersonNodeType } from '@renderer/components/genealogy/PersonNode'
import { isEditableTarget } from '@renderer/components/flow/flow-actions'
import { CARD_H, familyLinks, layoutFamily, LINK_CHOICES, relativesOf, type FamilyLink } from '@renderer/lib/family'
import { cn } from '@renderer/lib/utils'
import { useApp } from '@renderer/store/app-store'
import { useGenealogy } from '@renderer/store/genealogy-store'
import { useWorld } from '@renderer/store/world-store'
import type { Entity, EntityType } from '@shared/types'

const PERSON_TYPES: EntityType[] = ['character', 'creature']
const nodeTypes = { person: PersonNode }
const zoomCompensation = (s: { transform: [number, number, number] }): number => Math.round(Math.min(3, Math.max(1, 1 / s.transform[2])) * 20) / 20

const LINK_STYLE: Record<FamilyLink['kind'], { stroke: string; dash?: string; width: number; name: string }> = {
  parent: { stroke: 'hsl(var(--foreground) / 0.55)', width: 1.6, name: 'Pais e filhos' },
  spouse: { stroke: '#f78fb3', width: 2.6, name: 'Cônjuges' },
  sibling: { stroke: '#8d99ae', dash: '6 4', width: 1.4, name: 'Irmãos' },
  ally: { stroke: '#ffd166', dash: '2 4', width: 1.8, name: 'Aliança' },
  other: { stroke: '#4cc9f0', dash: '1 3', width: 1.2, name: 'Outro vínculo de família' }
}

/** Factions an entity belongs to, read from relations in either direction. */
function factionsByMember(entities: Entity[]): Map<string, Entity[]> {
  const byId = new Map(entities.map((e) => [e.id, e]))
  const out = new Map<string, Entity[]>()
  const add = (memberId: string, faction: Entity): void => {
    const list = out.get(memberId) ?? []
    if (!list.includes(faction)) out.set(memberId, [...list, faction])
  }
  for (const e of entities) {
    for (const r of e.relations) {
      const t = byId.get(r.targetEntityId)
      if (!t) continue
      if (t.type === 'faction' && e.type !== 'faction') add(e.id, t)
      if (e.type === 'faction' && t.type !== 'faction') add(t.id, e)
    }
  }
  return out
}

/** Characters and creatures tied to a faction by any relation, in either direction. */
function membersOfFaction(entities: Entity[], factionId: string): string[] {
  const ids = new Set<string>()
  const faction = entities.find((e) => e.id === factionId)
  for (const r of faction?.relations ?? []) ids.add(r.targetEntityId)
  for (const e of entities) if (e.relations.some((r) => r.targetEntityId === factionId)) ids.add(e.id)
  return entities.filter((e) => ids.has(e.id) && PERSON_TYPES.includes(e.type)).map((e) => e.id)
}

function oneHopRelatives(entities: Entity[], ids: string[]): string[] {
  const out = new Set<string>()
  for (const id of ids) {
    const r = relativesOf(entities, id)
    for (const x of [...r.parents, ...r.children, ...r.spouses, ...r.siblings]) out.add(x)
  }
  for (const id of ids) out.delete(id)
  return [...out]
}

function NewTreeDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }): JSX.Element {
  const entities = useWorld((s) => s.entities)
  const createTree = useGenealogy((s) => s.createTree)
  const [name, setName] = useState('')
  const [factionId, setFactionId] = useState<string | null>(null)
  const [withRelatives, setWithRelatives] = useState(true)
  useEffect(() => {
    if (open) {
      setName('')
      setFactionId(null)
      setWithRelatives(true)
    }
  }, [open])
  const faction = entities.find((e) => e.id === factionId) ?? null
  const members = useMemo(() => {
    if (!factionId) return []
    const base = membersOfFaction(entities, factionId)
    return withRelatives ? [...base, ...oneHopRelatives(entities, base)] : base
  }, [entities, factionId, withRelatives])

  const create = (): void => {
    if (!name.trim()) return
    void createTree(name.trim(), members)
    onOpenChange(false)
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Nova árvore genealógica</DialogTitle>
          <DialogDescription>A árvore só escolhe quem aparece. Os vínculos vêm das relações de família das entidades e continuam valendo na Wiki e no Grafo.</DialogDescription>
        </DialogHeader>
        <label className="grid gap-1.5">
          <span className="text-sm font-medium">Nome</span>
          <Input autoFocus value={name} maxLength={100} placeholder="Ex.: Casa Valerion" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && create()} />
        </label>
        <div className="grid gap-1.5">
          <span className="text-sm font-medium">Importar membros de uma facção (opcional)</span>
          <div className="flex items-center gap-2">
            <EntityPicker
              types={['faction']}
              placeholder="Buscar facção, casa, clã…"
              onPick={(id) => {
                setFactionId(id)
                if (!name.trim()) setName(entities.find((e) => e.id === id)?.name ?? '')
              }}
            >
              <Button variant="outline" size="sm" className="min-w-0 flex-1 justify-start">
                {faction ? <EntityAvatar entity={faction} className="size-5" /> : <Users />}
                <span className="truncate">{faction ? faction.name : 'Escolher facção…'}</span>
              </Button>
            </EntityPicker>
            {faction && (
              <Button variant="ghost" size="icon" aria-label="Não importar facção" onClick={() => setFactionId(null)}>
                <X />
              </Button>
            )}
          </div>
          {faction && (
            <>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={withRelatives} onChange={(e) => setWithRelatives(e.target.checked)} className="accent-[hsl(var(--primary))]" />
                Incluir parentes diretos dos membros
              </label>
              <p className="text-xs text-muted-foreground">
                {members.length === 0 ? 'Nenhum personagem ligado a essa facção ainda.' : `${members.length} personagem(ns) entrarão na árvore.`}
              </p>
            </>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button disabled={!name.trim()} onClick={create}>
            Criar árvore
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function QuickCharacterDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }): JSX.Element {
  const createEntity = useWorld((s) => s.createEntity)
  const addMembers = useGenealogy((s) => s.addMembers)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (open) {
      setName('')
      setBusy(false)
    }
  }, [open])
  const create = async (): Promise<void> => {
    if (!name.trim() || busy) return
    setBusy(true)
    const e = await createEntity('character', name.trim())
    setBusy(false)
    if (e) {
      addMembers([e.id])
      onOpenChange(false)
    }
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Novo personagem</DialogTitle>
          <DialogDescription>Cria a página na Wiki e já coloca o personagem nesta árvore.</DialogDescription>
        </DialogHeader>
        <Input autoFocus aria-label="Nome do personagem" value={name} maxLength={120} placeholder="Nome" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void create()} />
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button disabled={!name.trim() || busy} onClick={() => void create()}>
            {busy && <Loader2 className="animate-spin" />} Criar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Asked after dragging from one card to another: which family link to record on the entity. */
function LinkDialog({ pair, onClose }: { pair: { a: Entity; b: Entity } | null; onClose: () => void }): JSX.Element {
  const patchEntity = useWorld((s) => s.patchEntity)
  const [swap, setSwap] = useState(false)
  useEffect(() => setSwap(false), [pair])
  const a = pair ? (swap ? pair.b : pair.a) : null
  const b = pair ? (swap ? pair.a : pair.b) : null
  const choose = (choice: (typeof LINK_CHOICES)[number]): void => {
    if (!a || !b) return
    const owner = useWorld.getState().entities.find((e) => e.id === a.id)
    if (!owner) return
    if (owner.relations.some((r) => r.targetEntityId === b.id && r.label === choice.label)) {
      toast.info('Esse vínculo já existe.')
    } else {
      patchEntity(owner.id, { relations: [...owner.relations, { targetEntityId: b.id, label: choice.label, category: choice.category }] })
      toast.success(`Relação "${choice.label}" registrada na ficha de ${owner.name}.`)
    }
    onClose()
  }
  return (
    <Dialog open={pair !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Qual é o vínculo?</DialogTitle>
          <DialogDescription>A relação é gravada na ficha de {a?.name} e aparece também na Wiki, nos Backlinks e no Grafo.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-1.5">
          {a &&
            b &&
            LINK_CHOICES.map((c) => (
              <Button key={c.id} variant="outline" className="justify-start" onClick={() => choose(c)}>
                {c.text(a.name, b.name)}
              </Button>
            ))}
        </div>
        <DialogFooter className="sm:justify-between">
          <Button variant="ghost" onClick={() => setSwap((v) => !v)}>
            Inverter ordem
          </Button>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function removeLink(link: FamilyLink): void {
  const { entities, patchEntity } = useWorld.getState()
  const byOwner = new Map<string, typeof link.refs>()
  for (const r of link.refs) byOwner.set(r.ownerId, [...(byOwner.get(r.ownerId) ?? []), r])
  for (const [ownerId, refs] of byOwner) {
    const owner = entities.find((e) => e.id === ownerId)
    if (!owner) continue
    patchEntity(ownerId, { relations: owner.relations.filter((r) => !refs.some((x) => x.targetEntityId === r.targetEntityId && x.label === r.label)) })
  }
}

function describeLink(link: FamilyLink, name: (id: string) => string): string {
  switch (link.kind) {
    case 'parent':
      return `${name(link.a)} é pai/mãe de ${name(link.b)}`
    case 'spouse':
      return `${name(link.a)} e ${name(link.b)} são cônjuges`
    case 'sibling':
      return `${name(link.a)} e ${name(link.b)} são irmãos`
    case 'ally':
      return `${name(link.a)} e ${name(link.b)} são aliados`
    default:
      return `${name(link.a)} — ${link.label} — ${name(link.b)}`
  }
}

function TreeCanvas(): JSX.Element {
  const tree = useGenealogy((s) => s.tree)!
  const entities = useWorld((s) => s.entities)
  const { fitView } = useReactFlow()
  const inv = useStore(zoomCompensation)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [selectedEdge, setSelectedEdge] = useState<string | null>(null)
  const [drawerId, setDrawerId] = useState<string | null>(null)
  const [pending, setPending] = useState<{ a: Entity; b: Entity } | null>(null)
  const [quickOpen, setQuickOpen] = useState(false)
  const [panelOpen, setPanelOpen] = useState(true)
  const askConfirm = useApp((s) => s.askConfirm)
  const theme = useApp((s) => s.theme)
  const g = useGenealogy.getState

  const byId = useMemo(() => new Map(entities.map((e) => [e.id, e])), [entities])
  const memberIds = useMemo(() => tree.memberIds.filter((id) => byId.has(id)), [tree.memberIds, byId])
  const memberSet = useMemo(() => new Set(memberIds), [memberIds])
  const links = useMemo(() => familyLinks(entities, memberSet), [entities, memberSet])
  const auto = useMemo(() => layoutFamily(memberIds, links), [memberIds, links])
  const factions = useMemo(() => factionsByMember(entities), [entities])
  const missingByMember = useMemo(() => {
    const m = new Map<string, string[]>()
    for (const id of memberIds) {
      const r = relativesOf(entities, id)
      m.set(
        id,
        [...r.parents, ...r.children, ...r.spouses, ...r.siblings].filter((x) => !memberSet.has(x))
      )
    }
    return m
  }, [entities, memberIds, memberSet])

  const position = useCallback((id: string) => tree.positions[id] ?? auto[id] ?? { x: 0, y: 0 }, [tree.positions, auto])

  const [nodes, setNodes] = useState<PersonNodeType[]>([])
  useEffect(() => {
    setNodes((cur) => {
      const selected = new Set(cur.filter((n) => n.selected).map((n) => n.id))
      return memberIds.map((id) => ({
        id,
        type: 'person' as const,
        position: position(id),
        selected: selected.has(id),
        data: { entity: byId.get(id)!, factions: factions.get(id) ?? [], missing: missingByMember.get(id)?.length ?? 0 }
      }))
    })
  }, [memberIds, position, byId, factions, missingByMember])

  // frame everyone on open and whenever people join the tree
  const memberCount = memberIds.length
  const [framedCount, setFramedCount] = useState(-1)
  useEffect(() => {
    if (memberCount <= framedCount) {
      setFramedCount(memberCount)
      return
    }
    const first = framedCount < 0
    const t = setTimeout(() => {
      void fitView({ padding: 0.2, duration: first ? 0 : 300 })
      setFramedCount(memberCount)
    }, 40)
    return () => clearTimeout(t)
  }, [memberCount, framedCount, fitView])

  const edges: Edge[] = useMemo(() => {
    const sharesParent = (a: string, b: string): boolean => {
      const pa = links.filter((l) => l.kind === 'parent' && l.b === a).map((l) => l.a)
      return links.some((l) => l.kind === 'parent' && l.b === b && pa.includes(l.a))
    }
    const out: Edge[] = []
    for (const l of links) {
      if (l.kind === 'sibling' && sharesParent(l.a, l.b)) continue // already shown through the parents
      const st = LINK_STYLE[l.kind]
      const pa = position(l.a)
      const pb = position(l.b)
      let sourceHandle = 'bottom'
      let targetHandle = 'top'
      let source = l.a
      let target = l.b
      if (l.kind !== 'parent') {
        if (Math.abs(pa.y - pb.y) < CARD_H) {
          ;[source, target] = pa.x <= pb.x ? [l.a, l.b] : [l.b, l.a]
          sourceHandle = 'right'
          targetHandle = 'left'
        } else if (pa.y > pb.y) [source, target] = [l.b, l.a]
      }
      const isSel = selectedEdge === l.key
      out.push({
        id: l.key,
        source,
        target,
        sourceHandle,
        targetHandle,
        type: l.kind === 'parent' ? 'smoothstep' : 'straight',
        selected: isSel,
        label: l.kind === 'other' ? l.label : l.kind === 'ally' ? 'aliança' : undefined,
        labelStyle: { fontSize: 11, fill: 'hsl(var(--muted-foreground))' },
        labelBgStyle: { fill: 'hsl(var(--background))' },
        markerEnd: l.kind === 'parent' ? { type: MarkerType.ArrowClosed, width: 14, height: 14, color: st.stroke } : undefined,
        interactionWidth: 18,
        style: { stroke: isSel ? 'hsl(var(--primary))' : st.stroke, strokeWidth: isSel ? st.width + 1.2 : st.width, strokeDasharray: st.dash }
      })
    }
    return out
  }, [links, position, selectedEdge])

  const onNodesChange = useCallback((changes: NodeChange<PersonNodeType>[]) => {
    setNodes((ns) => applyNodeChanges(changes, ns))
    for (const c of changes) if (c.type === 'select' && c.selected) setSelectedId(c.id)
  }, [])

  const onNodeDragStop = useCallback(
    (_: unknown, __: unknown, dragged: PersonNodeType[]) => {
      // keep everyone else where they are once the user starts arranging by hand
      const all: Record<string, { x: number; y: number }> = {}
      for (const n of nodes) all[n.id] = tree.positions[n.id] ?? n.position
      for (const n of dragged) all[n.id] = { x: Math.round(n.position.x), y: Math.round(n.position.y) }
      g().setPositions(all)
    },
    [nodes, tree.positions, g]
  )

  const onConnect = useCallback(
    (c: Connection) => {
      const a = byId.get(c.source)
      const b = byId.get(c.target)
      if (a && b && a.id !== b.id) setPending({ a, b })
    },
    [byId]
  )

  const selectedLink = links.find((l) => l.key === selectedEdge) ?? null
  const name = (id: string): string => byId.get(id)?.name ?? '?'
  const confirmRemoveLink = useCallback(
    (link: FamilyLink) =>
      askConfirm({
        title: 'Remover este vínculo?',
        description: `"${describeLink(link, (id) => byId.get(id)?.name ?? '?')}" será apagado da ficha das entidades (Wiki, Backlinks e Grafo também deixam de mostrar).`,
        confirmLabel: 'Remover vínculo',
        destructive: true,
        onConfirm: () => {
          removeLink(link)
          setSelectedEdge(null)
        }
      }),
    [askConfirm, byId]
  )

  useEffect(() => {
    function onKey(e: KeyboardEvent): void {
      if (isEditableTarget(e.target) || document.querySelector('[role=dialog]')) return
      if (e.key === 'Escape') {
        if (drawerId) setDrawerId(null)
        else {
          setSelectedEdge(null)
          setSelectedId(null)
        }
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedLink) {
          e.preventDefault()
          confirmRemoveLink(selectedLink)
        } else if (selectedId && memberSet.has(selectedId)) {
          e.preventDefault()
          g().removeMember(selectedId)
          setSelectedId(null)
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [drawerId, selectedLink, selectedId, memberSet, confirmRemoveLink, g])

  const organize = (): void => {
    g().clearPositions()
    setTimeout(() => void fitView({ padding: 0.2, duration: 300 }), 30)
  }
  const missingAll = useMemo(() => [...new Set([...missingByMember.values()].flat())], [missingByMember])
  const selected = selectedId && memberSet.has(selectedId) ? byId.get(selectedId) ?? null : null

  return (
    <div className="flex min-h-0 flex-1">
      <div className="flex min-w-0 flex-1 flex-col">
        <div role="toolbar" aria-label="Ações da árvore" className="flex flex-wrap items-center gap-1.5 border-b px-2 py-2">
          <EntityPicker types={PERSON_TYPES} excludeIds={memberIds} placeholder="Buscar personagem…" onPick={(id) => g().addMembers([id])}>
            <Button size="sm" variant="outline" className="shrink-0">
              <UserPlus /> Adicionar personagem
            </Button>
          </EntityPicker>
          <Button size="sm" variant="outline" className="shrink-0" onClick={() => setQuickOpen(true)}>
            <Plus /> Novo personagem
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="shrink-0"
            disabled={missingAll.length === 0}
            title="Adiciona pais, filhos, cônjuges e irmãos dos membros que ainda não estão na árvore"
            onClick={() => {
              g().addMembers(missingAll)
              toast.success(`${missingAll.length} parente(s) incluído(s).`)
            }}
          >
            <GitFork /> Incluir parentes que faltam{missingAll.length > 0 && ` (${missingAll.length})`}
          </Button>
          <span className="h-5 w-px shrink-0 bg-border" aria-hidden="true" />
          <Button size="sm" variant="ghost" className="shrink-0" onClick={organize} title="Reorganiza por gerações, com casais lado a lado">
            <Wand2 /> Organizar
          </Button>
          <Button variant="ghost" size="icon" className="shrink-0" aria-label="Enquadrar árvore" title="Enquadrar árvore" onClick={() => void fitView({ padding: 0.2, duration: 300 })}>
            <Maximize2 />
          </Button>
          <div className="ml-auto flex flex-wrap items-center gap-x-3 gap-y-1 pl-2 text-[11px] text-muted-foreground" aria-label="Legenda">
            {(['parent', 'spouse', 'sibling', 'ally'] as const).map((k) => (
              <span key={k} className="flex items-center gap-1">
                <svg width="22" height="6" aria-hidden="true">
                  <line x1="0" y1="3" x2="22" y2="3" stroke={LINK_STYLE[k].stroke} strokeWidth={LINK_STYLE[k].width} strokeDasharray={LINK_STYLE[k].dash} />
                </svg>
                {LINK_STYLE[k].name}
              </span>
            ))}
            {!panelOpen && (
              <Button variant="ghost" size="icon" aria-label="Mostrar painel" onClick={() => setPanelOpen(true)}>
                <PanelRight />
              </Button>
            )}
          </div>
        </div>
        <div className="relative min-h-0 flex-1" style={{ ['--flow-inv' as string]: inv }}>
          <ReactFlow<PersonNodeType>
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            onNodesChange={onNodesChange}
            onNodeDragStop={onNodeDragStop}
            onConnect={onConnect}
            onEdgeClick={(_, e) => {
              setSelectedEdge(e.id)
              setSelectedId(null)
            }}
            onNodeClick={(_, n) => {
              setSelectedId(n.id)
              setSelectedEdge(null)
            }}
            onNodeDoubleClick={(_, n) => setDrawerId(n.id)}
            onPaneClick={() => {
              setSelectedId(null)
              setSelectedEdge(null)
            }}
            colorMode={theme}
            connectionMode={ConnectionMode.Loose}
            connectionRadius={36 * inv}
            deleteKeyCode={null}
            edgesFocusable={false}
            minZoom={0.1}
            maxZoom={2}
            proOptions={{ hideAttribution: true }}
          >
            <Background variant={BackgroundVariant.Dots} gap={22} size={1} />
            <Controls showInteractive={false} position="bottom-left" />
          </ReactFlow>
          {memberIds.length === 0 && (
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 text-center text-muted-foreground">
              <Users className="size-10" />
              <p className="max-w-sm">Adicione personagens. Arraste de um cartão até outro para criar vínculos de pais, cônjuges, irmãos ou alianças.</p>
            </div>
          )}
          {memberIds.length > 0 && links.length === 0 && (
            <p className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-md bg-card/90 px-3 py-1.5 text-xs text-muted-foreground shadow">
              Arraste de um cartão até outro para criar um vínculo de família.
            </p>
          )}
        </div>
      </div>

      {drawerId ? (
        <ReferenceDrawer entityId={drawerId} onNavigate={setDrawerId} onClose={() => setDrawerId(null)} className="w-80 shrink-0 border-l" />
      ) : (
        panelOpen && (
          <aside aria-label="Painel da árvore" className="flex w-72 shrink-0 flex-col overflow-y-auto border-l">
            <div className="flex items-center justify-between border-b px-3 py-2">
              <span className="text-sm font-semibold">{selected ? 'Personagem' : selectedLink ? 'Vínculo' : 'Árvore'}</span>
              <Button variant="ghost" size="icon" aria-label="Ocultar painel" onClick={() => setPanelOpen(false)}>
                <X />
              </Button>
            </div>
            {selected ? (
              <MemberPanel
                entity={selected}
                inTree={memberSet}
                onOpen={() => setDrawerId(selected.id)}
                onSelect={(id) => setSelectedId(id)}
                onRemove={() => {
                  g().removeMember(selected.id)
                  setSelectedId(null)
                }}
              />
            ) : selectedLink ? (
              <div className="grid gap-3 p-3 text-sm">
                <p>{describeLink(selectedLink, name)}</p>
                <p className="text-xs text-muted-foreground">
                  Gravado em: {[...new Set(selectedLink.refs.map((r) => name(r.ownerId)))].join(', ')} ({selectedLink.refs.map((r) => `"${r.label}"`).join(', ')})
                </p>
                <Button variant="outline" size="sm" className="text-destructive" onClick={() => confirmRemoveLink(selectedLink)}>
                  <Trash2 /> Remover vínculo
                </Button>
              </div>
            ) : (
              <TreeOverview memberIds={memberIds} links={links} onSelect={(id) => setSelectedId(id)} />
            )}
          </aside>
        )
      )}

      <LinkDialog pair={pending} onClose={() => setPending(null)} />
      <QuickCharacterDialog open={quickOpen} onOpenChange={setQuickOpen} />
    </div>
  )
}

function MemberPanel({ entity, inTree, onOpen, onSelect, onRemove }: { entity: Entity; inTree: Set<string>; onOpen: () => void; onSelect: (id: string) => void; onRemove: () => void }): JSX.Element {
  const entities = useWorld((s) => s.entities)
  const openEntity = useWorld((s) => s.openEntity)
  const addMembers = useGenealogy((s) => s.addMembers)
  const rel = useMemo(() => relativesOf(entities, entity.id), [entities, entity.id])
  const groups: Array<[string, string[]]> = [
    ['Pais', rel.parents],
    ['Cônjuges', rel.spouses],
    ['Irmãos', rel.siblings],
    ['Filhos', rel.children]
  ]
  return (
    <div className="grid gap-3 p-3">
      <div className="flex items-center gap-2">
        <EntityAvatar entity={entity} className="size-10" />
        <div className="min-w-0">
          <div className="truncate font-semibold">{entity.name}</div>
          {entity.summary && <div className="line-clamp-2 text-xs text-muted-foreground">{entity.summary}</div>}
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5">
        <Button size="sm" variant="outline" onClick={onOpen}>
          <PanelRight /> Ver ficha
        </Button>
        <Button size="sm" variant="outline" onClick={() => openEntity(entity.id)}>
          <BookOpen /> Abrir na Wiki
        </Button>
        <Button size="sm" variant="ghost" onClick={onRemove} title="Tira da árvore sem apagar a entidade nem as relações">
          <UserMinus /> Tirar da árvore
        </Button>
      </div>
      {groups.map(([label, ids]) =>
        ids.length === 0 ? null : (
          <section key={label} className="grid gap-1">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</h3>
            {ids.map((id) => {
              const e = entities.find((x) => x.id === id)
              if (!e) return null
              const here = inTree.has(id)
              return (
                <div key={id} className="flex items-center gap-2 rounded-md px-1 py-0.5 hover:bg-accent/60">
                  <button className="flex min-w-0 flex-1 items-center gap-2 text-left text-sm" onClick={() => (here ? onSelect(id) : undefined)} disabled={!here}>
                    <EntityAvatar entity={e} className="size-6" />
                    <span className={cn('truncate', !here && 'text-muted-foreground')}>{e.name}</span>
                  </button>
                  {!here && (
                    <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={() => addMembers([id])}>
                      <Plus /> Incluir
                    </Button>
                  )}
                </div>
              )
            })}
          </section>
        )
      )}
      {groups.every(([, ids]) => ids.length === 0) && <p className="text-xs text-muted-foreground">Sem parentes registrados. Arraste deste cartão até outro para criar um vínculo.</p>}
    </div>
  )
}

function TreeOverview({ memberIds, links, onSelect }: { memberIds: string[]; links: FamilyLink[]; onSelect: (id: string) => void }): JSX.Element {
  const tree = useGenealogy((s) => s.tree)!
  const renameTree = useGenealogy((s) => s.renameTree)
  const entities = useWorld((s) => s.entities)
  const count = (k: FamilyLink['kind']): number => links.filter((l) => l.kind === k).length
  const members = memberIds.map((id) => entities.find((e) => e.id === id)!).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
  return (
    <div className="grid gap-3 p-3">
      <label className="grid gap-1">
        <span className="text-xs font-medium text-muted-foreground">Nome da árvore</span>
        <Input value={tree.name} maxLength={100} onChange={(e) => renameTree(e.target.value)} />
      </label>
      <dl className="grid grid-cols-2 gap-2 text-center">
        {(
          [
            ['Membros', memberIds.length],
            ['Casais', count('spouse')],
            ['Filiações', count('parent')],
            ['Alianças', count('ally')]
          ] as const
        ).map(([k, v]) => (
          <div key={k} className="rounded-md border p-2">
            <dt className="text-[11px] text-muted-foreground">{k}</dt>
            <dd className="text-lg font-bold">{v}</dd>
          </div>
        ))}
      </dl>
      <section className="grid gap-0.5">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Membros</h3>
        {members.map((e) => (
          <button key={e.id} className="flex items-center gap-2 rounded-md px-1 py-0.5 text-left text-sm hover:bg-accent/60" onClick={() => onSelect(e.id)}>
            <EntityAvatar entity={e} className="size-6" />
            <span className="truncate">{e.name}</span>
          </button>
        ))}
      </section>
      <p className="text-xs text-muted-foreground">Dica: dois cliques num cartão abrem a ficha ao lado. Delete tira o personagem selecionado da árvore (a entidade continua na Wiki).</p>
    </div>
  )
}

export function GenealogyView(): JSX.Element {
  const index = useGenealogy((s) => s.index)
  const indexLoaded = useGenealogy((s) => s.indexLoaded)
  const activeTreeId = useGenealogy((s) => s.activeTreeId)
  const tree = useGenealogy((s) => s.tree)
  const loading = useGenealogy((s) => s.loading)
  const act = useGenealogy.getState
  const [newOpen, setNewOpen] = useState(false)
  const [listOpen, setListOpen] = useState(true)

  return (
    <div className="flex h-full">
      {listOpen && (
        <section aria-label="Lista de árvores" className="flex w-60 shrink-0 flex-col border-r">
          <div className="grid gap-2 border-b p-3">
            <h1 className="text-xl font-bold">Genealogia</h1>
            <Button size="sm" onClick={() => setNewOpen(true)}>
              <Plus /> Nova árvore
            </Button>
          </div>
          <ul className="min-h-0 flex-1 overflow-y-auto p-2">
            {indexLoaded && index.length === 0 && <li className="px-2 py-6 text-center text-sm text-muted-foreground">Nenhuma árvore ainda.</li>}
            {index.map((t) => (
              <ActionsContextMenu key={t.id} actions={treeActions(t)} title={t.name}>
              <li className={cn('group flex items-center rounded-md hover:bg-accent/60 data-[state=open]:bg-accent/60', t.id === activeTreeId && 'bg-accent')}>
                <button onClick={() => void act().openTree(t.id)} aria-current={t.id === activeTreeId ? 'true' : undefined} className="flex min-w-0 flex-1 items-center gap-2 p-2 text-left">
                  <GitFork className="size-4 shrink-0 rotate-180 text-muted-foreground" />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{t.name}</span>
                    <span className="block text-[11px] text-muted-foreground">{t.memberCount} membro(s)</span>
                  </span>
                </button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button aria-label={`Ações de ${t.name}`} className="mr-1 rounded p-1 text-muted-foreground opacity-0 hover:bg-accent group-hover:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100">
                      <MoreHorizontal className="size-4" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <ActionsDropdownItems actions={treeActions(t)} />
                  </DropdownMenuContent>
                </DropdownMenu>
              </li>
              </ActionsContextMenu>
            ))}
          </ul>
        </section>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        {tree && activeTreeId ? (
          <>
            <div className="flex items-center gap-2 border-b px-2 py-1.5">
              <Button variant="ghost" size="icon" aria-label={listOpen ? 'Ocultar lista de árvores' : 'Mostrar lista de árvores'} onClick={() => setListOpen((v) => !v)}>
                {listOpen ? <PanelLeftClose /> : <PanelLeftOpen />}
              </Button>
              <span className="truncate font-display font-bold">{tree.name || 'Sem nome'}</span>
            </div>
            <ReactFlowProvider key={activeTreeId}>
              <TreeCanvas />
            </ReactFlowProvider>
          </>
        ) : loading || !indexLoaded ? (
          <div className="flex flex-1 items-center justify-center text-muted-foreground">
            <Loader2 className="size-6 animate-spin" />
          </div>
        ) : (
          <div className="tactical-grid flex flex-1 flex-col items-center justify-center gap-3 text-center text-muted-foreground">
            <GitFork className="size-10 rotate-180" />
            <p className="max-w-md">{index.length > 0 ? 'Escolha uma árvore na lista.' : 'Monte casas, clãs e linhagens. Os vínculos são as relações de família das próprias entidades.'}</p>
            <Button onClick={() => setNewOpen(true)}>
              <Plus /> Nova árvore
            </Button>
          </div>
        )}
      </div>
      <NewTreeDialog open={newOpen} onOpenChange={setNewOpen} />
    </div>
  )
}
