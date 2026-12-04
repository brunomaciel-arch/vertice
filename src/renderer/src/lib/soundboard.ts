import { toast } from 'sonner'
import { create } from 'zustand'
import type { SoundTrack } from '@shared/types'
import { assetUrl } from '@renderer/lib/utils'

/*
 * Local soundboard. Audio plays in the GM window (the computer connected to the table speakers; a Discord screen
 * share of the app carries it too). Music plays one at a time; ambience and effects add up.
 *
 * The buttons follow what the audio element really does: "loading" until sound comes out, then "playing",
 * "paused" (position kept) or stopped (no entry). Position and length feed the progress bar.
 */

export type TrackStatus = 'loading' | 'playing' | 'paused'
export interface TrackState {
  status: TrackStatus
  /** Seconds. */
  time: number
  /** Seconds; 0 while unknown. */
  duration: number
}

interface SoundState {
  tracks: Record<string, TrackState>
  master: number
  setMaster: (v: number) => void
}

export const useSound = create<SoundState>()((set) => ({
  tracks: {},
  master: 0.8,
  setMaster: (v) => {
    set({ master: v })
    for (const [id, a] of players) a.volume = clampVol((volumes.get(id) ?? 1) * v)
  }
}))

const players = new Map<string, HTMLAudioElement>()
const volumes = new Map<string, number>()
const musicIds = new Set<string>()
const clampVol = (v: number): number => Math.min(1, Math.max(0, v))

const patch = (id: string, p: Partial<TrackState>): void =>
  useSound.setState((s) => {
    const cur = s.tracks[id]
    if (!cur) return s
    return { tracks: { ...s.tracks, [id]: { ...cur, ...p } } }
  })
const drop = (id: string): void =>
  useSound.setState((s) => {
    if (!(id in s.tracks)) return s
    const next = { ...s.tracks }
    delete next[id]
    return { tracks: next }
  })

/** Starts a track from the beginning, or resumes it where it was paused. */
export function playTrack(worldId: string, track: SoundTrack): void {
  const existing = players.get(track.id)
  if (existing) {
    // paused (or still loading): resume
    patch(track.id, { status: 'loading' })
    void existing.play().catch(() => patch(track.id, { status: 'paused' }))
    return
  }
  // only one music track at a time: starting a song stops the previous one
  if (track.kind === 'music') for (const id of [...musicIds]) stopTrack(id)
  const a = new Audio(assetUrl(worldId, track.path))
  a.loop = track.loop
  a.preload = 'auto'
  a.volume = clampVol(track.volume * useSound.getState().master)
  volumes.set(track.id, track.volume)
  players.set(track.id, a)
  if (track.kind === 'music') musicIds.add(track.id)
  useSound.setState((s) => ({ tracks: { ...s.tracks, [track.id]: { status: 'loading', time: 0, duration: 0 } } }))

  const alive = (): boolean => players.get(track.id) === a
  a.addEventListener('playing', () => alive() && patch(track.id, { status: 'playing' }))
  a.addEventListener('waiting', () => alive() && patch(track.id, { status: 'loading' }))
  a.addEventListener('pause', () => alive() && !a.ended && patch(track.id, { status: 'paused' }))
  a.addEventListener('timeupdate', () => alive() && patch(track.id, { time: a.currentTime }))
  const setDuration = (): void => {
    if (alive() && Number.isFinite(a.duration)) patch(track.id, { duration: a.duration })
  }
  a.addEventListener('loadedmetadata', setDuration)
  a.addEventListener('durationchange', setDuration)
  a.addEventListener('ended', () => {
    if (alive()) stopTrack(track.id)
  })
  void a.play().catch(() => {
    if (!alive()) return
    stopTrack(track.id)
    toast.error(`Não foi possível tocar "${track.name}". O arquivo existe em Arquivos?`)
  })
}

/** Pauses, keeping the position. */
export function pauseTrack(id: string): void {
  const a = players.get(id)
  if (!a) return
  a.pause()
  patch(id, { status: 'paused', time: a.currentTime })
}

/** Stops and forgets the position. */
export function stopTrack(id: string): void {
  const a = players.get(id)
  players.delete(id)
  musicIds.delete(id)
  if (a) {
    a.pause()
    a.removeAttribute('src')
    a.load()
  }
  drop(id)
}

export function seekTrack(id: string, seconds: number): void {
  const a = players.get(id)
  if (!a || !Number.isFinite(seconds)) return
  const max = Number.isFinite(a.duration) ? a.duration : seconds
  a.currentTime = Math.max(0, Math.min(seconds, max))
  patch(id, { time: a.currentTime })
}

export function setTrackLoop(id: string, loop: boolean): void {
  const a = players.get(id)
  if (a) a.loop = loop
}

export function setTrackVolume(id: string, volume: number): void {
  volumes.set(id, volume)
  const a = players.get(id)
  if (a) a.volume = clampVol(volume * useSound.getState().master)
}

export function stopAll(): void {
  for (const id of [...players.keys()]) stopTrack(id)
}

/** 83 → "1:23"; 3723 → "1:02:03". */
export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00'
  const s = Math.floor(seconds)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = String(s % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`
}
