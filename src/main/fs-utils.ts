import { promises as fs } from 'node:fs'
import { randomBytes } from 'node:crypto'
import path from 'node:path'

const RETRYABLE = new Set(['EPERM', 'EBUSY', 'EACCES', 'EMFILE', 'ENFILE', 'UNKNOWN'])

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

/** Retries transient errors (antivirus / OneDrive briefly locking a file on Windows). */
export async function withRetry<T>(fn: () => Promise<T>, attempts = 7): Promise<T> {
  let lastError: unknown
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn()
    } catch (e) {
      lastError = e
      const code = (e as NodeJS.ErrnoException).code
      if (!code || !RETRYABLE.has(code) || i === attempts - 1) throw e
      await sleep(40 * 2 ** i)
    }
  }
  throw lastError
}

/** Atomic write: write to a .tmp sibling, fsync, then rename over the target. */
export async function writeFileAtomic(filePath: string, data: string | Buffer): Promise<void> {
  await fs.mkdir(path.dirname(filePath), { recursive: true })
  const tmp = `${filePath}.${randomBytes(4).toString('hex')}.tmp`
  let handle: Awaited<ReturnType<typeof fs.open>> | undefined
  try {
    handle = await fs.open(tmp, 'w')
    await handle.writeFile(data)
    await handle.sync()
    await handle.close()
    handle = undefined
    await withRetry(() => fs.rename(tmp, filePath))
  } catch (e) {
    await handle?.close().catch(() => undefined)
    await fs.rm(tmp, { force: true }).catch(() => undefined)
    throw e
  }
}

export async function writeJsonAtomic(filePath: string, value: unknown): Promise<void> {
  await writeFileAtomic(filePath, JSON.stringify(value, null, 2) + '\n')
}

export async function readJson<T>(filePath: string): Promise<T> {
  const raw = await fs.readFile(filePath, 'utf8')
  return JSON.parse(raw.replace(/^\uFEFF/, '')) as T
}

export async function pathExists(p: string): Promise<boolean> {
  try {
    await fs.access(p)
    return true
  } catch {
    return false
  }
}

/** True when child is strictly inside parent (never equal, never escaping via ..). */
export function isInside(parent: string, child: string): boolean {
  const rel = path.relative(path.resolve(parent), path.resolve(child))
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel)
}

export const toPosix = (p: string): string => p.split(path.sep).join('/')

/**
 * Recursively visits every regular file under root. Symlinks are ignored.
 * rel is relative to root, with forward slashes.
 */
export async function walkFiles(
  root: string,
  visit: (rel: string, abs: string, size: number) => void | Promise<void>
): Promise<void> {
  async function walk(dir: string, relDir: string): Promise<void> {
    let entries: import('node:fs').Dirent[]
    try {
      entries = await fs.readdir(dir, { withFileTypes: true })
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return
      throw e
    }
    for (const entry of entries) {
      const abs = path.join(dir, entry.name)
      const rel = relDir ? `${relDir}/${entry.name}` : entry.name
      if (entry.isSymbolicLink()) continue
      if (entry.isDirectory()) {
        await walk(abs, rel)
      } else if (entry.isFile()) {
        const stat = await fs.stat(abs)
        await visit(rel, abs, stat.size)
      }
    }
  }
  await walk(root, '')
}

export function slugify(input: string, maxLength = 40): string {
  const slug = input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLength)
    .replace(/-+$/g, '')
  return slug || 'arquivo'
}

/** Translates low-level errors into messages the user can act on (pt-BR). */
export function friendlyError(e: unknown): string {
  const err = e as NodeJS.ErrnoException
  switch (err?.code) {
    case 'EACCES':
    case 'EPERM':
      return 'Sem permissão para acessar esta pasta ou arquivo. Verifique se ele não está aberto em outro programa.'
    case 'EBUSY':
      return 'O arquivo está em uso por outro programa (talvez a sincronização da nuvem). Tente novamente em instantes.'
    case 'ENOSPC':
      return 'Não há espaço livre suficiente no disco.'
    case 'ENOENT':
      return 'Arquivo ou pasta não encontrado. Ele pode ter sido movido ou apagado.'
    default:
      return err instanceof Error && err.message ? err.message : 'Ocorreu um erro inesperado.'
  }
}

export class UserError extends Error {}
