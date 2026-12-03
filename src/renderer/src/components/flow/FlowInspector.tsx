import { useMemo, useState } from 'react'
import { ArrowDown, ArrowRight, Crop, FilePlus2, Grid3x3, FileText, Link2, Paperclip, Plus, Trash2, Unlink } from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'
import type { FlowNote, NoteKind } from '@shared/types'
import { Button } from '@renderer/components/ui/button'
import { Input } from '@renderer/components/ui/input'
import { EntityPicker } from '@renderer/components/EntityPicker'
import { ReferenceDrawer } from '@renderer/components/ReferenceDrawer'
import { SyncedEditor } from '@renderer/components/SyncedEditor'
import { entityIdsOfNode } from '@renderer/lib/flow-entities'
import { isStateful, NOTE_COLORS, NOTE_KINDS, paletteColor, STATUS_LABEL, type FlowEdge, type FlowNode } from '@renderer/lib/flow-model'
import { EntityChip, extractMentionIds } from '@renderer/lib/mini-markdown'
import { assetUrl, cn } from '@renderer/lib/utils'
import { ImageFramingDialog, type FramingRequest } from '@renderer/components/ImageFramingDialog'
import { useApp } from '@renderer/store/app-store'
import { useFlow } from '@renderer/store/flow-store'
import { useWorld } from '@renderer/store/world-store'
import { useVtt } from '@renderer/store/vtt-store'
import { activateVttScene } from '@renderer/lib/vtt-sync'

type Slot = 'notesAbove' | 'notesBelow'
type Status = 'pending' | 'current' | 'done' | 'discarded'

function Section({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }): JSX.Element {
  return (
    <section className="grid gap-2 border-b p-4 last:border-b-0">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  )
}

function Swatches({ colors, value, onPick, label, titles }: { colors: string[]; value: string | undefined; onPick: (c: string) => void; label: string; titles?: string[] }): JSX.Element {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
      {colors.map((c, i) => (
        <button
          key={`${c}-${i}`}
          role="radio"
          aria-checked={value?.toLowerCase() === c.toLowerCase()}
          aria-label={titles?.[i] ?? c}
          title={titles?.[i] ?? c}
          onClick={() => onPick(c)}
          className={cn('size-6 rounded-full border-2 border-transparent transition-transform hover:scale-110', value?.toLowerCase() === c.toLowerCase() && 'border-foreground')}
          style={{ backgroundColor: c }}
        />
      ))}
    </div>
  )
}

function titleOf(n: FlowNode): string {
  if (n.type === 'scene' || n.type === 'check' || n.type === 'frame') return n.data.title || 'Sem título'
  if (n.type === 'image') return n.data.caption || 'Imagem'
  return 'Nota'
}

const KIND_NAME: Record<string, string> = { scene: 'Cena', check: 'Teste', note: 'Nota solta', frame: 'Grupo', image: 'Imagem' }

function NodeTitle({ node }: { node: FlowNode }): JSX.Element {
  const deleteNodes = useFlow((s) => s.deleteNodes)
  return (
    <div className="flex items-center justify-between border-b px-4 py-3">
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground">{KIND_NAME[node.type as string]}</p>
        <h2 className="truncate font-display text-lg font-bold">{titleOf(node)}</h2>
      </div>
      <Button variant="outline" size="sm" onClick={() => deleteNodes([node.id])}>
        <Trash2 /> Excluir
      </Button>
    </div>
  )
}

function StatusSection({ node }: { node: FlowNode }): JSX.Element | null {
  const setStatus = useFlow((s) => s.setStatus)
  if (!isStateful(node)) return null
  return (
    <Section title="Status operacional">
      <div className="grid grid-cols-2 gap-1.5">
        {(['pending', 'current', 'done', 'discarded'] as Status[]).map((s) => (
          <Button key={s} size="sm" variant={node.data.status === s ? 'default' : 'outline'} aria-pressed={node.data.status === s} onClick={() => setStatus(node.id, s)}>
            {STATUS_LABEL[s]}
          </Button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">Ao marcar "Atual", a cena que estava atual vira "Feita" e a conexão entre elas é marcada como percorrida.</p>
    </Section>
  )
}

function EntitiesSection({ node }: { node: FlowNode }): JSX.Element | null {
  const linkEntity = useFlow((s) => s.linkEntity)
  const unlinkEntity = useFlow((s) => s.unlinkEntity)
  const setDrawerEntity = useFlow((s) => s.setDrawerEntity)
  const entities = useWorld((s) => s.entities)
  if (!isStateful(node)) return null
  const exists = new Set(entities.map((e) => e.id))
  const all = entityIdsOfNode(node.data).filter((id) => exists.has(id))
  const texts = [node.data.title, ...node.data.notesAbove.map((n) => n.text), ...node.data.notesBelow.map((n) => n.text)]
  if (node.type === 'scene') texts.push(node.data.summary)
  else texts.push(node.data.condition, node.data.consequence)
  const mentioned = new Set(texts.flatMap((t) => extractMentionIds(t)))
  return (
    <Section
      title="Entidades da cena"
      action={
        <EntityPicker excludeIds={all} onPick={(id) => linkEntity(node.id, id)}>
          <Button variant="outline" size="sm">
            <Link2 /> Vincular
          </Button>
        </EntityPicker>
      }
    >
      {all.length === 0 ? (
        <p className="text-xs text-muted-foreground">Use @ nos textos ou "Vincular" para mostrar entidades como chips na cena.</p>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {all.map((id) => (
            <EntityChip key={id} id={id} onOpen={setDrawerEntity} onRemove={node.data.linkedEntityIds.includes(id) && !mentioned.has(id) ? () => unlinkEntity(node.id, id) : undefined} />
          ))}
        </div>
      )}
      <p className="text-xs text-muted-foreground">Chips com × foram vinculados à mão; os demais vêm das @menções.</p>
    </Section>
  )
}

/** Which VTT scene the node's "Ativar no VTT" button opens. */
function VttSection({ node }: { node: FlowNode }): JSX.Element | null {
  const scenes = useVtt((s) => s.index)
  const updateNodeData = useFlow((s) => s.updateNodeData)
  if (node.type !== 'scene') return null
  const linked = scenes.find((m) => m.id === node.data.vttSceneId)
  return (
    <Section title="Mesa virtual">
      <select aria-label="Cena do VTT" value={linked?.id ?? ''} onChange={(e) => updateNodeData(node.id, { vttSceneId: e.target.value || undefined })} className="h-9 rounded-md border border-input bg-card px-2 text-sm">
        <option value="">Nenhuma</option>
        {scenes.map((m) => (
          <option key={m.id} value={m.id}>
            {m.name}
          </option>
        ))}
      </select>
      <div className="flex gap-1.5">
        {linked && (
          <Button variant="outline" size="sm" onClick={() => activateVttScene(linked.id)}>
            <Grid3x3 /> Ativar no VTT
          </Button>
        )}
        <Button
          variant="outline"
          size="sm"
          onClick={async () => {
            if (node.type !== 'scene') return
            const created = await useVtt.getState().createScene({ name: node.data.title || 'Cena do fluxo' })
            if (created) updateNodeData(node.id, { vttSceneId: created.id })
          }}
        >
          <Plus /> Nova cena no VTT
        </Button>
      </div>
    </Section>
  )
}

function JournalSection({ node }: { node: FlowNode }): JSX.Element | null {
  const journal = useWorld((s) => s.journal)
  const createJournal = useWorld((s) => s.createJournal)
  const updateNodeData = useFlow((s) => s.updateNodeData)
  if (node.type !== 'scene') return null
  const sessions = journal.filter((m) => m.kind === 'session')
  const linked = sessions.find((m) => m.id === node.data.journalDocId)

  async function create(): Promise<void> {
    if (node.type !== 'scene') return
    const next = Math.max(0, ...sessions.map((s) => s.sessionNumber ?? 0)) + 1
    const created = await createJournal({ kind: 'session', title: `Cena: ${node.data.title || 'sem título'}`, sessionNumber: next })
    if (created) updateNodeData(node.id, { journalDocId: created.id })
  }

  return (
    <Section title="Registro no Diário">
      <select aria-label="Registro do Diário" value={linked?.id ?? ''} onChange={(e) => updateNodeData(node.id, { journalDocId: e.target.value || undefined })} className="h-9 rounded-md border border-input bg-card px-2 text-sm">
        <option value="">Nenhum</option>
        {sessions.map((m) => (
          <option key={m.id} value={m.id}>
            {m.sessionNumber !== undefined ? `#${m.sessionNumber} · ` : ''}
            {m.title}
          </option>
        ))}
      </select>
      <div className="flex gap-1.5">
        {linked && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              useWorld.getState().selectDoc('session', linked.id)
              useApp.getState().go('journal')
            }}
          >
            <FileText /> Abrir registro
          </Button>
        )}
        <Button variant="outline" size="sm" onClick={() => void create()}>
          <FilePlus2 /> Criar registro
        </Button>
      </div>
    </Section>
  )
}

function DockedNotesSection({ node }: { node: FlowNode }): JSX.Element | null {
  const worldId = useWorld((s) => s.worldId)!
  const { addDockedNote, updateDockedNote, removeDockedNote, detachNote } = useFlow(
    useShallow((s) => ({ addDockedNote: s.addDockedNote, updateDockedNote: s.updateDockedNote, removeDockedNote: s.removeDockedNote, detachNote: s.detachNote }))
  )
  const [editing, setEditing] = useState<string | null>(null)
  if (!isStateful(node)) return null

  const renderSlot = (slot: Slot, label: string): JSX.Element => (
    <div className="grid gap-2">
      <div className="flex items-center justify-between">
        <p className="text-xs font-medium text-muted-foreground">{label}</p>
        <Button variant="ghost" size="sm" onClick={() => addDockedNote(node.id, slot)}>
          <Plus /> Adicionar
        </Button>
      </div>
      {node.data[slot].map((note: FlowNote) => (
        <div key={note.id} className="grid gap-1.5 rounded-md border p-2" style={{ borderLeft: `4px solid ${note.color}` }}>
          <div className="flex items-center gap-1.5">
            <select aria-label="Tipo da nota" value={note.kind} onChange={(e) => updateDockedNote(node.id, slot, note.id, { kind: e.target.value as NoteKind })} className="h-7 flex-1 rounded-md border border-input bg-card px-1.5 text-xs">
              {NOTE_KINDS.map((k) => (
                <option key={k.value} value={k.value}>
                  {k.label}
                </option>
              ))}
            </select>
            <Button variant="ghost" size="sm" onClick={() => setEditing(editing === note.id ? null : note.id)} aria-expanded={editing === note.id}>
              {editing === note.id ? 'Fechar' : 'Editar'}
            </Button>
            <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Desacoplar nota" title="Desacoplar (vira nota solta no canvas)" onClick={() => detachNote(node.id, slot, note.id)}>
              <Unlink />
            </Button>
            <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Excluir nota" onClick={() => removeDockedNote(node.id, slot, note.id)}>
              <Trash2 />
            </Button>
          </div>
          <Swatches colors={NOTE_COLORS} value={note.color} label="Cor da nota" onPick={(c) => updateDockedNote(node.id, slot, note.id, { color: c })} />
          {editing === note.id && (
            <SyncedEditor
              key={note.id}
              onOpenEntity={(eid) => useFlow.getState().setDrawerEntity(eid)}
              worldId={worldId}
              value={note.text}
              onChange={(text) => updateDockedNote(node.id, slot, note.id, { text }, `note:${note.id}`)}
              placeholder="Pista, gatilho, tranca… use - [ ] para checklist"
              className="h-44"
            />
          )}
        </div>
      ))}
      {node.data[slot].length === 0 && <p className="text-xs text-muted-foreground">Nenhuma nota.</p>}
    </div>
  )

  return (
    <Section title="Notas acopladas">
      {renderSlot('notesAbove', 'Acima da cena')}
      {renderSlot('notesBelow', 'Abaixo da cena')}
      <p className="text-xs text-muted-foreground">Notas acopladas ficam dentro do cartão: movem junto com ele e nunca se separam no auto-layout.</p>
    </Section>
  )
}

function FollowPathSection({ node }: { node: FlowNode }): JSX.Element | null {
  const { edges, nodes, selectOnly } = useFlow(useShallow((s) => ({ edges: s.edges, nodes: s.nodes, selectOnly: s.selectOnly })))
  const out = edges.filter((e) => e.source === node.id)
  const incoming = edges.filter((e) => e.target === node.id)
  if (out.length === 0 && incoming.length === 0) return null
  const row = (e: FlowEdge, otherId: string, dir: 'out' | 'in'): JSX.Element => {
    const other = nodes.find((n) => n.id === otherId)
    return (
      <li key={`${dir}-${e.id}`} className="flex items-center gap-2 text-sm">
        {dir === 'in' && <ArrowRight className="size-3.5 rotate-180 text-muted-foreground" />}
        {e.label && <span className="rounded-sm bg-secondary px-1.5 py-px text-[11px]">{String(e.label)}</span>}
        <span className="min-w-0 flex-1 truncate">{other ? titleOf(other) : '—'}</span>
        {dir === 'out' && <ArrowRight className="size-3.5 text-muted-foreground" />}
        <Button variant="outline" size="sm" onClick={() => selectOnly(otherId)}>
          {dir === 'out' ? 'Seguir caminho' : 'Voltar'}
        </Button>
      </li>
    )
  }
  return (
    <Section title="Conexões">
      <ul className="grid gap-1.5">
        {out.map((e) => row(e, e.target, 'out'))}
        {incoming.map((e) => row(e, e.source, 'in'))}
      </ul>
    </Section>
  )
}

function CompactField({ label, nodeId, field, value, placeholder }: { label: string; nodeId: string; field: string; value: string; placeholder?: string }): JSX.Element {
  const worldId = useWorld((s) => s.worldId)!
  const updateNodeData = useFlow((s) => s.updateNodeData)
  return (
    <Section title={label}>
      <SyncedEditor
        key={`${nodeId}-${field}`}
        onOpenEntity={(eid) => useFlow.getState().setDrawerEntity(eid)}
        worldId={worldId}
        value={value}
        onChange={(md) => updateNodeData(nodeId, { [field]: md }, `${field}:${nodeId}`)}
        placeholder={placeholder}
        className="h-44"
      />
    </Section>
  )
}

function CheckDirectionSection({ id, direction }: { id: string; direction: 'bottom' | 'right' }): JSX.Element {
  const setCheckDirection = useFlow((s) => s.setCheckDirection)
  return (
    <Section title="Saídas Sucesso e Falha">
      <div role="radiogroup" aria-label="Direção das saídas" className="grid grid-cols-2 gap-1.5">
        <Button size="sm" role="radio" aria-checked={direction === 'bottom'} variant={direction === 'bottom' ? 'default' : 'outline'} onClick={() => setCheckDirection(id, 'bottom')}>
          <ArrowDown /> Para baixo
        </Button>
        <Button size="sm" role="radio" aria-checked={direction === 'right'} variant={direction === 'right' ? 'default' : 'outline'} onClick={() => setCheckDirection(id, 'right')}>
          <ArrowRight /> Para a direita
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">As conexões do teste se ajustam: as que saem dele passam a entrar pelo lado voltado para as saídas, e as que chegam vêm pelo lado oposto. "Organizar" também ajusta isso automaticamente.</p>
    </Section>
  )
}

function NodeInspector({ node }: { node: FlowNode }): JSX.Element {
  const palette = useFlow((s) => s.palette)
  const nodes = useFlow((s) => s.nodes)
  const updateNodeData = useFlow((s) => s.updateNodeData)
  const attachNote = useFlow((s) => s.attachNote)
  const [attachTo, setAttachTo] = useState('')
  const [attachSlot, setAttachSlot] = useState<Slot>('notesBelow')
  const targets = useMemo(() => nodes.filter(isStateful), [nodes])

  return (
    <>
      <NodeTitle node={node} />
      {node.type === 'scene' && (
        <>
          <Section title="Cor semântica">
            <Swatches
              colors={palette.map((p) => p.color)}
              titles={palette.map((p) => p.label)}
              value={paletteColor(palette, node.data.colorId)}
              label="Cor da cena"
              onPick={(c) => updateNodeData(node.id, { colorId: palette.find((p) => p.color === c)?.id ?? node.data.colorId })}
            />
            <p className="text-xs text-muted-foreground">{palette.find((p) => p.id === node.data.colorId)?.label}. Edite os nomes e cores em "Paleta" na barra do fluxo.</p>
          </Section>
          <CompactField label="Resumo narrativo" nodeId={node.id} field="summary" value={node.data.summary} placeholder="O que acontece aqui? Use @ para citar entidades." />
        </>
      )}
      {node.type === 'check' && (
        <>
          <Section title="Condição">
            <Input aria-label="Condição do teste" value={node.data.condition} maxLength={140} placeholder="Ex.: Percepção CD 14" onChange={(e) => updateNodeData(node.id, { condition: e.target.value }, `condition:${node.id}`)} />
          </Section>
          <CompactField label="Consequência" nodeId={node.id} field="consequence" value={node.data.consequence} placeholder="O que acontece em cada resultado? Use @ para citar entidades." />
          <CheckDirectionSection id={node.id} direction={node.data.outputDirection} />
        </>
      )}
      {node.type === 'note' && (
        <>
          <Section title="Tipo e cor">
            <select aria-label="Tipo da nota" value={node.data.kind} onChange={(e) => updateNodeData(node.id, { kind: e.target.value })} className="h-9 rounded-md border border-input bg-card px-2 text-sm">
              {NOTE_KINDS.map((k) => (
                <option key={k.value} value={k.value}>
                  {k.label}
                </option>
              ))}
            </select>
            <Swatches colors={NOTE_COLORS} value={node.data.color} label="Cor da nota" onPick={(c) => updateNodeData(node.id, { color: c })} />
          </Section>
          <CompactField label="Texto" nodeId={node.id} field="text" value={node.data.text} placeholder="Lembretes, regras de sessão… use - [ ] para checklist" />
          <Section title="Anexar a uma cena">
            <div className="grid grid-cols-2 gap-1.5">
              <select aria-label="Cena ou teste de destino" value={attachTo} onChange={(e) => setAttachTo(e.target.value)} className="h-9 rounded-md border border-input bg-card px-2 text-sm">
                <option value="">Escolher…</option>
                {targets.map((t) => (
                  <option key={t.id} value={t.id}>
                    {titleOf(t)}
                  </option>
                ))}
              </select>
              <select aria-label="Posição" value={attachSlot} onChange={(e) => setAttachSlot(e.target.value as Slot)} className="h-9 rounded-md border border-input bg-card px-2 text-sm">
                <option value="notesAbove">Acima</option>
                <option value="notesBelow">Abaixo</option>
              </select>
            </div>
            <Button variant="outline" size="sm" disabled={!attachTo} onClick={() => attachNote(node.id, attachTo, attachSlot)}>
              <Paperclip /> Acoplar nota
            </Button>
            <p className="text-xs text-muted-foreground">As conexões desta nota são removidas ao acoplar. Para soltar de novo, use "Desacoplar" no inspetor da cena.</p>
          </Section>
        </>
      )}
      {node.type === 'frame' && (
        <Section title="Cor do grupo">
          <Swatches colors={NOTE_COLORS} value={node.data.tint} label="Cor do grupo" onPick={(c) => updateNodeData(node.id, { tint: c })} />
          <p className="text-xs text-muted-foreground">Arraste um nó para dentro do grupo para incluí-lo. Mover o grupo (pelo título) move tudo que está dentro. Excluir o grupo mantém o conteúdo.</p>
        </Section>
      )}
      {node.type === 'image' && (
        <Section title="Imagem">
          <p className="break-all font-mono text-xs text-muted-foreground">{node.data.assetPath}</p>
          <ImageFramingButton node={node} />
          <Input aria-label="Legenda" value={node.data.caption} placeholder="Legenda (opcional)" onChange={(e) => updateNodeData(node.id, { caption: e.target.value }, `caption:${node.id}`)} />
        </Section>
      )}
      <StatusSection node={node} />
      <EntitiesSection node={node} />
      <JournalSection node={node} />
      <VttSection node={node} />
      <DockedNotesSection node={node} />
      <FollowPathSection node={node} />
    </>
  )
}

/** Opens the framing editor with the same proportions as the image node. */
function ImageFramingButton({ node }: { node: Extract<FlowNode, { type: 'image' }> }): JSX.Element {
  const worldId = useWorld((s) => s.worldId)
  const updateNodeData = useFlow((s) => s.updateNodeData)
  const [request, setRequest] = useState<FramingRequest | null>(null)
  const w = node.measured?.width ?? node.width ?? 240
  const h = (node.measured?.height ?? node.height ?? 180) - (node.data.caption ? 26 : 0)
  return (
    <>
      <Button
        variant="outline"
        size="sm"
        disabled={!worldId || !node.data.assetPath}
        onClick={() =>
          setRequest({
            title: 'Ajustar imagem do fluxo',
            src: assetUrl(worldId!, node.data.assetPath),
            framing: node.data.framing,
            aspect: `${Math.round(w)} / ${Math.max(20, Math.round(h))}`,
            fit: 'contain',
            onSave: (f) => updateNodeData(node.id, { framing: f })
          })
        }
      >
        <Crop /> Ajustar enquadramento
      </Button>
      <ImageFramingDialog request={request} onClose={() => setRequest(null)} />
    </>
  )
}

const EDGE_COLORS = ['#7d8aa6', '#06d6a0', '#ef476f', '#ffd166', '#4cc9f0', '#b385ff', '#f4a261']

function EdgeInspector({ edge }: { edge: FlowEdge }): JSX.Element {
  const nodes = useFlow((s) => s.nodes)
  const updateEdge = useFlow((s) => s.updateEdge)
  const deleteEdges = useFlow((s) => s.deleteEdges)
  const name = (id: string): string => {
    const n = nodes.find((x) => x.id === id)
    return n ? titleOf(n) : '—'
  }
  const data = edge.data!
  return (
    <>
      <div className="flex items-center justify-between border-b px-4 py-3">
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">Conexão</p>
          <h2 className="truncate font-display text-lg font-bold">
            {name(edge.source)} → {name(edge.target)}
          </h2>
        </div>
        <Button variant="outline" size="sm" onClick={() => deleteEdges([edge.id])}>
          <Trash2 /> Excluir
        </Button>
      </div>
      <Section title="Rótulo da escolha ou condição">
        <Input aria-label="Rótulo da conexão" value={typeof edge.label === 'string' ? edge.label : ''} maxLength={120} placeholder="Ex.: Usar Cartão Vermelho" onChange={(e) => updateEdge(edge.id, { label: e.target.value }, `label:${edge.id}`)} />
      </Section>
      <Section title="Cor">
        <Swatches colors={EDGE_COLORS} value={data.color ?? EDGE_COLORS[0]} label="Cor da conexão" onPick={(c) => updateEdge(edge.id, { data: { color: c === EDGE_COLORS[0] ? undefined : c } })} />
      </Section>
      <Section title="Estilo da linha">
        <div role="radiogroup" aria-label="Estilo da linha" className="grid grid-cols-2 gap-1.5">
          {(
            [
              ['curve', 'Curva suave'],
              ['orthogonal', 'Ortogonal']
            ] as const
          ).map(([value, label]) => (
            <Button key={value} size="sm" role="radio" aria-checked={data.lineStyle === value} variant={data.lineStyle === value ? 'default' : 'outline'} onClick={() => updateEdge(edge.id, { data: { lineStyle: value } })}>
              {label}
            </Button>
          ))}
        </div>
      </Section>
      <Section title="Registro da mesa">
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={data.traveled} onChange={(e) => updateEdge(edge.id, { data: { traveled: e.target.checked } })} className="size-4 accent-[hsl(var(--primary))]" />
          O grupo seguiu este caminho
        </label>
        <p className="text-xs text-muted-foreground">Caminhos percorridos ficam tracejados e animados no canvas.</p>
      </Section>
    </>
  )
}

/** Right panel: reference drawer when an entity is open, otherwise the inspector of the selected node or edge. */
export function FlowInspector(): JSX.Element | null {
  const drawerEntityId = useFlow((s) => s.drawerEntityId)
  const selectedNodes = useFlow(useShallow((s) => s.nodes.filter((n) => n.selected)))
  const selectedEdges = useFlow(useShallow((s) => s.edges.filter((e) => e.selected)))

  if (drawerEntityId) return <ReferenceDrawer entityId={drawerEntityId} onNavigate={(id) => useFlow.getState().setDrawerEntity(id)} onClose={() => useFlow.getState().setDrawerEntity(null)} />
  const single = selectedNodes.length === 1 && selectedEdges.length === 0 ? selectedNodes[0] : null
  const edge = selectedEdges.length === 1 && selectedNodes.length === 0 ? selectedEdges[0] : null
  if (!single && !edge) return null
  return (
    <aside aria-label="Inspetor" className="w-[340px] shrink-0 overflow-y-auto border-l bg-card/60">
      {single ? <NodeInspector key={single.id} node={single} /> : edge ? <EdgeInspector key={edge.id} edge={edge} /> : null}
    </aside>
  )
}
