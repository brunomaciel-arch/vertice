import { app, session, shell, type IpcMainEvent, type IpcMainInvokeEvent, type WebContents } from 'electron'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

/*
 * Process-wide hardening. The renderer only ever shows the app's own bundled pages, so anything else
 * (navigation, pop-ups, <webview>, device permissions, IPC from foreign frames) is refused here.
 */

const rendererDir = (): string => path.resolve(__dirname, '../renderer')
const devUrl = (): string | undefined => (app.isPackaged ? undefined : process.env['ELECTRON_RENDERER_URL'])

/** True for the app's own pages: the bundled index.html (file://) or the dev server while developing. */
export function isAppUrl(url: string): boolean {
  const dev = devUrl()
  if (dev && url.startsWith(dev)) return true
  if (!url.startsWith('file:')) return false
  try {
    const file = path.resolve(fileURLToPath(url.split('#')[0].split('?')[0]))
    return path.relative(rendererDir(), file) === 'index.html'
  } catch {
    return false
  }
}

/** IPC must come from the top frame of one of our pages, never from an embedded or navigated frame. */
export function isTrustedSender(event: IpcMainInvokeEvent | IpcMainEvent): boolean {
  const frame = event.senderFrame
  return !!frame && frame.parent === null && isAppUrl(frame.url)
}

/** Links the user clicks (wiki pages, notes) may open in the system browser, nothing else. */
export function openExternalSafely(url: string): void {
  if (/^(https?:|mailto:)/i.test(url)) void shell.openExternal(url)
}

function harden(contents: WebContents): void {
  contents.on('will-attach-webview', (event) => event.preventDefault())
  contents.setWindowOpenHandler(({ url }) => {
    openExternalSafely(url)
    return { action: 'deny' }
  })
  const guard = (event: Electron.Event, url: string): void => {
    if (!isAppUrl(url)) event.preventDefault()
  }
  contents.on('will-navigate', guard)
  contents.on('will-redirect', guard)
}

/** Call once, before any window exists. */
export function installSecurityPolicies(): void {
  app.on('web-contents-created', (_event, contents) => harden(contents))
  // no camera, microphone, location, notifications, MIDI, USB…; copying text to the clipboard stays allowed
  const allowed = new Set(['clipboard-sanitized-write', 'fullscreen'])
  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => callback(allowed.has(permission)))
  session.defaultSession.setPermissionCheckHandler((_wc, permission) => allowed.has(permission))
  // the app never downloads anything from a page
  session.defaultSession.on('will-download', (event) => event.preventDefault())
}
