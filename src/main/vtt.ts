import { app, dialog, type BrowserWindow } from 'electron'
import { randomUUID } from 'node:crypto'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import type { ExportResult, Soundboard, TableProfile, TableSettings, VttScene, VttSceneMeta } from '@shared/types'
import { CONDITION_NAME_MAX, MAX_ENTRIES, newTable, normalizeProfile, normalizeTable } from '@shared/table-model'
import { normalizeScene, normalizeSoundboard, sceneMeta } from '@shared/vtt-model'
import { UserError, pathExists, readJson, slugify, writeJsonAtomic } from './fs-utils'
import { indexVttScene, removeFromIndex } from './search-index'
import { moveToTrash } from './trash'
import { isWorldId, worldDir } from './worlds'
import { listEntities } from './entities'
import { listSheets, readSheet } from './sheets'

/* Persistence: vtt/<sceneId>.json (tactical and theater scenes), vtt/_soundboard.json and vtt/_table.json. */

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
  // a file that exists but cannot be read right now (antivirus, sync tool) must not look like an empty list:
  // the next save would replace the saved tracks. Try again, then report it instead.
  for (let attempt = 0; ; attempt++) {
    try {
      return normalizeSoundboard(await readJson(file))
    } catch (e) {
      if (e instanceof SyntaxError) {
        // damaged file: keep a copy, start an empty list
        await fs.copyFile(file, `${file}.danificado-${Date.now()}`).catch(() => undefined)
        return { schemaVersion: 1, tracks: [] }
      }
      if (attempt >= 2) throw new UserError('Não foi possível ler a lista de sons deste mundo. Tente abrir a aba Sons de novo.')
      await new Promise((r) => setTimeout(r, 200))
    }
  }
}

export function writeSoundboard(worldId: string, board: Soundboard): Promise<void> {
  return withLock(`sound:${worldId}`, async () => {
    await fs.mkdir(vttDir(worldId), { recursive: true })
    await writeJsonAtomic(soundFile(worldId), normalizeSoundboard(board))
  })
}

/* ---------------------------- Configurações de Mesa ---------------------------- */

const tableFile = (worldId: string): string => path.join(vttDir(worldId), '_table.json')

/**
 * Conditions used to live in the sheets ("Condições" block). The first time a world opens its table settings,
 * the condition names found in its sheets join the default profile, and the conditions that were on for the
 * characters linked to a sheet stay on for their tokens.
 */
async function migrateFromSheets(worldId: string, table: TableSettings): Promise<TableSettings> {
  const profile = table.profiles[0]
  const known = new Set(profile.entries.filter((e) => e.kind === 'condition').map((e) => e.name.toLocaleLowerCase('pt-BR')))
  const activeBySheet = new Map<string, string[]>()
  for (const meta of await listSheets(worldId).catch(() => [])) {
    const doc = await readSheet(worldId, meta.id).catch(() => null)
    if (!doc) continue
    const active: string[] = []
    for (const b of doc.blocks) {
      if (b.type !== 'conditions') continue
      for (const it of b.items) {
        const name = it.name.trim().slice(0, CONDITION_NAME_MAX)
        if (!name) continue
        if (it.active) active.push(name)
        const k = name.toLocaleLowerCase('pt-BR')
        if (known.has(k) || profile.entries.length >= MAX_ENTRIES) continue
        known.add(k)
        profile.entries.push({ id: randomUUID(), kind: 'condition', name, icon: '', description: it.description })
      }
    }
    if (active.length) activeBySheet.set(meta.id, active)
  }
  if (activeBySheet.size)
    for (const e of await listEntities(worldId).catch(() => [])) {
      const active = e.linkedSheetId ? activeBySheet.get(e.linkedSheetId) : undefined
      if (active) table.entityConditions[e.id] = [...new Set(active)].slice(0, 20)
    }
  return table
}

export function readTable(worldId: string): Promise<TableSettings> {
  return withLock(`table:${worldId}`, async () => {
    const file = tableFile(worldId)
    if (await pathExists(file)) return normalizeTable(await readJson(file).catch(() => ({})))
    const table = normalizeTable(await migrateFromSheets(worldId, newTable()))
    await fs.mkdir(vttDir(worldId), { recursive: true })
    await writeJsonAtomic(file, table)
    return table
  })
}

export function writeTable(worldId: string, table: TableSettings): Promise<void> {
  return withLock(`table:${worldId}`, async () => {
    await fs.mkdir(vttDir(worldId), { recursive: true })
    await writeJsonAtomic(tableFile(worldId), normalizeTable(table))
  })
}

/** A profile as a .json file, to carry a game's reference and trackers to another world or another person. */
export async function exportTableProfile(win: BrowserWindow | null, profile: TableProfile): Promise<ExportResult> {
  const clean = normalizeProfile(profile)
  const options = {
    title: 'Exportar perfil de Mesa',
    defaultPath: path.join(app.getPath('documents'), `${slugify(clean.name, 60) || 'perfil'}.mesa.json`),
    filters: [{ name: 'Perfil de Mesa', extensions: ['json'] }]
  }
  const picked = win ? await dialog.showSaveDialog(win, options) : await dialog.showSaveDialog(options)
  if (picked.canceled || !picked.filePath) return { canceled: true }
  const target = picked.filePath.toLowerCase().endsWith('.json') ? picked.filePath : `${picked.filePath}.json`
  const content = JSON.stringify({ format: 'vertice-table-profile', version: 1, profile: clean }, null, 2)
  await fs.writeFile(target, content, 'utf8')
  return { canceled: false, filePath: target, bytes: Buffer.byteLength(content) }
}

export async function importTableProfile(win: BrowserWindow | null): Promise<TableProfile | null> {
  const options = { title: 'Importar perfil de Mesa', properties: ['openFile' as const], filters: [{ name: 'Perfil de Mesa', extensions: ['json'] }] }
  const picked = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
  if (picked.canceled || picked.filePaths.length === 0) return null
  const file = picked.filePaths[0]
  const stat = await fs.stat(file)
  if (stat.size > 5 * 1024 * 1024) throw new UserError('Arquivo grande demais para um perfil de Mesa.')
  let raw: unknown
  try {
    raw = JSON.parse(await fs.readFile(file, 'utf8'))
  } catch {
    throw new UserError('Esse arquivo não é um perfil de Mesa válido.')
  }
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  if (r.format !== 'vertice-table-profile' || !r.profile) throw new UserError('Esse arquivo não é um perfil de Mesa do Vértice.')
  // fresh ids: importing the same file twice gives two profiles
  const p = normalizeProfile({ ...(r.profile as object), id: undefined })
  return { ...p, entries: p.entries.map((e) => ({ ...e, id: randomUUID() })), trackers: p.trackers.map((t) => ({ ...t, id: randomUUID() })) }
}
