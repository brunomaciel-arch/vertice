import { dialog, shell, type BrowserWindow } from 'electron'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import type { AssetFile, AssetKind, AssetListing, ImportAssetsResult, MoveFilesResult } from '@shared/types'
import { AUDIO_EXT, IMAGE_EXT, duplicateAsker, findOrphans, freeName, importAsset, importAssetFile, isAllowedAssetExtension } from './assets'
import { UserError, isInside, slugify, toPosix, walkFiles, withRetry } from './fs-utils'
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

export async function importPaths(worldId: string, folder: string, sources: string[], win: BrowserWindow | null = null): Promise<ImportAssetsResult> {
  const subdir = subdirOf(worldId, folder)
  const imported: string[] = []
  let skipped = 0
  let kept = 0
  const ask = duplicateAsker(win, sources.length > 1)
  for (const src of sources) {
    try {
      const stat = await fs.stat(src)
      if (!stat.isFile() || !isAllowedAssetExtension(path.extname(src))) {
        skipped += 1
        continue
      }
      const r = await importAsset(worldId, src, subdir, { ask })
      if (r.reused) kept += 1
      else imported.push(r.path)
    } catch {
      skipped += 1
    }
  }
  return { imported, skipped, kept }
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
  return importPaths(worldId, folder, picked.filePaths, win)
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
  return importAssetFile(worldId, picked.filePaths[0], subdir, { ask: duplicateAsker(win, false) })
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
  const ask = duplicateAsker(win, picked.filePaths.length > 1)
  for (const file of picked.filePaths.slice(0, 50)) {
    if (!AUDIO_EXT.has(path.extname(file).toLowerCase())) throw new UserError('Escolha arquivos de áudio (MP3, OGG, WAV, FLAC, M4A, AAC, OPUS).')
    out.push(await importAssetFile(worldId, file, 'audio', { ask }))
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

/* ------------------------------------------------------------------ */
/* Moving files between folders                                        */
/* ------------------------------------------------------------------ */

const TEXT_FILE = /\.(json|md|markdown|txt)$/i
const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * Rewrites every reference to the moved files (pages, sheets, scenes, flows, the world cover…): they are all
 * plain "assets/<path>" strings in the world's text files.
 */
async function rewriteReferences(worldId: string, moves: Array<{ from: string; to: string }>): Promise<number> {
  const root = worldDir(worldId)
  const files: string[] = []
  await walkFiles(root, (rel, abs, size) => {
    if (!rel.startsWith('assets/') && !rel.startsWith('.trash/') && TEXT_FILE.test(rel) && size <= 50 * 1024 * 1024) files.push(abs)
  })
  const rules = moves.flatMap(({ from, to }) => {
    const pairs: Array<[RegExp, string]> = [[new RegExp(`${escapeRe(from)}(?![A-Za-z0-9._\\-/])`, 'g'), to]]
    if (encodeURI(from) !== from) pairs.push([new RegExp(`${escapeRe(encodeURI(from))}(?![A-Za-z0-9._\\-/%])`, 'g'), encodeURI(to)])
    return pairs
  })
  let changed = 0
  for (const abs of files) {
    const text = await fs.readFile(abs, 'utf8')
    if (!moves.some((m) => text.includes(m.from) || text.includes(encodeURI(m.from)))) continue
    let next = text
    for (const [re, to] of rules) next = next.replace(re, to)
    if (next === text) continue
    const tmp = `${abs}.${process.pid}.move.tmp`
    await fs.writeFile(tmp, next, 'utf8')
    await withRetry(() => fs.rename(tmp, abs))
    changed += 1
  }
  return changed
}

export async function moveFiles(win: BrowserWindow | null, worldId: string, paths: string[], targetFolder: string): Promise<MoveFilesResult> {
  const root = worldDir(worldId)
  const targetAbs = resolveAsset(worldId, targetFolder || 'assets', true)
  const st = await fs.stat(targetAbs).catch(() => null)
  if (!st?.isDirectory()) throw new UserError('Pasta de destino não encontrada.')
  const targetRel = toPosix(path.relative(root, targetAbs))
  const ask = duplicateAsker(win, paths.length > 1, 'move')
  const moved: Array<{ from: string; to: string }> = []
  let skipped = 0
  for (const rel of paths.slice(0, 500)) {
    try {
      const srcAbs = resolveAsset(worldId, rel)
      if (!(await fs.stat(srcAbs)).isFile() || path.posix.dirname(rel) === targetRel) {
        skipped += 1
        continue
      }
      const fileName = path.basename(srcAbs)
      const ext = path.extname(fileName)
      let name = fileName
      if (await fs.access(path.join(targetAbs, fileName)).then(() => true, () => false)) {
        if ((await ask({ name: fileName, existing: `${targetRel}/${fileName}`, identical: false })) === 'original') {
          skipped += 1
          continue
        }
        name = await freeName(targetAbs, fileName.slice(0, fileName.length - ext.length), ext)
      }
      await withRetry(() => fs.rename(srcAbs, path.join(targetAbs, name)))
      moved.push({ from: toPosix(path.relative(root, srcAbs)), to: `${targetRel}/${name}` })
    } catch {
      skipped += 1
    }
  }
  const updatedFiles = moved.length ? await rewriteReferences(worldId, moved) : 0
  return { moved, skipped, updatedFiles }
}
