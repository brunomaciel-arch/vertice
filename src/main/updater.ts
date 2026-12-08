import { app, BrowserWindow } from 'electron'
import electronUpdater, { type AppUpdater, type ProgressInfo, type UpdateInfo } from 'electron-updater'
import type { UpdateState } from '@shared/types'
import { IPC } from '@shared/ipc'
import { getSettings, setAutoUpdateCheck } from './settings'

/*
 * Updates from the GitHub Releases of the project (electron-updater). Only published releases count (drafts and
 * pre-releases are ignored), the download is checked against the SHA-512 in latest.yml and nothing is downloaded
 * or installed without the user asking. The installed app updates itself; `npm run dev` never does.
 */

let state: UpdateState = { status: 'idle', current: app.getVersion(), auto: true }
let updater: AppUpdater | null = null

/** Tests run the dev build against a local feed (dev-app-update.yml); a packaged app always uses GitHub. */
const testFeed = !app.isPackaged && process.env['VERTICE_UPDATE_TEST'] === '1'

function supported(): string | null {
  if (!app.isPackaged && !testFeed) return 'Atualizações automáticas só funcionam no Vértice instalado (não no "npm run dev").'
  if (process.platform === 'linux' && !process.env['APPIMAGE'] && !testFeed) return 'No Linux, só a versão AppImage se atualiza sozinha.'
  if (process.platform === 'darwin') return 'No macOS, baixe a nova versão na página de Releases.'
  return null
}

function emit(patch: Partial<UpdateState>): void {
  state = { ...state, ...patch }
  for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed() && !w.webContents.getURL().includes('#players')) w.webContents.send(IPC.updatesEvent, state)
}

/** Release notes come as HTML from GitHub: plain text is enough for the dialog. */
function notesOf(info: UpdateInfo): string {
  const raw = Array.isArray(info.releaseNotes) ? info.releaseNotes.map((n) => n.note ?? '').join('\n\n') : (info.releaseNotes ?? '')
  return raw
    .replace(/<\s*(br|\/p|\/li|\/h\d)\s*\/?>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, 8000)
}

function get(): AppUpdater {
  if (updater) return updater
  const u = electronUpdater.autoUpdater
  u.autoDownload = false
  u.autoInstallOnAppQuit = true
  u.allowPrerelease = false
  u.allowDowngrade = false
  u.logger = null
  if (testFeed) u.forceDevUpdateConfig = true
  u.on('checking-for-update', () => emit({ status: 'checking', error: undefined }))
  u.on('update-not-available', () => emit({ status: 'none', checkedAt: new Date().toISOString() }))
  u.on('update-available', (info: UpdateInfo) => emit({ status: 'available', version: info.version, notes: notesOf(info), checkedAt: new Date().toISOString() }))
  u.on('download-progress', (p: ProgressInfo) => emit({ status: 'downloading', percent: Math.round(p.percent), bytesPerSecond: Math.round(p.bytesPerSecond) }))
  u.on('update-downloaded', (info: UpdateInfo) => emit({ status: 'ready', version: info.version, percent: 100 }))
  u.on('error', (e: Error) => emit({ status: 'error', error: friendly(e) }))
  updater = u
  return u
}

function friendly(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e)
  if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN|net::ERR/i.test(msg)) return 'Sem conexão com o GitHub. Tente de novo quando estiver online.'
  if (/404|latest\.yml|Cannot find/i.test(msg)) return 'A última versão publicada no GitHub ainda não tem os arquivos de atualização (latest.yml). Publique a Release gerada pelo GitHub Actions.'
  if (/sha512|checksum/i.test(msg)) return 'O arquivo baixado não confere com o publicado. Nada foi instalado; tente de novo.'
  return `Não foi possível atualizar: ${msg.split('\n')[0].slice(0, 200)}`
}

export async function initUpdater(): Promise<void> {
  const settings = await getSettings()
  const reason = supported()
  state = { status: reason ? 'disabled' : 'idle', current: app.getVersion(), auto: settings.autoUpdateCheck, ...(reason ? { error: reason } : {}) }
  // a quiet check some seconds after opening, when the user allows it
  if (!reason && settings.autoUpdateCheck) setTimeout(() => void checkForUpdates().catch(() => undefined), testFeed ? 1500 : 15000)
}

export const updateState = (): UpdateState => state

export async function checkForUpdates(): Promise<UpdateState> {
  const reason = supported()
  if (reason) return state
  if (state.status === 'downloading' || state.status === 'ready' || state.status === 'checking') return state
  try {
    emit({ status: 'checking', error: undefined })
    await get().checkForUpdates()
  } catch (e) {
    emit({ status: 'error', error: friendly(e) })
  }
  return state
}

export async function downloadUpdate(): Promise<void> {
  if (state.status !== 'available' && state.status !== 'error') return
  if (!state.version) return
  try {
    emit({ status: 'downloading', percent: 0, error: undefined })
    await get().downloadUpdate()
  } catch (e) {
    emit({ status: 'error', error: friendly(e) })
  }
}

/** Quits and runs the installer (the renderer has already flushed its pending saves). */
export function installUpdate(): void {
  if (state.status !== 'ready') return
  setImmediate(() => get().quitAndInstall(true, true))
}

export async function setAutoCheck(on: boolean): Promise<UpdateState> {
  await setAutoUpdateCheck(on)
  emit({ auto: on })
  return state
}
