import { app, BrowserWindow, dialog, ipcMain, shell, type IpcMainInvokeEvent } from 'electron'
import path from 'node:path'
import { IPC } from '@shared/ipc'
import { isTrustedSender } from './security'
import type { IpcResult, ThemeName } from '@shared/types'
import { IMAGE_FILTER_EXTENSIONS, findOrphans, registerPick, saveImageBuffer, storageReport, trashOrphans } from './assets'
import { createFlow, deleteFlow, flowIndex, patchFlowMeta, readFlow, saveFolders, writeFlow } from './flows'
import { exportWorld, importWorld } from './backup'
import { exportMarkdown } from './docs'
import { createEntity, deleteEntity, listEntities, readEntityBody, updateEntity, writeEntityBody } from './entities'
import { createFolder, deleteFiles, importPaths, listFiles, moveFiles, openFile, pickAndImport, pickAndImportAudio, pickAndImportImage, revealFile } from './files'
import {
  convertIdeaToEntity,
  createJournal,
  deleteJournal,
  listJournal,
  readJournal,
  updateJournal,
  writeJournalBody
} from './journal'
import { backlinks, fullText, mentionGraph } from './search-index'
import { readCalendar, writeCalendar } from './calendar'
import { createMap, createTree, deleteMap, deleteTree, listMaps, listTrees, readChronos, readMap, readTree, writeChronos, writeMap, writeTree } from './atlas'
import { checkForUpdates, downloadUpdate, installUpdate, setAutoCheck, updateState } from './updater'
import { createScene, deleteScene, exportTableProfile, importTableProfile, listScenes, readScene, readSoundboard, readTable, writeScene, writeSoundboard, writeTable } from './vtt'
import { closePlayersWindow, isPlayersContents, isPlayersWindowOpen, openPlayersWindow, registerPlayersIpc } from './players'
import { appendRolls, clearRolls, createSheet, deleteSheet, listRolls, listSheets, readSheet, writeSheet } from './sheets'
import { UserError, friendlyError } from './fs-utils'
import { getSettings, setTheme } from './settings'
import {
  closeVault,
  createVault,
  getVaultInfo,
  listRecent,
  openRecent,
  openVaultAt,
  vaultDir
} from './vault'
import {
  createWorld,
  duplicateWorld,
  listWorlds,
  revealWorld,
  setArchived,
  trashWorld,
  updateWorld
} from './worlds'

type Handler = (event: IpcMainInvokeEvent, ...args: any[]) => unknown | Promise<unknown>

function handle(channel: string, fn: Handler): void {
  ipcMain.handle(channel, async (event, ...args): Promise<IpcResult<unknown>> => {
    // only the GM window's own page may call the app API (the players window just receives scenes)
    if (!isTrustedSender(event) || isPlayersContents(event.sender)) return { ok: false, error: 'Origem não autorizada.' }
    try {
      return { ok: true, data: await fn(event, ...args) }
    } catch (e) {
      if (!(e instanceof UserError)) console.error(`[ipc:${channel}]`, e)
      return { ok: false, error: friendlyError(e) }
    }
  })
}

const windowOf = (event: IpcMainInvokeEvent): BrowserWindow | null => BrowserWindow.fromWebContents(event.sender)

function str(value: unknown, field: string): string {
  if (typeof value !== 'string') throw new UserError(`Valor inválido para ${field}.`)
  return value
}

export function registerIpc(): void {
  registerPlayersIpc()
  handle(IPC.appGetSettings, () => getSettings())
  handle(IPC.appSetTheme, (_e, theme: ThemeName) => setTheme(theme === 'light' ? 'light' : 'dark'))
  handle(IPC.appGetVersion, () => app.getVersion())
  handle(IPC.updatesState, () => updateState())
  handle(IPC.updatesCheck, () => checkForUpdates())
  handle(IPC.updatesDownload, () => downloadUpdate())
  handle(IPC.updatesInstall, () => installUpdate())
  handle(IPC.updatesSetAuto, (_e, on: unknown) => setAutoCheck(on === true))

  handle(IPC.vaultCurrent, () => getVaultInfo())
  handle(IPC.vaultRecent, () => listRecent())
  handle(IPC.vaultClose, () => closeVault())
  handle(IPC.vaultReveal, async () => {
    const error = await shell.openPath(vaultDir())
    if (error) throw new UserError('Não foi possível abrir a pasta do Vault.')
  })
  handle(IPC.vaultOpenRecent, (_e, p: unknown) => openRecent(str(p, 'caminho')))
  handle(IPC.vaultCreate, async (event, name: unknown) => {
    const win = windowOf(event)
    const options = {
      title: 'Onde criar o Vault? (uma nova pasta será criada dentro do local escolhido)',
      defaultPath: app.getPath('documents'),
      properties: ['openDirectory' as const, 'createDirectory' as const]
    }
    const picked = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
    if (picked.canceled || picked.filePaths.length === 0) return null
    return createVault(picked.filePaths[0], str(name, 'nome'))
  })
  handle(IPC.vaultOpen, async (event) => {
    const win = windowOf(event)
    const options = {
      title: 'Abrir Vault existente (a pasta que contém vault.config.json)',
      defaultPath: app.getPath('documents'),
      properties: ['openDirectory' as const]
    }
    const picked = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
    if (picked.canceled || picked.filePaths.length === 0) return null
    return openVaultAt(picked.filePaths[0])
  })

  handle(IPC.worldsList, () => listWorlds())
  handle(IPC.worldsCreate, (_e, input) => createWorld(input))
  handle(IPC.worldsUpdate, (_e, id: unknown, input) => updateWorld(str(id, 'id'), input))
  handle(IPC.worldsDuplicate, (_e, id: unknown) => duplicateWorld(str(id, 'id')))
  handle(IPC.worldsSetArchived, (_e, id: unknown, archived: unknown) => setArchived(str(id, 'id'), archived === true))
  handle(IPC.worldsTrash, (_e, id: unknown) => trashWorld(str(id, 'id')))
  handle(IPC.worldsReveal, (_e, id: unknown) => revealWorld(str(id, 'id')))
  handle(IPC.worldsPickCover, async (event) => {
    const win = windowOf(event)
    const options = {
      title: 'Escolher imagem de capa',
      defaultPath: app.getPath('pictures'),
      properties: ['openFile' as const],
      filters: [{ name: 'Imagens', extensions: IMAGE_FILTER_EXTENSIONS }]
    }
    const picked = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
    if (picked.canceled || picked.filePaths.length === 0) return null
    const file = picked.filePaths[0]
    return { token: registerPick(file), fileName: path.basename(file) }
  })

  handle(IPC.storageReport, (_e, id: unknown) => storageReport(str(id, 'id')))
  handle(IPC.storageOrphans, (_e, id: unknown) => findOrphans(str(id, 'id')))
  handle(IPC.storageTrashOrphans, (_e, id: unknown, paths: unknown) => {
    if (!Array.isArray(paths) || !paths.every((p) => typeof p === 'string')) {
      throw new UserError('Lista de arquivos inválida.')
    }
    return trashOrphans(str(id, 'id'), paths)
  })

  handle(IPC.backupExport, (e, id: unknown) => exportWorld(windowOf(e), str(id, 'id')))
  handle(IPC.backupImport, (e) => importWorld(windowOf(e)))

  handle(IPC.entitiesList, (_e, w: unknown) => listEntities(str(w, 'mundo')))
  handle(IPC.entitiesCreate, (_e, w: unknown, input) => createEntity(str(w, 'mundo'), input))
  handle(IPC.entitiesUpdate, (_e, w: unknown, id: unknown, patch) => updateEntity(str(w, 'mundo'), str(id, 'id'), patch ?? {}))
  handle(IPC.entitiesDelete, (_e, w: unknown, id: unknown) => deleteEntity(str(w, 'mundo'), str(id, 'id')))
  handle(IPC.entitiesReadBody, (_e, w: unknown, id: unknown) => readEntityBody(str(w, 'mundo'), str(id, 'id')))
  handle(IPC.entitiesWriteBody, (_e, w: unknown, id: unknown, md: unknown) =>
    writeEntityBody(str(w, 'mundo'), str(id, 'id'), str(md, 'texto'))
  )

  handle(IPC.journalList, (_e, w: unknown) => listJournal(str(w, 'mundo')))
  handle(IPC.journalCreate, (_e, w: unknown, input) => createJournal(str(w, 'mundo'), input))
  handle(IPC.journalRead, (_e, w: unknown, id: unknown) => readJournal(str(w, 'mundo'), str(id, 'id')))
  handle(IPC.journalUpdate, (_e, w: unknown, id: unknown, patch) => updateJournal(str(w, 'mundo'), str(id, 'id'), patch ?? {}))
  handle(IPC.journalWriteBody, (_e, w: unknown, id: unknown, md: unknown) =>
    writeJournalBody(str(w, 'mundo'), str(id, 'id'), str(md, 'texto'))
  )
  handle(IPC.journalDelete, (_e, w: unknown, id: unknown) => deleteJournal(str(w, 'mundo'), str(id, 'id')))
  handle(IPC.journalConvert, (_e, w: unknown, id: unknown, input) =>
    convertIdeaToEntity(str(w, 'mundo'), str(id, 'id'), input)
  )

  handle(IPC.linksBacklinks, (_e, w: unknown, id: unknown) => backlinks(str(w, 'mundo'), str(id, 'id')))
  handle(IPC.searchFullText, (_e, w: unknown, q: unknown) => fullText(str(w, 'mundo'), str(q, 'busca')))
  handle(IPC.docExportMarkdown, (e, w: unknown, kind: unknown, id: unknown) =>
    exportMarkdown(windowOf(e), str(w, 'mundo'), kind === 'journal' ? 'journal' : 'entity', str(id, 'id'))
  )
  handle(IPC.imagePick, (e, w: unknown, subdir: unknown) =>
    pickAndImportImage(windowOf(e), str(w, 'mundo'), subdir === 'avatars' ? 'avatars' : subdir === 'maps' ? 'maps' : 'images')
  )

  handle(IPC.filesList, (_e, w: unknown) => listFiles(str(w, 'mundo')))
  handle(IPC.filesPickImport, (e, w: unknown, folder: unknown) => pickAndImport(windowOf(e), str(w, 'mundo'), str(folder, 'pasta')))
  handle(IPC.filesImportPaths, (e, w: unknown, folder: unknown, paths: unknown) => {
    if (!Array.isArray(paths) || !paths.every((p) => typeof p === 'string')) throw new UserError('Lista de arquivos inválida.')
    return importPaths(str(w, 'mundo'), str(folder, 'pasta'), paths, windowOf(e))
  })
  handle(IPC.filesCreateFolder, (_e, w: unknown, parent: unknown, name: unknown) =>
    createFolder(str(w, 'mundo'), str(parent, 'pasta'), str(name, 'nome'))
  )
  handle(IPC.filesDelete, (_e, w: unknown, paths: unknown) => {
    if (!Array.isArray(paths) || !paths.every((p) => typeof p === 'string')) throw new UserError('Lista de arquivos inválida.')
    return deleteFiles(str(w, 'mundo'), paths)
  })
  handle(IPC.imageSaveBytes, (_e, w: unknown, ext: unknown, bytes: unknown) => {
    if (!(bytes instanceof Uint8Array)) throw new UserError('Imagem inválida.')
    return saveImageBuffer(str(w, 'mundo'), 'images', str(ext, 'extensão'), bytes)
  })

  handle(IPC.flowsIndex, (_e, w: unknown) => flowIndex(str(w, 'mundo')))
  handle(IPC.flowsCreate, (_e, w: unknown, input) => createFlow(str(w, 'mundo'), input ?? {}))
  handle(IPC.flowsRead, (_e, w: unknown, id: unknown) => readFlow(str(w, 'mundo'), str(id, 'id')))
  handle(IPC.flowsWrite, (_e, w: unknown, id: unknown, doc) => writeFlow(str(w, 'mundo'), str(id, 'id'), doc))
  handle(IPC.flowsPatchMeta, (_e, w: unknown, id: unknown, patch) => patchFlowMeta(str(w, 'mundo'), str(id, 'id'), patch ?? {}))
  handle(IPC.flowsDelete, (_e, w: unknown, id: unknown) => deleteFlow(str(w, 'mundo'), str(id, 'id')))
  handle(IPC.flowsSaveFolders, (_e, w: unknown, folders) => saveFolders(str(w, 'mundo'), folders))

  handle(IPC.linksMentionGraph, (_e, w: unknown) => mentionGraph(str(w, 'mundo')))
  handle(IPC.calendarRead, (_e, w: unknown) => readCalendar(str(w, 'mundo')))
  handle(IPC.calendarWrite, (_e, w: unknown, config) => writeCalendar(str(w, 'mundo'), config))
  handle(IPC.chronosRead, (_e, w: unknown) => readChronos(str(w, 'mundo')))
  handle(IPC.chronosWrite, (_e, w: unknown, doc) => writeChronos(str(w, 'mundo'), doc))
  handle(IPC.mapsList, (_e, w: unknown) => listMaps(str(w, 'mundo')))
  handle(IPC.mapsCreate, (_e, w: unknown, input) => createMap(str(w, 'mundo'), input))
  handle(IPC.mapsRead, (_e, w: unknown, id: unknown) => readMap(str(w, 'mundo'), str(id, 'id')))
  handle(IPC.mapsWrite, (_e, w: unknown, id: unknown, doc) => writeMap(str(w, 'mundo'), str(id, 'id'), doc))
  handle(IPC.mapsDelete, (_e, w: unknown, id: unknown) => deleteMap(str(w, 'mundo'), str(id, 'id')))
  handle(IPC.treesList, (_e, w: unknown) => listTrees(str(w, 'mundo')))
  handle(IPC.treesCreate, (_e, w: unknown, name: unknown, members: unknown) =>
    createTree(str(w, 'mundo'), str(name, 'nome'), Array.isArray(members) ? members.filter((m): m is string => typeof m === 'string') : [])
  )
  handle(IPC.treesRead, (_e, w: unknown, id: unknown) => readTree(str(w, 'mundo'), str(id, 'id')))
  handle(IPC.treesWrite, (_e, w: unknown, id: unknown, tree) => writeTree(str(w, 'mundo'), str(id, 'id'), tree))
  handle(IPC.treesDelete, (_e, w: unknown, id: unknown) => deleteTree(str(w, 'mundo'), str(id, 'id')))
  handle(IPC.vttList, (_e, w: unknown) => listScenes(str(w, 'mundo')))
  handle(IPC.vttCreate, (_e, w: unknown, input) => createScene(str(w, 'mundo'), input && typeof input === 'object' ? input : {}))
  handle(IPC.vttRead, (_e, w: unknown, id: unknown) => readScene(str(w, 'mundo'), str(id, 'id')))
  handle(IPC.vttWrite, (_e, w: unknown, id: unknown, scene) => writeScene(str(w, 'mundo'), str(id, 'id'), scene))
  handle(IPC.vttDelete, (_e, w: unknown, id: unknown) => deleteScene(str(w, 'mundo'), str(id, 'id')))
  handle(IPC.vttSoundRead, (_e, w: unknown) => readSoundboard(str(w, 'mundo')))
  handle(IPC.vttSoundWrite, (_e, w: unknown, board) => writeSoundboard(str(w, 'mundo'), board))
  handle(IPC.vttTableRead, (_e, w: unknown) => readTable(str(w, 'mundo')))
  handle(IPC.vttTableWrite, (_e, w: unknown, table) => writeTable(str(w, 'mundo'), table))
  handle(IPC.vttTableExport, (e, profile) => exportTableProfile(windowOf(e), profile))
  handle(IPC.vttTableImport, (e) => importTableProfile(windowOf(e)))
  handle(IPC.vttPickAudio, (e, w: unknown) => pickAndImportAudio(BrowserWindow.fromWebContents(e.sender), str(w, 'mundo')))
  handle(IPC.vttPlayersOpen, (e) => openPlayersWindow(e.sender))
  handle(IPC.vttPlayersClose, () => closePlayersWindow())
  handle(IPC.vttPlayersIsOpen, () => isPlayersWindowOpen())
  handle(IPC.sheetsList, (_e, w: unknown) => listSheets(str(w, 'mundo')))
  handle(IPC.sheetsCreate, (_e, w: unknown, input) => createSheet(str(w, 'mundo'), input))
  handle(IPC.sheetsRead, (_e, w: unknown, id: unknown) => readSheet(str(w, 'mundo'), str(id, 'id')))
  handle(IPC.sheetsWrite, (_e, w: unknown, id: unknown, doc) => writeSheet(str(w, 'mundo'), str(id, 'id'), doc))
  handle(IPC.sheetsDelete, (_e, w: unknown, id: unknown) => deleteSheet(str(w, 'mundo'), str(id, 'id')))
  handle(IPC.rollsList, (_e, w: unknown) => listRolls(str(w, 'mundo')))
  handle(IPC.rollsAppend, (_e, w: unknown, records) => appendRolls(str(w, 'mundo'), records))
  handle(IPC.rollsClear, (_e, w: unknown, sheetId: unknown) => clearRolls(str(w, 'mundo'), typeof sheetId === 'string' ? sheetId : undefined))

  handle(IPC.filesReveal, (_e, w: unknown, p: unknown) => revealFile(str(w, 'mundo'), str(p, 'caminho')))
  handle(IPC.filesOpen, (_e, w: unknown, p: unknown) => openFile(str(w, 'mundo'), str(p, 'caminho')))
  handle(IPC.filesMove, (e, w: unknown, paths: unknown, folder: unknown) => {
    if (!Array.isArray(paths) || !paths.every((p) => typeof p === 'string')) throw new UserError('Lista de arquivos inválida.')
    return moveFiles(windowOf(e), str(w, 'mundo'), paths, str(folder, 'pasta'))
  })
}
