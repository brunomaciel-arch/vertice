import type {
  AppSettings,
  AssetListing,
  Backlinks,
  ConvertIdeaInput,
  Entity,
  EntityCreateInput,
  EntityPatch,
  ExportResult,
  FlowDoc,
  FlowFolder,
  FlowIndex,
  FlowMeta,
  FlowMetaPatch,
  CalendarConfig,
  ChronosDoc,
  GenealogyMeta,
  GenealogyTree,
  MapCreateInput,
  MapDoc,
  MapMeta,
  MentionEdge,
  RollRecord,
  SheetCreateInput,
  SheetDoc,
  SheetMeta,
  PlayersMessage,
  Soundboard,
  TableProfile,
  TableSettings,
  UpdateState,
  VttScene,
  VttSceneMeta,
  ImportAssetsResult,
  MoveFilesResult,
  JournalCreateInput,
  JournalDoc,
  JournalMeta,
  JournalPatch,
  SearchHit,
  ImportResult,
  OrphanFile,
  PickedImage,
  RecentVault,
  StorageReport,
  ThemeName,
  TrashOrphansResult,
  VaultInfo,
  WorldInput,
  WorldMeta
} from './types'

export const IPC = {
  appGetSettings: 'app:get-settings',
  appSetTheme: 'app:set-theme',
  appGetVersion: 'app:get-version',
  updatesState: 'updates:state',
  updatesCheck: 'updates:check',
  updatesDownload: 'updates:download',
  updatesInstall: 'updates:install',
  updatesSetAuto: 'updates:set-auto',
  updatesEvent: 'updates:event',
  vaultCurrent: 'vault:current',
  vaultCreate: 'vault:create',
  vaultOpen: 'vault:open',
  vaultOpenRecent: 'vault:open-recent',
  vaultRecent: 'vault:recent',
  vaultClose: 'vault:close',
  vaultReveal: 'vault:reveal',
  worldsList: 'worlds:list',
  worldsCreate: 'worlds:create',
  worldsUpdate: 'worlds:update',
  worldsDuplicate: 'worlds:duplicate',
  worldsSetArchived: 'worlds:set-archived',
  worldsTrash: 'worlds:trash',
  worldsPickCover: 'worlds:pick-cover',
  worldsReveal: 'worlds:reveal',
  storageReport: 'storage:report',
  storageOrphans: 'storage:orphans',
  storageTrashOrphans: 'storage:trash-orphans',
  backupExport: 'backup:export',
  backupImport: 'backup:import',
  appRequestFlush: 'app:request-flush',
  appFlushDone: 'app:flush-done',
  entitiesList: 'entities:list',
  entitiesCreate: 'entities:create',
  entitiesUpdate: 'entities:update',
  entitiesDelete: 'entities:delete',
  entitiesReadBody: 'entities:read-body',
  entitiesWriteBody: 'entities:write-body',
  journalList: 'journal:list',
  journalCreate: 'journal:create',
  journalRead: 'journal:read',
  journalUpdate: 'journal:update',
  journalWriteBody: 'journal:write-body',
  journalDelete: 'journal:delete',
  journalConvert: 'journal:convert-to-entity',
  linksBacklinks: 'links:backlinks',
  searchFullText: 'search:full-text',
  docExportMarkdown: 'docs:export-markdown',
  imagePick: 'images:pick-and-import',
  filesList: 'files:list',
  filesPickImport: 'files:pick-and-import',
  filesImportPaths: 'files:import-paths',
  filesCreateFolder: 'files:create-folder',
  filesDelete: 'files:delete',
  filesReveal: 'files:reveal',
  filesOpen: 'files:open',
  filesMove: 'files:move',
  imageSaveBytes: 'images:save-bytes',
  flowsIndex: 'flows:index',
  flowsCreate: 'flows:create',
  flowsRead: 'flows:read',
  flowsWrite: 'flows:write',
  flowsPatchMeta: 'flows:patch-meta',
  flowsDelete: 'flows:delete',
  flowsSaveFolders: 'flows:save-folders',
  calendarRead: 'calendar:read',
  calendarWrite: 'calendar:write',
  chronosRead: 'chronos:read',
  chronosWrite: 'chronos:write',
  mapsList: 'maps:list',
  mapsCreate: 'maps:create',
  mapsRead: 'maps:read',
  mapsWrite: 'maps:write',
  mapsDelete: 'maps:delete',
  treesList: 'trees:list',
  treesCreate: 'trees:create',
  treesRead: 'trees:read',
  treesWrite: 'trees:write',
  treesDelete: 'trees:delete',
  vttList: 'vtt:list',
  vttCreate: 'vtt:create',
  vttRead: 'vtt:read',
  vttWrite: 'vtt:write',
  vttDelete: 'vtt:delete',
  vttSoundRead: 'vtt:sound-read',
  vttSoundWrite: 'vtt:sound-write',
  vttTableRead: 'vtt:table-read',
  vttTableWrite: 'vtt:table-write',
  vttTableExport: 'vtt:table-export',
  vttTableImport: 'vtt:table-import',
  vttPickAudio: 'vtt:pick-audio',
  vttPlayersOpen: 'vtt:players-open',
  vttPlayersClose: 'vtt:players-close',
  vttPlayersIsOpen: 'vtt:players-is-open',
  /* fire-and-forget channels (ipcRenderer.send / webContents.send) */
  vttBroadcast: 'vtt:broadcast',
  vttPlayersMessage: 'vtt:players-message',
  vttPlayersReady: 'vtt:players-ready',
  vttPlayersEvent: 'vtt:players-event',
  vttPlayersFullscreen: 'vtt:players-fullscreen',
  sheetsList: 'sheets:list',
  sheetsCreate: 'sheets:create',
  sheetsRead: 'sheets:read',
  sheetsWrite: 'sheets:write',
  sheetsDelete: 'sheets:delete',
  rollsList: 'rolls:list',
  rollsAppend: 'rolls:append',
  rollsClear: 'rolls:clear',
  linksMentionGraph: 'links:mention-graph'
} as const

/** The typed surface exposed to the renderer as window.api */
export interface Api {
  updates: {
    state(): Promise<UpdateState>
    /** Asks GitHub for the latest published release. */
    check(): Promise<UpdateState>
    download(): Promise<void>
    /** Quits, installs and reopens (flush pending saves first). */
    install(): Promise<void>
    setAuto(on: boolean): Promise<UpdateState>
    onState(handler: (state: UpdateState) => void): () => void
  }
  app: {
    getSettings(): Promise<AppSettings>
    setTheme(theme: ThemeName): Promise<void>
    getVersion(): Promise<string>
    /** Registers the handler the main process calls before closing the window (flush pending saves). */
    onFlushRequest(handler: () => Promise<void>): void
  }
  vault: {
    current(): Promise<VaultInfo | null>
    /** Opens a folder picker for the parent folder; resolves null when canceled. */
    create(name: string): Promise<VaultInfo | null>
    /** Opens a folder picker for an existing vault; resolves null when canceled. */
    open(): Promise<VaultInfo | null>
    openRecent(path: string): Promise<VaultInfo>
    recent(): Promise<RecentVault[]>
    close(): Promise<void>
    reveal(): Promise<void>
  }
  worlds: {
    list(): Promise<WorldMeta[]>
    create(input: WorldInput): Promise<WorldMeta>
    update(id: string, input: WorldInput): Promise<WorldMeta>
    duplicate(id: string): Promise<WorldMeta>
    setArchived(id: string, archived: boolean): Promise<WorldMeta>
    trash(id: string): Promise<void>
    pickCover(): Promise<PickedImage | null>
    reveal(id: string): Promise<void>
  }
  storage: {
    report(worldId: string): Promise<StorageReport>
    orphans(worldId: string): Promise<OrphanFile[]>
    trashOrphans(worldId: string, paths: string[]): Promise<TrashOrphansResult>
  }
  backup: {
    exportWorld(worldId: string): Promise<ExportResult>
    importWorld(): Promise<ImportResult>
  }
  entities: {
    list(worldId: string): Promise<Entity[]>
    create(worldId: string, input: EntityCreateInput): Promise<Entity>
    update(worldId: string, id: string, patch: EntityPatch): Promise<Entity>
    delete(worldId: string, id: string): Promise<void>
    readBody(worldId: string, id: string): Promise<string>
    writeBody(worldId: string, id: string, markdown: string): Promise<void>
  }
  journal: {
    list(worldId: string): Promise<JournalMeta[]>
    create(worldId: string, input: JournalCreateInput): Promise<JournalDoc>
    read(worldId: string, id: string): Promise<JournalDoc>
    update(worldId: string, id: string, patch: JournalPatch): Promise<JournalMeta>
    writeBody(worldId: string, id: string, markdown: string): Promise<void>
    delete(worldId: string, id: string): Promise<void>
    convertToEntity(worldId: string, id: string, input: ConvertIdeaInput): Promise<Entity>
  }
  links: {
    backlinks(worldId: string, entityId: string): Promise<Backlinks>
    /** Entity → entity @mentions found in wiki pages (for the graph). */
    mentionGraph(worldId: string): Promise<MentionEdge[]>
  }
  calendar: {
    /** The world's calendar (a default one when none was saved yet). */
    read(worldId: string): Promise<CalendarConfig>
    write(worldId: string, config: CalendarConfig): Promise<CalendarConfig>
  }
  chronos: {
    read(worldId: string): Promise<ChronosDoc>
    write(worldId: string, doc: ChronosDoc): Promise<void>
  }
  maps: {
    list(worldId: string): Promise<MapMeta[]>
    create(worldId: string, input: MapCreateInput): Promise<MapDoc>
    read(worldId: string, id: string): Promise<MapDoc>
    write(worldId: string, id: string, doc: MapDoc): Promise<void>
    delete(worldId: string, id: string): Promise<void>
  }
  trees: {
    list(worldId: string): Promise<GenealogyMeta[]>
    create(worldId: string, name: string, memberIds?: string[]): Promise<GenealogyTree>
    read(worldId: string, id: string): Promise<GenealogyTree>
    write(worldId: string, id: string, tree: GenealogyTree): Promise<void>
    delete(worldId: string, id: string): Promise<void>
  }
  vtt: {
    list(worldId: string): Promise<VttSceneMeta[]>
    create(worldId: string, input: Partial<VttScene>): Promise<VttScene>
    read(worldId: string, id: string): Promise<VttScene>
    write(worldId: string, id: string, scene: VttScene): Promise<VttSceneMeta>
    delete(worldId: string, id: string): Promise<void>
    readSoundboard(worldId: string): Promise<Soundboard>
    writeSoundboard(worldId: string, board: Soundboard): Promise<void>
    /** Configurações de Mesa (created with defaults, and the sheets' old conditions, on first read). */
    readTable(worldId: string): Promise<TableSettings>
    writeTable(worldId: string, table: TableSettings): Promise<void>
    exportTableProfile(profile: TableProfile): Promise<ExportResult>
    /** null when the dialog was cancelled. */
    importTableProfile(): Promise<TableProfile | null>
    /** Copies audio files into assets/audio; returns their relative paths. */
    pickAudio(worldId: string): Promise<string[]>
    openPlayers(): Promise<void>
    closePlayers(): Promise<void>
    isPlayersOpen(): Promise<boolean>
    /** GM window → players window (relayed by main). */
    broadcast(message: PlayersMessage): void
    /** GM window: the players window opened (and wants a snapshot) or closed. Returns an unsubscribe. */
    onPlayersEvent(handler: (event: 'joined' | 'closed') => void): () => void
    /** Players window. */
    onMessage(handler: (message: PlayersMessage) => void): () => void
    playersReady(): void
    toggleFullscreen(): void
  }
  sheets: {
    list(worldId: string): Promise<SheetMeta[]>
    create(worldId: string, input: SheetCreateInput): Promise<SheetDoc>
    read(worldId: string, id: string): Promise<SheetDoc>
    write(worldId: string, id: string, doc: SheetDoc): Promise<SheetMeta>
    delete(worldId: string, id: string): Promise<void>
  }
  rolls: {
    /** Persistent roll history of the world, newest first (up to 500). */
    list(worldId: string): Promise<RollRecord[]>
    append(worldId: string, records: RollRecord[]): Promise<void>
    /** Without sheetId the whole history is cleared. */
    clear(worldId: string, sheetId?: string): Promise<void>
  }
  search: {
    fullText(worldId: string, query: string): Promise<SearchHit[]>
  }
  docs: {
    /** Saves the Markdown of an entity page or journal document to a file chosen by the user. */
    exportMarkdown(worldId: string, kind: 'entity' | 'journal', id: string): Promise<ExportResult>
  }
  images: {
    /** Native file dialog + import into assets/<subdir>. Resolves null when canceled. */
    pickAndImport(worldId: string, subdir: 'avatars' | 'images' | 'maps'): Promise<string | null>
    /** Saves pasted image bytes into assets/images and returns the relative path. */
    saveBytes(worldId: string, ext: string, bytes: Uint8Array): Promise<string>
  }
  flows: {
    index(worldId: string): Promise<FlowIndex>
    create(worldId: string, input: { name: string; folderId?: string | null }): Promise<FlowDoc>
    read(worldId: string, id: string): Promise<FlowDoc>
    write(worldId: string, id: string, doc: FlowDoc): Promise<void>
    patchMeta(worldId: string, id: string, patch: FlowMetaPatch): Promise<FlowMeta>
    delete(worldId: string, id: string): Promise<void>
    saveFolders(worldId: string, folders: FlowFolder[]): Promise<FlowFolder[]>
  }
  files: {
    list(worldId: string): Promise<AssetListing>
    pickAndImport(worldId: string, folder: string): Promise<ImportAssetsResult | null>
    /** files are File objects from a drop event; paths are resolved in the preload. */
    importDropped(worldId: string, folder: string, files: unknown[]): Promise<ImportAssetsResult>
    createFolder(worldId: string, parent: string, name: string): Promise<string>
    delete(worldId: string, paths: string[]): Promise<{ trashed: number; failed: number }>
    reveal(worldId: string, path: string): Promise<void>
    open(worldId: string, path: string): Promise<void>
    /** Moves files to another folder of the Files and updates every reference to them. */
    move(worldId: string, paths: string[], folder: string): Promise<MoveFilesResult>
  }
}
