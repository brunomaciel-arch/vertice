import { randomUUID } from 'node:crypto'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import type { RollRecord, RollSegment, SheetCreateInput, SheetDoc, SheetMeta } from '@shared/types'
import { normalizeSheetDoc } from '@shared/sheet-model'
import { UserError, pathExists, readJson, writeJsonAtomic } from './fs-utils'
import { indexSheet, removeFromIndex } from './search-index'
import { moveToTrash } from './trash'
import { isWorldId, worldDir } from './worlds'

/* Persistence: sheets/<id>.json (sheets and templates) and rolls.json (roll history). */

const locks = new Map<string, Promise<unknown>>()
function withLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const previous = locks.get(key) ?? Promise.resolve()
  const run = previous.catch(() => undefined).then(fn)
  locks.set(key, run)
  return run
}

const sheetsDir = (worldId: string): string => path.join(worldDir(worldId), 'sheets')
function sheetPath(worldId: string, sheetId: string): string {
  if (!isWorldId(sheetId)) throw new UserError('Identificador de ficha inválido.')
  return path.join(sheetsDir(worldId), `${sheetId}.json`)
}

const meta = (d: SheetDoc): SheetMeta => ({ id: d.id, name: d.name, kind: d.kind, category: d.category, blockCount: d.blocks.length, updatedAt: d.updatedAt })

export async function listSheets(worldId: string): Promise<SheetMeta[]> {
  let files: string[] = []
  try {
    files = (await fs.readdir(sheetsDir(worldId))).filter((f) => f.endsWith('.json') && isWorldId(f.slice(0, -5)))
  } catch {
    return []
  }
  const out: SheetMeta[] = []
  for (const f of files) {
    const sid = f.slice(0, -5)
    try {
      out.push(meta(normalizeSheetDoc(await readJson(sheetPath(worldId, sid)), sid)))
    } catch {
      /* unreadable files are skipped */
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
}

export async function createSheet(worldId: string, input: SheetCreateInput): Promise<SheetDoc> {
  const sid = randomUUID()
  const doc = normalizeSheetDoc(input, sid)
  await fs.mkdir(sheetsDir(worldId), { recursive: true })
  await writeJsonAtomic(sheetPath(worldId, sid), doc)
  await indexSheet(worldId, doc)
  return doc
}

export async function readSheet(worldId: string, sheetId: string): Promise<SheetDoc> {
  const file = sheetPath(worldId, sheetId)
  if (!(await pathExists(file))) throw new UserError('Esta ficha não existe mais.')
  return normalizeSheetDoc(await readJson(file), sheetId)
}

export function writeSheet(worldId: string, sheetId: string, doc: SheetDoc): Promise<SheetMeta> {
  return withLock(`sheet:${worldId}:${sheetId}`, async () => {
    const file = sheetPath(worldId, sheetId)
    const existing = (await pathExists(file)) ? await readJson<Partial<SheetDoc>>(file).catch(() => ({}) as Partial<SheetDoc>) : {}
    const clean = normalizeSheetDoc({ ...doc, createdAt: existing.createdAt ?? doc.createdAt }, sheetId)
    clean.updatedAt = new Date().toISOString()
    await writeJsonAtomic(file, clean)
    await indexSheet(worldId, clean)
    return meta(clean)
  })
}

export function deleteSheet(worldId: string, sheetId: string): Promise<void> {
  return withLock(`sheet:${worldId}:${sheetId}`, async () => {
    const file = sheetPath(worldId, sheetId)
    if (await pathExists(file)) await moveToTrash(worldDir(worldId), file)
    await removeFromIndex(worldId, 'sheet', sheetId)
  })
}

/* ================================ Rolls ================================ */

export const MAX_ROLLS = 500
const rollsFile = (worldId: string): string => path.join(worldDir(worldId), 'rolls.json')

function normalizeSegments(v: unknown): RollSegment[] {
  if (!Array.isArray(v)) return []
  const out: RollSegment[] = []
  for (const s of v.slice(0, 200)) {
    if (!s || typeof s !== 'object') continue
    const o = s as Record<string, unknown>
    if (typeof o.text === 'string') out.push({ text: o.text.slice(0, 400) })
    else if (o.dice && typeof o.dice === 'object') {
      const d = o.dice as Record<string, unknown>
      const rolls = (Array.isArray(d.rolls) ? d.rolls : []).slice(0, 1000).map((r) => {
        const x = (r ?? {}) as Record<string, unknown>
        return { value: Number(x.value) || 0, kept: x.kept !== false, ...(x.exploded ? { exploded: true } : {}), ...(typeof x.success === 'boolean' ? { success: x.success } : {}) }
      })
      out.push({
        dice: {
          notation: String(d.notation ?? '').slice(0, 60),
          sides: Number(d.sides) || 0,
          rolls,
          value: Number(d.value) || 0,
          ...(typeof d.successes === 'number' ? { successes: d.successes } : {})
        }
      })
    }
  }
  return out
}

function normalizeRoll(raw: unknown): RollRecord | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  if (typeof r.notation !== 'string' || !Number.isFinite(r.total)) return null
  return {
    id: typeof r.id === 'string' && r.id.length <= 64 ? r.id : randomUUID(),
    at: typeof r.at === 'string' ? r.at : new Date().toISOString(),
    label: String(r.label ?? '').slice(0, 120),
    notation: r.notation.slice(0, 400),
    total: r.total as number,
    segments: normalizeSegments(r.segments),
    tone: r.tone === 'good' || r.tone === 'bad' ? r.tone : 'neutral',
    ...(typeof r.outcome === 'string' ? { outcome: r.outcome.slice(0, 120) } : {}),
    ...(typeof r.sheetId === 'string' && isWorldId(r.sheetId) ? { sheetId: r.sheetId } : {}),
    ...(typeof r.sheetName === 'string' ? { sheetName: r.sheetName.slice(0, 120) } : {})
  }
}

/** Newest first. */
export async function listRolls(worldId: string): Promise<RollRecord[]> {
  const file = rollsFile(worldId)
  if (!(await pathExists(file))) return []
  try {
    const raw = await readJson<unknown>(file)
    const list = Array.isArray(raw) ? raw : Array.isArray((raw as { rolls?: unknown }).rolls) ? (raw as { rolls: unknown[] }).rolls : []
    return list.map(normalizeRoll).filter((r): r is RollRecord => r !== null).slice(0, MAX_ROLLS)
  } catch {
    return []
  }
}

export function appendRolls(worldId: string, records: RollRecord[]): Promise<void> {
  return withLock(`rolls:${worldId}`, async () => {
    const clean = (Array.isArray(records) ? records : []).map(normalizeRoll).filter((r): r is RollRecord => r !== null)
    if (clean.length === 0) return
    const current = await listRolls(worldId)
    const known = new Set(current.map((r) => r.id))
    const merged = [...clean.filter((r) => !known.has(r.id)).reverse(), ...current].slice(0, MAX_ROLLS)
    await writeJsonAtomic(rollsFile(worldId), { schemaVersion: 1, rolls: merged })
  })
}

export function clearRolls(worldId: string, sheetId?: string): Promise<void> {
  return withLock(`rolls:${worldId}`, async () => {
    const keep = sheetId ? (await listRolls(worldId)).filter((r) => r.sheetId !== sheetId) : []
    await writeJsonAtomic(rollsFile(worldId), { schemaVersion: 1, rolls: keep })
  })
}
