import { ZipArchive } from 'archiver'
import { app, dialog, type BrowserWindow } from 'electron'
import { randomUUID } from 'node:crypto'
import { createWriteStream, promises as fs } from 'node:fs'
import path from 'node:path'
import type { ExportResult, ImportResult } from '@shared/types'
import { UserError, pathExists, readJson, slugify, walkFiles, withRetry } from './fs-utils'
import { safeUnzip } from './safe-unzip'
import { ALLOWED_ASSET_EXT } from './assets'
import { worldsRoot } from './vault'
import { ensureWorldDirs, isWorldId, readWorld, reassignWorldId, worldDir } from './worlds'

/** Everything a world folder holds: its JSON/Markdown data plus the media types the app imports. */
const WORLD_FILE_EXT = new Set(['.json', '.md', ...ALLOWED_ASSET_EXT])

export async function exportWorld(win: BrowserWindow | null, worldId: string): Promise<ExportResult> {
  const meta = await readWorld(worldId)
  const stamp = new Date().toISOString().slice(0, 10)
  const defaultName = `${slugify(meta.name, 50)}-${stamp}.zip`
  const options = {
    title: 'Exportar mundo completo',
    defaultPath: path.join(app.getPath('documents'), defaultName),
    filters: [{ name: 'Arquivo ZIP', extensions: ['zip'] }]
  }
  const picked = win ? await dialog.showSaveDialog(win, options) : await dialog.showSaveDialog(options)
  if (picked.canceled || !picked.filePath) return { canceled: true }

  const target = picked.filePath.toLowerCase().endsWith('.zip') ? picked.filePath : `${picked.filePath}.zip`
  const partial = `${target}.part`
  const archive = new ZipArchive({ zlib: { level: 6 } })
  const output = createWriteStream(partial)

  try {
    await new Promise<void>((resolve, reject) => {
      output.on('close', resolve)
      output.on('error', reject)
      archive.on('error', reject)
      archive.on('warning', (err) => {
        if ((err as NodeJS.ErrnoException).code !== 'ENOENT') reject(err)
      })
      archive.pipe(output)
      // plain files only (walkFiles skips symbolic links), without temp files and the trash
      walkFiles(worldDir(worldId), (rel, abs) => {
        if (rel.endsWith('.tmp') || rel === '.trash' || rel.startsWith('.trash/')) return
        archive.file(abs, { name: rel })
      })
        .then(() => archive.finalize())
        .catch(reject)
    })
    await withRetry(() => fs.rename(partial, target))
  } catch (e) {
    await fs.rm(partial, { force: true }).catch(() => undefined)
    throw e
  }
  return { canceled: false, filePath: target, bytes: archive.pointer() }
}

/** Finds the folder that holds world.json: the extraction root or its single top-level folder. */
async function locateWorldRoot(extracted: string): Promise<string> {
  if (await pathExists(path.join(extracted, 'world.json'))) return extracted
  const children = (await fs.readdir(extracted, { withFileTypes: true })).filter(
    (e) => e.isDirectory() && e.name !== '__MACOSX'
  )
  if (children.length === 1) {
    const candidate = path.join(extracted, children[0].name)
    if (await pathExists(path.join(candidate, 'world.json'))) return candidate
  }
  throw new UserError('Este .zip não parece ser um mundo exportado pelo Vértice (world.json não encontrado).')
}

export async function importWorld(win: BrowserWindow | null): Promise<ImportResult> {
  const options = {
    title: 'Importar mundo (.zip)',
    properties: ['openFile' as const],
    filters: [{ name: 'Arquivo ZIP', extensions: ['zip'] }]
  }
  const picked = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
  if (picked.canceled || picked.filePaths.length === 0) return { canceled: true }

  const staging = path.join(worldsRoot(), `.tmp-import-${randomUUID()}`)
  try {
    await fs.mkdir(staging, { recursive: true })
    await safeUnzip(picked.filePaths[0], staging, { allowExt: WORLD_FILE_EXT })

    const root = await locateWorldRoot(staging)
    let originalId: unknown
    let originalName = 'Mundo importado'
    try {
      const raw = await readJson<{ id?: unknown; name?: unknown }>(path.join(root, 'world.json'))
      originalId = raw.id
      if (typeof raw.name === 'string' && raw.name.trim()) originalName = raw.name
    } catch {
      throw new UserError('O world.json dentro do .zip está corrompido.')
    }

    const keepId = isWorldId(originalId) && !(await pathExists(worldDir(originalId)))
    const finalId = keepId ? (originalId as string) : randomUUID()
    const now = new Date().toISOString()
    const meta = await reassignWorldId(root, finalId, {
      ...(keepId ? {} : { name: `${originalName} (importado)`.slice(0, 80), createdAt: now }),
      archived: false,
      updatedAt: now
    })
    await ensureWorldDirs(root)
    await withRetry(() => fs.rename(root, worldDir(finalId)))
    return { canceled: false, world: meta, duplicated: !keepId }
  } finally {
    await fs.rm(staging, { recursive: true, force: true }).catch(() => undefined)
  }
}
