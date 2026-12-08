// Types shared between main, preload and renderer.

export type ThemeName = 'dark' | 'light'

export interface AppSettings {
  theme: ThemeName
  lastVaultPath: string | null
  recentVaults: string[]
  /** Look for a new version on GitHub a few seconds after opening (never downloads by itself). */
  autoUpdateCheck: boolean
}

/** Self-update from the GitHub Releases of the project. */
export interface UpdateState {
  status: 'idle' | 'disabled' | 'checking' | 'none' | 'available' | 'downloading' | 'ready' | 'error'
  current: string
  auto: boolean
  version?: string
  notes?: string
  percent?: number
  bytesPerSecond?: number
  checkedAt?: string
  /** Why it failed, or why updates are off here (dev build, Linux without AppImage). */
  error?: string
}

export interface VaultConfig {
  schemaVersion: 1
  name: string
  createdAt: string
  appVersion: string
}

export interface VaultInfo {
  path: string
  name: string
  createdAt: string
}

export interface RecentVault {
  path: string
  name: string
}

/** world.json */
/** Crop of an image inside its frame: zoom ≥ 1 and the focus point (0–100 %, like object-position). */
export interface ImageFraming {
  zoom: number
  focusX: number
  focusY: number
}

export interface WorldMeta {
  schemaVersion: 1
  id: string
  name: string
  summary: string
  /** Relative to the world folder, forward slashes. Example: assets/covers/mapa-3fa2b1.png */
  coverAssetPath: string | null
  coverFraming?: ImageFraming | null
  archived: boolean
  createdAt: string
  updatedAt: string
  /** Per-world settings (e.g. the fictional calendar). */
  settings: Record<string, unknown>
}

export interface WorldInput {
  name: string
  summary: string
  /** Token returned by worlds.pickCover(). */
  coverToken?: string | null
  /** Edit only: an image already in this world's Files (assets/…), copied into assets/covers. */
  coverFromAsset?: string | null
  removeCover?: boolean
  /** Crop of the cover (kept as is when undefined). */
  coverFraming?: ImageFraming | null
}

export interface PickedImage {
  token: string
  fileName: string
}

export type StorageCategoryKey = 'wiki' | 'images' | 'maps' | 'audio' | 'sheetsFlows' | 'other'

export interface StorageCategory {
  key: StorageCategoryKey
  label: string
  bytes: number
  files: number
}

export interface StorageReport {
  worldId: string
  totalBytes: number
  totalFiles: number
  categories: StorageCategory[]
  scannedAt: string
}

export interface OrphanFile {
  /** Relative to the world folder, forward slashes (assets/...). */
  path: string
  bytes: number
}

export interface TrashOrphansResult {
  trashed: number
  failed: number
  freedBytes: number
}

export interface ExportResult {
  canceled: boolean
  filePath?: string
  bytes?: number
}

export interface ImportResult {
  canceled: boolean
  world?: WorldMeta
  /** True when the imported world received a new id/name because the original already existed. */
  duplicated?: boolean
}

export type IpcResult<T> = { ok: true; data: T } | { ok: false; error: string }

/* ------------------------------------------------------------------ */
/* Entities (single source of truth), journal, links, files           */
/* ------------------------------------------------------------------ */

export type EntityType = 'character' | 'creature' | 'location' | 'faction' | 'item' | 'concept' | 'custom'
export type RelationCategory = 'social' | 'family' | 'spatial' | 'causal'
export type PropertyValue = string | number | boolean

export interface EntityRelation {
  targetEntityId: string
  /** Example: "inimigo de", "membro de", "pai de", "localizado em" */
  label: string
  category: RelationCategory
}

/** One record of entities.json. The long text lives in wiki/<id>.md. */
export interface Entity {
  id: string
  worldId: string
  type: EntityType
  name: string
  aliases: string[]
  /** Short text shown in tooltips and canvas cards. */
  summary: string
  /** Relative path inside the world folder (assets/...). */
  avatarAssetPath?: string
  avatarFraming?: ImageFraming
  tags: string[]
  color?: string
  properties: Record<string, PropertyValue>
  linkedSheetId?: string
  relations: EntityRelation[]
  createdAt: string
  updatedAt: string
}

export interface EntityCreateInput {
  type: EntityType
  name: string
  summary?: string
  /** Initial Markdown body. */
  body?: string
}

/** Partial update. null removes an optional field. */
export interface EntityPatch {
  type?: EntityType
  name?: string
  aliases?: string[]
  summary?: string
  avatarAssetPath?: string | null
  avatarFraming?: ImageFraming | null
  tags?: string[]
  color?: string | null
  properties?: Record<string, PropertyValue>
  linkedSheetId?: string | null
  relations?: EntityRelation[]
}

export type JournalKind = 'idea' | 'session'
export type IdeaStatus = 'open' | 'converted' | 'discarded'

/** Frontmatter of journal/<id>.md (sessions and ideas share the folder). */
export interface JournalMeta {
  id: string
  kind: JournalKind
  title: string
  createdAt: string
  updatedAt: string
  tags: string[]
  status?: IdeaStatus
  convertedToEntityId?: string
  sessionNumber?: number
  /** YYYY-MM-DD */
  sessionDate?: string
  /** First characters of the body as plain text, for list views. */
  preview: string
}

export interface JournalDoc {
  meta: JournalMeta
  body: string
}

export interface JournalCreateInput {
  kind: JournalKind
  title: string
  body?: string
  sessionNumber?: number
  sessionDate?: string
}

export interface JournalPatch {
  title?: string
  tags?: string[]
  status?: IdeaStatus
  sessionNumber?: number
  sessionDate?: string
}

export interface ConvertIdeaInput {
  type: EntityType
  name?: string
}

export type DocKind = 'entity' | 'journal' | 'flow' | 'map' | 'event' | 'tree' | 'sheet' | 'vtt'

export interface BacklinkSource {
  kind: DocKind
  id: string
  title: string
  journalKind?: JournalKind
}

export interface IncomingRelation {
  fromEntityId: string
  fromName: string
  label: string
  category: RelationCategory
}

export interface Backlinks {
  mentions: BacklinkSource[]
  relations: IncomingRelation[]
}

export interface SearchHit {
  kind: DocKind
  id: string
  title: string
  snippet: string
  journalKind?: JournalKind
}

export type AssetKind = 'image' | 'audio' | 'pdf' | 'other'

export interface AssetFile {
  /** Relative to the world folder: assets/... */
  path: string
  size: number
  modifiedAt: string
  kind: AssetKind
  /** No record of the world references this file. */
  orphan: boolean
}

export interface AssetListing {
  files: AssetFile[]
  /** Every folder under assets/, relative to the world folder, including empty ones. */
  folders: string[]
}

export interface ImportAssetsResult {
  imported: string[]
  skipped: number
  /** Files with a name already in the Files where the user chose to keep only the original. */
  kept?: number
}

export interface MoveFilesResult {
  moved: Array<{ from: string; to: string }>
  skipped: number
  /** World files (pages, sheets, scenes…) whose references were updated. */
  updatedFiles: number
}

/* ------------------------------------------------------------------ */
/* Campaign flows                                                     */
/* ------------------------------------------------------------------ */

export type FlowNodeType = 'scene' | 'check' | 'note' | 'frame' | 'image'
export type ExecStatus = 'pending' | 'current' | 'done' | 'discarded'
export type NoteKind = 'note' | 'clue' | 'lock' | 'trigger' | 'stat'
export type EdgeLineStyle = 'curve' | 'orthogonal' | 'straight' | 'step'
/** Where the Success/Fail ports of a check sit. */
export type CheckOutputDirection = 'bottom' | 'right'

export interface ScenePaletteEntry {
  id: string
  label: string
  color: string
}

/** A note. Docked notes live inside scene/check data; free notes are canvas nodes. */
export interface FlowNote {
  id: string
  kind: NoteKind
  color: string
  /** Markdown subset: paragraphs, lists, [ ] checkboxes, **bold**, *italic*, [@Name](entity:id). */
  text: string
}

export interface SceneData {
  title: string
  summary: string
  colorId: string
  status: ExecStatus
  notesAbove: FlowNote[]
  notesBelow: FlowNote[]
  /** Entities linked by hand, in addition to the ones mentioned with @ in the texts. */
  linkedEntityIds: string[]
  /** Journal session with the long record of this scene. */
  journalDocId?: string
  /** VTT scene activated by the node's button. */
  vttSceneId?: string
}

export interface CheckData {
  title: string
  condition: string
  consequence: string
  status: ExecStatus
  notesAbove: FlowNote[]
  notesBelow: FlowNote[]
  linkedEntityIds: string[]
  outputDirection: CheckOutputDirection
}

export type NoteNodeData = Omit<FlowNote, 'id'>

export interface FrameData {
  title: string
  tint: string
}

export interface ImageNodeData {
  assetPath: string
  caption: string
  framing?: ImageFraming | null
}

export interface FlowNodeRecord {
  id: string
  type: FlowNodeType
  position: { x: number; y: number }
  /** Frame that contains this node (position is relative to the frame). */
  parentId?: string
  width?: number
  height?: number
  data: Record<string, unknown>
}

export interface FlowEdgeData {
  color?: string
  lineStyle: EdgeLineStyle
  /** "The group followed this path". */
  traveled: boolean
  /** Manual bend: offset of the line's middle point from the midpoint between its ends (absent = automatic). */
  bend?: { dx: number; dy: number }
}

export interface FlowEdgeRecord {
  id: string
  source: string
  target: string
  sourceHandle?: string | null
  targetHandle?: string | null
  label?: string
  data: FlowEdgeData
}

/** flows/<id>.json */
export interface FlowDoc {
  schemaVersion: 1
  id: string
  name: string
  folderId: string | null
  createdAt: string
  updatedAt: string
  palette: ScenePaletteEntry[]
  nodes: FlowNodeRecord[]
  edges: FlowEdgeRecord[]
  viewport?: { x: number; y: number; zoom: number }
}

export interface FlowFolder {
  id: string
  name: string
}

export interface FlowMeta {
  id: string
  name: string
  folderId: string | null
  updatedAt: string
  sceneCount: number
  doneCount: number
}

export interface FlowIndex {
  folders: FlowFolder[]
  flows: FlowMeta[]
}

export interface FlowMetaPatch {
  name?: string
  folderId?: string | null
}

/* ------------------------------------------------------------------ */
/* Calendar, chronos, maps, genealogy, graph                          */
/* ------------------------------------------------------------------ */

/** A date in the world's calendar. month is the 0-based index of the month in CalendarConfig.months. */
export interface WorldDate {
  year: number
  month: number
  day: number
}

export interface CalendarMonth {
  id: string
  name: string
  days: number
}

export interface CalendarMoon {
  id: string
  name: string
  /** Days from one new moon to the next. */
  cycleDays: number
  /** Shifts the cycle: on absolute day 0 the moon is this many days into its cycle. */
  offsetDays: number
  color: string
}

export interface CalendarSeason {
  id: string
  name: string
  /** Start of the season (month index + day). */
  month: number
  day: number
  color: string
}

export interface CalendarHoliday {
  id: string
  name: string
  month: number
  day: number
  color: string
  description: string
}

/** Stored in world.json → settings.calendar */
export interface CalendarConfig {
  schemaVersion: 1
  name: string
  months: CalendarMonth[]
  weekdays: string[]
  /** Weekday index of the first day of year 1. */
  epochWeekday: number
  /** Shown after the year number, e.g. "DR" → "1492 DR". */
  yearSuffix: string
  moons: CalendarMoon[]
  seasons: CalendarSeason[]
  holidays: CalendarHoliday[]
  /** Today in the campaign. */
  currentDate: WorldDate
}

export interface ChronosTrack {
  id: string
  name: string
  color: string
}

export interface ChronosEra {
  id: string
  name: string
  start: WorldDate
  end: WorldDate
  color: string
}

export interface ChronosEvent {
  id: string
  trackId: string
  title: string
  start: WorldDate
  /** Present for events that last more than one day. */
  end?: WorldDate
  color?: string
  /** Markdown (supports @mentions). */
  description: string
  /** Entities this event is about (Rule 3: timeline points to entityId). */
  entityIds: string[]
}

/** chronos.json at the world root */
export interface ChronosDoc {
  schemaVersion: 1
  tracks: ChronosTrack[]
  eras: ChronosEra[]
  events: ChronosEvent[]
}

export type MapPoint = [number, number]

export interface MapLayer {
  id: string
  name: string
  visible: boolean
}

export interface MapPin {
  id: string
  layerId: string
  x: number
  y: number
  /** Used when no entity is linked; a linked pin always shows the entity's current name. */
  label: string
  entityId?: string
  color: string
}

export interface MapShape {
  id: string
  layerId: string
  name: string
  points: MapPoint[]
  color: string
  entityId?: string
}

export interface MapScale {
  /** Real-world units per image pixel; null until the map is calibrated. */
  unitsPerPixel: number | null
  unit: string
}

/** maps/<id>.json — coordinates are in image pixels. */
export interface MapDoc {
  schemaVersion: 1
  id: string
  name: string
  imagePath: string
  width: number
  height: number
  scale: MapScale
  layers: MapLayer[]
  pins: MapPin[]
  regions: MapShape[]
  routes: MapShape[]
  createdAt: string
  updatedAt: string
}

export interface MapMeta {
  id: string
  name: string
  imagePath: string
  updatedAt: string
  pinCount: number
}

export interface MapCreateInput {
  name: string
  imagePath: string
  width: number
  height: number
}

/** genealogy/<id>.json — family links themselves live in the entities' relations (SSOT). */
export interface GenealogyTree {
  schemaVersion: 1
  id: string
  name: string
  /** Characters (or other entities) shown in this tree. */
  memberIds: string[]
  /** Manual positions; members without one are placed by the automatic layout. */
  positions: Record<string, { x: number; y: number }>
  createdAt: string
  updatedAt: string
}

export interface GenealogyMeta {
  id: string
  name: string
  memberCount: number
  updatedAt: string
}

/** Entity → entity links found in wiki pages (@mentions). */
export interface MentionEdge {
  from: string
  to: string
  count: number
}

/* ------------------------------------------------------------------ */
/* Modular sheets, bestiary and dice                                  */
/* ------------------------------------------------------------------ */

export type SheetBlockType =
  | 'attributes'
  | 'skills'
  | 'resources'
  | 'values'
  | 'actions'
  | 'conditions'
  | 'counters'
  | 'inventoryList'
  | 'inventoryGrid'
  | 'cards'
  | 'tags'
  | 'text'
  | 'portrait'

/** Formula fields hold a safe expression: numbers, + - * / % ^, functions and @{Name}, @{Name.mod}, @{Name.max}. */
export type Formula = string

export interface SheetItemBase {
  id: string
  name: string
}
export interface AttributeItem extends SheetItemBase {
  value: Formula
}
export interface SkillItem extends SheetItemBase {
  value: Formula
}
export interface ResourceItem extends SheetItemBase {
  current: number
  max: Formula
  color: string
  /** Stress / corruption style: a full bar is bad. */
  inverted: boolean
}
export interface ValueItem extends SheetItemBase {
  value: Formula
}
export interface ActionItem extends SheetItemBase {
  /** Roll notation, may use dice: "1d20 + @{Força.mod}". */
  attack: Formula
  damage: Formula
  notes: string
}
export interface ConditionItem extends SheetItemBase {
  description: string
  active: boolean
}
export interface CounterItem extends SheetItemBase {
  kind: 'counter' | 'clock'
  value: number
  max: number
}
export interface InventoryListItem extends SheetItemBase {
  qty: number
  weight: number
  notes: string
  equipped: boolean
}
export interface InventoryGridItem extends SheetItemBase {
  x: number
  y: number
  w: number
  h: number
  color: string
  notes: string
  /** false = waiting outside the grid (no room). */
  placed: boolean
}
export interface CardItem extends SheetItemBase {
  cost: string
  tags: string[]
  description: string
  uses: number
  maxUses: number
  roll: Formula
}
export interface TagItem extends SheetItemBase {
  degree: number
}

export type SkillMode = 'sum' | 'pool' | 'rollUnder'

interface BlockBase {
  id: string
  title: string
  /** Columns the block spans in the sheet grid (clamped to the sheet's column count). */
  span: 1 | 2 | 3
}
export type SheetBlock = BlockBase &
  (
    | { type: 'attributes'; items: AttributeItem[]; modFormula: Formula; rollFormula: Formula }
    | { type: 'skills'; items: SkillItem[]; mode: SkillMode; die: number; target: number }
    | { type: 'resources'; items: ResourceItem[] }
    | { type: 'values'; items: ValueItem[] }
    | { type: 'actions'; items: ActionItem[] }
    | { type: 'conditions'; items: ConditionItem[] }
    | { type: 'counters'; items: CounterItem[] }
    | { type: 'inventoryList'; items: InventoryListItem[]; capacity: Formula }
    | { type: 'inventoryGrid'; items: InventoryGridItem[]; cols: number; rows: number }
    | { type: 'cards'; items: CardItem[] }
    | { type: 'tags'; items: TagItem[] }
    | { type: 'text'; text: string }
    | { type: 'portrait'; imagePath?: string; caption: string; /** 1 = fits the frame */ zoom: number; /** focus point of the crop, 0–100 % */ focusX: number; focusY: number; aspect: 'square' | 'tall' | 'wide' }
  )

export type SheetKind = 'sheet' | 'template'
export type SheetCategory = 'character' | 'creature'

/** sheets/<id>.json. Linked entities point here through Entity.linkedSheetId (single source of truth). */
export interface SheetDoc {
  schemaVersion: 1
  id: string
  name: string
  kind: SheetKind
  category: SheetCategory
  columns: 1 | 2 | 3
  blocks: SheetBlock[]
  /** Name of the template or preset it was created from (informational). */
  origin: string
  createdAt: string
  updatedAt: string
}

export interface SheetMeta {
  id: string
  name: string
  kind: SheetKind
  category: SheetCategory
  blockCount: number
  updatedAt: string
}

export interface SheetCreateInput {
  name: string
  kind: SheetKind
  category: SheetCategory
  columns: 1 | 2 | 3
  blocks: SheetBlock[]
  origin: string
}

export interface DieResult {
  value: number
  kept: boolean
  exploded?: boolean
  success?: boolean
}
export interface DiceRecord {
  notation: string
  sides: number
  rolls: DieResult[]
  value: number
  /** Present when the term counts successes (pool). */
  successes?: number
}
export type RollSegment = { text: string } | { dice: DiceRecord }

/** One line of rolls.json (persistent roll history of the world). */
export interface RollRecord {
  id: string
  at: string
  label: string
  notation: string
  total: number
  segments: RollSegment[]
  tone: 'good' | 'bad' | 'neutral'
  outcome?: string
  sheetId?: string
  sheetName?: string
}

/* ------------------------------------------------------------------ */
/* Local VTT                                                          */
/* ------------------------------------------------------------------ */

export type VttMode = 'tactical' | 'theater'
export type VttGridType = 'square' | 'hex' | 'none'

export interface VttGrid {
  type: VttGridType
  /** Cell size in map pixels. */
  size: number
  offsetX: number
  offsetY: number
  color: string
  opacity: number
  /** Real distance of one cell ("1,5 m", "5 ft"). */
  unitsPerCell: number
  unit: string
}

export interface TokenBar {
  name: string
  current: number
  max: number
  color: string
  inverted: boolean
}

export interface VttToken {
  id: string
  name: string
  /** Wiki entity this token represents (avatar + sheet). */
  entityId?: string
  /** 'linked': bars/conditions are the entity's sheet. 'instance': own copy (several goblins of one creature). */
  linkMode: 'linked' | 'instance'
  /** Center in map pixels. */
  x: number
  y: number
  /** Footprint in cells. */
  size: number
  imagePath?: string
  framing?: ImageFraming | null
  color: string
  /** Only the GM sees it. */
  hidden: boolean
  /** Legacy (v0.6.0) light radius in cells. normalizeScene migrates it to an attached VttLight and keeps 0 here. */
  light: number
  bars: TokenBar[]
  conditions: string[]
  showBars: boolean
  /** Object marker (a dropped weapon, a chest, a key…): small, no bars, shown with an icon or picture. */
  object?: VttObjectIcon
}

/** Icons for object tokens (see OBJECT_ICONS in the renderer). */
export type VttObjectIcon = 'sword' | 'axe' | 'bow' | 'gun' | 'shield' | 'potion' | 'key' | 'chest' | 'coins' | 'scroll' | 'gem' | 'skull' | 'box'

export type VttTemplateKind = 'cone' | 'burst' | 'emanation' | 'line'

/** Area of effect drawn on the map (spells, breath weapons, auras). */
export interface VttTemplate {
  id: string
  kind: VttTemplateKind
  /** Origin (cone, line) or center (burst, emanation) in map pixels. */
  x: number
  y: number
  /** Length (cone, line) or radius (burst, emanation), in cells. */
  size: number
  /** Direction in degrees, 0 = right, clockwise (cone, line). */
  angle: number
  /** Cone opening in degrees. */
  spread: number
  /** Line width in cells. */
  width: number
  color: string
  /** Only the GM sees it. */
  hidden: boolean
  /** Name of the profile range it shows ("Curto"), drawn on the map; ranges toggled from the token popup. */
  label?: string
  /** Emanation around a token: follows it and counts from the token's edge. */
  tokenId?: string
}

/** Freehand mark drawn by the GM (arrows, circles, notes on the map). */
export interface VttDrawing {
  id: string
  /** Polyline in map pixels. */
  points: number[]
  color: string
  /** Stroke width in map pixels. */
  width: number
  hidden: boolean
}

export interface VttWall {
  id: string
  /** x1, y1, x2, y2 in map pixels. */
  c: [number, number, number, number]
  door: boolean
  open: boolean
}

export interface VttLight {
  id: string
  x: number
  y: number
  /** Radius in cells. */
  radius: number
  color: string
  /** How strongly the light tints what it reaches, 0 (white light) to 1. Absent = 0.5. */
  intensity?: number
  /** Attached to a token: the light follows it (x/y keep the last known position). */
  tokenId?: string
}

export interface FogOp {
  /** Lets the GM pick an area later (show/hide it, delete it). */
  id: string
  op: 'reveal' | 'hide'
  shape: 'brush' | 'rect'
  /** Brush: polyline points; rect: two corners. Map pixels. */
  points: number[]
  /** Brush radius in map pixels. */
  radius: number
}

export interface VttPortrait {
  id: string
  entityId?: string
  name: string
  imagePath?: string
  framing?: ImageFraming | null
  /** On the stage for the GM only (prepared, not revealed yet). */
  hidden?: boolean
}

/** "Quadro" of a Theater of the Mind scene: its own backdrop, framing, portraits and caption. */
export interface TheaterLayout {
  id: string
  name: string
  backgroundPath?: string
  /** How the backdrop is framed on screen (pan with the mouse, zoom with the wheel). */
  framing?: ImageFraming | null
  /** cover: fills the screen (crops the edges); contain: the whole image is shown. */
  fit: 'cover' | 'contain'
  portraits: VttPortrait[]
  spotlightId?: string
  caption: string
}

/** What the players window shows: chosen by the GM ("Mostrar aos jogadores") or following the GM screen. */
export interface PlayersLive {
  sceneId: string
  mode: VttMode
  layoutId?: string
}

export interface InitiativeEntry {
  id: string
  name: string
  tokenId?: string
  entityId?: string
  value: number
  hidden: boolean
}

export interface VttView {
  x: number
  y: number
  w: number
  h: number
}

/** vtt/<id>.json */
export interface VttScene {
  schemaVersion: 1
  id: string
  name: string
  mode: VttMode
  mapPath?: string
  mapWidth: number
  mapHeight: number
  grid: VttGrid
  tokens: VttToken[]
  walls: VttWall[]
  lights: VttLight[]
  templates: VttTemplate[]
  drawings: VttDrawing[]
  fog: { enabled: boolean; ops: FogOp[] }
  lighting: { enabled: boolean; darkness: number }
  theater: { layouts: TheaterLayout[]; activeLayoutId: string }
  initiative: { round: number; turn: number; entries: InitiativeEntry[]; visible: boolean; formula: string }
  /** World rectangle shown to the players when the camera does not follow the GM. */
  playersView?: VttView
  createdAt: string
  updatedAt: string
}

export interface VttSceneMeta {
  id: string
  name: string
  mode: VttMode
  mapPath?: string
  tokenCount: number
  updatedAt: string
}

export interface SoundTrack {
  id: string
  name: string
  path: string
  kind: 'music' | 'ambience' | 'effect'
  loop: boolean
  volume: number
}

export interface Soundboard {
  schemaVersion: 1
  tracks: SoundTrack[]
}

/* ------------------------------ table settings ------------------------------ */

/** Reference cards of a table profile: conditions (toggled on tokens), ranges in cells, damage and free rules/notes. */
export type TableEntryKind = 'condition' | 'range' | 'damage' | 'rule'

export interface TableEntry {
  id: string
  kind: TableEntryKind
  name: string
  /** A short emoji or symbol shown on tokens and in the list ('' = none). */
  icon: string
  description: string
  /** range: distance in grid cells. */
  cells?: number
  /** damage: dice formula ("2d6+3"). */
  formula?: string
}

/** counter: a free number (Medo, Ameaça). countdown: starts at `max` and ticks down to 0 (rituals, fuses). */
export interface TableTracker {
  id: string
  kind: 'counter' | 'countdown'
  name: string
  value: number
  max: number
  showPlayers: boolean
}

/** "Perfil de Mesa": the reference and trackers of one game system or campaign. */
export interface TableProfile {
  id: string
  name: string
  entries: TableEntry[]
  trackers: TableTracker[]
}

/** vtt/_table.json — "Configurações de Mesa" of a world. */
export interface TableSettings {
  schemaVersion: 1
  activeProfileId: string
  profiles: TableProfile[]
  /** Active conditions of linked tokens, by entity: they follow the character from scene to scene. */
  entityConditions: Record<string, string[]>
}

/** What the players see of the table settings. */
export interface PlayersTable {
  trackers: TableTracker[]
  /** Condition name → icon, to draw the markers on tokens. */
  icons: Record<string, string>
}

/** What the players window receives (hidden things are already removed by the GM window). */
export interface TrailStroke {
  id: string
  color: string
  width: number
  /** x, y, age (ms) triples. */
  points: number[]
}

export type PlayersMessage =
  | { type: 'scene'; worldId: string; scene: VttScene | null; blackout: boolean; table?: PlayersTable }
  | { type: 'camera'; view: VttView }
  | { type: 'ping'; x: number; y: number; color: string }
  | { type: 'ruler'; points: number[] | null; label: string }
  /** Laser pointer: live points as x, y, age-in-ms triples (empty = gone). */
  | { type: 'trail'; trails: TrailStroke[] }
