import { app, BrowserWindow, ipcMain, Menu, net, protocol } from 'electron'
import { IPC } from '@shared/ipc'
import appIcon from '../../resources/icon.png?asset'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { ALLOWED_ASSET_EXT, resolveAssetRequest } from './assets'
import { registerIpc } from './ipc'
import { onGmClosed } from './players'
import { getSettings, migrateLegacySettings } from './settings'
import { restoreLastVault } from './vault'
import { installSecurityPolicies } from './security'

// every renderer runs in Chromium's sandbox (also enforced per window below); an explicit --no-sandbox
// (needed by some Linux setups, e.g. AppImage without user namespaces) is respected
if (!app.commandLine.hasSwitch('no-sandbox')) app.enableSandbox()

// Must run before app is ready: lets the renderer load local world assets without file:// access.
protocol.registerSchemesAsPrivileged([
  { scheme: 'vault-asset', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }
])

let mainWindow: BrowserWindow | null = null

async function createWindow(): Promise<void> {
  const { theme } = await getSettings()
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1024,
    minHeight: 640,
    show: false,
    title: 'Vértice — Worldbuilding & VTT',
    icon: appIcon,
    backgroundColor: theme === 'light' ? '#f4f6fa' : '#0b0f19',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true
    }
  })

  mainWindow.once('ready-to-show', () => mainWindow?.show())
  mainWindow.removeMenu()
  // without a menu, keep the developer tools shortcut while developing
  if (!app.isPackaged) {
    mainWindow.webContents.on('before-input-event', (_e, input) => {
      if (input.type === 'keyDown' && (input.key === 'F12' || (input.control && input.shift && input.key.toLowerCase() === 'i'))) mainWindow?.webContents.toggleDevTools()
    })
  }

  // Ask the renderer to flush pending (debounced) saves before the window goes away.
  let closing = false
  mainWindow.on('close', (event) => {
    if (closing || !mainWindow) return
    closing = true
    event.preventDefault()
    const win = mainWindow
    let finished = false
    const finish = (): void => {
      if (finished) return
      finished = true
      ipcMain.removeListener(IPC.appFlushDone, finish)
      if (!win.isDestroyed()) win.destroy()
    }
    ipcMain.once(IPC.appFlushDone, finish)
    setTimeout(finish, 4000)
    win.webContents.send(IPC.appRequestFlush)
  })
  mainWindow.on('closed', () => {
    mainWindow = null
    onGmClosed()
  })

  // pop-ups, navigation away from the app and <webview> are refused for every window (security.ts)

  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (!app.isPackaged && devUrl) {
    await mainWindow.loadURL(devUrl)
  } else {
    await mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'))
  }
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    }
  })

  app.whenReady().then(async () => {
    app.setAppUserModelId('br.sdg.vertice')
    migrateLegacySettings()
    installSecurityPolicies()
    // No menu bar at all (not even on Alt): Alt is used inside the app (Alt+click ping, Alt to drop without snapping).
    Menu.setApplicationMenu(null)

    protocol.handle('vault-asset', async (request) => {
      try {
        const url = new URL(request.url)
        const rel = decodeURIComponent(url.pathname).replace(/^\/+/, '')
        const abs = resolveAssetRequest(url.hostname, rel)
        // only the media types the app imports; never HTML or scripts, even if a .zip smuggled them in
        if (!ALLOWED_ASSET_EXT.has(path.extname(abs).toLowerCase())) return new Response('Not found', { status: 404 })
        const res = await net.fetch(pathToFileURL(abs).toString())
        const headers = new Headers(res.headers)
        headers.set('X-Content-Type-Options', 'nosniff')
        // an SVG opened on its own must not run scripts
        headers.set('Content-Security-Policy', "default-src 'none'; img-src vault-asset: data:; style-src 'unsafe-inline'; media-src vault-asset:")
        return new Response(res.body, { status: res.status, headers })
      } catch {
        return new Response('Not found', { status: 404 })
      }
    })

    registerIpc()
    await restoreLastVault()
    await createWindow()

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) void createWindow()
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
}
