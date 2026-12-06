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

interface BridgeTransport {
  send: (message: string) => void
  onmessage: ((event: { data: string }) => void) | null
}

interface BridgeObject {
  assemble: (source: string) => Promise<BridgeAssembleResult | string>
  reset: () => Promise<BridgeSnapshot | string>
  step: () => Promise<BridgeSnapshot | string>
  stepOver: () => Promise<BridgeSnapshot | string>
  run: () => Promise<BridgeSnapshot | string>
  toggleBreakpoint: (line: number) => Promise<BridgeSnapshot | string>
}

interface PywebviewApi {
  assemble: (source: string) => Promise<string>
  reset: () => Promise<string>
  step: () => Promise<string>
  stepOver: () => Promise<string>
  run: () => Promise<string>
  toggleBreakpoint: (line: number) => Promise<string>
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
          assemble: (source) => pyApi.assemble(source),
          reset: () => pyApi.reset(),
          step: () => pyApi.step(),
          stepOver: () => pyApi.stepOver(),
          run: () => pyApi.run(),
          toggleBreakpoint: (line) => pyApi.toggleBreakpoint(line),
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
        assemble: (source) => channel.invoke('mothBridge', 'assemble', source) as Promise<BridgeAssembleResult>,
        reset: () => channel.invoke('mothBridge', 'reset') as Promise<BridgeSnapshot>,
        step: () => channel.invoke('mothBridge', 'step') as Promise<BridgeSnapshot>,
        stepOver: () => channel.invoke('mothBridge', 'stepOver') as Promise<BridgeSnapshot>,
        run: () => channel.invoke('mothBridge', 'run') as Promise<BridgeSnapshot>,
        toggleBreakpoint: (line) => channel.invoke('mothBridge', 'toggleBreakpoint', line) as Promise<BridgeSnapshot>,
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

export async function bridgeAssemble(source: string): Promise<BridgeAssembleResult | null> {
  if (!(await initBridge()) || !bridgeObject) return null
  const raw = await bridgeObject.assemble(source)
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

export async function bridgeRun(): Promise<BridgeSnapshot | null> {
  if (!(await initBridge()) || !bridgeObject) return null
  return asSnapshot(await bridgeObject.run())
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
