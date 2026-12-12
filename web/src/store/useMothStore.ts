import { create } from 'zustand'
import { sampleProgram } from '../data/sampleProgram'
import { makeInitialMemory, makeInitialRegisters } from '../lib/machineDefaults'
import type { MemoryRow, RegisterName, Registers, RunStatus } from '../types/moth'
import { isMipsFile } from '../lib/fileTypes'
import {
  bridgeAssemble, bridgeAvailable, bridgeCreateFile, bridgeCreateFolder, bridgeDeletePath,
  bridgeForgetWorkspace, bridgeGetState, bridgeOpenFile, bridgeOpenFolder, bridgeOpenWorkspace,
  bridgeOpenWorkspaceFile, bridgeReadFile, bridgeRecentWorkspaces, bridgeRenamePath, bridgeRenameWorkspace, bridgeReset, bridgeRun,
  bridgeRunToLine, bridgeRunWithoutDebugging, bridgeSaveFile, bridgeSaveWorkspaceAs, bridgeScanWorkspace, bridgeSetBreakpoints, bridgeStepInto,
  bridgeStepOut, bridgeStepOver, bridgeStop, bridgeSubmitInput, bridgeUpdateWorkspace, bridgeWriteFile,
  getBridgeInstructions, initBridge, takeBridgeOutputDelta,
  type BridgeCallFrame, type BridgeInstruction, type BridgeProjectResult, type BridgeRecentWorkspace,
  type BridgeRuntimeError, type BridgeSnapshot, type LintError, type ProblemEntry,
} from '../lib/mothBridge'

export type TerminalTab = 'TERMINAL' | 'PROBLEMS' | 'DEBUG CONSOLE'

export interface ConfirmRequest {
  title: string
  message: string
  confirmLabel: string
  action: () => void
}

export interface PromptRequest {
  title: string
  label: string
  value: string
  confirmLabel: string
  action: (value: string) => void
}

interface MothState {
  code: string
  fileName: string
  currentFilePath: string | null
  filePaths: Record<string, string>
  openedFiles: string[]
  projectPath: string | null
  projectName: string | null
  projectFolders: string[]
  /** Every file path shown in the Explorer, source or not. */
  workspaceFiles: string[]
  /** Explorer files that should be opened only after a raw-text confirmation. */
  binaryFiles: Record<string, true>
  /** Saved .moth-workspace file backing this workspace, if any. */
  workspaceFile: string | null
  /** Recent workspace folders, newest first, from the desktop registry. */
  recentWorkspaces: BridgeRecentWorkspace[]
  showWorkspaceChooser: boolean
  confirmRequest: ConfirmRequest | null
  promptRequest: PromptRequest | null
  machineCode: BridgeInstruction[]
  /** Diagnostics from the real assembler for the buffer being edited. */
  lintErrors: LintError[]
  /** Located runtime error from the last snapshot, null when clean. */
  runtimeError: BridgeRuntimeError | null
  bridgeReady: boolean
  waitingForInput: boolean
  inputService: number | null
  pendingInput: string
  programInput: string
  files: Record<string, string>
  /** Text last read from or written to disk, per file, for unsaved markers. */
  savedFiles: Record<string, string>
  openTabs: string[]
  status: RunStatus
  pc: number
  currentLine: number | null
  currentInstruction: string
  currentLabel: string | null
  callStack: BridgeCallFrame[]
  debugSession: boolean
  memoryTruncated: boolean
  panelTabRequest: { tab: 'state' | 'registers'; nonce: number } | null
  /** Icon group matching the tab actually on screen (drives the activity bar). */
  panelTab: 'state' | 'registers'
  registers: Registers
  memory: MemoryRow[]
  consoleLines: string[]
  /** The program's output cursor sits mid-line (a prompt without a newline). */
  outputOpen: boolean
  changedRegs: string[]
  stepIndex: number
  showExplorer: boolean
  showRightPanel: boolean
  showTerminal: boolean
  terminalMaximized: boolean
  terminalTab: TerminalTab
  breakpoints: number[]
  /** Breakpoints per file, so switching tabs does not leak them. */
  breakpointMap: Record<string, number[]>
  showDebugSection: boolean
  showRegsMemSection: boolean
  leftView: 'explorer' | 'search'
  revealRequest: { file: string; line: number; column: number; nonce: number } | null
  searchHighlight: { query: string; caseSensitive: boolean; wholeWord: boolean; useRegex: boolean } | null
  searchMode: 'find' | 'replace'
  statusMessage: string | null
  showShortcutsHelp: boolean
  showSettings: boolean
  // Editor display settings (zoom/wrap/line numbers/minimap/centered/fullscreen)
  editorFontSize: number
  editorWordWrap: boolean
  editorShowLineNumbers: boolean
  editorShowMinimap: boolean
  editorCenteredLayout: boolean
  editorLiveLinting: boolean
  themePreference: ThemePreference
  editorTheme: 'dark' | 'light'
  editorFullscreen: boolean
  cursorLine: number
  cursorColumn: number
  setCode: (code: string) => void
  setFileName: (name: string) => void
  setProgramInput: (value: string) => void
  setPendingInput: (value: string) => void
  submitInput: () => void
  openFileDialog: () => void
  openProjectFolder: () => void
  openWorkspaceFileDialog: () => void
  openWorkspace: (path: string) => void
  openWorkspaceEntry: (relative: string) => void
  saveWorkspaceAs: () => void
  renameWorkspace: (name?: string) => void
  refreshWorkspace: () => void
  closeWorkspace: () => void
  restoreLastWorkspace: () => void
  loadRecentWorkspaces: () => void
  forgetRecentWorkspace: (path: string) => void
  setShowWorkspaceChooser: (v: boolean) => void
  requestConfirm: (request: ConfirmRequest) => void
  dismissConfirm: () => void
  requestPrompt: (request: PromptRequest) => void
  dismissPrompt: () => void
  saveToDisk: (saveAs?: boolean) => void
  saveAllToDisk: () => void
  createFile: (folder?: string) => void
  createFolder: (folder?: string) => void
  renameEntry: (relative: string, name: string) => void
  deleteEntry: (relative: string) => void
  closeTab: (name: string) => void
  closeActiveTab: () => void
  setLeftView: (view: 'explorer' | 'search') => void
  setSearchMode: (mode: 'find' | 'replace') => void
  setStatusMessage: (msg: string | null) => void
  setShowShortcutsHelp: (v: boolean) => void
  toggleShortcutsHelp: () => void
  setShowSettings: (v: boolean) => void
  toggleSettings: () => void
  requestReveal: (file: string, line: number, column?: number) => void
  setSearchHighlight: (h: { query: string; caseSensitive: boolean; wholeWord: boolean; useRegex: boolean } | null) => void
  increaseFontSize: () => void
  decreaseFontSize: () => void
  resetFontSize: () => void
  setEditorFontSize: (size: number) => void
  toggleWordWrap: () => void
  toggleLineNumbers: () => void
  toggleMinimap: () => void
  toggleCenteredLayout: () => void
  toggleLiveLinting: () => void
  setEditorTheme: (theme: ThemePreference) => void
  setLintErrors: (errors: LintError[]) => void
  toggleEditorFullscreen: () => void
  setEditorFullscreen: (v: boolean) => void
  setCursorPosition: (line: number, column: number) => void
  assembleBackend: () => void
  reset: () => void
  startDebug: (forceRestart?: boolean) => void
  step: () => void
  stepInto: () => void
  stepOut: () => void
  run: () => void
  runWithoutDebugging: () => void
  runToCursor: () => void
  stop: () => void
  toggleExplorer: () => void
  toggleRightPanel: () => void
  toggleTerminal: () => void
  toggleTerminalMax: () => void
  setTerminalTab: (tab: TerminalTab) => void
  toggleBreakpoint: (line: number) => void
  toggleDebugSection: () => void
  toggleRegsMemSection: () => void
  windowMaximized: boolean
  setWindowMaximized: (v: boolean) => void
  saveBeforeClose: () => Promise<boolean>
}

const initialConsole = [
  'Moth IDE ready.',
]

const initialFiles: Record<string, string> = {
  'main.asm': sampleProgram,
}

// --- Editor display settings (persisted separately from app layout) ---
export const EDITOR_DEFAULT_FONT_SIZE = 15
export const EDITOR_MIN_FONT_SIZE = 9
export const EDITOR_MAX_FONT_SIZE = 28
const EDITOR_SETTINGS_KEY = 'moth-editor-v1'
export type ThemePreference = 'dark' | 'light' | 'system'
const LIGHT_QUERY = '(prefers-color-scheme: light)'

function systemTheme(): 'dark' | 'light' {
  return window.matchMedia?.(LIGHT_QUERY).matches ? 'light' : 'dark'
}

export function resolveTheme(pref: ThemePreference): 'dark' | 'light' {
  return pref === 'system' ? systemTheme() : pref
}

export interface EditorSettings {
  fontSize: number
  wordWrap: boolean
  showLineNumbers: boolean
  showMinimap: boolean
  centeredLayout: boolean
  liveLinting: boolean
  theme: ThemePreference
}

export const defaultEditorSettings: EditorSettings = {
  fontSize: EDITOR_DEFAULT_FONT_SIZE,
  wordWrap: false,
  showLineNumbers: true,
  showMinimap: true,
  centeredLayout: false,
  liveLinting: true,
  theme: 'system',
}

export function clampFontSize(n: number): number {
  if (!Number.isFinite(n)) return EDITOR_DEFAULT_FONT_SIZE
  return Math.min(EDITOR_MAX_FONT_SIZE, Math.max(EDITOR_MIN_FONT_SIZE, Math.round(n)))
}

export function loadEditorSettings(): EditorSettings {
  try {
    const raw = localStorage.getItem(EDITOR_SETTINGS_KEY)
    if (!raw) return { ...defaultEditorSettings }
    const p = JSON.parse(raw) as Partial<EditorSettings>
    return {
      fontSize: clampFontSize(p.fontSize ?? EDITOR_DEFAULT_FONT_SIZE),
      wordWrap: !!p.wordWrap,
      // Line numbers always start visible on load (toggle via View menu works per-session)
      showLineNumbers: true,
      showMinimap: p.showMinimap !== false,
      // Centered layout always starts off so the editor is full-bleed
      // edge-to-edge on launch; the CTR toggle still works per-session.
      centeredLayout: false,
      liveLinting: p.liveLinting !== false,
      theme: p.theme === 'light' || p.theme === 'dark' ? p.theme : 'system',
    }
  } catch {
    return { ...defaultEditorSettings }
  }
}

export function saveEditorSettings(s: EditorSettings) {
  try {
    localStorage.setItem(EDITOR_SETTINGS_KEY, JSON.stringify(s))
  } catch { /* storage unavailable */ }
}

function editorSettingsFromState(s: { editorFontSize: number; editorWordWrap: boolean; editorShowLineNumbers: boolean; editorShowMinimap: boolean; editorCenteredLayout: boolean; editorLiveLinting: boolean; themePreference: ThemePreference }): EditorSettings {
  return {
    fontSize: s.editorFontSize,
    wordWrap: s.editorWordWrap,
    showLineNumbers: s.editorShowLineNumbers,
    showMinimap: s.editorShowMinimap,
    centeredLayout: s.editorCenteredLayout,
    liveLinting: s.editorLiveLinting,
    theme: s.themePreference,
  }
}

const initialEditorSettings = loadEditorSettings()

const WORKSPACE_KEY = 'moth-workspace-v1'
// Bumped when the default layout changes, so old sessions keep their files
// but pick up the new panel visibility once.
const LAYOUT_VERSION = 2
interface WorkspaceState {
  layoutVersion: number
  code: string
  fileName: string
  currentFilePath: string | null
  filePaths: Record<string, string>
  openedFiles: string[]
  projectPath: string | null
  projectName: string | null
  projectFolders: string[]
  workspaceFiles: string[]
  binaryFiles: Record<string, true>
  workspaceFile: string | null
  files: Record<string, string>
  savedFiles: Record<string, string>
  openTabs: string[]
  showExplorer: boolean
  showRightPanel: boolean
  showTerminal: boolean
  terminalTab: TerminalTab
  showDebugSection: boolean
  showRegsMemSection: boolean
  leftView: 'explorer' | 'search'
}

function loadWorkspaceState(): Partial<WorkspaceState> {
  try {
    const raw = localStorage.getItem(WORKSPACE_KEY)
    if (!raw) return {}
    const p = JSON.parse(raw) as Partial<WorkspaceState>
    if (!p || typeof p !== 'object') return {}
    const files = p.files && typeof p.files === 'object' ? (p.files as Record<string, string>) : null
    const fileName = typeof p.fileName === 'string' && p.fileName ? p.fileName : null
    const code = typeof p.code === 'string' ? p.code : null
    const openTabs = Array.isArray(p.openTabs) ? p.openTabs.filter((x): x is string => typeof x === 'string') : null
    const out: Partial<WorkspaceState> = {}
    if (files) out.files = files
    if (p.savedFiles && typeof p.savedFiles === 'object') out.savedFiles = p.savedFiles as Record<string, string>
    if (fileName) out.fileName = fileName
    if (code !== null) out.code = code
    if (openTabs && openTabs.length) out.openTabs = openTabs
    if (typeof p.currentFilePath === 'string' || p.currentFilePath === null) out.currentFilePath = p.currentFilePath ?? null
    if (p.filePaths && typeof p.filePaths === 'object') out.filePaths = p.filePaths as Record<string, string>
    if (Array.isArray(p.openedFiles)) out.openedFiles = p.openedFiles.filter((x): x is string => typeof x === 'string')
    if (typeof p.projectPath === 'string' || p.projectPath === null) out.projectPath = p.projectPath ?? null
    if (typeof p.projectName === 'string' || p.projectName === null) out.projectName = p.projectName ?? null
    if (Array.isArray(p.projectFolders)) out.projectFolders = p.projectFolders.filter((x): x is string => typeof x === 'string')
    if (Array.isArray(p.workspaceFiles)) out.workspaceFiles = p.workspaceFiles.filter((x): x is string => typeof x === 'string')
    if (p.binaryFiles && typeof p.binaryFiles === 'object') out.binaryFiles = p.binaryFiles as Record<string, true>
    if (typeof p.workspaceFile === 'string' || p.workspaceFile === null) out.workspaceFile = p.workspaceFile ?? null
    if (p.layoutVersion === LAYOUT_VERSION) {
      if (typeof p.showExplorer === 'boolean') out.showExplorer = p.showExplorer
      if (typeof p.showRightPanel === 'boolean') out.showRightPanel = p.showRightPanel
      if (typeof p.showTerminal === 'boolean') out.showTerminal = p.showTerminal
      if (typeof p.showDebugSection === 'boolean') out.showDebugSection = p.showDebugSection
      if (typeof p.showRegsMemSection === 'boolean') out.showRegsMemSection = p.showRegsMemSection
      if (p.leftView === 'explorer' || p.leftView === 'search') out.leftView = p.leftView
    }
    if (p.terminalTab === 'TERMINAL' || p.terminalTab === 'PROBLEMS' || p.terminalTab === 'DEBUG CONSOLE') out.terminalTab = p.terminalTab
    return out
  } catch {
    return {}
  }
}

function saveWorkspaceState(s: MothState) {
  try {
    const data: WorkspaceState = {
      layoutVersion: LAYOUT_VERSION,
      code: s.code,
      fileName: s.fileName,
      currentFilePath: s.currentFilePath,
      filePaths: s.filePaths,
      openedFiles: s.openedFiles,
      projectPath: s.projectPath,
      projectName: s.projectName,
      projectFolders: s.projectFolders,
      workspaceFiles: s.workspaceFiles,
      binaryFiles: s.binaryFiles,
      workspaceFile: s.workspaceFile,
      files: s.files,
      savedFiles: s.savedFiles,
      openTabs: s.openTabs,
      showExplorer: s.showExplorer,
      showRightPanel: s.showRightPanel,
      showTerminal: s.showTerminal,
      terminalTab: s.terminalTab,
      showDebugSection: s.showDebugSection,
      showRegsMemSection: s.showRegsMemSection,
      leftView: s.leftView,
    }
    localStorage.setItem(WORKSPACE_KEY, JSON.stringify(data))
  } catch { /* ignore */ }
}

const initialWorkspace = loadWorkspaceState()
const initialShowDebugSection = initialWorkspace.showDebugSection ?? true
const initialShowRegsMemSection = initialWorkspace.showDebugSection === false ? (initialWorkspace.showRegsMemSection ?? false) : false

// The one problems list: assembler diagnostics plus the located runtime
// error. Editor markers, the Problems tab, and the status bar all read it.
export function getProblems(s: Pick<MothState, 'lintErrors' | 'runtimeError'>): ProblemEntry[] {
  const runtime = s.runtimeError
  if (!runtime) return s.lintErrors
  if (runtime.line === null) {
    return [
      ...s.lintErrors,
      { line: null, column: 1, length: 1, message: runtime.message, address: runtime.address },
    ]
  }
  return [
    ...s.lintErrors,
    {
      line: runtime.line,
      column: runtime.column ?? 1,
      length: runtime.length ?? 1,
      message: runtime.message,
    },
  ]
}

// Breakpoints belong to the source file. Save the outgoing list, load the
// incoming one, and drop machine output that belonged to the old file.
function switchFileState(s: MothState, name: string) {
  if (name === s.fileName) return {}
  const breakpointMap = { ...s.breakpointMap, [s.fileName]: s.breakpoints }
  return {
    breakpointMap,
    breakpoints: breakpointMap[name] ?? [],
    lintErrors: [] as LintError[],
    runtimeError: null as BridgeRuntimeError | null,
    machineCode: [],
    currentLine: null,
    currentInstruction: '-',
    currentLabel: null,
    callStack: [],
    debugSession: false,
  }
}


export function workspacePath(root: string, relative: string): string {
  return `${root.replace(/[\\/]+$/, '')}/${relative}`
}

function parentPath(relative: string): string {
  const index = relative.lastIndexOf('/')
  return index < 0 ? '' : relative.slice(0, index)
}

function uniqueChildName(
  s: Pick<MothState, 'files' | 'projectFolders' | 'workspaceFiles'>,
  folder: string,
  base: string,
  ext: string,
): string {
  const prefix = folder ? `${folder}/` : ''
  const names = new Set<string>()
  for (const key of s.workspaceFiles) {
    if (key.startsWith(prefix) && !key.slice(prefix.length).includes('/')) {
      names.add(key.slice(prefix.length))
    }
  }
  for (const key of Object.keys(s.files)) {
    if (key.startsWith(prefix) && !key.slice(prefix.length).includes('/')) {
      names.add(key.slice(prefix.length))
    }
  }
  for (const key of s.projectFolders) {
    if (key.startsWith(prefix) && !key.slice(prefix.length).includes('/')) {
      names.add(key.slice(prefix.length))
    }
  }
  let index = 0
  let name = `${base}${ext}`
  while (names.has(name)) {
    index += 1
    name = `${base}-${index}${ext}`
  }
  return name
}

function workspaceState(
  res: BridgeProjectResult,
  preserve?: Pick<MothState, 'files' | 'savedFiles' | 'openTabs' | 'fileName'>,
): Partial<MothState> {
  const entries = res.files ?? []
  const files: Record<string, string> = {}
  const savedFiles: Record<string, string> = {}
  const filePaths: Record<string, string> = {}
  const workspaceFiles: string[] = []
  const binaryFiles: Record<string, true> = {}
  for (const entry of entries) {
    const key = entry.relative || entry.name
    workspaceFiles.push(key)
    filePaths[key] = entry.path
    if (entry.binary) binaryFiles[key] = true
    // Only preloaded text files get a buffer; binary and unknown files are
    // read on demand when the user clicks them.
    if (entry.content !== undefined) {
      files[key] = entry.content
      savedFiles[key] = entry.content
    }
  }
  const pathToKey: Record<string, string> = {}
  for (const [key, path] of Object.entries(filePaths)) pathToKey[path] = key
  const readable = entries.filter((entry) => files[entry.relative || entry.name] !== undefined)
  const active =
    readable.find((entry) => entry.name === 'main.asm') ??
    readable.find((entry) => isMipsFile(entry.name)) ??
    readable[0]
  const activeKey = active ? (active.relative || active.name) : ''
  let openTabs = activeKey ? [activeKey] : []
  let fileName = activeKey
  let code = active?.content ?? ''
  let currentFilePath = active?.path ?? null
  // A saved workspace file carries its own tab list, so it wins over the
  // generic session state.
  const savedTabs = (res.tabs ?? [])
    .map((path) => pathToKey[path])
    .filter((key): key is string => !!key && files[key] !== undefined)
  if (savedTabs.length > 0) {
    openTabs = savedTabs
    const savedActive = res.active ? pathToKey[res.active] : undefined
    fileName = savedActive && savedTabs.includes(savedActive) ? savedActive : savedTabs[0]
    code = files[fileName] ?? ''
    currentFilePath = filePaths[fileName] ?? null
  }
  if (preserve) {
    // Reopening the previous workspace: keep its open tabs and any unsaved
    // buffers, but drop tabs whose files are gone from disk.
    const keptTabs = preserve.openTabs.filter((tab) => files[tab] !== undefined)
    for (const tab of keptTabs) {
      files[tab] = preserve.files[tab] ?? files[tab]
      if (savedFiles[tab] === undefined && preserve.savedFiles[tab] !== undefined) {
        savedFiles[tab] = preserve.savedFiles[tab]
      }
    }
    if (savedTabs.length === 0 && keptTabs.length > 0) {
      openTabs = keptTabs
      fileName = keptTabs[0]
    }
    if (openTabs.includes(preserve.fileName) && files[preserve.fileName] !== undefined) {
      fileName = preserve.fileName
    }
    code = files[fileName] ?? ''
    currentFilePath = filePaths[fileName] ?? null
  }
  return {
    files,
    savedFiles,
    filePaths,
    workspaceFiles,
    binaryFiles,
    projectFolders: res.folders ?? [],
    openedFiles: Object.keys(files),
    projectPath: res.path ?? null,
    projectName: res.name ?? null,
    workspaceFile: res.workspacePath ?? null,
    fileName,
    code,
    openTabs,
    currentFilePath,
    breakpoints: [],
    breakpointMap: {},
    machineCode: [],
    currentLine: null,
    currentInstruction: '-',
    currentLabel: null,
    lintErrors: [],
    runtimeError: null,
    status: 'ready',
    debugSession: false,
    callStack: [],
    showWorkspaceChooser: false,
  }
}

function blankWorkspaceState(): Partial<MothState> {
  assembledSource = null
  assembledInputsKey = null
  return {
    projectPath: null,
    projectName: null,
    projectFolders: [],
    workspaceFiles: [],
    binaryFiles: {},
    workspaceFile: null,
    filePaths: {},
    currentFilePath: null,
    files: { 'main.asm': sampleProgram },
    savedFiles: { 'main.asm': sampleProgram },
    openTabs: ['main.asm'],
    fileName: 'main.asm',
    code: sampleProgram,
    openedFiles: [],
    breakpoints: [],
    breakpointMap: {},
    machineCode: [],
    currentLine: null,
    currentInstruction: '-',
    currentLabel: null,
    callStack: [],
    debugSession: false,
    lintErrors: [],
    runtimeError: null,
    status: 'ready',
    showWorkspaceChooser: false,
  }
}

function applyWorkspace(
  res: BridgeProjectResult,
  preserve?: Pick<MothState, 'files' | 'savedFiles' | 'openTabs' | 'fileName'>,
) {
  assembledSource = null
  assembledInputsKey = null
  workspaceSynced = true
  useMothStore.setState(workspaceState(res, preserve))
  void useMothStore.getState().loadRecentWorkspaces()
  // Startup restore must not write restored buffers over disk on its own.
  void ensureBridgeAssembled()
}

function acceptWorkspace(res: BridgeProjectResult) {
  const s = useMothStore.getState()
  if (s.projectPath && res.path === s.projectPath) {
    applyWorkspace(res, s)
    return
  }
  if (s.projectPath && s.openTabs.length > 0) {
    s.requestConfirm({
      title: 'Switch workspace',
      message: `Open "${res.name ?? res.path}" and close the current workspace? Open files and unsaved changes will be lost.`,
      confirmLabel: 'Switch Workspace',
      action: () => applyWorkspace(res),
    })
    return
  }
  applyWorkspace(res)
}

export const useMothStore = create<MothState>((set, get) => ({
  code: initialWorkspace.code ?? initialFiles['main.asm'],
  fileName: initialWorkspace.fileName ?? 'main.asm',
  currentFilePath: initialWorkspace.currentFilePath ?? null,
  filePaths: initialWorkspace.filePaths ?? {},
  openedFiles: initialWorkspace.openedFiles ?? [],
  projectPath: initialWorkspace.projectPath ?? null,
  projectName: initialWorkspace.projectName ?? null,
  projectFolders: initialWorkspace.projectFolders ?? [],
  workspaceFiles: initialWorkspace.workspaceFiles ?? [],
  binaryFiles: initialWorkspace.binaryFiles ?? {},
  workspaceFile: initialWorkspace.workspaceFile ?? null,
  recentWorkspaces: [],
  showWorkspaceChooser: false,
  confirmRequest: null,
  promptRequest: null,
  machineCode: [],
  lintErrors: [],
  runtimeError: null,
  bridgeReady: false,
  windowMaximized: false,
  waitingForInput: false,
  inputService: null,
  pendingInput: '',
  programInput: '',
  files: initialWorkspace.files ?? initialFiles,
  savedFiles: initialWorkspace.savedFiles ?? initialWorkspace.files ?? initialFiles,
  openTabs: initialWorkspace.openTabs ?? ['main.asm'],
  status: 'ready',
  pc: 0x00400000,
  currentLine: null,
  currentInstruction: '—',
  currentLabel: null,
  callStack: [],
  debugSession: false,
  panelTabRequest: null,
  panelTab: 'state',
  registers: makeInitialRegisters(),
  memory: makeInitialMemory(),
  memoryTruncated: false,
  consoleLines: [...initialConsole],
  outputOpen: false,
  changedRegs: [],
  stepIndex: 0,
  // Startup: Explorer and the Run/Registers/Memory panel are visible, the
  // terminal stays closed until Run or a toggle opens it.
  showExplorer: initialWorkspace.showExplorer ?? true,
  showRightPanel: initialWorkspace.showRightPanel ?? true,
  showTerminal: initialWorkspace.showTerminal ?? false,
  terminalMaximized: false,
  terminalTab: initialWorkspace.terminalTab ?? 'TERMINAL',
  breakpoints: [],
  breakpointMap: {},
  showDebugSection: initialShowDebugSection,
  showRegsMemSection: initialShowRegsMemSection,
  leftView: initialWorkspace.leftView ?? 'explorer',
  revealRequest: null,
  searchHighlight: null,
  searchMode: 'find',
  statusMessage: null,
  showShortcutsHelp: false,
  showSettings: false,
  editorFontSize: initialEditorSettings.fontSize,
  editorWordWrap: initialEditorSettings.wordWrap,
  editorShowLineNumbers: initialEditorSettings.showLineNumbers,
  editorShowMinimap: initialEditorSettings.showMinimap,
  editorCenteredLayout: initialEditorSettings.centeredLayout,
  editorLiveLinting: initialEditorSettings.liveLinting,
  themePreference: initialEditorSettings.theme,
  editorTheme: resolveTheme(initialEditorSettings.theme),
  editorFullscreen: false,
  cursorLine: 1,
  cursorColumn: 1,

  // Editing the buffer invalidates the located runtime error (its line may
  // have changed); the next run/assemble reports a fresh one.
  setCode: (code) => set((s) => ({ code, files: { ...s.files, [s.fileName]: code }, runtimeError: null })),
  setFileName: (name) => set((s) => {
    const files = { ...s.files, [s.fileName]: s.code }
    const code = files[name] ?? `# ${name}\n`
    const openTabs = s.openTabs.includes(name) ? s.openTabs : [...s.openTabs, name]
    const base = s.currentFilePath?.split(/[/\\]/).pop()
    const currentFilePath = s.filePaths[name] ?? (base === name ? s.currentFilePath : null)
    const savedFiles = s.savedFiles[name] === undefined
      ? { ...s.savedFiles, [name]: code }
      : s.savedFiles
    return { fileName: name, files: { ...files, [name]: code }, savedFiles, code, openTabs, currentFilePath, ...switchFileState(s, name) }
  }),
  openWorkspaceEntry: (relative) => {
    const s = get()
    if (!s.projectPath) {
      s.setFileName(relative)
      return
    }
    if (s.files[relative] !== undefined) {
      s.setFileName(relative)
      return
    }
    const path = s.filePaths[relative]
    if (!path) return
    const load = () => {
      void (async () => {
        const res = await bridgeReadFile(path)
        if (!res || res.cancelled || res.content === undefined) {
          useMothStore.setState((state) => ({
            consoleLines: [...state.consoleLines, `Error: ${res?.error ?? `Could not open ${relative}`}`],
          }))
          return
        }
        const content = res.content
        set((state) => ({
          files: { ...state.files, [state.fileName]: state.code, [relative]: content },
          savedFiles: { ...state.savedFiles, [relative]: content },
          filePaths: { ...state.filePaths, [relative]: path },
          workspaceFiles: state.workspaceFiles.includes(relative)
            ? state.workspaceFiles
            : [...state.workspaceFiles, relative],
          binaryFiles: res.binary
            ? { ...state.binaryFiles, [relative]: true as const }
            : state.binaryFiles,
          openTabs: state.openTabs.includes(relative) ? state.openTabs : [...state.openTabs, relative],
          fileName: relative,
          code: content,
          currentFilePath: path,
          openedFiles: state.openedFiles.includes(relative)
            ? state.openedFiles
            : [...state.openedFiles, relative],
          ...switchFileState(state, relative),
        }))
      })()
    }
    if (s.binaryFiles[relative]) {
      s.requestConfirm({
        title: 'Open binary file',
        message: `"${relative}" is not a text file. Open it as raw text?`,
        confirmLabel: 'Open Anyway',
        action: load,
      })
    } else {
      load()
    }
  },
  setProgramInput: (value) => set({ programInput: value }),
  setPendingInput: (value) => set({ pendingInput: value }),
  createFile: (folder = '') => {
    const state = get()
    if (state.projectPath && bridgeAvailable()) {
      void (async () => {
        const name = uniqueChildName(state, folder, 'untitled', '.asm')
        const relative = folder ? `${folder}/${name}` : name
        const path = workspacePath(state.projectPath!, relative)
        const created = await bridgeCreateFile(path)
        if (!created || created.cancelled) {
          useMothStore.setState((s) => ({ consoleLines: [...s.consoleLines, `Error: ${created?.error ?? 'Could not create file'}`] }))
          return
        }
        const content = '# New MIPS file\n'
        await bridgeWriteFile(created.path ?? path, content)
        const current = get()
        set({
          files: { ...current.files, [relative]: content },
          savedFiles: { ...current.savedFiles, [relative]: content },
          filePaths: { ...current.filePaths, [relative]: created.path ?? path },
          workspaceFiles: current.workspaceFiles.includes(relative)
            ? current.workspaceFiles
            : [...current.workspaceFiles, relative],
          openTabs: current.openTabs.includes(relative) ? current.openTabs : [...current.openTabs, relative],
          fileName: relative,
          code: content,
          currentFilePath: created.path ?? path,
          ...switchFileState(current, relative),
        })
      })()
      return
    }
    set((s) => {
      const base = 'untitled'
      let i = 1
      let name = `${base}-${i}.asm`
      const existing = new Set([...Object.keys(s.files), ...s.openTabs])
      while (existing.has(name)) { i += 1; name = `${base}-${i}.asm` }
      const content = '# New MIPS file\n'
      const files = { ...s.files, [s.fileName]: s.code, [name]: content }
      return { files, savedFiles: { ...s.savedFiles, [name]: content }, openTabs: [...s.openTabs, name], fileName: name, code: files[name], currentFilePath: null, ...switchFileState(s, name) }
    })
  },
  createFolder: (folder = '') => {
    const state = get()
    if (!state.projectPath || !bridgeAvailable()) return
    void (async () => {
      const name = uniqueChildName(state, folder, 'new-folder', '')
      const relative = folder ? `${folder}/${name}` : name
      const result = await bridgeCreateFolder(workspacePath(state.projectPath!, relative))
      if (!result || result.cancelled) {
        useMothStore.setState((s) => ({ consoleLines: [...s.consoleLines, `Error: ${result?.error ?? 'Could not create folder'}`] }))
        return
      }
      set((s) => ({ projectFolders: [...s.projectFolders, relative] }))
    })()
  },
  renameEntry: (relative, name) => {
    const state = get()
    const nextName = name.trim()
    if (!nextName || /[/\\]/.test(nextName) || nextName === relative.split('/').pop()) return
    const parent = parentPath(relative)
    const next = parent ? `${parent}/${nextName}` : nextName
    const remap = (key: string) =>
      key === relative || key.startsWith(`${relative}/`) ? next + key.slice(relative.length) : key
    const applyLocal = () => set((s) => {
      const files: Record<string, string> = {}
      const filePaths: Record<string, string> = {}
      for (const [key, content] of Object.entries(s.files)) {
        files[remap(key)] = content
        const path = s.filePaths[key]
        if (path) filePaths[remap(key)] = path
      }
      const breakpointMap: Record<string, number[]> = {}
      for (const [key, lines] of Object.entries(s.breakpointMap)) breakpointMap[remap(key)] = lines
      const fileName = s.fileName ? remap(s.fileName) : s.fileName
      return {
        files,
        savedFiles: Object.fromEntries(
          Object.entries(s.savedFiles).map(([key, content]) => [remap(key), content]),
        ),
        filePaths,
        workspaceFiles: s.workspaceFiles.map(remap),
        binaryFiles: Object.fromEntries(
          Object.entries(s.binaryFiles).map(([key, value]) => [remap(key), value]),
        ),
        projectFolders: s.projectFolders.map(remap),
        openedFiles: s.openedFiles.map(remap),
        openTabs: s.openTabs.map(remap),
        breakpointMap,
        fileName,
        currentFilePath: fileName ? filePaths[fileName] ?? s.currentFilePath : s.currentFilePath,
      }
    })
    if (!state.projectPath || !bridgeAvailable()) {
      applyLocal()
      return
    }
    void (async () => {
      const result = await bridgeRenamePath(workspacePath(state.projectPath!, relative), nextName)
      if (!result || result.cancelled) {
        useMothStore.setState((s) => ({ consoleLines: [...s.consoleLines, `Error: ${result?.error ?? 'Could not rename'}`] }))
        return
      }
      set((s) => {
        const files: Record<string, string> = {}
        const filePaths: Record<string, string> = {}
        for (const [key, content] of Object.entries(s.files)) {
          const mapped = remap(key)
          files[mapped] = content
          const renamed = key === relative || key.startsWith(`${relative}/`)
          filePaths[mapped] = renamed
            ? workspacePath(state.projectPath!, mapped)
            : s.filePaths[key] ?? workspacePath(state.projectPath!, mapped)
        }
        const breakpointMap: Record<string, number[]> = {}
        for (const [key, lines] of Object.entries(s.breakpointMap)) breakpointMap[remap(key)] = lines
        const fileName = s.fileName ? remap(s.fileName) : s.fileName
        return {
          files,
          savedFiles: Object.fromEntries(
            Object.entries(s.savedFiles).map(([key, content]) => [remap(key), content]),
          ),
          filePaths,
          workspaceFiles: s.workspaceFiles.map(remap),
          binaryFiles: Object.fromEntries(
            Object.entries(s.binaryFiles).map(([key, value]) => [remap(key), value]),
          ),
          projectFolders: s.projectFolders.map(remap),
          openedFiles: s.openedFiles.map(remap),
          openTabs: s.openTabs.map(remap),
          breakpointMap,
          fileName,
          currentFilePath: files[fileName] !== undefined ? filePaths[fileName] ?? null : s.currentFilePath,
        }
      })
    })()
  },
  deleteEntry: (relative) => {
    const state = get()
    const removed = (key: string) => key === relative || key.startsWith(`${relative}/`)
    const applyRemoval = () => set((s) => {
      const files = Object.fromEntries(Object.entries(s.files).filter(([key]) => !removed(key)))
      const savedFiles = Object.fromEntries(Object.entries(s.savedFiles).filter(([key]) => !removed(key)))
      const filePaths = Object.fromEntries(Object.entries(s.filePaths).filter(([key]) => !removed(key)))
      const openTabs = s.openTabs.filter((tab) => !removed(tab))
      const activeRemoved = removed(s.fileName)
      const fileName = activeRemoved ? (openTabs[0] ?? '') : s.fileName
      return {
        files,
        savedFiles,
        filePaths,
        workspaceFiles: s.workspaceFiles.filter((key) => !removed(key)),
        binaryFiles: Object.fromEntries(
          Object.entries(s.binaryFiles).filter(([key]) => !removed(key)),
        ),
        projectFolders: s.projectFolders.filter((folder) => !removed(folder)),
        openTabs,
        fileName,
        code: fileName ? files[fileName] ?? '' : '',
        currentFilePath: fileName ? filePaths[fileName] ?? null : null,
        breakpointMap: Object.fromEntries(Object.entries(s.breakpointMap).filter(([key]) => !removed(key))),
        breakpoints: activeRemoved ? [] : s.breakpoints,
        ...(activeRemoved ? {
          machineCode: [],
          currentLine: null,
          currentInstruction: '-',
          currentLabel: null,
          lintErrors: [],
          runtimeError: null,
          debugSession: false,
          callStack: [],
        } : {}),
      }
    })
    if (!state.projectPath || !bridgeAvailable()) {
      applyRemoval()
      return
    }
    void (async () => {
      const result = await bridgeDeletePath(workspacePath(state.projectPath!, relative))
      if (!result || result.cancelled) {
        useMothStore.setState((s) => ({ consoleLines: [...s.consoleLines, `Error: ${result?.error ?? 'Could not delete'}`] }))
        return
      }
      applyRemoval()
    })()
  },
  closeTab: (name) => set((s) => {
    const idx = s.openTabs.indexOf(name)
    const openTabs = s.openTabs.filter((t) => t !== name)
    const files = { ...s.files, [s.fileName]: s.code }
    // Diagnostics belong to the buffer that produced them. Closing the active
    // file drops its errors too (editor markers, PROBLEMS tab, status bar);
    // otherwise the red ✕ would keep pointing at a file that is gone.
    const breakpointMap = { ...s.breakpointMap }
    delete breakpointMap[name]
    const diagnostics = s.fileName === name ? { lintErrors: [] as LintError[], runtimeError: null as BridgeRuntimeError | null } : {}
    if (openTabs.length === 0) {
      return { openTabs: [], fileName: '', code: '', files, currentFilePath: null, breakpointMap, breakpoints: [], ...diagnostics }
    }
    if (s.fileName !== name) return { openTabs, files, breakpointMap }
    const nextName = openTabs[Math.max(0, idx - 1)] ?? openTabs[0]
    const code = files[nextName] ?? ''
    return {
      openTabs, fileName: nextName, files: { ...files, [nextName]: code }, code,
      currentFilePath: s.filePaths[nextName] ?? null,
      breakpoints: breakpointMap[nextName] ?? [],
      breakpointMap,
      machineCode: [], currentLine: null, currentInstruction: '—', currentLabel: null, callStack: [], debugSession: false,
      ...diagnostics,
    }
  }),
  closeActiveTab: () => {
    const { fileName, closeTab } = get()
    if (fileName) closeTab(fileName)
  },
  setLeftView: (view) => set({ leftView: view, showExplorer: true }),
  setSearchMode: (mode) => set({ searchMode: mode, leftView: 'search', showExplorer: true }),
  setStatusMessage: (msg) => set({ statusMessage: msg }),
  setShowShortcutsHelp: (v) => set({ showShortcutsHelp: v }),
  toggleShortcutsHelp: () => set((s) => ({ showShortcutsHelp: !s.showShortcutsHelp })),
  setShowSettings: (v) => set({ showSettings: v }),
  toggleSettings: () => set((s) => ({ showSettings: !s.showSettings })),
  requestReveal: (file, line, column = 1) => set((s) => ({
    ...(() => {
      const files = { ...s.files, [s.fileName]: s.code }
      const code = files[file] ?? s.code
      const openTabs = s.openTabs.includes(file) ? s.openTabs : [...s.openTabs, file]
      return { files: { ...files, [file]: code }, fileName: file, code, openTabs, currentFilePath: s.filePaths[file] ?? null, ...switchFileState(s, file) }
    })(),
    revealRequest: { file, line, column, nonce: Date.now() },
  })),
  setSearchHighlight: (h) => set({ searchHighlight: h }),

  setEditorFontSize: (size) => set((s) => {
    const fontSize = clampFontSize(size)
    const next = { ...editorSettingsFromState(s), fontSize }
    saveEditorSettings(next)
    return { editorFontSize: fontSize }
  }),
  increaseFontSize: () => get().setEditorFontSize(get().editorFontSize + 1),
  decreaseFontSize: () => get().setEditorFontSize(get().editorFontSize - 1),
  resetFontSize: () => get().setEditorFontSize(EDITOR_DEFAULT_FONT_SIZE),
  toggleWordWrap: () => set((s) => {
    const editorWordWrap = !s.editorWordWrap
    saveEditorSettings({ ...editorSettingsFromState(s), wordWrap: editorWordWrap })
    return { editorWordWrap }
  }),
  toggleLineNumbers: () => set((s) => {
    const editorShowLineNumbers = !s.editorShowLineNumbers
    saveEditorSettings({ ...editorSettingsFromState(s), showLineNumbers: editorShowLineNumbers })
    return { editorShowLineNumbers }
  }),
  toggleMinimap: () => set((s) => {
    const editorShowMinimap = !s.editorShowMinimap
    saveEditorSettings({ ...editorSettingsFromState(s), showMinimap: editorShowMinimap })
    return { editorShowMinimap }
  }),
  toggleCenteredLayout: () => set((s) => {
    const editorCenteredLayout = !s.editorCenteredLayout
    saveEditorSettings({ ...editorSettingsFromState(s), centeredLayout: editorCenteredLayout })
    return { editorCenteredLayout }
  }),
  toggleLiveLinting: () => set((s) => {
    const editorLiveLinting = !s.editorLiveLinting
    saveEditorSettings({ ...editorSettingsFromState(s), liveLinting: editorLiveLinting })
    return { editorLiveLinting, lintErrors: editorLiveLinting ? s.lintErrors : [] }
  }),
  setEditorTheme: (themePreference) => set((s) => {
    saveEditorSettings({ ...editorSettingsFromState(s), theme: themePreference })
    return { themePreference, editorTheme: resolveTheme(themePreference) }
  }),
  setLintErrors: (errors) => set({ lintErrors: errors }),
  toggleEditorFullscreen: () => set((s) => ({ editorFullscreen: !s.editorFullscreen })),
  setEditorFullscreen: (v) => set({ editorFullscreen: v }),
  setWindowMaximized: (v) => set({ windowMaximized: v }),
  saveBeforeClose: async () => {
    // Every close (our X, Alt+F4, taskbar) lands here: save dirty files, then
    // flush the workspace so unsaved buffers also survive. False aborts.
    if (bridgeAvailable() && !(await saveDirtyOpenFiles())) return false
    saveWorkspaceState(get())
    return true
  },
  setCursorPosition: (line, column) => set({ cursorLine: line, cursorColumn: column }),
  assembleBackend: () => {
    if (!isMipsFile(get().fileName)) return
    if (!bridgeAvailable()) return
    void (async () => {
      assembledSource = null
      assembledInputsKey = null
      await ensureBridgeAssembled(true)
    })()
  },

  openFileDialog: () => {
    if (!bridgeAvailable()) return
    void (async () => {
      const res = await bridgeOpenFile()
      if (!res || res.cancelled || res.content === undefined) {
        if (res?.error) {
          useMothStore.setState((s) => ({ consoleLines: [...s.consoleLines, `Error: ${res.error}`] }))
        }
        return
      }
      const name = res.name ?? 'main.asm'
      const content = res.content
      const applyFile = () => {
        assembledSource = null
        assembledInputsKey = null
        set((s) => ({
          files: { ...s.files, [s.fileName]: s.code, [name]: content },
          savedFiles: { ...s.savedFiles, [name]: content },
          fileName: name,
          code: content,
          openTabs: s.openTabs.includes(name) ? s.openTabs : [...s.openTabs, name],
          currentFilePath: res.path ?? null,
          filePaths: res.path ? { ...s.filePaths, [name]: res.path } : s.filePaths,
          binaryFiles: res.binary ? { ...s.binaryFiles, [name]: true as const } : s.binaryFiles,
          openedFiles: s.openedFiles.includes(name) ? s.openedFiles : [...s.openedFiles, name],
          ...switchFileState(s, name),
        }))
        void ensureBridgeAssembled()
      }
      if (res.binary) {
        get().requestConfirm({
          title: 'Open binary file',
          message: `"${name}" is not a text file. Open it as raw text?`,
          confirmLabel: 'Open Anyway',
          action: applyFile,
        })
        return
      }
      applyFile()
    })()
  },

  saveToDisk: (saveAs = false) => {
    if (!bridgeAvailable()) return
    const save = () => {
      void (async () => {
        const { code, currentFilePath, fileName } = get()
        const res = await bridgeSaveFile(saveAs ? null : currentFilePath, code, fileName || 'main.asm')
        if (!res || res.cancelled) {
          if (res?.error) {
            useMothStore.setState((s) => ({ consoleLines: [...s.consoleLines, `Error: ${res.error}`] }))
          }
          return
        }
        const name = res.name ?? fileName
        const key = saveAs ? name : fileName
        set((s) => ({
          currentFilePath: res.path ?? s.currentFilePath,
          fileName: key,
          filePaths: res.path ? { ...s.filePaths, [key]: res.path } : s.filePaths,
          files: { ...s.files, [key]: s.code },
          savedFiles: { ...s.savedFiles, [key]: code },
          openTabs: s.openTabs.includes(key) ? s.openTabs : [...s.openTabs, key],
        }))
      })()
    }
    const { fileName, binaryFiles } = get()
    if (!saveAs && binaryFiles[fileName]) {
      get().requestConfirm({
        title: 'Save binary file',
        message: `"${fileName}" is binary and was opened as text. Saving replaces its bytes with text.`,
        confirmLabel: 'Save Anyway',
        action: save,
      })
      return
    }
    save()
  },

  openProjectFolder: () => {
    if (!bridgeAvailable()) return
    void (async () => {
      const res = await bridgeOpenFolder()
      if (!res || res.cancelled) {
        if (res?.error) {
          useMothStore.setState((s) => ({ consoleLines: [...s.consoleLines, `Error: ${res.error}`] }))
        }
        return
      }
      acceptWorkspace(res)
    })()
  },

  openWorkspaceFileDialog: () => {
    if (!bridgeAvailable()) return
    void (async () => {
      const res = await bridgeOpenWorkspaceFile()
      if (!res || res.cancelled) {
        if (res?.error) {
          useMothStore.setState((s) => ({ consoleLines: [...s.consoleLines, `Error: ${res.error}`] }))
        }
        return
      }
      acceptWorkspace(res)
    })()
  },

  openWorkspace: (path) => {
    if (!bridgeAvailable()) return
    void (async () => {
      const res = await bridgeOpenWorkspace(path)
      if (!res || res.cancelled) {
        useMothStore.setState((s) => ({ consoleLines: [...s.consoleLines, `Error: ${res?.error ?? 'Could not open workspace'}`] }))
        return
      }
      acceptWorkspace(res)
    })()
  },

  saveWorkspaceAs: () => {
    const state = get()
    const { projectPath, projectName, openTabs } = state
    if (!projectPath || !bridgeAvailable()) return
    const tabs = state.openTabs
      .map((tab) => state.filePaths[tab])
      .filter((path): path is string => !!path)
    const active = state.fileName ? state.filePaths[state.fileName] ?? null : null
    void (async () => {
      const res = await bridgeSaveWorkspaceAs(
        projectPath,
        projectName ?? 'workspace',
        tabs,
        active,
      )
      if (!res || res.cancelled) {
        if (res?.error) {
          useMothStore.setState((s) => ({ consoleLines: [...s.consoleLines, `Error: ${res.error}`] }))
        }
        return
      }
      const current = get()
      applyWorkspace(res, {
        files: current.files,
        savedFiles: current.savedFiles,
        openTabs,
        fileName: current.fileName,
      })
    })()
  },

  renameWorkspace: (name) => {
    const { workspaceFile, projectName, requestPrompt } = get()
    if (!workspaceFile || !bridgeAvailable()) return
    if (name === undefined) {
      requestPrompt({
        title: 'Rename workspace',
        label: 'Workspace name',
        value: projectName ?? '',
        confirmLabel: 'Rename',
        action: (value) => get().renameWorkspace(value),
      })
      return
    }
    const next = name.trim()
    if (!next || next === projectName) return
    void (async () => {
      const res = await bridgeRenameWorkspace(workspaceFile, next)
      if (!res || res.cancelled || !res.path) {
        useMothStore.setState((s) => ({ consoleLines: [...s.consoleLines, `Error: ${res?.error ?? 'Could not rename workspace'}`] }))
        return
      }
      set({
        workspaceFile: res.path,
        projectName: res.name ?? next,
        ...(res.recent ? { recentWorkspaces: res.recent } : {}),
      })
    })()
  },

  refreshWorkspace: () => {
    const { projectPath, openTabs, files, fileName, savedFiles, filePaths: openPaths } = get()
    if (!projectPath || !bridgeAvailable()) return
    void (async () => {
      const res = await bridgeScanWorkspace(projectPath)
      if (!res || res.cancelled) {
        useMothStore.setState((s) => ({ consoleLines: [...s.consoleLines, `Error: ${res?.error ?? 'Could not refresh workspace'}`] }))
        return
      }
      const nextFiles: Record<string, string> = {}
      const nextSaved: Record<string, string> = {}
      const filePaths: Record<string, string> = {}
      const workspaceFiles: string[] = []
      const binaryFiles: Record<string, true> = {}
      for (const entry of res.files ?? []) {
        const key = entry.relative || entry.name
        workspaceFiles.push(key)
        filePaths[key] = entry.path
        if (entry.binary) binaryFiles[key] = true
        if (entry.content !== undefined) nextSaved[key] = entry.content
        else if (savedFiles[key] !== undefined) nextSaved[key] = savedFiles[key]
        // Keep the live buffer for tabs that are open; refresh only adds
        // and removes files, it does not clobber unsaved edits.
        if (openTabs.includes(key) && files[key] !== undefined) {
          nextFiles[key] = files[key]
        } else if (entry.content !== undefined) {
          nextFiles[key] = entry.content
        }
      }
      // A file removed from disk must not take an unsaved buffer with it.
      // Keep the dirty tab and its old path so save can recreate the file.
      for (const tab of openTabs) {
        if (nextFiles[tab] !== undefined || files[tab] === undefined) continue
        if (savedFiles[tab] === files[tab]) continue
        nextFiles[tab] = files[tab]
        if (openPaths[tab]) filePaths[tab] = openPaths[tab]
        if (savedFiles[tab] !== undefined) nextSaved[tab] = savedFiles[tab]
      }
      const nextTabs = openTabs.filter((tab) => nextFiles[tab] !== undefined)
      const activeExists = !!fileName && nextFiles[fileName] !== undefined
      const nextName = activeExists ? fileName : (nextTabs[0] ?? '')
      set((s) => ({
        files: nextFiles,
        savedFiles: nextSaved,
        filePaths,
        workspaceFiles,
        binaryFiles,
        projectFolders: res.folders ?? [],
        openedFiles: Object.keys(nextFiles),
        openTabs: nextTabs,
        fileName: nextName,
        code: nextName ? nextFiles[nextName] ?? '' : '',
        currentFilePath: nextName ? filePaths[nextName] ?? null : null,
        ...(activeExists ? {} : {
          breakpoints: [],
          machineCode: [],
          currentLine: null,
          currentInstruction: '-',
          currentLabel: null,
          callStack: [],
          debugSession: false,
          lintErrors: [],
          runtimeError: null,
          ...switchFileState(s, nextName),
        }),
      }))
    })()
  },

  closeWorkspace: () => {
    const { projectPath, projectName, openTabs, requestConfirm } = get()
    if (!projectPath) return
    const close = () => set(blankWorkspaceState())
    if (openTabs.length > 0) {
      requestConfirm({
        title: 'Close workspace',
        message: `Close "${projectName ?? projectPath}"? Open files and unsaved changes will be lost.`,
        confirmLabel: 'Close Workspace',
        action: close,
      })
    } else close()
  },

  restoreLastWorkspace: () => {
    if (!bridgeAvailable()) return
    void (async () => {
      const recent = (await bridgeRecentWorkspaces()) ?? []
      set({ recentWorkspaces: recent })
      const saved = get()
      const candidates: string[] = []
      if (saved.workspaceFile) candidates.push(saved.workspaceFile)
      if (saved.projectPath && !candidates.includes(saved.projectPath)) candidates.push(saved.projectPath)
      for (const item of recent) {
        if (!candidates.includes(item.path)) candidates.push(item.path)
      }
      for (const path of candidates) {
        const res = await bridgeOpenWorkspace(path)
        if (res && !res.error) {
          const isSaved = path === saved.projectPath || path === saved.workspaceFile
          applyWorkspace(res, isSaved ? saved : undefined)
          return
        }
      }
      // The saved folder is gone and no recent folder is usable.
      if (saved.projectPath) set(blankWorkspaceState())
    })()
  },

  loadRecentWorkspaces: () => {
    if (!bridgeAvailable()) return
    void (async () => {
      const recent = await bridgeRecentWorkspaces()
      if (recent) set({ recentWorkspaces: recent })
    })()
  },

  forgetRecentWorkspace: (path) => {
    if (!bridgeAvailable()) return
    void (async () => {
      const recent = await bridgeForgetWorkspace(path)
      if (recent) set({ recentWorkspaces: recent })
    })()
  },

  setShowWorkspaceChooser: (v) => {
    set({ showWorkspaceChooser: v })
    if (v) get().loadRecentWorkspaces()
  },

  requestConfirm: (request) => set({ confirmRequest: request }),
  dismissConfirm: () => set({ confirmRequest: null }),
  requestPrompt: (request) => set({ promptRequest: request }),
  dismissPrompt: () => set({ promptRequest: null }),

  saveAllToDisk: () => {
    if (!bridgeAvailable()) return
    void saveDirtyOpenFiles()
  },

  reset: () => {
    if (!isMipsFile(get().fileName)) return
    if (bridgeAvailable()) {
      if (get().status === 'running') return
      void (async () => {
        if (await ensureBridgeAssembled(true)) {
          const snap = await bridgeReset()
          if (snap) {
            applyBridgeSnapshot(snap, 'reset')
            // Engine reset clears breakpoints; restore this file's breakpoints.
            await bridgeSetBreakpoints(useMothStore.getState().breakpoints)
          }
        }
      })()
      return
    }
  },

  step: () => {
    if (!isMipsFile(get().fileName)) return
    if (bridgeAvailable()) {
      void (async () => {
        if (get().status === 'finished' || get().status === 'running') return
        if (!(await ensureBridgeAssembled(true))) return
        const snap = await bridgeStepOver()
        if (snap) applyBridgeSnapshot(snap, 'step')
      })()
      return
    }
  },

  stepInto: () => {
    if (!isMipsFile(get().fileName)) return
    if (!bridgeAvailable()) return
    void (async () => {
      if (get().status === 'finished' || get().status === 'running') return
      if (!(await ensureBridgeAssembled(true))) return
      const snap = await bridgeStepInto()
      if (snap) applyBridgeSnapshot(snap, 'step')
    })()
  },

  stepOut: () => {
    if (!isMipsFile(get().fileName)) return
    if (!bridgeAvailable()) return
    void (async () => {
      if (get().status === 'finished' || get().status === 'running') return
      if (!(await ensureBridgeAssembled(true))) return
      // Step Out runs on a desktop thread so a callee that never returns
      // cannot freeze the UI; poll until it stops, then apply once.
      useMothStore.setState({ status: 'running' })
      let snap = await bridgeStepOut()
      if (!snap) return
      if (snap.status === 'running') {
        for (let i = 0; i < 10000; i++) {
          await new Promise((r) => setTimeout(r, 80))
          const state = await bridgeGetState()
          if (!state) break
          snap = state
          if (state.status !== 'running') break
        }
      }
      applyBridgeSnapshot(snap, 'step')
    })()
  },

  runWithoutDebugging: () => {
    if (!isMipsFile(get().fileName)) return
    if (bridgeAvailable()) {
      if (get().status === 'running') return
      void runBridgeMode(true)
      return
    }
  },

  runToCursor: () => {
    if (!isMipsFile(get().fileName)) return
    const line = get().cursorLine
    if (!line) return
    if (bridgeAvailable()) {
      if (get().status === 'running') return
      void (async () => {
        if (!(await ensureBridgeAssembled(true))) return
        useMothStore.setState({ status: 'running', showTerminal: true })
        let snap = await bridgeRunToLine(line)
        if (!snap) return
        if (snap.status === 'running') {
          for (let i = 0; i < 10000; i++) {
            await new Promise((r) => setTimeout(r, 80))
            const state = await bridgeGetState()
            if (!state) break
            snap = state
            if (state.status !== 'running') break
          }
        }
        applyBridgeSnapshot(snap, 'run')
      })()
      return
    }
  },

  run: () => {
    if (!isMipsFile(get().fileName)) return
    if (bridgeAvailable()) {
      if (get().status === 'running') return
      // Breakpoints belong to the debugger: a fresh Run goes straight through
      // them. Continue from an active session still stops at them.
      void runBridgeMode(!get().debugSession)
      return
    }
  },

  stop: () => {
    if (!bridgeAvailable()) {
      if (get().status === 'running' || get().status === 'paused') {
        set({ status: 'paused', debugSession: false })
      }
      return
    }
    void (async () => {
      if (get().status === 'running') await bridgeStop()
      // End the session for real: reset the engine so the next Run/Debug
      // starts from the entry point instead of resuming mid-program.
      // Reset refuses while a run/step-out thread is still unwinding, so
      // retry until it accepts (Stop makes the thread end promptly).
      let snap = await bridgeReset()
      for (let i = 0; snap && snap.status === 'running' && i < 25; i++) {
        await new Promise((r) => setTimeout(r, 80))
        snap = await bridgeReset()
      }
      if (snap && snap.status !== 'running') {
        applyBridgeSnapshot(snap, 'reset')
        // Reset clears engine breakpoints; restore this file's breakpoints.
        await bridgeSetBreakpoints(useMothStore.getState().breakpoints)
      } else set({ debugSession: false })
    })()
  },

  startDebug: (forceRestart = false) => {
    if (!isMipsFile(get().fileName) || !bridgeAvailable()) return
    if (get().status === 'running') return
    void (async () => {
      const openState = () => set({ showRightPanel: true, showDebugSection: true, showRegsMemSection: false, panelTabRequest: { tab: 'state', nonce: Date.now() } })
      if (!forceRestart && get().debugSession) { openState(); return }
      if (!(await ensureBridgeAssembled(true))) return
      const snap = await bridgeReset()
      if (!snap) return
      // A debug session always starts paused at main with the highlight there.
      // Pressing Continue then runs to the first breakpoint; starting Debug
      // itself never jumps ahead, so the first stop is predictable.
      applyBridgeSnapshot(snap, 'reset', true)
      await bridgeSetBreakpoints(useMothStore.getState().breakpoints)
      set({ debugSession: true })
      openState()
    })()
  },

  submitInput: () => {
    if (!bridgeAvailable() || !get().waitingForInput) return
    // Terminal input is raw: whatever is typed goes to the program and the
    // engine decides what is valid (a bad integer becomes a runtime error).
    const raw = get().pendingInput
    // An unterminated prompt is still open, so the typed value belongs on that
    // same line (QtSPIM does the same); `<>` marks an appended input line.
    const inline = get().outputOpen
    const resumeRun = waitingResumeRun
    void (async () => {
      // Echo what the user typed into the transcript (`<` marks input lines,
      // `>` marks program output), so the I/O history reads like a terminal.
      useMothStore.setState((s) => ({
        consoleLines: [...s.consoleLines, `${inline ? '<>' : '<'} ${raw}`],
        outputOpen: false,
      }))
      await bridgeSubmitInput(raw)
      set({ waitingForInput: false, inputService: null, pendingInput: '' })
      // Continue automatically: a Run resumes, a Step retries the waiting
      // syscall (now with the queued value) as a Step Over.
      if (resumeRun) void runBridgeMode(false)
      else get().step()
    })()
  },

  toggleExplorer: () => set((s) => ({ showExplorer: !s.showExplorer })),
  // Master right-panel toggle (Header / Ctrl+Alt+B): if any section is visible
  // hide both; otherwise show both.
  toggleRightPanel: () => set((s) => {
    const anyVisible = s.showDebugSection || s.showRegsMemSection
    return anyVisible
      ? { showRightPanel: false, showDebugSection: false, showRegsMemSection: false }
      : { showRightPanel: true, showDebugSection: true, showRegsMemSection: true }
  }),
  toggleTerminal: () => set((s) => ({ showTerminal: !s.showTerminal, terminalMaximized: false })),
  toggleTerminalMax: () => set((s) => ({ showTerminal: true, terminalMaximized: !s.terminalMaximized })),
  setTerminalTab: (terminalTab) => set({ terminalTab }),
  toggleBreakpoint: (line) => {
    if (!isMipsFile(get().fileName)) return
    set((s) => {
      const breakpoints = s.breakpoints.includes(line)
        ? s.breakpoints.filter((l) => l !== line)
        : [...s.breakpoints, line].sort((a, b) => a - b)
      return {
        breakpoints,
        breakpointMap: { ...s.breakpointMap, [s.fileName]: breakpoints },
      }
    })
    if (bridgeAvailable() && assembledSource === get().code) {
      void bridgeSetBreakpoints(useMothStore.getState().breakpoints)
    }
  },
  toggleDebugSection: () => set((s) => ({ showDebugSection: !s.showDebugSection, showRightPanel: true })),
  toggleRegsMemSection: () => set((s) => ({ showRegsMemSection: !s.showRegsMemSection, showRightPanel: true })),
}))

// Follow the OS light/dark setting live, but only while the user has not
// picked a theme of their own.
if (typeof window !== 'undefined' && window.matchMedia) {
  window.matchMedia(LIGHT_QUERY).addEventListener('change', () => {
    if (useMothStore.getState().themePreference === 'system') {
      useMothStore.setState({ editorTheme: systemTheme() })
    }
  })
}

// --- Desktop bridge (pywebview to the Python engine) ---

const REGISTER_KEYS: RegisterName[] = [
  '$zero', '$at', '$v0', '$v1', '$a0', '$a1', '$a2', '$a3',
  '$t0', '$t1', '$t2', '$t3', '$t4', '$t5', '$t6', '$t7',
  '$s0', '$s1', '$s2', '$s3', '$s4', '$s5', '$s6', '$s7',
  '$t8', '$t9', '$gp', '$fp', '$k0', '$k1', '$hi', '$lo', '$sp', '$ra', 'PC',
]

let assembledSource: string | null = null
let workspaceSynced = false
let assembledInputsKey: string | null = null
let waitingResumeRun = false

function bridgeRunStatus(status: string): RunStatus {
  switch (status) {
    case 'finished': return 'finished'
    case 'error': return 'error'
    case 'ready': return 'ready'
    case 'running': return 'running'
    case 'input': return 'paused'
    case 'stopped': return 'paused'
    case 'no-program': return 'ready'
    default: return 'paused'
  }
}

function parseProgramInput(text: string): (number | string)[] {
  return text
    .split(/\s+/)
    .filter(Boolean)
    .map((tok) => (/^-?\d+$/.test(tok) ? Number(tok) : tok))
}

async function runBridgeMode(ignoreBreakpoints: boolean) {
  if (!(await ensureBridgeAssembled(true))) return
  // A previous finished/error run left the engine (and STEP) at its end
  // state; when the source is unchanged ensureBridgeAssembled skips the
  // assemble, so reset here to count this run from the entry point.
  const prevStatus = useMothStore.getState().status
  if (prevStatus === 'finished' || prevStatus === 'error') {
    const resetSnap = await bridgeReset()
    if (resetSnap) applyBridgeSnapshot(resetSnap, 'reset')
    // Reset clears engine breakpoints; restore the user's lines.
    await bridgeSetBreakpoints(useMothStore.getState().breakpoints)
  }
  useMothStore.setState({ status: 'running', showTerminal: true })
  // A plain run that never returns must not trap the user: after a moment,
  // show the debugger so its state and stop control are within reach.
  const revealTimer = ignoreBreakpoints
    ? setTimeout(() => {
        if (useMothStore.getState().status !== 'running') return
        useMothStore.setState({
          showRightPanel: true,
          showDebugSection: true,
          panelTabRequest: { tab: 'state', nonce: Date.now() },
        })
      }, 1500)
    : undefined
  let snap = ignoreBreakpoints ? await bridgeRunWithoutDebugging() : await bridgeRun()
  if (!snap) {
    if (revealTimer) clearTimeout(revealTimer)
    return
  }
  if (snap.status === 'running') {
    // Desktop runs in a Python thread; poll until it stops/finishes so the
    // Stop button (bridgeStop) can interrupt a long or looping program.
    for (let i = 0; i < 10000; i++) {
      await new Promise((r) => setTimeout(r, 80))
      const state = await bridgeGetState()
      if (!state) break
      snap = state
      if (state.status !== 'running') break
    }
  }
  applyBridgeSnapshot(snap, 'run')
  if (revealTimer) clearTimeout(revealTimer)
}

function applyBridgeSnapshot(
  snapshot: BridgeSnapshot,
  mode: 'assemble' | 'step' | 'run' | 'reset',
  keepPosition = false,
) {
  const delta = takeBridgeOutputDelta(snapshot)
  // Keep empty lines (they are real output); only the final newline that
  // terminates the last line is dropped so it doesn't render a stray row.
  const outLines = delta
    ? delta.replace(/\n$/, '').split('\n').map((l) => `> ${l}`)
    : []
  const errLines = snapshot.error ? [`Error: ${snapshot.error}`] : []
  const instructions = getBridgeInstructions()
  if (snapshot.waitingForInput) {
    waitingResumeRun = mode === 'run'
  } else if (mode === 'run' || mode === 'reset' || mode === 'assemble') {
    waitingResumeRun = false
  }
  useMothStore.setState((prev) => {
    const nextRegs = { ...prev.registers }
    for (const k of REGISTER_KEYS) {
      const v = snapshot.registers[k]
      if (typeof v === 'number') (nextRegs as Record<string, number>)[k] = v
    }
    // hi/lo travel outside the registers map in the snapshot.
    if (typeof snapshot.hi === 'number') nextRegs.$hi = snapshot.hi
    if (typeof snapshot.lo === 'number') nextRegs.$lo = snapshot.lo
    nextRegs.PC = snapshot.pc
    const changed = REGISTER_KEYS.filter((k) => nextRegs[k] !== prev.registers[k])
    const instr =
      instructions.find((i) => i.address === snapshot.pc) ??
      instructions.find((i) => i.line === snapshot.line)
    const taken = snapshot.steps || 0
    const isReset = mode === 'reset' || mode === 'assemble'
    // After finishing (or landing on an unmapped pc) there is no current
    // source position: clear the line/instruction/label so the editor
    // highlight, chips, and call stack do not keep showing the last one.
    // Assembling on open is not a debug run, so it must not paint a current
    // line either. Starting Debug resets to a "ready" snapshot but must pin
    // the highlight to main, hence keepPosition.
    const clearPosition =
      (!instr && snapshot.line == null) ||
      (!keepPosition &&
        (snapshot.status === 'finished' ||
          snapshot.status === 'ready' ||
          snapshot.status === 'no-program' ||
          mode === 'assemble'))
    // Terminal trace: the backend reports one line per executed instruction
    // (possibly none, e.g. when the program is already finished). Only fall
    // back to the previous instruction for older backends without trace.
    const trace: string[] =
      snapshot.trace !== undefined
        ? snapshot.trace
        : mode === 'reset'
          ? ['State reset.']
          : !isReset && prev.currentInstruction !== '-'
            ? [`[0x${prev.pc.toString(16).padStart(8, '0')}] ${prev.currentInstruction}`]
            : []
    // STEP counts instructions the engine actually executed. Stepping into an
    // already-finished program reports steps = 0, so nothing is counted twice.
    const counted = isReset ? 0 : taken
    // Report the end of a run once, so the Debug Console has a closing event
    // even when the program exits through syscall 10 (no error snapshot).
    const finishedLine =
      snapshot.status === 'finished' &&
      mode !== 'reset' &&
      mode !== 'assemble' &&
      !prev.consoleLines.includes('Program finished.')
        ? ['Program finished.']
        : []
    return {
      registers: nextRegs,
      pc: snapshot.pc,
      currentLine: clearPosition ? null : (snapshot.line ?? prev.currentLine),
      currentInstruction: clearPosition ? '—' : (instr ? instr.text : prev.currentInstruction),
      currentLabel: clearPosition ? null : (snapshot.currentLabel ?? null),
      callStack: snapshot.callStack ?? [],
      // A plain Run that stops (breakpoint/input/error/step guard) becomes a
      // debug session so the floating step controls appear; finishing or an
      // explicit reset ends it.
      debugSession:
        snapshot.status === 'finished' || mode === 'reset'
          ? false
          : mode === 'run' &&
              ['breakpoint', 'step', 'step_over', 'step_out', 'input', 'paused', 'stopped', 'error', 'max_steps', 'step_limit'].includes(
                snapshot.status,
              )
            ? true
            : prev.debugSession,
      memory: snapshot.memory.length
        ? snapshot.memory.map((r) => ({
            address: r.address,
            bytes: r.bytes,
            ascii: String.fromCharCode(...r.bytes),
          }))
        : prev.memory,
      memoryTruncated: !!snapshot.memoryTruncated,
      consoleLines: [...prev.consoleLines, ...trace, ...outLines, ...errLines, ...finishedLine],
      outputOpen: delta ? !delta.endsWith('\n') : isReset ? false : prev.outputOpen,
      changedRegs: isReset ? [] : changed,
      stepIndex: isReset ? 0 : prev.stepIndex + counted,
      runtimeError: snapshot.runtimeError ?? null,
      status: bridgeRunStatus(snapshot.status),
      showTerminal: snapshot.waitingForInput ? true : prev.showTerminal,
      waitingForInput: !!snapshot.waitingForInput,
      inputService: snapshot.inputService ?? null,
      pendingInput: snapshot.waitingForInput ? prev.pendingInput : '',
    }
  })
}

// Write every dirty open file that has a path. False on the first failure.
async function saveDirtyOpenFiles(): Promise<boolean> {
  const { files, filePaths, openTabs, code, fileName, binaryFiles, savedFiles } = useMothStore.getState()
  for (const name of openTabs) {
    // Binary buffers need the explicit per-file save prompt.
    if (binaryFiles[name]) continue
    const content = name === fileName ? code : (files[name] ?? '')
    if (savedFiles[name] === content) continue
    const path = filePaths[name]
    if (!path) continue
    const res = await bridgeSaveFile(path, content, name)
    if (!res || res.cancelled || res.error) {
      useMothStore.setState((s) => ({
        consoleLines: [...s.consoleLines, `Error: could not save ${name}${res?.error ? `: ${res.error}` : ''}`],
      }))
      return false
    }
    useMothStore.setState((s) => ({ savedFiles: { ...s.savedFiles, [name]: content } }))
  }
  return true
}

async function saveActiveFileSilently() {
  const { fileName, currentFilePath, code, savedFiles, binaryFiles } = useMothStore.getState()
  if (!fileName || !currentFilePath || binaryFiles[fileName]) return
  if (savedFiles[fileName] === code) return
  const res = await bridgeSaveFile(currentFilePath, code, fileName)
  if (!res || res.cancelled) {
    if (res?.error) {
      useMothStore.setState((s) => ({ consoleLines: [...s.consoleLines, `Error: ${res.error}`] }))
    }
    return
  }
  // Mark only the text that actually hit the disk. Edits made while the
  // write was in flight stay dirty.
  useMothStore.setState((s) => ({ savedFiles: { ...s.savedFiles, [fileName]: code } }))
}

async function ensureBridgeAssembled(saveFirst = false): Promise<boolean> {
  if (!bridgeAvailable()) return false
  if (!(await initBridge())) return false
  const state = useMothStore.getState()
  if (!isMipsFile(state.fileName)) return false
  if (saveFirst) await saveActiveFileSilently()
  const latest = useMothStore.getState()
  const source = latest.code
  const inputs = parseProgramInput(latest.programInput)
  const inputsKey = inputs.join('\u001f')
  if (assembledSource === source && assembledInputsKey === inputsKey) return true
  const res = await bridgeAssemble(source, inputs)
  if (!res) return false
  if (res.errors.length) {
    const errors = res.errors
    const current = useMothStore.getState()
    // Surface the assembler's diagnostics everywhere the user looks: the
    // Problems panel and status bar read lintErrors, the editor draws markers
    // from the same list, and we jump to the first broken line.
    current.requestReveal(current.fileName, errors[0].line, errors[0].column)
    useMothStore.setState((s) => ({
      status: 'error',
      machineCode: [],
      // Clear the previous program's machine state: the panels must not keep
      // showing its registers/memory as if the broken source had run.
      registers: makeInitialRegisters(),
      memory: [],
      memoryTruncated: false,
      pc: 0x00400000,
      currentLine: null,
      currentInstruction: '-',
      currentLabel: null,
      callStack: [],
      debugSession: false,
      changedRegs: [],
      stepIndex: 0,
      waitingForInput: false,
      inputService: null,
      pendingInput: '',
      lintErrors: errors,
      runtimeError: null,
      statusMessage: `Assemble failed: ${errors.length} error${errors.length === 1 ? '' : 's'}`,
      // Open the panel on the Problems tab so a failed Run always shows the
      // reason instead of silently leaving the user in the terminal.
      showTerminal: true,
      terminalTab: 'PROBLEMS',
      consoleLines: [
        ...s.consoleLines,
        `Assemble failed with ${errors.length} error${errors.length === 1 ? '' : 's'}:`,
        ...errors.map((e) => `Line ${e.line}: ${e.message}`),
      ],
    }))
    assembledSource = null
    assembledInputsKey = null
    return false
  }
  const reassembledMidSession =
    assembledSource !== null &&
    (assembledSource !== source || assembledInputsKey !== inputsKey) &&
    useMothStore.getState().debugSession
  assembledSource = source
  assembledInputsKey = inputsKey
  useMothStore.setState((s) => ({
    machineCode: res.instructions ?? [],
    lintErrors: [],
    runtimeError: null,
    statusMessage: null,
    // Coming back from a failed assemble, show the program output again.
    terminalTab: s.terminalTab === 'PROBLEMS' ? 'TERMINAL' : s.terminalTab,
    // Re-assembling restarts execution from the entry point; say so instead
    // of silently resetting a session the user was stepping through.
    ...(reassembledMidSession
      ? { consoleLines: [...s.consoleLines, 'Source changed; program reassembled and restarted.'] }
      : {}),
  }))
  applyBridgeSnapshot(res.state, 'assemble')
  // One bulk call: several lines can resolve to the same address.
  await bridgeSetBreakpoints(useMothStore.getState().breakpoints)
  return true
}

// Persist the workspace (open files/layout) so the session restores on next launch.
if (typeof window !== 'undefined') {
  let saveTimer: number | null = null
  useMothStore.subscribe((state) => {
    if (saveTimer) window.clearTimeout(saveTimer)
    saveTimer = window.setTimeout(() => saveWorkspaceState(state), 400)
  })

  // Keep the saved workspace file's tab list current while the user works, so
  // the workspace itself carries its tabs on any machine or build.
  let workspaceTimer: number | null = null
  let writtenKey = ''
  useMothStore.subscribe((state) => {
    if (!workspaceSynced || !state.workspaceFile || !bridgeAvailable()) return
    const tabs = state.openTabs
      .map((tab) => state.filePaths[tab])
      .filter((path): path is string => !!path)
    const active = state.fileName ? state.filePaths[state.fileName] ?? null : null
    const key = JSON.stringify([state.workspaceFile, tabs, active])
    if (key === writtenKey) return
    writtenKey = key
    const workspaceFile = state.workspaceFile
    if (workspaceTimer) window.clearTimeout(workspaceTimer)
    workspaceTimer = window.setTimeout(() => {
      void bridgeUpdateWorkspace(workspaceFile, tabs, active)
    }, 600)
  })
}
