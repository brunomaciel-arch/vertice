import { contextBridge, ipcRenderer, webUtils } from 'electron'
import { IPC, type Api } from '../shared/ipc'
import type { IpcResult } from '../shared/types'

async function call<T>(channel: string, ...args: unknown[]): Promise<T> {
  const result = (await ipcRenderer.invoke(channel, ...args)) as IpcResult<T>
  if (!result.ok) throw new Error(result.error)
  return result.data
}

const api: Api = {
  updates: {
    state: () => call(IPC.updatesState),
    check: () => call(IPC.updatesCheck),
    download: () => call(IPC.updatesDownload),
    install: () => call(IPC.updatesInstall),
    setAuto: (on) => call(IPC.updatesSetAuto, on),
    onState: (handler) => {
      const fn = (_e: unknown, state: Parameters<typeof handler>[0]): void => handler(state)
      ipcRenderer.on(IPC.updatesEvent, fn)
      return () => ipcRenderer.removeListener(IPC.updatesEvent, fn)
    }
  },
  app: {
    getSettings: () => call(IPC.appGetSettings),
    setTheme: (theme) => call(IPC.appSetTheme, theme),
    getVersion: () => call(IPC.appGetVersion),
    onFlushRequest: (handler) => {
      ipcRenderer.on(IPC.appRequestFlush, () => {
        void Promise.resolve()
          .then(handler)
          .catch(() => undefined)
          .finally(() => ipcRenderer.send(IPC.appFlushDone))
      })
    }
  },
  vault: {
    current: () => call(IPC.vaultCurrent),
    create: (name) => call(IPC.vaultCreate, name),
    open: () => call(IPC.vaultOpen),
    openRecent: (path) => call(IPC.vaultOpenRecent, path),
    recent: () => call(IPC.vaultRecent),
    close: () => call(IPC.vaultClose),
    reveal: () => call(IPC.vaultReveal)
  },
  worlds: {
    list: () => call(IPC.worldsList),
    create: (input) => call(IPC.worldsCreate, input),
    update: (id, input) => call(IPC.worldsUpdate, id, input),
    duplicate: (id) => call(IPC.worldsDuplicate, id),
    setArchived: (id, archived) => call(IPC.worldsSetArchived, id, archived),
    trash: (id) => call(IPC.worldsTrash, id),
    pickCover: () => call(IPC.worldsPickCover),
    reveal: (id) => call(IPC.worldsReveal, id)
  },
  storage: {
    report: (id) => call(IPC.storageReport, id),
    orphans: (id) => call(IPC.storageOrphans, id),
    trashOrphans: (id, paths) => call(IPC.storageTrashOrphans, id, paths)
  },
  backup: {
    exportWorld: (id) => call(IPC.backupExport, id),
    importWorld: () => call(IPC.backupImport)
  },
  entities: {
    list: (w) => call(IPC.entitiesList, w),
    create: (w, input) => call(IPC.entitiesCreate, w, input),
    update: (w, id, patch) => call(IPC.entitiesUpdate, w, id, patch),
    delete: (w, id) => call(IPC.entitiesDelete, w, id),
    readBody: (w, id) => call(IPC.entitiesReadBody, w, id),
    writeBody: (w, id, md) => call(IPC.entitiesWriteBody, w, id, md)
  },
  journal: {
    list: (w) => call(IPC.journalList, w),
    create: (w, input) => call(IPC.journalCreate, w, input),
    read: (w, id) => call(IPC.journalRead, w, id),
    update: (w, id, patch) => call(IPC.journalUpdate, w, id, patch),
    writeBody: (w, id, md) => call(IPC.journalWriteBody, w, id, md),
    delete: (w, id) => call(IPC.journalDelete, w, id),
    convertToEntity: (w, id, input) => call(IPC.journalConvert, w, id, input)
  },
  links: {
    backlinks: (w, id) => call(IPC.linksBacklinks, w, id),
    mentionGraph: (w) => call(IPC.linksMentionGraph, w)
  },
  calendar: {
    read: (w) => call(IPC.calendarRead, w),
    write: (w, config) => call(IPC.calendarWrite, w, config)
  },
  chronos: {
    read: (w) => call(IPC.chronosRead, w),
    write: (w, doc) => call(IPC.chronosWrite, w, doc)
  },
  maps: {
    list: (w) => call(IPC.mapsList, w),
    create: (w, input) => call(IPC.mapsCreate, w, input),
    read: (w, id) => call(IPC.mapsRead, w, id),
    write: (w, id, doc) => call(IPC.mapsWrite, w, id, doc),
    delete: (w, id) => call(IPC.mapsDelete, w, id)
  },
  trees: {
    list: (w) => call(IPC.treesList, w),
    create: (w, name, members) => call(IPC.treesCreate, w, name, members),
    read: (w, id) => call(IPC.treesRead, w, id),
    write: (w, id, tree) => call(IPC.treesWrite, w, id, tree),
    delete: (w, id) => call(IPC.treesDelete, w, id)
  },
  vtt: {
    list: (w) => call(IPC.vttList, w),
    create: (w, input) => call(IPC.vttCreate, w, input),
    read: (w, id) => call(IPC.vttRead, w, id),
    write: (w, id, scene) => call(IPC.vttWrite, w, id, scene),
    delete: (w, id) => call(IPC.vttDelete, w, id),
    readSoundboard: (w) => call(IPC.vttSoundRead, w),
    writeSoundboard: (w, board) => call(IPC.vttSoundWrite, w, board),
    readTable: (w) => call(IPC.vttTableRead, w),
    writeTable: (w, table) => call(IPC.vttTableWrite, w, table),
    exportTableProfile: (profile) => call(IPC.vttTableExport, profile),
    importTableProfile: () => call(IPC.vttTableImport),
    pickAudio: (w) => call(IPC.vttPickAudio, w),
    openPlayers: () => call(IPC.vttPlayersOpen),
    closePlayers: () => call(IPC.vttPlayersClose),
    isPlayersOpen: () => call(IPC.vttPlayersIsOpen),
    broadcast: (message) => ipcRenderer.send(IPC.vttBroadcast, message),
    onPlayersEvent: (handler) => {
      const fn = (_e: unknown, event: 'joined' | 'closed'): void => handler(event)
      ipcRenderer.on(IPC.vttPlayersEvent, fn)
      return () => ipcRenderer.removeListener(IPC.vttPlayersEvent, fn)
    },
    onMessage: (handler) => {
      const fn = (_e: unknown, message: Parameters<typeof handler>[0]): void => handler(message)
      ipcRenderer.on(IPC.vttPlayersMessage, fn)
      return () => ipcRenderer.removeListener(IPC.vttPlayersMessage, fn)
    },
    playersReady: () => ipcRenderer.send(IPC.vttPlayersReady),
    toggleFullscreen: () => ipcRenderer.send(IPC.vttPlayersFullscreen)
  },
  sheets: {
    list: (w) => call(IPC.sheetsList, w),
    create: (w, input) => call(IPC.sheetsCreate, w, input),
    read: (w, id) => call(IPC.sheetsRead, w, id),
    write: (w, id, doc) => call(IPC.sheetsWrite, w, id, doc),
    delete: (w, id) => call(IPC.sheetsDelete, w, id)
  },
  rolls: {
    list: (w) => call(IPC.rollsList, w),
    append: (w, records) => call(IPC.rollsAppend, w, records),
    clear: (w, sheetId) => call(IPC.rollsClear, w, sheetId ?? null)
  },
  search: { fullText: (w, q) => call(IPC.searchFullText, w, q) },
  docs: { exportMarkdown: (w, kind, id) => call(IPC.docExportMarkdown, w, kind, id) },
  images: {
    pickAndImport: (w, subdir) => call(IPC.imagePick, w, subdir),
    saveBytes: (w, ext, bytes) => call(IPC.imageSaveBytes, w, ext, bytes)
  },
  flows: {
    index: (w) => call(IPC.flowsIndex, w),
    create: (w, input) => call(IPC.flowsCreate, w, input),
    read: (w, id) => call(IPC.flowsRead, w, id),
    write: (w, id, doc) => call(IPC.flowsWrite, w, id, doc),
    patchMeta: (w, id, patch) => call(IPC.flowsPatchMeta, w, id, patch),
    delete: (w, id) => call(IPC.flowsDelete, w, id),
    saveFolders: (w, folders) => call(IPC.flowsSaveFolders, w, folders)
  },
  files: {
    list: (w) => call(IPC.filesList, w),
    pickAndImport: (w, folder) => call(IPC.filesPickImport, w, folder),
    importDropped: (w, folder, files) => {
      const paths = (files as File[]).map((f) => webUtils.getPathForFile(f)).filter(Boolean)
      return call(IPC.filesImportPaths, w, folder, paths)
    },
    createFolder: (w, parent, name) => call(IPC.filesCreateFolder, w, parent, name),
    delete: (w, paths) => call(IPC.filesDelete, w, paths),
    reveal: (w, p) => call(IPC.filesReveal, w, p),
    open: (w, p) => call(IPC.filesOpen, w, p),
    move: (w, paths, folder) => call(IPC.filesMove, w, paths, folder)
  }
}

contextBridge.exposeInMainWorld('api', api)
