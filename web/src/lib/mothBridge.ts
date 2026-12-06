// Desktop bridge client.
//
// Primary shell: pywebview (moth.desktop). Pywebview injects
// `window.pywebview.api` with the Python MothApi methods; calls return
// Promises. We also keep a QWebChannel fallback for the experimental
// QtWebEngine shell (desktop_qt.py): Qt injects `window.qt.webChannelTransport`.
// In a plain browser neither exists, so every function here returns
// null/false and the store falls back to the built-in demo simulator.

export interface BridgeSnapshot {
  status: string
  registers: Record<string, number>
  pc: number
  hi: number
  lo: number
  line: number | null
  output: string
  halted: boolean
  error: string | null
  steps: number
  breakpoints: number[]
  memory: { address: number; bytes: number[] }[]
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
  errors: { line: number; column: number; message: string }[]
  instructions: BridgeInstruction[]
  state: BridgeSnapshot
}

export interface BridgeFileResult {
  cancelled?: boolean
  path?: string
  name?: string
  content?: string
  error?: string
}

export interface BridgeProjectFile {
  path: string
  relative: string
  name: string
  content: string
}

export interface BridgeProjectResult {
  cancelled?: boolean
  path?: string
  name?: string
  files?: BridgeProjectFile[]
  error?: string
}

interface BridgeTransport {
  send: (message: string) => void
  onmessage: ((event: { data: string }) => void) | null
}

interface BridgeObject {
  assemble: (source: string, inputs: (number | string)[]) => Promise<BridgeAssembleResult | string>
  reset: () => Promise<BridgeSnapshot | string>
  step: () => Promise<BridgeSnapshot | string>
  stepInto: () => Promise<BridgeSnapshot | string>
  stepOut: () => Promise<BridgeSnapshot | string>
  stepOver: () => Promise<BridgeSnapshot | string>
  run: () => Promise<BridgeSnapshot | string>
  runWithoutDebugging: () => Promise<BridgeSnapshot | string>
  stop: () => Promise<BridgeSnapshot | string>
  submitInput: (value: number | string) => Promise<BridgeSnapshot | string>
  getState?: () => Promise<BridgeSnapshot | string>
  toggleBreakpoint: (line: number) => Promise<BridgeSnapshot | string>
  openFile: () => Promise<BridgeFileResult | string>
  saveFile: (path: string | null, content: string, suggestedName: string) => Promise<BridgeFileResult | string>
  openFolder: () => Promise<BridgeProjectResult | string>
}

interface PywebviewApi {
  assemble: (source: string, inputs: (number | string)[]) => Promise<string>
  reset: () => Promise<string>
  step: () => Promise<string>
  stepInto: () => Promise<string>
  stepOut: () => Promise<string>
  stepOver: () => Promise<string>
  run: () => Promise<string>
  runWithoutDebugging: () => Promise<string>
  stop: () => Promise<string>
  submitInput: (value: number | string) => Promise<string>
  getState: () => Promise<string>
  toggleBreakpoint: (line: number) => Promise<string>
  openFile: () => Promise<string>
  saveFile: (path: string | null, content: string, suggestedName: string) => Promise<string>
  openFolder: () => Promise<string>
}

declare global {
  interface Window {
    qt?: { webChannelTransport?: BridgeTransport }
    pywebview?: { api: PywebviewApi }
    mothBridge?: BridgeObject
  }
}

class MiniChannel {
  private transport: BridgeTransport
  private objects: Record<string, unknown> = {}
  private pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: unknown) => void }>()
  private nextId = 1
  ready: Promise<void>
  private resolveReady!: () => void

  constructor(transport: BridgeTransport) {
    this.transport = transport
    this.ready = new Promise<void>((resolve) => { this.resolveReady = resolve })
    transport.onmessage = (event) => {
      let msg: { type?: string; objects?: Record<string, unknown>; callbackId?: number; data?: unknown }
      try { msg = JSON.parse(event.data) } catch { return }
      if (msg.type === 'init') {
        this.objects = msg.objects ?? {}
        this.resolveReady()
      } else if (msg.type === 'response' && typeof msg.callbackId === 'number') {
        const pending = this.pending.get(msg.callbackId)
        if (pending) {
          this.pending.delete(msg.callbackId)
          pending.resolve(msg.data)
        }
      }
    }
  }

  hasObject(name: string): boolean {
    return name in this.objects
  }

  invoke(object: string, method: string, ...args: unknown[]): Promise<unknown> {
    const id = this.nextId++
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      this.transport.send(JSON.stringify({ type: 'invokeMethod', object, method, args, callbackId: id }))
    })
  }
}

let channelPromise: Promise<boolean> | null = null
let bridgeObject: BridgeObject | null = null
let cachedInstructions: BridgeInstruction[] = []
let lastOutput = ''

export function bridgeAvailable(): boolean {
  if (typeof window === 'undefined') return false
  return !!window.pywebview?.api || !!window.qt?.webChannelTransport
}

// pywebview injects its API after page load and fires `pywebviewready`.
function waitForPywebview(timeoutMs = 5000): Promise<PywebviewApi | null> {
  if (window.pywebview?.api) return Promise.resolve(window.pywebview.api)
  return new Promise((resolve) => {
    const onReady = () => {
      window.clearTimeout(timer)
      window.removeEventListener('pywebviewready', onReady)
      resolve(window.pywebview?.api ?? null)
    }
    const timer = window.setTimeout(() => {
      window.removeEventListener('pywebviewready', onReady)
      resolve(null)
    }, timeoutMs)
    window.addEventListener('pywebviewready', onReady)
  })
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
  if (bridgeObject) return true
  if (!channelPromise) {
    channelPromise = (async () => {
      // Preferred shell: pywebview (system WebView, no bundled Chromium).
      // Only wait briefly when running from file:// (desktop shell); in the
      // browser dev server there is nothing to wait for.
      const desktopFile = typeof location !== 'undefined' && location.protocol === 'file:'
      const pyApi = window.pywebview?.api
        ? window.pywebview.api
        : desktopFile ? await waitForPywebview(3000) : null
      if (pyApi) {
        bridgeObject = {
          assemble: (source, inputs) => pyApi.assemble(source, inputs),
          reset: () => pyApi.reset(),
          step: () => pyApi.step(),
          stepInto: () => pyApi.stepInto(),
          stepOut: () => pyApi.stepOut(),
          stepOver: () => pyApi.stepOver(),
          run: () => pyApi.run(),
          runWithoutDebugging: () => pyApi.runWithoutDebugging(),
          stop: () => pyApi.stop(),
          submitInput: (value) => pyApi.submitInput(value),
          getState: () => pyApi.getState(),
          toggleBreakpoint: (line) => pyApi.toggleBreakpoint(line),
          openFile: () => pyApi.openFile(),
          saveFile: (path, content, suggestedName) => pyApi.saveFile(path, content, suggestedName),
          openFolder: () => pyApi.openFolder(),
        }
        window.mothBridge = bridgeObject
        return true
      }
      if (!window.qt?.webChannelTransport) return false
      const transport = window.qt.webChannelTransport
      const channel = new MiniChannel(transport)
      const timeout = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('QWebChannel init timed out')), 4000),
      )
      await Promise.race([channel.ready, timeout])
      if (!channel.hasObject('mothBridge')) return false
      bridgeObject = {
        assemble: (source, inputs) => channel.invoke('mothBridge', 'assemble', source, inputs) as Promise<BridgeAssembleResult>,
        reset: () => channel.invoke('mothBridge', 'reset') as Promise<BridgeSnapshot>,
        step: () => channel.invoke('mothBridge', 'step') as Promise<BridgeSnapshot>,
        stepInto: () => channel.invoke('mothBridge', 'stepInto') as Promise<BridgeSnapshot>,
        stepOut: () => channel.invoke('mothBridge', 'stepOut') as Promise<BridgeSnapshot>,
        stepOver: () => channel.invoke('mothBridge', 'stepOver') as Promise<BridgeSnapshot>,
        run: () => channel.invoke('mothBridge', 'run') as Promise<BridgeSnapshot>,
        runWithoutDebugging: () => channel.invoke('mothBridge', 'runWithoutDebugging') as Promise<BridgeSnapshot>,
        stop: () => channel.invoke('mothBridge', 'stop') as Promise<BridgeSnapshot>,
        submitInput: (value) => channel.invoke('mothBridge', 'submitInput', value) as Promise<BridgeSnapshot>,
        getState: () => channel.invoke('mothBridge', 'getState') as Promise<BridgeSnapshot>,
        toggleBreakpoint: (line) => channel.invoke('mothBridge', 'toggleBreakpoint', line) as Promise<BridgeSnapshot>,
        openFile: () => channel.invoke('mothBridge', 'openFile') as Promise<BridgeFileResult>,
        saveFile: (path, content, suggestedName) => channel.invoke('mothBridge', 'saveFile', path, content, suggestedName) as Promise<BridgeFileResult>,
        openFolder: () => channel.invoke('mothBridge', 'openFolder') as Promise<BridgeProjectResult>,
      }
      window.mothBridge = bridgeObject
      return true
    })().catch(() => {
      channelPromise = null
      return false
    })
  }
  return channelPromise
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
  const raw = await bridgeObject.openFolder()
  return (typeof raw === 'string' ? JSON.parse(raw) : raw) as BridgeProjectResult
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
