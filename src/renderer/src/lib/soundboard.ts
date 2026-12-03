import { toast } from 'sonner'
import { create } from 'zustand'
import type { SoundTrack } from '@shared/types'
import { assetUrl } from '@renderer/lib/utils'

/*
 * Local soundboard. Audio plays in the GM window (the computer connected to the table speakers; a Discord screen
 * share of the app carries it too). Music and ambience loop; effects can overlap.
 */

interface SoundState {
  playing: Record<string, boolean>
  master: number
  setMaster: (v: number) => void
}

export const useSound = create<SoundState>()((set) => ({
  playing: {},
  master: 0.8,
  setMaster: (v) => {
    set({ master: v })
    for (const [id, a] of loops) a.volume = clampVol((volumes.get(id) ?? 1) * v)
  }
}))

const loops = new Map<string, HTMLAudioElement>()
const volumes = new Map<string, number>()
const clampVol = (v: number): number => Math.min(1, Math.max(0, v))
const mark = (id: string, on: boolean): void => useSound.setState((s) => ({ playing: { ...s.playing, [id]: on } }))

export function playTrack(worldId: string, track: SoundTrack): void {
  const master = useSound.getState().master
  if (track.kind === 'effect' && !track.loop) {
    const a = new Audio(assetUrl(worldId, track.path))
    a.volume = clampVol(track.volume * master)
    void a.play().catch(() => toast.error(`Não foi possível tocar "${track.name}".`))
    return
  }
  stopTrack(track.id)
  // only one music track at a time: starting a song stops the previous one
  if (track.kind === 'music') for (const id of [...loops.keys()]) if (musicIds.has(id)) stopTrack(id)
  const a = new Audio(assetUrl(worldId, track.path))
  a.loop = track.loop
  a.volume = clampVol(track.volume * master)
  volumes.set(track.id, track.volume)
  loops.set(track.id, a)
  if (track.kind === 'music') musicIds.add(track.id)
  a.addEventListener('ended', () => {
    loops.delete(track.id)
    mark(track.id, false)
  })
  mark(track.id, true)
  void a.play().catch(() => {
    loops.delete(track.id)
    mark(track.id, false)
    toast.error(`Não foi possível tocar "${track.name}". O arquivo existe em Arquivos?`)
  })
}

const musicIds = new Set<string>()

export function stopTrack(id: string): void {
  const a = loops.get(id)
  if (a) {
    a.pause()
    a.src = ''
    loops.delete(id)
  }
  musicIds.delete(id)
  mark(id, false)
}

export function setTrackVolume(id: string, volume: number): void {
  volumes.set(id, volume)
  const a = loops.get(id)
  if (a) a.volume = clampVol(volume * useSound.getState().master)
}

export function stopAll(): void {
  for (const id of [...loops.keys()]) stopTrack(id)
}
