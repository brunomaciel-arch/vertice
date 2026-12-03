import { createWriteStream, promises as fs } from 'node:fs'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'
import yauzl from 'yauzl'
import { UserError, isInside } from './fs-utils'

/** Limits for a world archive: generous for real worlds (maps up to 150 MB), fatal for zip bombs. */
export const UNZIP_LIMITS = {
  maxEntries: 50_000,
  maxEntryBytes: 400 * 1024 * 1024,
  maxTotalBytes: 8 * 1024 * 1024 * 1024
}

const S_IFMT = 0o170000
const S_IFREG = 0o100000
const S_IFDIR = 0o040000

/**
 * Extracts a .zip into `dest`, accepting only plain files and folders that stay inside `dest`.
 * Refused: symbolic links and other special entries, absolute paths, "..", drive letters, NUL bytes,
 * encrypted entries and archives past UNZIP_LIMITS. Uncompressed sizes are enforced while streaming,
 * so a header that lies about its size cannot get past the limits either.
 * With `allowExt`, files of any other type are skipped (a world never needs executables or scripts).
 */
export async function safeUnzip(zipPath: string, dest: string, opts: { allowExt?: Set<string>; limits?: typeof UNZIP_LIMITS } = {}): Promise<void> {
  const limits = opts.limits ?? UNZIP_LIMITS
  const root = path.resolve(dest)
  await fs.mkdir(root, { recursive: true })
  const zip = await new Promise<yauzl.ZipFile>((resolve, reject) =>
    yauzl.open(zipPath, { lazyEntries: true, decodeStrings: true, validateEntrySizes: true, strictFileNames: false }, (err, z) =>
      err || !z ? reject(new UserError('Não foi possível abrir este .zip (arquivo inválido ou corrompido).')) : resolve(z)
    )
  )
  let entries = 0
  let total = 0
  try {
    await new Promise<void>((resolve, reject) => {
      const fail = (e: unknown): void => {
        zip.close()
        reject(e)
      }
      // yauzl itself already rejects absolute and "../" names; report those as the security refusal they are
      zip.on('error', (err: Error) =>
        fail(new UserError(/path|characters/i.test(err.message) ? 'Este .zip contém caminhos inválidos e foi recusado por segurança.' : 'Este .zip está corrompido.'))
      )
      zip.on('end', resolve)
      zip.on('entry', (entry: yauzl.Entry) => {
        void (async () => {
          entries += 1
          if (entries > limits.maxEntries) throw new UserError('Este .zip tem arquivos demais para ser um mundo.')
          const name = entry.fileName.replace(/\\/g, '/')
          if (!name || name.includes('\0') || name.startsWith('/') || /^[a-zA-Z]:/.test(name) || name.split('/').includes('..'))
            throw new UserError('Este .zip contém caminhos inválidos e foi recusado por segurança.')
          if ((entry.generalPurposeBitFlag & 0x1) !== 0) throw new UserError('Arquivos .zip com senha não são suportados.')
          const isDir = name.endsWith('/')
          // Unix permission bits live in the high 16 bits of the external attributes (0 when made on Windows)
          const mode = (entry.externalFileAttributes >>> 16) & S_IFMT
          if (mode !== 0 && mode !== (isDir ? S_IFDIR : S_IFREG)) throw new UserError('Este .zip contém atalhos ou arquivos especiais e foi recusado por segurança.')
          const target = path.resolve(root, name)
          if (!isInside(root, target)) throw new UserError('Este .zip contém caminhos inválidos e foi recusado por segurança.')
          if (isDir) {
            await fs.mkdir(target, { recursive: true })
            zip.readEntry()
            return
          }
          if (opts.allowExt && !opts.allowExt.has(path.extname(name).toLowerCase())) {
            zip.readEntry()
            return
          }
          if (entry.uncompressedSize > limits.maxEntryBytes) throw new UserError('Um dos arquivos deste .zip é grande demais.')
          total += entry.uncompressedSize
          if (total > limits.maxTotalBytes) throw new UserError('O conteúdo deste .zip é grande demais.')
          await fs.mkdir(path.dirname(target), { recursive: true })
          const input = await new Promise<NodeJS.ReadableStream>((res, rej) => zip.openReadStream(entry, (err, s) => (err || !s ? rej(err ?? new Error('stream')) : res(s))))
          // flag 'wx': never write through something that already exists at that path
          await pipeline(input, createWriteStream(target, { flags: 'wx' }))
          zip.readEntry()
        })().catch(fail)
      })
      zip.readEntry()
    })
  } catch (e) {
    if (e instanceof UserError) throw e
    throw new UserError('Não foi possível extrair este .zip (arquivo inválido ou corrompido).')
  }
}
