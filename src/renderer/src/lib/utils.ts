import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs))
}

const nfMb = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** Real size in MB (the unit the spec asks for); very small values keep a readable KB form. */
export function formatMb(bytes: number): string {
  if (bytes > 0 && bytes < 10 * 1024) return `${nfMb.format(bytes / 1024)} KB`
  return `${nfMb.format(bytes / (1024 * 1024))} MB`
}

const rtf = new Intl.RelativeTimeFormat('pt-BR', { numeric: 'auto' })

export function timeAgo(iso: string): string {
  const diff = new Date(iso).getTime() - Date.now()
  const abs = Math.abs(diff)
  const minute = 60_000
  const hour = 60 * minute
  const day = 24 * hour
  if (abs < minute) return 'agora há pouco'
  if (abs < hour) return rtf.format(Math.round(diff / minute), 'minute')
  if (abs < day) return rtf.format(Math.round(diff / hour), 'hour')
  if (abs < 30 * day) return rtf.format(Math.round(diff / day), 'day')
  return new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' })
}

/** URL served by the vault-asset:// protocol handled in the main process. */
export function assetUrl(worldId: string, relPath: string, version?: string): string {
  const encoded = relPath.split('/').map(encodeURIComponent).join('/')
  return `vault-asset://${worldId}/${encoded}${version ? `?v=${encodeURIComponent(version)}` : ''}`
}

export const pickedImageUrl = (token: string): string => `vault-asset://picked/${encodeURIComponent(token)}`

export const isWindows = (): boolean => navigator.userAgent.includes('Windows')
