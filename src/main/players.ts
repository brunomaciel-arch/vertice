import { app, BrowserWindow, ipcMain, type WebContents } from 'electron'
import { isTrustedSender } from './security'
import appIcon from '../../resources/icon.png?asset'
import path from 'node:path'
import { IPC } from '@shared/ipc'

/*
 * Second screen: a clean window (no GM panels) to drag onto a TV / projector or share on Discord.
 * The GM window pushes what the players may see through `vtt:broadcast`; this module only relays it.
 */

let players: BrowserWindow | null = null
let gm: WebContents | null = null

function notifyGm(event: 'joined' | 'closed'): void {
  if (gm && !gm.isDestroyed()) gm.send(IPC.vttPlayersEvent, event)
}

export async function openPlayersWindow(sender: WebContents): Promise<void> {
  gm = sender
  if (players && !players.isDestroyed()) {
    if (players.isMinimized()) players.restore()
    players.focus()
    notifyGm('joined')
    return
  }
  players = new BrowserWindow({
    width: 1280,
    height: 760,
    minWidth: 480,
    minHeight: 320,
    title: 'Vértice — Jogadores',
    icon: appIcon,
    backgroundColor: '#000000',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true
    }
  })
  players.removeMenu()
  players.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  players.webContents.on('will-navigate', (e) => e.preventDefault())
  players.on('closed', () => {
    players = null
    notifyGm('closed')
  })
  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (!app.isPackaged && devUrl) await players.loadURL(`${devUrl}#players`)
  else await players.loadFile(path.join(__dirname, '../renderer/index.html'), { hash: 'players' })
}

export function closePlayersWindow(): void {
  if (players && !players.isDestroyed()) players.close()
}

export const isPlayersWindowOpen = (): boolean => !!players && !players.isDestroyed()

export const isPlayersContents = (wc: Electron.WebContents): boolean => !!players && !players.isDestroyed() && wc === players.webContents

export function registerPlayersIpc(): void {
  // fire-and-forget relays (no IpcResult wrapping: they run many times per second)
  ipcMain.on(IPC.vttBroadcast, (event, message: unknown) => {
    if (event.sender !== gm || !isTrustedSender(event)) return
    if (players && !players.isDestroyed()) players.webContents.send(IPC.vttPlayersMessage, message)
  })
  ipcMain.on(IPC.vttPlayersReady, (event) => {
    if (players && event.sender === players.webContents && isTrustedSender(event)) notifyGm('joined')
  })
  ipcMain.on(IPC.vttPlayersFullscreen, (event) => {
    if (players && event.sender === players.webContents && isTrustedSender(event)) players.setFullScreen(!players.isFullScreen())
  })
}

/** The GM window closed: the players window has nothing left to show. */
export function onGmClosed(): void {
  gm = null
  closePlayersWindow()
}
