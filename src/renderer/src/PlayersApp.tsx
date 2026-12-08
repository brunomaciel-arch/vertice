import { useEffect, useMemo, useRef, useState } from 'react'
import { Logo } from '@renderer/components/Logo'
import { SceneReconciler } from '@renderer/lib/vtt-reconcile'
import type { PlayersMessage, PlayersTable, TrailStroke, VttScene, VttView } from '@shared/types'
import { TheaterStage, VttStage, type Ping } from '@renderer/components/vtt/VttStage'
import { cn } from '@renderer/lib/utils'

/** Fits a world rectangle inside the window (letterboxed). */
export function fitView(view: VttView, w: number, h: number): { x: number; y: number; z: number } {
  const z = Math.min(w / view.w, h / view.h)
  return { z, x: w / 2 - (view.x + view.w / 2) * z, y: h / 2 - (view.y + view.h / 2) * z }
}

/**
 * Players window (second screen). No GM panel: it only draws what the GM window sends through IPC.
 * F11 or a double click toggles full screen.
 */
export default function PlayersApp(): JSX.Element {
  const [worldId, setWorldId] = useState<string | null>(null)
  const [scene, setScene] = useState<VttScene | null>(null)
  const [blackout, setBlackout] = useState(false)
  const [view, setView] = useState<VttView | null>(null)
  const [pings, setPings] = useState<Ping[]>([])
  const [ruler, setRuler] = useState<{ points: number[]; label: string } | null>(null)
  const [trails, setTrails] = useState<TrailStroke[]>([])
  const [table, setTable] = useState<PlayersTable>({ trackers: [], icons: {} })
  const [size, setSize] = useState({ w: window.innerWidth, h: window.innerHeight })
  const [hint, setHint] = useState(true)
  const boxRef = useRef<HTMLDivElement>(null)
  // unchanged parts of each new copy keep their identity (only what changed is redrawn)
  const reconciler = useRef(new SceneReconciler())
  const tableJson = useRef('')

  useEffect(() => {
    document.title = 'Vértice — Jogadores'
    document.documentElement.classList.add('dark')
    const off = window.api.vtt.onMessage((m: PlayersMessage) => {
      if (m.type === 'scene') {
        setWorldId(m.worldId)
        setScene(reconciler.current.apply(m.scene))
        setBlackout(m.blackout)
        if (m.table) {
          const json = JSON.stringify(m.table)
          if (json !== tableJson.current) {
            tableJson.current = json
            setTable(m.table)
          }
        }
      } else if (m.type === 'camera') setView(m.view)
      else if (m.type === 'ping') {
        const id = globalThis.crypto.randomUUID()
        setPings((p) => [...p, { id, x: m.x, y: m.y, color: m.color }])
        setTimeout(() => setPings((p) => p.filter((x) => x.id !== id)), 2600)
      } else if (m.type === 'ruler') setRuler(m.points ? { points: m.points, label: m.label } : null)
      else if (m.type === 'trail') setTrails(m.trails)
    })
    window.api.vtt.playersReady()
    const onResize = (): void => setSize({ w: window.innerWidth, h: window.innerHeight })
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'F11') {
        e.preventDefault()
        window.api.vtt.toggleFullscreen()
      }
    }
    window.addEventListener('resize', onResize)
    window.addEventListener('keydown', onKey)
    const t = setTimeout(() => setHint(false), 5000)
    return () => {
      off()
      window.removeEventListener('resize', onResize)
      window.removeEventListener('keydown', onKey)
      clearTimeout(t)
    }
  }, [])

  const cam = useMemo(() => {
    const v = view ?? scene?.playersView ?? (scene && scene.mapWidth > 0 ? { x: 0, y: 0, w: scene.mapWidth, h: scene.mapHeight } : { x: -500, y: -300, w: 1000, h: 600 })
    return fitView(v, size.w, size.h)
  }, [view, scene, size])

  const ini = scene?.initiative
  const current = ini && ini.entries.length > 0 ? ini.entries[Math.min(ini.turn, ini.entries.length - 1)] : null

  return (
    <div ref={boxRef} className="relative h-screen w-screen overflow-hidden bg-black text-white" onDoubleClick={() => window.api.vtt.toggleFullscreen()}>
      {!worldId || !scene ? (
        <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-white/60">
          <Logo className="mb-2 size-16 opacity-90" />
          <p className="font-display text-2xl font-bold text-white/80">Vértice</p>
          <p>Aguardando o mestre abrir uma cena na Mesa virtual…</p>
        </div>
      ) : scene.mode === 'theater' ? (
        <TheaterStage worldId={worldId} scene={scene} viewer="players" />
      ) : (
        <VttStage worldId={worldId} scene={scene} viewer="players" cam={cam} size={size} ruler={ruler} pings={pings} trails={trails} currentTokenId={current?.tokenId ?? null} conditionIcons={table.icons} />
      )}
      {scene && scene.mode === 'tactical' && ini && ini.entries.length > 0 && (
        <aside aria-label="Iniciativa" className="absolute right-3 top-3 w-56 rounded-lg bg-black/70 p-2 text-sm backdrop-blur">
          <p className="mb-1 px-1 text-xs font-semibold uppercase tracking-wide text-white/60">Rodada {ini.round}</p>
          <ol className="grid gap-0.5">
            {ini.entries.map((e, i) => (
              <li key={e.id} className={cn('flex items-center gap-2 rounded px-2 py-1', i === ini.turn ? 'bg-amber-400 font-bold text-black' : 'text-white/90')}>
                <span className="w-6 text-right tabular-nums">{e.value}</span>
                <span className="truncate">{e.name}</span>
              </li>
            ))}
          </ol>
        </aside>
      )}
      {scene && table.trackers.length > 0 && (
        <aside aria-label="Contadores" className="absolute left-3 top-3 grid w-56 gap-1.5 rounded-lg bg-black/70 p-2 text-sm backdrop-blur">
          {table.trackers.map((t) => (
            <div key={t.id} data-player-tracker={t.name} className="rounded px-2 py-1">
              <div className="flex items-baseline gap-2">
                <span className="min-w-0 flex-1 truncate text-xs font-semibold uppercase tracking-wide text-white/70">{t.name}</span>
                <span className={cn('font-display text-xl font-bold tabular-nums', t.kind === 'countdown' && t.value === 0 ? 'text-red-400' : 'text-amber-300')}>
                  {t.kind === 'countdown' ? `${t.value}/${t.max}` : t.value}
                </span>
              </div>
              {t.kind === 'countdown' && t.max <= 24 && (
                <div className="mt-1 flex gap-0.5" aria-hidden="true">
                  {Array.from({ length: t.max }, (_, i) => (
                    <span key={i} className={cn('h-1.5 flex-1 rounded-full', i < t.value ? 'bg-amber-300' : 'bg-white/15')} />
                  ))}
                </div>
              )}
            </div>
          ))}
        </aside>
      )}
      <div className={cn('pointer-events-none absolute inset-0 bg-black transition-opacity duration-700', blackout ? 'opacity-100' : 'opacity-0')} />
      {hint && <p className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded bg-black/70 px-3 py-1 text-xs text-white/70">F11 ou dois cliques: tela cheia</p>}
    </div>
  )
}
