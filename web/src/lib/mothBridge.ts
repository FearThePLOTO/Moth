// Desktop bridge client.
//
// The desktop shell is pywebview (moth.desktop): it injects
// `window.pywebview.api` with the Python MothApi methods, and calls return
// Promises. In a plain browser that object never exists, so every function
// here returns null/false; the desktop shell is required.

export interface BridgeCallFrame {
  label: string | null
  returnAddress: number
  savedSp: number
}

export interface BridgeRuntimeError {
  line: number | null
  column: number | null
  length: number | null
  message: string
  address: number
}

export interface BridgeSnapshot {
  status: string
  registers: Record<string, number>
  pc: number
  hi: number
  lo: number
  line: number | null
  currentLabel?: string | null
  callStack?: BridgeCallFrame[]
  output: string
  halted: boolean
  error: string | null
  /** Located runtime error (line/column/length/address), null when clean. */
  runtimeError?: BridgeRuntimeError | null
  steps: number
  breakpoints: number[]
  memory: { address: number; bytes: number[] }[]
  /** True when .space reservation rows were capped in this snapshot. */
  memoryTruncated?: boolean
  /** One terminal line per instruction executed since the previous call. */
  trace?: string[]
  /** True when execution paused waiting for a read-syscall value. */
  waitingForInput?: boolean
  /** Syscall service waiting for input: 5=int, 8=string, 12=char. */
  inputService?: number | null
}

export interface BridgeInstruction {
  address: number
  line: number
  text: string
  word: number | null
}

export interface BridgeAssembleResult {
  errors: LintError[]
  instructions: BridgeInstruction[]
  state: BridgeSnapshot
}

export interface LintError {
  line: number
  column: number
  length: number
  message: string
}

/** One row of the problems list; a runtime error with no source line has
 * line null and carries its fault address instead of a jump target. */
export interface ProblemEntry {
  line: number | null
  column: number
  length: number
  message: string
  address?: number
}

export interface BridgeFileResult {
  cancelled?: boolean
  path?: string
  name?: string
  content?: string
  /** True when the file contains NUL bytes and needs an explicit raw open. */
  binary?: boolean
  error?: string
}

export interface BridgeProjectFile {
  path: string
  relative: string
  name: string
  content?: string
  binary?: boolean
}

export interface BridgeProjectResult {
  cancelled?: boolean
  path?: string
  name?: string
  files?: BridgeProjectFile[]
  folders?: string[]
  /** Present when the folder is opened through a .moth-workspace file. */
  workspacePath?: string
  /** Absolute paths of the open tabs recorded in the workspace file. */
  tabs?: string[]
  active?: string
  error?: string
}

export interface BridgeRenameWorkspaceResult {
  cancelled?: boolean
  path?: string
  name?: string
  recent?: BridgeRecentWorkspace[]
  error?: string
}

export interface BridgeRecentWorkspace {
  path: string
  name: string
  lastOpened: number
}

interface BridgeObject {
  assemble: (source: string, inputs: (number | string)[]) => Promise<BridgeAssembleResult | string>
  lint: (source: string) => Promise<{ errors: LintError[] } | string>
  reset: () => Promise<BridgeSnapshot | string>
  step: () => Promise<BridgeSnapshot | string>
  stepInto: () => Promise<BridgeSnapshot | string>
  stepOut: () => Promise<BridgeSnapshot | string>
  stepOver: () => Promise<BridgeSnapshot | string>
  run: () => Promise<BridgeSnapshot | string>
  runWithoutDebugging: () => Promise<BridgeSnapshot | string>
  runToLine?: (line: number) => Promise<BridgeSnapshot | string>
  stop: () => Promise<BridgeSnapshot | string>
  submitInput: (value: number | string) => Promise<BridgeSnapshot | string>
  getState?: () => Promise<BridgeSnapshot | string>
  getSystemTheme?: () => Promise<string>
  toggleBreakpoint: (line: number) => Promise<BridgeSnapshot | string>
  setBreakpoints?: (lines: number[]) => Promise<BridgeSnapshot | string>
  openFile: () => Promise<BridgeFileResult | string>
  saveFile: (path: string | null, content: string, suggestedName: string) => Promise<BridgeFileResult | string>
  openFolder: () => Promise<BridgeProjectResult | string>
  openWorkspace: (path: string) => Promise<BridgeProjectResult | string>
  openWorkspaceFile: () => Promise<BridgeProjectResult | string>
  readFile: (path: string) => Promise<BridgeFileResult | string>
  saveWorkspaceAs: (
    folder: string,
    name: string,
    tabs: string[],
    active: string | null,
  ) => Promise<BridgeProjectResult | string>
  updateWorkspace: (path: string, tabs: string[], active: string | null) => Promise<string>
  renameWorkspace: (path: string, name: string) => Promise<BridgeRenameWorkspaceResult | string>
  scanWorkspace: (path: string) => Promise<BridgeProjectResult | string>
  recentWorkspaces: () => Promise<{ recent: BridgeRecentWorkspace[] } | string>
  forgetWorkspace: (path: string) => Promise<{ recent: BridgeRecentWorkspace[] } | string>
  writeFile: (path: string, content: string) => Promise<BridgeFileResult | string>
  createFile: (path: string) => Promise<BridgeFileResult | string>
  createFolder: (path: string) => Promise<BridgeFileResult | string>
  renamePath: (path: string, name: string) => Promise<BridgeFileResult | string>
  deletePath: (path: string) => Promise<BridgeFileResult | string>
  windowMinimize: () => Promise<boolean>
  windowToggleMaximize: () => Promise<boolean>
  windowIsMaximized: () => Promise<boolean>
  windowMove: (x: number, y: number) => Promise<boolean>
  windowSetBounds: (x: number, y: number, width: number, height: number) => Promise<boolean>
  windowClose: () => Promise<boolean>
}

interface PywebviewApi {
  assemble: (source: string, inputs: (number | string)[]) => Promise<string>
  lint: (source: string) => Promise<string>
  reset: () => Promise<string>
  step: () => Promise<string>
  stepInto: () => Promise<string>
  stepOut: () => Promise<string>
  stepOver: () => Promise<string>
  run: () => Promise<string>
  runWithoutDebugging: () => Promise<string>
  runToLine?: (line: number) => Promise<string>
  stop: () => Promise<string>
  submitInput: (value: number | string) => Promise<string>
  getState: () => Promise<string>
  getSystemTheme?: () => Promise<string>
  toggleBreakpoint: (line: number) => Promise<string>
  setBreakpoints?: (lines: number[]) => Promise<string>
  openFile: () => Promise<string>
  saveFile: (path: string | null, content: string, suggestedName: string) => Promise<string>
  openFolder: () => Promise<string>
  openWorkspace: (path: string) => Promise<string>
  openWorkspaceFile: () => Promise<string>
  readFile: (path: string) => Promise<string>
  saveWorkspaceAs: (
    folder: string,
    name: string,
    tabs: string[],
    active: string | null,
  ) => Promise<string>
  updateWorkspace: (path: string, tabs: string[], active: string | null) => Promise<string>
  renameWorkspace: (path: string, name: string) => Promise<string>
  scanWorkspace: (path: string) => Promise<string>
  recentWorkspaces: () => Promise<string>
  forgetWorkspace: (path: string) => Promise<string>
  writeFile: (path: string, content: string) => Promise<string>
  createFile: (path: string) => Promise<string>
  createFolder: (path: string) => Promise<string>
  renamePath: (path: string, name: string) => Promise<string>
  deletePath: (path: string) => Promise<string>
  windowMinimize?: () => Promise<boolean>
  windowToggleMaximize?: () => Promise<boolean>
  windowIsMaximized?: () => Promise<boolean>
  windowMove?: (x: number, y: number) => Promise<boolean>
  windowSetBounds?: (x: number, y: number, width: number, height: number) => Promise<boolean>
  windowClose?: () => Promise<boolean>
}

declare global {
  interface Window {
    pywebview?: { api: PywebviewApi; platform?: string }
    mothBridge?: BridgeObject
  }
}

let bridgeObject: BridgeObject | null = null
let cachedInstructions: BridgeInstruction[] = []
let lastOutput = ''

export function bridgeAvailable(): boolean {
  if (typeof window === 'undefined') return false
  return !!window.pywebview?.api
}

/** Windows pywebview backends keep native frame edge resizing (see #1893). */
export function bridgeHasNativeWindowResize(): boolean {
  const platform = typeof window !== 'undefined' ? window.pywebview?.platform : undefined
  return platform === 'edgechromium' || platform === 'winui3'
}

// pywebview injects its API after page load and fires `pywebviewready`.
// Attach the bridge as soon as either is available: pywebview may serve the
// UI over its internal http://127.0.0.1 server, so the URL scheme cannot be
// used to detect the desktop shell.
function attachPywebviewBridge(): boolean {
  if (bridgeObject) return true
  const pyApi = window.pywebview?.api
  // pywebview injects an empty api object first and fills it in on
  // pywebviewready; attaching before that caches a bridge whose methods
  // are still undefined.
  if (!pyApi || typeof pyApi.assemble !== 'function') return false
  bridgeObject = {
    assemble: (source, inputs) => pyApi.assemble(source, inputs),
    lint: (source) => pyApi.lint(source),
    reset: () => pyApi.reset(),
    step: () => pyApi.step(),
    stepInto: () => pyApi.stepInto(),
    stepOut: () => pyApi.stepOut(),
    stepOver: () => pyApi.stepOver(),
    run: () => pyApi.run(),
    runWithoutDebugging: () => pyApi.runWithoutDebugging(),
    runToLine: (line) => (pyApi.runToLine ? pyApi.runToLine(line) : Promise.resolve(JSON.stringify({ status: 'error', error: 'runToLine unavailable' }))),
    stop: () => pyApi.stop(),
    submitInput: (value) => pyApi.submitInput(value),
    getState: () => pyApi.getState(),
    getSystemTheme: () => (pyApi.getSystemTheme ? pyApi.getSystemTheme() : Promise.resolve('')),
    toggleBreakpoint: (line) => pyApi.toggleBreakpoint(line),
    setBreakpoints: (lines) => (pyApi.setBreakpoints ? pyApi.setBreakpoints(lines) : Promise.resolve(JSON.stringify({ status: 'error', error: 'setBreakpoints unavailable' }))),
    openFile: () => pyApi.openFile(),
    saveFile: (path, content, suggestedName) => pyApi.saveFile(path, content, suggestedName),
    openFolder: () => pyApi.openFolder(),
    openWorkspace: (path) => pyApi.openWorkspace(path),
    openWorkspaceFile: () => pyApi.openWorkspaceFile(),
    readFile: (path) => pyApi.readFile(path),
    saveWorkspaceAs: (folder, name, tabs, active) => pyApi.saveWorkspaceAs(folder, name, tabs, active),
    updateWorkspace: (path, tabs, active) => pyApi.updateWorkspace(path, tabs, active),
    renameWorkspace: (path, name) => pyApi.renameWorkspace(path, name),
    scanWorkspace: (path) => pyApi.scanWorkspace(path),
    recentWorkspaces: () => pyApi.recentWorkspaces(),
    forgetWorkspace: (path) => pyApi.forgetWorkspace(path),
    writeFile: (path, content) => pyApi.writeFile(path, content),
    createFile: (path) => pyApi.createFile(path),
    createFolder: (path) => pyApi.createFolder(path),
    renamePath: (path, name) => pyApi.renamePath(path, name),
    deletePath: (path) => pyApi.deletePath(path),
    windowMinimize: () => (pyApi.windowMinimize ? pyApi.windowMinimize() : Promise.resolve(false)),
    windowToggleMaximize: () => (pyApi.windowToggleMaximize ? pyApi.windowToggleMaximize() : Promise.resolve(false)),
    windowIsMaximized: () => (pyApi.windowIsMaximized ? pyApi.windowIsMaximized() : Promise.resolve(false)),
    windowMove: (x, y) => (pyApi.windowMove ? pyApi.windowMove(x, y) : Promise.resolve(false)),
    windowSetBounds: (x, y, w, h) => (pyApi.windowSetBounds ? pyApi.windowSetBounds(x, y, w, h) : Promise.resolve(false)),
    windowClose: () => (pyApi.windowClose ? pyApi.windowClose() : Promise.resolve(false)),
  }
  window.mothBridge = bridgeObject
  return true
}

/** Calls `onReady` once the desktop bridge is usable. Returns an unsubscribe. */
export function onBridgeReady(onReady: () => void): () => void {
  if (attachPywebviewBridge()) {
    onReady()
    return () => {}
  }
  const handler = () => {
    if (attachPywebviewBridge()) onReady()
  }
  window.addEventListener('pywebviewready', handler)
  return () => window.removeEventListener('pywebviewready', handler)
}

export function getBridgeInstructions(): BridgeInstruction[] {
  return cachedInstructions
}

/** Output produced since the previous snapshot (drives console lines). */
export function takeBridgeOutputDelta(snapshot: BridgeSnapshot): string {
  const out = snapshot.output ?? ''
  if (out.startsWith(lastOutput)) {
    const delta = out.slice(lastOutput.length)
    lastOutput = out
    return delta
  }
  lastOutput = out
  return out
}

export function resetBridgeOutputTracking() {
  lastOutput = ''
}

export async function initBridge(): Promise<boolean> {
  // Never cache a failure: the API may be injected after the first attempt.
  return attachPywebviewBridge()
}

function asSnapshot(raw: BridgeSnapshot | string): BridgeSnapshot {
  return typeof raw === 'string' ? (JSON.parse(raw) as BridgeSnapshot) : raw
}

export async function bridgeAssemble(
  source: string,
  inputs: (number | string)[] = [],
): Promise<BridgeAssembleResult | null> {
  if (!(await initBridge()) || !bridgeObject) return null
  const raw = await bridgeObject.assemble(source, inputs)
  const res: BridgeAssembleResult = typeof raw === 'string' ? JSON.parse(raw) : raw
  cachedInstructions = res.instructions ?? []
  resetBridgeOutputTracking()
  return res
}

/**
 * Assemble without starting a debug session and return the engine's errors.
 * Returns null when the desktop bridge is unavailable (browser preview).
 */
export async function bridgeLint(source: string): Promise<LintError[] | null> {
  if (!(await initBridge()) || !bridgeObject) return null
  try {
    const raw = await bridgeObject.lint(source)
    const result = typeof raw === 'string' ? (JSON.parse(raw) as { errors?: LintError[] }) : raw
    return Array.isArray(result.errors) ? result.errors : null
  } catch {
    return null
  }
}

export async function bridgeStep(): Promise<BridgeSnapshot | null> {
  if (!(await initBridge()) || !bridgeObject) return null
  return asSnapshot(await bridgeObject.step())
}

export async function bridgeStepOver(): Promise<BridgeSnapshot | null> {
  if (!(await initBridge()) || !bridgeObject) return null
  return asSnapshot(await bridgeObject.stepOver())
}

export async function bridgeStepInto(): Promise<BridgeSnapshot | null> {
  if (!(await initBridge()) || !bridgeObject) return null
  return asSnapshot(await bridgeObject.stepInto())
}

export async function bridgeStepOut(): Promise<BridgeSnapshot | null> {
  if (!(await initBridge()) || !bridgeObject) return null
  return asSnapshot(await bridgeObject.stepOut())
}

export async function bridgeRun(): Promise<BridgeSnapshot | null> {
  if (!(await initBridge()) || !bridgeObject) return null
  return asSnapshot(await bridgeObject.run())
}

export async function bridgeRunWithoutDebugging(): Promise<BridgeSnapshot | null> {
  if (!(await initBridge()) || !bridgeObject) return null
  return asSnapshot(await bridgeObject.runWithoutDebugging())
}

export async function bridgeRunToLine(line: number): Promise<BridgeSnapshot | null> {
  if (!(await initBridge()) || !bridgeObject?.runToLine) return null
  return asSnapshot(await bridgeObject.runToLine(line))
}

export async function bridgeStop(): Promise<BridgeSnapshot | null> {
  if (!bridgeObject?.stop) return null
  try {
    return asSnapshot(await bridgeObject.stop())
  } catch {
    return null
  }
}

export async function bridgeSubmitInput(value: number | string): Promise<BridgeSnapshot | null> {
  if (!bridgeObject?.submitInput) return null
  try {
    return asSnapshot(await bridgeObject.submitInput(value))
  } catch {
    return null
  }
}

export async function bridgeGetState(): Promise<BridgeSnapshot | null> {
  if (!bridgeObject?.getState) return null
  try {
    return asSnapshot(await bridgeObject.getState())
  } catch {
    return null
  }
}

function asFileResult(raw: BridgeFileResult | string): BridgeFileResult {
  return typeof raw === 'string' ? (JSON.parse(raw) as BridgeFileResult) : raw
}

export async function bridgeOpenFile(): Promise<BridgeFileResult | null> {
  if (!(await initBridge()) || !bridgeObject) return null
  return asFileResult(await bridgeObject.openFile())
}

export async function bridgeReadFile(path: string): Promise<BridgeFileResult | null> {
  if (!(await initBridge()) || !bridgeObject) return null
  return asFileResult(await bridgeObject.readFile(path))
}

export async function bridgeSaveFile(
  path: string | null,
  content: string,
  suggestedName: string,
): Promise<BridgeFileResult | null> {
  if (!(await initBridge()) || !bridgeObject) return null
  return asFileResult(await bridgeObject.saveFile(path, content, suggestedName))
}

export async function bridgeOpenFolder(): Promise<BridgeProjectResult | null> {
  if (!(await initBridge()) || !bridgeObject) return null
  return asProjectResult(await bridgeObject.openFolder())
}

export async function bridgeOpenWorkspaceFile(): Promise<BridgeProjectResult | null> {
  if (!(await initBridge()) || !bridgeObject) return null
  return asProjectResult(await bridgeObject.openWorkspaceFile())
}

function asProjectResult(raw: BridgeProjectResult | string): BridgeProjectResult {
  return typeof raw === 'string' ? (JSON.parse(raw) as BridgeProjectResult) : raw
}

export async function bridgeOpenWorkspace(path: string): Promise<BridgeProjectResult | null> {
  if (!(await initBridge()) || !bridgeObject) return null
  return asProjectResult(await bridgeObject.openWorkspace(path))
}

export async function bridgeScanWorkspace(path: string): Promise<BridgeProjectResult | null> {
  if (!(await initBridge()) || !bridgeObject) return null
  return asProjectResult(await bridgeObject.scanWorkspace(path))
}

export async function bridgeSaveWorkspaceAs(
  folder: string,
  name: string,
  tabs: string[],
  active: string | null,
): Promise<BridgeProjectResult | null> {
  if (!(await initBridge()) || !bridgeObject) return null
  return asProjectResult(await bridgeObject.saveWorkspaceAs(folder, name, tabs, active))
}

export async function bridgeUpdateWorkspace(
  path: string,
  tabs: string[],
  active: string | null,
): Promise<boolean> {
  if (!(await initBridge()) || !bridgeObject) return false
  const raw = await bridgeObject.updateWorkspace(path, tabs, active)
  const parsed = typeof raw === 'string' ? (JSON.parse(raw) as { updated?: boolean }) : {}
  return parsed.updated === true
}

export async function bridgeRenameWorkspace(
  path: string,
  name: string,
): Promise<BridgeRenameWorkspaceResult | null> {
  if (!(await initBridge()) || !bridgeObject) return null
  const raw = await bridgeObject.renameWorkspace(path, name)
  return typeof raw === 'string' ? (JSON.parse(raw) as BridgeRenameWorkspaceResult) : raw
}

export async function bridgeRecentWorkspaces(): Promise<BridgeRecentWorkspace[] | null> {
  if (!(await initBridge()) || !bridgeObject) return null
  const raw = await bridgeObject.recentWorkspaces()
  const parsed = typeof raw === 'string' ? (JSON.parse(raw) as { recent?: BridgeRecentWorkspace[] }) : raw
  return parsed.recent ?? []
}

export async function bridgeForgetWorkspace(path: string): Promise<BridgeRecentWorkspace[] | null> {
  if (!(await initBridge()) || !bridgeObject) return null
  const raw = await bridgeObject.forgetWorkspace(path)
  const parsed = typeof raw === 'string' ? (JSON.parse(raw) as { recent?: BridgeRecentWorkspace[] }) : raw
  return parsed.recent ?? []
}

export async function bridgeWriteFile(path: string, content: string): Promise<BridgeFileResult | null> {
  if (!(await initBridge()) || !bridgeObject) return null
  return asFileResult(await bridgeObject.writeFile(path, content))
}

export async function bridgeCreateFile(path: string): Promise<BridgeFileResult | null> {
  if (!(await initBridge()) || !bridgeObject) return null
  return asFileResult(await bridgeObject.createFile(path))
}

export async function bridgeCreateFolder(path: string): Promise<BridgeFileResult | null> {
  if (!(await initBridge()) || !bridgeObject) return null
  return asFileResult(await bridgeObject.createFolder(path))
}

export async function bridgeRenamePath(path: string, name: string): Promise<BridgeFileResult | null> {
  if (!(await initBridge()) || !bridgeObject) return null
  return asFileResult(await bridgeObject.renamePath(path, name))
}

export async function bridgeDeletePath(path: string): Promise<BridgeFileResult | null> {
  if (!(await initBridge()) || !bridgeObject) return null
  return asFileResult(await bridgeObject.deletePath(path))
}

// Frameless window chrome: the Python shell owns the native window, the UI
// draws the buttons. Everything is a no-op outside the desktop shell.
export function bridgeWindowControlsAvailable(): boolean {
  return !!bridgeObject?.windowClose
}

export async function bridgeWindowMinimize(): Promise<boolean> {
  if (!(await initBridge()) || !bridgeObject) return false
  return bridgeObject.windowMinimize()
}

export async function bridgeWindowToggleMaximize(): Promise<boolean> {
  if (!(await initBridge()) || !bridgeObject) return false
  return bridgeObject.windowToggleMaximize()
}

export async function bridgeWindowIsMaximized(): Promise<boolean> {
  if (!(await initBridge()) || !bridgeObject) return false
  return bridgeObject.windowIsMaximized()
}

export async function bridgeWindowMove(x: number, y: number): Promise<boolean> {
  if (!(await initBridge()) || !bridgeObject) return false
  return bridgeObject.windowMove(x, y)
}

export async function bridgeWindowSetBounds(x: number, y: number, width: number, height: number): Promise<boolean> {
  if (!(await initBridge()) || !bridgeObject) return false
  return bridgeObject.windowSetBounds(x, y, width, height)
}

export async function bridgeWindowClose(): Promise<boolean> {
  if (!(await initBridge()) || !bridgeObject) return false
  return bridgeObject.windowClose()
}

export async function bridgeReset(): Promise<BridgeSnapshot | null> {
  if (!(await initBridge()) || !bridgeObject) return null
  const snap = asSnapshot(await bridgeObject.reset())
  resetBridgeOutputTracking()
  return snap
}

export async function bridgeToggleBreakpoint(line: number): Promise<BridgeSnapshot | null> {
  if (!(await initBridge()) || !bridgeObject) return null
  return asSnapshot(await bridgeObject.toggleBreakpoint(line))
}

export async function bridgeSetBreakpoints(lines: number[]): Promise<BridgeSnapshot | null> {
  if (!(await initBridge()) || !bridgeObject?.setBreakpoints) return null
  return asSnapshot(await bridgeObject.setBreakpoints(lines))
}

/** OS light/dark preference from the desktop shell, or null in a browser. */
export async function bridgeSystemTheme(): Promise<'dark' | 'light' | null> {
  if (!(await initBridge())) return null
  // pywebview exposes its API a moment before every method answers, so the
  // first call can come back empty at startup.
  for (let attempt = 0; attempt < 8; attempt++) {
    const theme = await bridgeObject?.getSystemTheme?.()
    if (theme === 'light' || theme === 'dark') return theme
    await new Promise((resolve) => setTimeout(resolve, 150))
  }
  return null
}
