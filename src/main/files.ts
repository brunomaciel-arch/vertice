import { dialog, shell, type BrowserWindow } from 'electron'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import type { AssetFile, AssetKind, AssetListing, ImportAssetsResult } from '@shared/types'
import { AUDIO_EXT, IMAGE_EXT, findOrphans, importAssetFile, isAllowedAssetExtension } from './assets'
import { UserError, isInside, slugify, toPosix, walkFiles } from './fs-utils'
import { moveToTrash } from './trash'
import { worldDir } from './worlds'

function kindOf(rel: string): AssetKind {
  const ext = path.extname(rel).toLowerCase()
  if (IMAGE_EXT.has(ext)) return 'image'
  if (AUDIO_EXT.has(ext)) return 'audio'
  if (ext === '.pdf') return 'pdf'
  return 'other'
}

/** Resolves a world-relative path ("assets/...") and guarantees it stays inside assets/. */
function resolveAsset(worldId: string, rel: string, allowRoot = false): string {
  const root = worldDir(worldId)
  const assetsRoot = path.join(root, 'assets')
  if (typeof rel !== 'string' || !rel.startsWith('assets')) throw new UserError('Caminho fora da pasta de arquivos.')
  const abs = path.resolve(root, rel)
  if (abs === assetsRoot && allowRoot) return abs
  if (!isInside(assetsRoot, abs)) throw new UserError('Caminho fora da pasta de arquivos.')
  return abs
}

async function collectFolders(dir: string, relDir: string, out: string[]): Promise<void> {
  let entries: import('node:fs').Dirent[]
  try {
    entries = await fs.readdir(dir, { withFileTypes: true })
  } catch {
    return
  }
  for (const e of entries) {
    if (!e.isDirectory() || e.isSymbolicLink()) continue
    const rel = `${relDir}/${e.name}`
    out.push(rel)
    await collectFolders(path.join(dir, e.name), rel, out)
  }
}

export async function listFiles(worldId: string): Promise<AssetListing> {
  const root = worldDir(worldId)
  const assetsRoot = path.join(root, 'assets')
  await fs.mkdir(assetsRoot, { recursive: true })

  const orphans = new Set((await findOrphans(worldId)).map((o) => o.path))
  const files: AssetFile[] = []
  await walkFiles(assetsRoot, async (rel, abs, size) => {
    if (rel.endsWith('.tmp')) return
    const stat = await fs.stat(abs)
    const full = `assets/${rel}`
    files.push({ path: full, size, modifiedAt: stat.mtime.toISOString(), kind: kindOf(rel), orphan: orphans.has(full) })
  })
  const folders: string[] = []
  await collectFolders(assetsRoot, 'assets', folders)
  files.sort((a, b) => a.path.localeCompare(b.path, 'pt-BR'))
  folders.sort((a, b) => a.localeCompare(b, 'pt-BR'))
  return { files, folders }
}

function subdirOf(worldId: string, folder: string): string {
  const abs = resolveAsset(worldId, folder || 'assets', true)
  return toPosix(path.relative(path.join(worldDir(worldId), 'assets'), abs))
}

export async function importPaths(worldId: string, folder: string, sources: string[]): Promise<ImportAssetsResult> {
  const subdir = subdirOf(worldId, folder)
  const imported: string[] = []
  let skipped = 0
  for (const src of sources) {
    try {
      const stat = await fs.stat(src)
      if (!stat.isFile() || !isAllowedAssetExtension(path.extname(src))) {
        skipped += 1
        continue
      }
      imported.push(await importAssetFile(worldId, src, subdir))
    } catch {
      skipped += 1
    }
  }
  return { imported, skipped }
}

export async function pickAndImport(
  win: BrowserWindow | null,
  worldId: string,
  folder: string
): Promise<ImportAssetsResult | null> {
  const options = {
    title: 'Importar arquivos para o mundo',
    properties: ['openFile' as const, 'multiSelections' as const],
    filters: [
      { name: 'Imagens, áudio, vídeo e PDF', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif', 'bmp', 'svg', 'mp3', 'ogg', 'wav', 'flac', 'm4a', 'aac', 'opus', 'mp4', 'webm', 'pdf', 'txt', 'md', 'csv'] }
    ]
  }
  const picked = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
  if (picked.canceled || picked.filePaths.length === 0) return null
  return importPaths(worldId, folder, picked.filePaths)
}

export async function pickAndImportImage(
  win: BrowserWindow | null,
  worldId: string,
  subdir: 'avatars' | 'images' | 'maps'
): Promise<string | null> {
  const options = {
    title: 'Escolher imagem',
    properties: ['openFile' as const],
    filters: [{ name: 'Imagens', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif', 'bmp'] }]
  }
  const picked = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
  if (picked.canceled || picked.filePaths.length === 0) return null
  return importAssetFile(worldId, picked.filePaths[0], subdir)
}

/** Audio for the soundboard: copied into assets/audio. */
export async function pickAndImportAudio(win: BrowserWindow | null, worldId: string): Promise<string[]> {
  const options = {
    title: 'Escolher áudio',
    properties: ['openFile' as const, 'multiSelections' as const],
    filters: [{ name: 'Áudio', extensions: ['mp3', 'ogg', 'wav', 'flac', 'm4a', 'aac', 'opus', 'weba'] }]
  }
  const picked = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
  if (picked.canceled) return []
  const out: string[] = []
  for (const file of picked.filePaths.slice(0, 50)) {
    if (!AUDIO_EXT.has(path.extname(file).toLowerCase())) throw new UserError('Escolha arquivos de áudio (MP3, OGG, WAV, FLAC, M4A, AAC, OPUS).')
    out.push(await importAssetFile(worldId, file, 'audio'))
  }
  return out
}

export async function createFolder(worldId: string, parent: string, name: string): Promise<string> {
  const parentAbs = resolveAsset(worldId, parent || 'assets', true)
  const clean = slugify(String(name ?? ''), 40)
  const abs = path.join(parentAbs, clean)
  if (!isInside(path.join(worldDir(worldId), 'assets'), abs)) throw new UserError('Nome de pasta inválido.')
  await fs.mkdir(abs, { recursive: true })
  return toPosix(path.relative(worldDir(worldId), abs))
}

export async function deleteFiles(worldId: string, paths: string[]): Promise<{ trashed: number; failed: number }> {
  let trashed = 0
  let failed = 0
  for (const rel of paths) {
    try {
      await moveToTrash(worldDir(worldId), resolveAsset(worldId, rel))
      trashed += 1
    } catch {
      failed += 1
    }
  }
  return { trashed, failed }
}

export async function revealFile(worldId: string, rel: string): Promise<void> {
  shell.showItemInFolder(resolveAsset(worldId, rel, true))
}

export async function openFile(worldId: string, rel: string): Promise<void> {
  // only media the app itself imports: a world received from someone else can never launch a program
  if (!isAllowedAssetExtension(path.extname(rel))) throw new UserError('Por segurança, só imagens, áudios, vídeos, PDFs e textos podem ser abertos daqui.')
  const error = await shell.openPath(resolveAsset(worldId, rel, true))
  if (error) throw new UserError('Não foi possível abrir o arquivo no programa padrão.')
}
