import { createReadStream, promises as fs } from 'node:fs'
import path from 'node:path'
import { Readable } from 'node:stream'

const MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.avif': 'image/avif',
  '.bmp': 'image/bmp',
  '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.flac': 'audio/flac',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.opus': 'audio/ogg',
  '.weba': 'audio/webm',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
  '.csv': 'text/plain; charset=utf-8'
}

const stream = (abs: string, start: number, end: number): ReadableStream =>
  Readable.toWeb(createReadStream(abs, { start, end })) as unknown as ReadableStream

/**
 * Serves a Vault file with HTTP range support: audio and video elements ask for byte ranges, and without a
 * 206 answer Chromium cannot seek (the soundboard's progress bar) or start long files quickly.
 */
export async function assetResponse(abs: string, rangeHeader: string | null): Promise<Response> {
  const stat = await fs.stat(abs)
  if (!stat.isFile()) return new Response('Not found', { status: 404 })
  const size = stat.size
  const headers = new Headers({
    'Content-Type': MIME[path.extname(abs).toLowerCase()] ?? 'application/octet-stream',
    'Accept-Ranges': 'bytes',
    'X-Content-Type-Options': 'nosniff',
    // an SVG opened on its own must not run scripts
    'Content-Security-Policy': "default-src 'none'; img-src vault-asset: data:; style-src 'unsafe-inline'; media-src vault-asset:"
  })
  const m = rangeHeader ? /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim()) : null
  if (m && (m[1] || m[2]) && size > 0) {
    let start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]))
    let end = m[1] && m[2] ? Number(m[2]) : size - 1
    end = Math.min(end, size - 1)
    if (!Number.isSafeInteger(start) || start > end || start >= size) {
      headers.set('Content-Range', `bytes */${size}`)
      return new Response(null, { status: 416, headers })
    }
    start = Math.max(0, start)
    headers.set('Content-Range', `bytes ${start}-${end}/${size}`)
    headers.set('Content-Length', String(end - start + 1))
    return new Response(stream(abs, start, end), { status: 206, headers })
  }
  headers.set('Content-Length', String(size))
  return new Response(size > 0 ? stream(abs, 0, size - 1) : null, { status: 200, headers })
}
