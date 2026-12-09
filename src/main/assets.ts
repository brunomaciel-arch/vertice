import { BrowserWindow, dialog, shell } from 'electron'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import type {
  OrphanFile,
  StorageCategory,
  StorageCategoryKey,
  StorageReport,
  TrashOrphansResult
} from '@shared/types'
import { UserError, isInside, slugify, toPosix, walkFiles, withRetry } from './fs-utils'
import { worldDir } from './worlds'

export const IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.avif', '.bmp', '.svg'])
export const AUDIO_EXT = new Set(['.mp3', '.ogg', '.wav', '.flac', '.m4a', '.aac', '.opus', '.weba'])
export const IMAGE_FILTER_EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif', 'bmp']
const MAX_COVER_BYTES = 30 * 1024 * 1024

/* ------------------------------------------------------------------ */
/* Picked files: images chosen in a native dialog, referenced by token */
/* so the renderer never sends arbitrary disk paths to the main process */
/* ------------------------------------------------------------------ */

const picks = new Map<string, string>()

export function registerPick(absPath: string): string {
  const token = randomUUID()
  picks.set(token, absPath)
  if (picks.size > 50) picks.delete(picks.keys().next().value as string)
  return token
}

export const resolvePick = (token: string): string | undefined => picks.get(token)

/* ------------------------------------------------------------------ */
/* vault-asset:// protocol resolution                                  */
/* ------------------------------------------------------------------ */

export function resolveAssetRequest(host: string, rel: string): string {
  if (host === 'picked') {
    const picked = picks.get(rel)
    if (!picked) throw new Error('unknown pick')
    return picked
  }
  const root = worldDir(host)
  const assetsRoot = path.join(root, 'assets')
  const abs = path.resolve(root, rel)
  if (!isInside(assetsRoot, abs)) throw new Error('outside assets')
  return abs
}

/* ------------------------------------------------------------------ */
/* Import into /assets                                                 */
/* ------------------------------------------------------------------ */

const IMAGE_ONLY_SUBDIRS = new Set(['covers', 'avatars', 'images', 'maps'])
/** Map images are usually large, high-resolution files. */
const MAX_MAP_BYTES = 150 * 1024 * 1024
export const ALLOWED_ASSET_EXT = new Set([
  ...IMAGE_EXT,
  ...AUDIO_EXT,
  '.mp4',
  '.webm',
  '.pdf',
  '.txt',
  '.md',
  '.csv'
])

export const isAllowedAssetExtension = (ext: string): boolean => ALLOWED_ASSET_EXT.has(ext.toLowerCase())

/* ------------------------------------------------------------------ */
/* Files with the same name                                            */
/* ------------------------------------------------------------------ */

/** What to do when a file with the same name is already in the Files. */
export type DuplicateChoice = 'both' | 'original'
export type DuplicateAsker = (info: { name: string; existing: string; identical: boolean }) => Promise<DuplicateChoice>

/**
 * Asks with a dialog. With several files at once, "Fazer o mesmo para os próximos" answers the rest.
 * `verb` changes the wording for moves ("mover") instead of imports.
 */
export function duplicateAsker(win: BrowserWindow | null, several: boolean, verb: 'import' | 'move' = 'import'): DuplicateAsker {
  let remembered: DuplicateChoice | null = null
  return async ({ name, existing, identical }) => {
    if (remembered) return remembered
    const parent = win ?? BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0] ?? null
    const options: Electron.MessageBoxOptions = {
      type: 'question',
      title: 'Arquivo com o mesmo nome',
      message: `Já existe um arquivo chamado "${path.posix.basename(existing)}" nos Arquivos.`,
      detail:
        `Onde está: ${existing.replace(/^assets\/?/, 'Arquivos/')}\n` +
        (identical ? 'Os dois têm exatamente o mesmo conteúdo.' : 'O conteúdo é diferente.') +
        (verb === 'import'
          ? `\n\nManter os dois: o novo entra com outro nome (ex.: ${name.replace(/(\.[^.]+)$/, '-2$1')}).\nFicar só com o original: o novo não é copiado e o original é usado no lugar dele.`
          : `\n\nManter os dois: o arquivo movido ganha outro nome (ex.: ${name.replace(/(\.[^.]+)$/, '-2$1')}).\nNão mover: o arquivo fica onde está.`),
      buttons: verb === 'import' ? ['Manter os dois', 'Ficar só com o original'] : ['Manter os dois', 'Não mover'],
      defaultId: 0,
      cancelId: 1,
      noLink: true,
      ...(several ? { checkboxLabel: 'Fazer o mesmo para os próximos arquivos repetidos' } : {})
    }
    const r = parent ? await dialog.showMessageBox(parent, options) : await dialog.showMessageBox(options)
    const choice: DuplicateChoice = r.response === 0 ? 'both' : 'original'
    if (several && r.checkboxChecked) remembered = choice
    return choice
  }
}

/** Old imports had a random suffix ("mapa-3f9a1c.png"), duplicates kept get "-2", "-3"…: all are the same name. */
const sameNameRe = (base: string, ext: string): RegExp => new RegExp(`^${base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:-[0-9a-f]{6}|-\\d{1,2})?${ext.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i')

/** A file of the Files with the same name (any folder; the destination folder first). */
export async function findSameName(worldId: string, fileName: string, preferDir: string, except?: string): Promise<string | null> {
  const ext = path.extname(fileName).toLowerCase()
  const re = sameNameRe(fileName.slice(0, fileName.length - ext.length), ext)
  const hits: string[] = []
  await walkFiles(path.join(worldDir(worldId), 'assets'), (rel) => {
    const full = `assets/${rel}`
    if (full !== except && !rel.endsWith('.tmp') && re.test(path.posix.basename(rel))) hits.push(full)
  })
  if (hits.length === 0) return null
  // the exact name before its "-2"/old-suffix variants, the destination folder before the others
  const rank = (h: string): number => (path.posix.basename(h).toLowerCase() === fileName.toLowerCase() ? 0 : 2) + (path.posix.dirname(h) === preferDir ? 0 : 1)
  return hits.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))[0]
}

async function sameContent(a: string, b: string): Promise<boolean> {
  const [sa, sb] = await Promise.all([fs.stat(a), fs.stat(b)])
  if (sa.size !== sb.size) return false
  if (sa.size > 200 * 1024 * 1024) return false
  const hash = async (f: string): Promise<string> => createHash('sha1').update(await fs.readFile(f)).digest('hex')
  return (await hash(a)) === (await hash(b))
}

/** A free name in a folder: "mapa.png", then "mapa-2.png", "mapa-3.png"… */
export async function freeName(dir: string, base: string, ext: string): Promise<string> {
  for (let n = 1; n < 1000; n++) {
    const name = n === 1 ? `${base}${ext}` : `${base}-${n}${ext}`
    try {
      await fs.access(path.join(dir, name))
    } catch {
      return name
    }
  }
  return `${base}-${randomBytes(3).toString('hex')}${ext}`
}

/**
 * Copies a file into <world>/assets/<subdir>/ and returns its relative (posix) path.
 * subdir is relative to assets/ ('' for the root) and may be nested ('maps/regioes').
 * When the Files already have a file with that name, `ask` decides: keep both, or use the original
 * (its path is returned and nothing is copied). `ask: null` always keeps both (internal copies).
 */
export async function importAssetFile(worldId: string, srcAbs: string, subdir: string, opts: { ask?: DuplicateAsker | null } = {}): Promise<string> {
  return (await importAsset(worldId, srcAbs, subdir, opts)).path
}

/** importAssetFile, also telling whether the original was reused instead of copying. */
export async function importAsset(worldId: string, srcAbs: string, subdir: string, opts: { ask?: DuplicateAsker | null } = {}): Promise<{ path: string; reused: boolean }> {
  const stat = await fs.stat(srcAbs)
  if (!stat.isFile()) throw new UserError('O item selecionado não é um arquivo.')
  const ext = path.extname(srcAbs).toLowerCase()
  if (IMAGE_ONLY_SUBDIRS.has(subdir)) {
    if (!IMAGE_EXT.has(ext) || ext === '.svg') throw new UserError('Escolha uma imagem PNG, JPG, WEBP, GIF, AVIF ou BMP.')
    const limit = subdir === 'maps' ? MAX_MAP_BYTES : MAX_COVER_BYTES
    if (stat.size > limit) throw new UserError(`A imagem passa de ${Math.round(limit / 1024 / 1024)} MB. Escolha uma menor.`)
  } else if (!ALLOWED_ASSET_EXT.has(ext)) {
    throw new UserError(`Tipo de arquivo não suportado (${ext || 'sem extensão'}).`)
  }
  // a file picked from this world's own Files is used where it is (no copy, no duplicate question)
  const assetsRoot = path.join(worldDir(worldId), 'assets')
  const realSrc = await fs.realpath(srcAbs).catch(() => srcAbs)
  const realRoot = await fs.realpath(assetsRoot).catch(() => assetsRoot)
  if (isInside(realRoot, realSrc) && realSrc !== realRoot) return { path: toPosix(path.relative(path.dirname(realRoot), realSrc)), reused: true }
  const base = slugify(path.basename(srcAbs, path.extname(srcAbs))) || 'arquivo'
  const destDir = path.join(worldDir(worldId), 'assets', subdir)
  if (subdir && !isInside(path.join(worldDir(worldId), 'assets'), destDir)) throw new UserError('Pasta de destino inválida.')
  const relDir = subdir ? `assets/${subdir}` : 'assets'
  const ask = opts.ask === undefined ? duplicateAsker(null, false) : opts.ask
  if (ask) {
    const existing = await findSameName(worldId, `${base}${ext}`, relDir)
    if (existing) {
      const identical = await sameContent(srcAbs, path.join(worldDir(worldId), existing)).catch(() => false)
      if ((await ask({ name: `${base}${ext}`, existing, identical })) === 'original') return { path: existing, reused: true }
    }
  }
  await fs.mkdir(destDir, { recursive: true })
  const fileName = await freeName(destDir, base, ext)
  const dest = path.join(destDir, fileName)
  const tmp = `${dest}.tmp`
  try {
    await fs.copyFile(srcAbs, tmp)
    await withRetry(() => fs.rename(tmp, dest))
  } catch (e) {
    await fs.rm(tmp, { force: true }).catch(() => undefined)
    throw e
  }
  return { path: `${relDir}/${fileName}`, reused: false }
}

/* ------------------------------------------------------------------ */
/* Storage report                                                      */
/* ------------------------------------------------------------------ */

const CATEGORY_LABELS: Record<StorageCategoryKey, string> = {
  wiki: 'Wiki, Diário e Cronos',
  images: 'Imagens',
  maps: 'Mapas e cenas',
  audio: 'Áudio',
  sheetsFlows: 'Fluxos e Fichas',
  other: 'Outros (PDFs etc.)'
}

export function classify(rel: string): StorageCategoryKey {
  if (rel === 'world.json' || rel === 'entities.json' || rel.startsWith('wiki/') || rel.startsWith('journal/')) {
    return 'wiki'
  }
  if (rel.startsWith('flows/') || rel.startsWith('sheets/') || rel === 'rolls.json') return 'sheetsFlows'
  if (rel.startsWith('vtt/') || rel.startsWith('maps/') || rel.startsWith('assets/maps/')) return 'maps'
  if (rel === 'chronos.json' || rel.startsWith('genealogy/')) return 'wiki'
  if (rel.startsWith('assets/')) {
    const ext = path.extname(rel).toLowerCase()
    if (IMAGE_EXT.has(ext)) return 'images'
    if (AUDIO_EXT.has(ext)) return 'audio'
  }
  return 'other'
}

export async function storageReport(worldId: string): Promise<StorageReport> {
  const root = worldDir(worldId)
  const totals = new Map<StorageCategoryKey, { bytes: number; files: number }>()
  for (const key of Object.keys(CATEGORY_LABELS) as StorageCategoryKey[]) totals.set(key, { bytes: 0, files: 0 })

  let totalBytes = 0
  let totalFiles = 0
  await walkFiles(root, (rel, _abs, size) => {
    if (rel.endsWith('.tmp')) return
    const bucket = totals.get(classify(rel))!
    bucket.bytes += size
    bucket.files += 1
    totalBytes += size
    totalFiles += 1
  })

  const categories: StorageCategory[] = [...totals.entries()].map(([key, v]) => ({
    key,
    label: CATEGORY_LABELS[key],
    bytes: v.bytes,
    files: v.files
  }))
  return { worldId, totalBytes, totalFiles, categories, scannedAt: new Date().toISOString() }
}

/* ------------------------------------------------------------------ */
/* Orphan detection                                                    */
/* ------------------------------------------------------------------ */

/** Asset references are always written as "assets/<path>" using forward slashes. */
const SAFE_NAME = /^assets\/[A-Za-z0-9._\-/]+$/
const SAFE_REF = /assets\/[A-Za-z0-9._\-/]+/g
const TEXT_FILE = /\.(json|md|markdown|txt)$/i
const MAX_TEXT_BYTES = 50 * 1024 * 1024

export async function findOrphans(worldId: string): Promise<OrphanFile[]> {
  const root = worldDir(worldId)
  const assets: OrphanFile[] = []
  const textFiles: string[] = []

  await walkFiles(root, (rel, abs, size) => {
    if (rel.startsWith('assets/')) {
      if (!rel.endsWith('.tmp')) assets.push({ path: rel, bytes: size })
    } else if (!rel.startsWith('.trash/') && TEXT_FILE.test(rel) && size <= MAX_TEXT_BYTES) {
      textFiles.push(abs)
    }
  })
  if (assets.length === 0) return []

  const needsCorpus = assets.some((a) => !SAFE_NAME.test(a.path))
  const refs = new Set<string>()
  const corpus: string[] = []
  for (const file of textFiles) {
    const text = await fs.readFile(file, 'utf8')
    for (const match of text.matchAll(SAFE_REF)) refs.add(match[0].replace(/\.+$/, ''))
    if (needsCorpus) corpus.push(text)
  }
  const corpusText = needsCorpus ? corpus.join('\n') : ''

  const orphans = assets.filter((a) => {
    if (SAFE_NAME.test(a.path)) return !refs.has(a.path)
    return !(corpusText.includes(a.path) || corpusText.includes(encodeURI(a.path)))
  })
  return orphans.sort((a, b) => b.bytes - a.bytes)
}

export async function trashOrphans(worldId: string, requested: string[]): Promise<TrashOrphansResult> {
  const root = worldDir(worldId)
  const want = new Set(requested)
  // Re-scan so that a file referenced in the meantime is never removed.
  const current = (await findOrphans(worldId)).filter((o) => want.has(o.path))
  let trashed = 0
  let failed = 0
  let freedBytes = 0
  for (const orphan of current) {
    const abs = path.resolve(root, orphan.path)
    if (!isInside(path.join(root, 'assets'), abs)) {
      failed += 1
      continue
    }
    try {
      await shell.trashItem(abs)
      trashed += 1
      freedBytes += orphan.bytes
    } catch {
      failed += 1
    }
  }
  return { trashed, failed, freedBytes }
}

const PASTE_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif'])

/** Saves image bytes (a pasted screenshot, for example) into assets/<subdir>/. */
export async function saveImageBuffer(worldId: string, subdir: string, ext: string, bytes: Uint8Array): Promise<string> {
  const clean = ext.startsWith('.') ? ext.toLowerCase() : `.${ext.toLowerCase()}`
  if (!PASTE_EXT.has(clean)) throw new UserError('Formato de imagem não suportado.')
  if (!(bytes instanceof Uint8Array) || bytes.byteLength === 0) throw new UserError('Imagem vazia.')
  if (bytes.byteLength > MAX_COVER_BYTES) throw new UserError('A imagem passa de 30 MB.')
  if (!IMAGE_ONLY_SUBDIRS.has(subdir)) throw new UserError('Pasta de destino inválida.')
  const fileName = `colada-${randomBytes(4).toString('hex')}${clean}`
  const destDir = path.join(worldDir(worldId), 'assets', subdir)
  await fs.mkdir(destDir, { recursive: true })
  const dest = path.join(destDir, fileName)
  const tmp = `${dest}.tmp`
  try {
    await fs.writeFile(tmp, bytes)
    await withRetry(() => fs.rename(tmp, dest))
  } catch (e) {
    await fs.rm(tmp, { force: true }).catch(() => undefined)
    throw e
  }
  return `assets/${subdir}/${fileName}`
}
