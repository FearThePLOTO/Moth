import { create } from 'zustand'
import { sampleProgram } from '../data/sampleProgram'
import { makeInitialMemory, makeInitialRegisters } from '../lib/machineDefaults'
import type { MemoryRow, RegisterName, Registers, RunStatus } from '../types/moth'
import { isMipsFile } from '../lib/fileTypes'
import {
  bridgeAssemble, bridgeAvailable, bridgeGetState, bridgeOpenFile, bridgeOpenFolder, bridgeReset, bridgeRun,
  bridgeRunToLine, bridgeRunWithoutDebugging, bridgeSaveFile, bridgeSetBreakpoints, bridgeStepInto,
  bridgeStepOut, bridgeStepOver, bridgeStop, bridgeSubmitInput,
  getBridgeInstructions, initBridge, takeBridgeOutputDelta,
  type BridgeInstruction, type BridgeSnapshot, type LintError,
} from '../lib/mothBridge'

export type TerminalTab = 'TERMINAL' | 'PROBLEMS' | 'DEBUG CONSOLE'

interface MothState {
  code: string
  fileName: string
  currentFilePath: string | null
  filePaths: Record<string, string>
  openedFiles: string[]
  projectPath: string | null
  projectName: string | null
  machineCode: BridgeInstruction[]
  /** Diagnostics from the real assembler for the buffer being edited. */
  lintErrors: LintError[]
  bridgeReady: boolean
  waitingForInput: boolean
  inputService: number | null
  pendingInput: string
  programInput: string
  files: Record<string, string>
  openTabs: string[]
  status: RunStatus
  pc: number
  currentLine: number | null
  currentInstruction: string
  registers: Registers
  memory: MemoryRow[]
  consoleLines: string[]
  changedRegs: string[]
  stepIndex: number
  cycles: number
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
  revealRequest: { file: string; line: number; nonce: number } | null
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
  saveToDisk: (saveAs?: boolean) => void
  saveAllToDisk: () => void
  createFile: () => void
  closeTab: (name: string) => void
  closeActiveTab: () => void
  setLeftView: (view: 'explorer' | 'search') => void
  setSearchMode: (mode: 'find' | 'replace') => void
  setStatusMessage: (msg: string | null) => void
  setShowShortcutsHelp: (v: boolean) => void
  toggleShortcutsHelp: () => void
  setShowSettings: (v: boolean) => void
  toggleSettings: () => void
  requestReveal: (file: string, line: number) => void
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
}

const initialConsole = [
  'Moth IDE ready.',
  'Load a MIPS program and press Run or Step.',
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
  files: Record<string, string>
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
    if (fileName) out.fileName = fileName
    if (code !== null) out.code = code
    if (openTabs && openTabs.length) out.openTabs = openTabs
    if (typeof p.currentFilePath === 'string' || p.currentFilePath === null) out.currentFilePath = p.currentFilePath ?? null
    if (p.filePaths && typeof p.filePaths === 'object') out.filePaths = p.filePaths as Record<string, string>
    if (Array.isArray(p.openedFiles)) out.openedFiles = p.openedFiles.filter((x): x is string => typeof x === 'string')
    if (typeof p.projectPath === 'string' || p.projectPath === null) out.projectPath = p.projectPath ?? null
    if (typeof p.projectName === 'string' || p.projectName === null) out.projectName = p.projectName ?? null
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
      files: s.files,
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

// Breakpoints belong to the source file. Save the outgoing list, load the
// incoming one, and drop machine output that belonged to the old file.
function switchFileState(s: MothState, name: string) {
  if (name === s.fileName) return {}
  const breakpointMap = { ...s.breakpointMap, [s.fileName]: s.breakpoints }
  return {
    breakpointMap,
    breakpoints: breakpointMap[name] ?? [],
    lintErrors: [] as LintError[],
    machineCode: [],
    currentLine: null,
    currentInstruction: '—',
  }
}

export const useMothStore = create<MothState>((set, get) => ({
  code: initialWorkspace.code ?? initialFiles['main.asm'],
  fileName: initialWorkspace.fileName ?? 'main.asm',
  currentFilePath: initialWorkspace.currentFilePath ?? null,
  filePaths: initialWorkspace.filePaths ?? {},
  openedFiles: initialWorkspace.openedFiles ?? [],
  projectPath: initialWorkspace.projectPath ?? null,
  projectName: initialWorkspace.projectName ?? null,
  machineCode: [],
  lintErrors: [],
  bridgeReady: false,
  waitingForInput: false,
  inputService: null,
  pendingInput: '',
  programInput: '',
  files: initialWorkspace.files ?? initialFiles,
  openTabs: initialWorkspace.openTabs ?? ['main.asm'],
  status: 'ready',
  pc: 0x00400000,
  currentLine: null,
  currentInstruction: '—',
  registers: makeInitialRegisters(),
  memory: makeInitialMemory(),
  consoleLines: [...initialConsole],
  changedRegs: [],
  stepIndex: 0,
  cycles: 0,
  // Startup: Explorer and the Run/Registers/Memory panel are visible, the
  // terminal stays closed until Run or a toggle opens it.
  showExplorer: initialWorkspace.showExplorer ?? true,
  showRightPanel: initialWorkspace.showRightPanel ?? true,
  showTerminal: initialWorkspace.showTerminal ?? false,
  terminalMaximized: false,
  terminalTab: initialWorkspace.terminalTab ?? 'TERMINAL',
  breakpoints: [],
  breakpointMap: {},
  showDebugSection: initialWorkspace.showDebugSection ?? true,
  showRegsMemSection: initialWorkspace.showRegsMemSection ?? true,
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

  setCode: (code) => set((s) => ({ code, files: { ...s.files, [s.fileName]: code } })),
  setFileName: (name) => set((s) => {
    const files = { ...s.files, [s.fileName]: s.code }
    const code = files[name] ?? `# ${name}\n`
    const openTabs = s.openTabs.includes(name) ? s.openTabs : [...s.openTabs, name]
    const base = s.currentFilePath?.split(/[/\\]/).pop()
    const currentFilePath = s.filePaths[name] ?? (base === name ? s.currentFilePath : null)
    return { fileName: name, files: { ...files, [name]: code }, code, openTabs, currentFilePath, ...switchFileState(s, name) }
  }),
  setProgramInput: (value) => set({ programInput: value }),
  setPendingInput: (value) => set({ pendingInput: value }),
  createFile: () => set((s) => {
    const base = 'untitled'
    let i = 1
    let name = `${base}-${i}.asm`
    const existing = new Set([...Object.keys(s.files), ...s.openTabs])
    while (existing.has(name)) { i += 1; name = `${base}-${i}.asm` }
    const files = { ...s.files, [s.fileName]: s.code, [name]: '# New MIPS file\n' }
    return { files, openTabs: [...s.openTabs, name], fileName: name, code: files[name], currentFilePath: null, statusMessage: `Created ${name}` }
  }),
  closeTab: (name) => set((s) => {
    const idx = s.openTabs.indexOf(name)
    const openTabs = s.openTabs.filter((t) => t !== name)
    const files = { ...s.files, [s.fileName]: s.code }
    // Diagnostics belong to the buffer that produced them. Closing the active
    // file drops its errors too (editor markers, PROBLEMS tab, status bar);
    // otherwise the red ✕ would keep pointing at a file that is gone.
    const breakpointMap = { ...s.breakpointMap }
    delete breakpointMap[name]
    const diagnostics = s.fileName === name ? { lintErrors: [] as LintError[] } : {}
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
      machineCode: [], currentLine: null, currentInstruction: '—',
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
  requestReveal: (file, line) => set((s) => ({
    ...(() => {
      const files = { ...s.files, [s.fileName]: s.code }
      const code = files[file] ?? s.code
      const openTabs = s.openTabs.includes(file) ? s.openTabs : [...s.openTabs, file]
      return { files: { ...files, [file]: code }, fileName: file, code, openTabs, currentFilePath: s.filePaths[file] ?? null, ...switchFileState(s, file) }
    })(),
    revealRequest: { file, line, nonce: Date.now() },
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
  setCursorPosition: (line, column) => set({ cursorLine: line, cursorColumn: column }),
  assembleBackend: () => {
    if (!isMipsFile(get().fileName)) return
    if (!bridgeAvailable()) return
    void (async () => {
      assembledSource = null
      assembledInputsKey = null
      await ensureBridgeAssembled()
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
      assembledSource = null
      assembledInputsKey = null
      set((s) => ({
        files: { ...s.files, [s.fileName]: s.code, [name]: content },
        fileName: name,
        code: content,
        openTabs: s.openTabs.includes(name) ? s.openTabs : [...s.openTabs, name],
        currentFilePath: res.path ?? null,
        filePaths: res.path ? { ...s.filePaths, [name]: res.path } : s.filePaths,
        openedFiles: s.openedFiles.includes(name) ? s.openedFiles : [...s.openedFiles, name],
        ...switchFileState(s, name),
        consoleLines: [...s.consoleLines, `Opened ${name}.`],
      }))
      await ensureBridgeAssembled()
    })()
  },

  saveToDisk: (saveAs = false) => {
    if (!bridgeAvailable()) return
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
        openTabs: s.openTabs.includes(key) ? s.openTabs : [...s.openTabs, key],
        consoleLines: [...s.consoleLines, `Saved ${name}.`],
      }))
    })()
  },

  openProjectFolder: () => {
    if (!bridgeAvailable()) return
    void (async () => {
      const res = await bridgeOpenFolder()
      const entries = res?.files ?? []
      if (!res || res.cancelled || entries.length === 0) {
        const msg = res?.error ?? (!res?.cancelled ? 'No supported project files (.asm, .s, .mips, .txt, .json, .md) found in that folder.' : null)
        if (msg) {
          useMothStore.setState((s) => ({ consoleLines: [...s.consoleLines, msg] }))
        }
        return
      }
      const files: Record<string, string> = {}
      const filePaths: Record<string, string> = {}
      for (const entry of entries) {
        const key = entry.relative || entry.name
        files[key] = entry.content
        filePaths[key] = entry.path
      }
      const active =
        entries.find((e) => e.name === 'main.asm') ??
        entries.find((e) => /\.asm$/i.test(e.name)) ??
        entries.find((e) => /\.mips$/i.test(e.name)) ??
        entries.find((e) => /\.s$/i.test(e.name)) ??
        entries[0]
      const activeKey = active.relative || active.name
      assembledSource = null
      assembledInputsKey = null
      set({
        files,
        filePaths,
        openedFiles: Object.keys(files),
        projectPath: res.path ?? null,
        projectName: res.name ?? null,
        fileName: activeKey,
        code: active.content,
        openTabs: [activeKey],
        currentFilePath: active.path,
        breakpoints: [],
        breakpointMap: {},
        machineCode: [],
        currentLine: null,
        currentInstruction: '—',
        lintErrors: [],
        consoleLines: [...get().consoleLines, `Opened project ${res.name ?? ''} (${entries.length} files).`],
      })
      await ensureBridgeAssembled()
    })()
  },

  saveAllToDisk: () => {
    if (!bridgeAvailable()) return
    void (async () => {
      const { files, filePaths, openTabs, code, fileName } = get()
      let saved = 0
      for (const name of openTabs) {
        const path = filePaths[name]
        if (!path) continue
        const content = name === fileName ? code : (files[name] ?? '')
        const res = await bridgeSaveFile(path, content, name)
        if (res && !res.cancelled) saved += 1
      }
      set((s) => ({ consoleLines: [...s.consoleLines, `Saved ${saved} file(s).`] }))
    })()
  },

  reset: () => {
    if (!isMipsFile(get().fileName)) return
    if (bridgeAvailable()) {
      if (get().status === 'running') return
      void (async () => {
        if (await ensureBridgeAssembled()) {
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
        if (!(await ensureBridgeAssembled())) return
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
      if (!(await ensureBridgeAssembled())) return
      const snap = await bridgeStepInto()
      if (snap) applyBridgeSnapshot(snap, 'step')
    })()
  },

  stepOut: () => {
    if (!isMipsFile(get().fileName)) return
    if (!bridgeAvailable()) return
    void (async () => {
      if (get().status === 'finished' || get().status === 'running') return
      if (!(await ensureBridgeAssembled())) return
      const snap = await bridgeStepOut()
      if (snap) applyBridgeSnapshot(snap, 'step')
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
        if (!(await ensureBridgeAssembled())) return
        useMothStore.setState((s) => ({ status: 'running', showTerminal: true, consoleLines: [...s.consoleLines, `Running to line ${line}...`] }))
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
      void runBridgeMode(false)
      return
    }
  },

  stop: () => {
    const { status } = get()
    if (bridgeAvailable() && status === 'running') {
      void bridgeStop()
      set((s) => ({ consoleLines: [...s.consoleLines, 'Stopping...'] }))
      return
    }
    if (status === 'running' || status === 'paused') {
      set((s) => ({ status: 'paused', consoleLines: [...s.consoleLines, 'Paused.'] }))
    }
  },

  submitInput: () => {
    if (!bridgeAvailable() || !get().waitingForInput) return
    const raw = get().pendingInput
    let value: number | string
    if (get().inputService === 5) {
      const trimmed = raw.trim()
      const n = Number(trimmed)
      if (trimmed === '' || !Number.isFinite(n)) {
        useMothStore.setState((s) => ({ consoleLines: [...s.consoleLines, 'Enter an integer value.'] }))
        return
      }
      value = Math.trunc(n)
    } else {
      if (raw === '') {
        useMothStore.setState((s) => ({ consoleLines: [...s.consoleLines, 'Enter a value.'] }))
        return
      }
      value = raw
    }
    const resumeRun = waitingResumeRun
    void (async () => {
      // Echo what the user typed into the transcript (`<` marks input lines,
      // `>` marks program output), so the I/O history reads like a terminal.
      useMothStore.setState((s) => ({ consoleLines: [...s.consoleLines, `< ${raw}`] }))
      await bridgeSubmitInput(value)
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
        consoleLines: s.breakpoints.includes(line)
          ? [...s.consoleLines, `Breakpoint removed at line ${line}.`]
          : [...s.consoleLines, `Breakpoint added at line ${line}.`],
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
  '$t8', '$t9', '$sp', '$ra', 'PC',
]

let assembledSource: string | null = null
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
  if (!(await ensureBridgeAssembled())) return
  useMothStore.setState((s) => ({ status: 'running', showTerminal: true, consoleLines: [...s.consoleLines, 'Running...'] }))
  let snap = ignoreBreakpoints ? await bridgeRunWithoutDebugging() : await bridgeRun()
  if (!snap) return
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
}

function applyBridgeSnapshot(snapshot: BridgeSnapshot, mode: 'assemble' | 'step' | 'run' | 'reset') {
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
    nextRegs.PC = snapshot.pc
    const changed = REGISTER_KEYS.filter((k) => nextRegs[k] !== prev.registers[k])
    const instr =
      instructions.find((i) => i.address === snapshot.pc) ??
      instructions.find((i) => i.line === snapshot.line)
    const taken = snapshot.steps || 0
    const isReset = mode === 'reset' || mode === 'assemble'
    // Terminal trace: the backend reports one line per executed instruction
    // (possibly none, e.g. when the program is already finished). Only fall
    // back to the previous instruction for older backends without trace.
    const trace: string[] =
      snapshot.trace !== undefined
        ? snapshot.trace
        : mode === 'reset'
          ? ['State reset.']
          : !isReset && prev.currentInstruction !== '—'
            ? [`[0x${prev.pc.toString(16).padStart(8, '0')}] ${prev.currentInstruction}`]
            : []
    // A click on an already-finished program executes nothing: don't count it.
    const counted =
      snapshot.status === 'finished' ? 0 : Math.max(taken, mode === 'step' ? 1 : 0)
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
      currentLine: snapshot.line ?? prev.currentLine,
      currentInstruction: instr ? instr.text : prev.currentInstruction,
      memory: snapshot.memory.length
        ? snapshot.memory.map((r) => ({
            address: r.address,
            bytes: r.bytes,
            ascii: String.fromCharCode(...r.bytes),
          }))
        : prev.memory,
      consoleLines: [...prev.consoleLines, ...trace, ...outLines, ...errLines, ...finishedLine],
      changedRegs: changed,
      stepIndex: isReset ? 0 : prev.stepIndex + counted,
      cycles: isReset ? 0 : prev.cycles + counted,
      status: bridgeRunStatus(snapshot.status),
      showTerminal: snapshot.waitingForInput ? true : prev.showTerminal,
      waitingForInput: !!snapshot.waitingForInput,
      inputService: snapshot.inputService ?? null,
      pendingInput: snapshot.waitingForInput ? prev.pendingInput : '',
    }
  })
}

async function ensureBridgeAssembled(): Promise<boolean> {
  if (!bridgeAvailable()) return false
  if (!(await initBridge())) return false
  const state = useMothStore.getState()
  if (!isMipsFile(state.fileName)) return false
  const source = state.code
  const inputs = parseProgramInput(state.programInput)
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
    current.requestReveal(current.fileName, errors[0].line)
    useMothStore.setState((s) => ({
      status: 'error',
      machineCode: [],
      // Clear the previous program's machine state: the panels must not keep
      // showing its registers/memory as if the broken source had run.
      registers: makeInitialRegisters(),
      memory: [],
      pc: 0x00400000,
      currentLine: null,
      currentInstruction: '—',
      changedRegs: [],
      stepIndex: 0,
      cycles: 0,
      waitingForInput: false,
      inputService: null,
      pendingInput: '',
      lintErrors: errors,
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
  assembledSource = source
  assembledInputsKey = inputsKey
  useMothStore.setState((s) => ({
    machineCode: res.instructions ?? [],
    lintErrors: [],
    statusMessage: null,
    // Coming back from a failed assemble, show the program output again.
    terminalTab: s.terminalTab === 'PROBLEMS' ? 'TERMINAL' : s.terminalTab,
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
}
