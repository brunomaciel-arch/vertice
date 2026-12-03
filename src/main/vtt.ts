import { randomUUID } from 'node:crypto'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import type { Soundboard, VttScene, VttSceneMeta } from '@shared/types'
import { normalizeScene, normalizeSoundboard, sceneMeta } from '@shared/vtt-model'
import { UserError, pathExists, readJson, writeJsonAtomic } from './fs-utils'
import { indexVttScene, removeFromIndex } from './search-index'
import { moveToTrash } from './trash'
import { isWorldId, worldDir } from './worlds'

/* Persistence: vtt/<sceneId>.json (tactical and theater scenes) and vtt/_soundboard.json. */

const locks = new Map<string, Promise<unknown>>()
function withLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const previous = locks.get(key) ?? Promise.resolve()
  const run = previous.catch(() => undefined).then(fn)
  locks.set(key, run)
  return run
}

const vttDir = (worldId: string): string => path.join(worldDir(worldId), 'vtt')
function scenePath(worldId: string, sceneId: string): string {
  if (!isWorldId(sceneId)) throw new UserError('Identificador de cena inválido.')
  return path.join(vttDir(worldId), `${sceneId}.json`)
}

export async function listScenes(worldId: string): Promise<VttSceneMeta[]> {
  let files: string[] = []
  try {
    files = (await fs.readdir(vttDir(worldId))).filter((f) => f.endsWith('.json') && isWorldId(f.slice(0, -5)))
  } catch {
    return []
  }
  const out: VttSceneMeta[] = []
  for (const f of files) {
    const sid = f.slice(0, -5)
    try {
      out.push(sceneMeta(normalizeScene(await readJson(scenePath(worldId, sid)), sid)))
    } catch {
      /* unreadable files are skipped */
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
}

export async function createScene(worldId: string, input: Partial<VttScene>): Promise<VttScene> {
  const sid = randomUUID()
  const now = new Date().toISOString()
  const scene = normalizeScene({ ...input, createdAt: now, updatedAt: now }, sid)
  await fs.mkdir(vttDir(worldId), { recursive: true })
  await writeJsonAtomic(scenePath(worldId, sid), scene)
  await indexVttScene(worldId, scene)
  return scene
}

export async function readScene(worldId: string, sceneId: string): Promise<VttScene> {
  const file = scenePath(worldId, sceneId)
  if (!(await pathExists(file))) throw new UserError('Esta cena não existe mais.')
  return normalizeScene(await readJson(file), sceneId)
}

export function writeScene(worldId: string, sceneId: string, scene: VttScene): Promise<VttSceneMeta> {
  return withLock(`vtt:${worldId}:${sceneId}`, async () => {
    const file = scenePath(worldId, sceneId)
    const existing = (await pathExists(file)) ? await readJson<Partial<VttScene>>(file).catch(() => ({}) as Partial<VttScene>) : {}
    const clean = normalizeScene({ ...scene, createdAt: existing.createdAt ?? scene.createdAt }, sceneId)
    clean.updatedAt = new Date().toISOString()
    await writeJsonAtomic(file, clean)
    await indexVttScene(worldId, clean)
    return sceneMeta(clean)
  })
}

export function deleteScene(worldId: string, sceneId: string): Promise<void> {
  return withLock(`vtt:${worldId}:${sceneId}`, async () => {
    const file = scenePath(worldId, sceneId)
    if (await pathExists(file)) await moveToTrash(worldDir(worldId), file)
    await removeFromIndex(worldId, 'vtt', sceneId)
  })
}

const soundFile = (worldId: string): string => path.join(vttDir(worldId), '_soundboard.json')

export async function readSoundboard(worldId: string): Promise<Soundboard> {
  const file = soundFile(worldId)
  if (!(await pathExists(file))) return { schemaVersion: 1, tracks: [] }
  return normalizeSoundboard(await readJson(file).catch(() => ({})))
}

export function writeSoundboard(worldId: string, board: Soundboard): Promise<void> {
  return withLock(`sound:${worldId}`, async () => {
    await fs.mkdir(vttDir(worldId), { recursive: true })
    await writeJsonAtomic(soundFile(worldId), normalizeSoundboard(board))
  })
}
