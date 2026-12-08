import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { MenuBar } from './components/layout/MenuBar'
import { ActivityBar } from './components/layout/ActivityBar'
import { Explorer } from './components/layout/Explorer'
import { SearchPanel } from './components/layout/SearchPanel'
import { StatusBar } from './components/layout/StatusBar'
import { ShortcutsHelpModal } from './components/layout/ShortcutsHelpModal'
import { SettingsModal } from './components/layout/SettingsModal'
import { EditorPanel } from './components/editor/EditorPanel'
import { TerminalPanel } from './components/terminal/TerminalPanel'
import { DebugToolbar } from './components/debug/DebugToolbar'
import { ExecutionState } from './components/debug/ExecutionState'
import { MachineCodePanel } from './components/debug/MachineCodePanel'
import { RegistersPanel } from './components/debug/RegistersPanel'
import { MemoryPanel } from './components/debug/MemoryPanel'
import { useMothStore } from './store/useMothStore'
import { useCommandRegistry } from './lib/commands'
import { useKeyboardShortcuts } from './lib/useKeyboardShortcuts'
import { bridgeSystemTheme, onBridgeReady } from './lib/mothBridge'
import type { ValueFormat } from './types/moth'

type RightTab = 'registers' | 'memory'
type DragKind = 'left' | 'right' | 'terminal' | 'debug' | null

const DEFAULT_LEFT = 240
const DEFAULT_RIGHT = 420
const DEFAULT_TERMINAL = 190
const DEFAULT_DEBUG = 250
// Minimum sizes: a panel dragged below (min - slack) snaps closed instead of
// staying squeezed. Left min keeps Explorer/Search readable; right min keeps
// the RUN/DEBUG toolbar on top (and the Registers/Memory tabs) presentable.
const LEFT_MIN = 220
const RIGHT_MIN = 320
const TERMINAL_MIN = 130
const DEBUG_MIN = 160
const REGSMEM_MIN = 200
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))
const LAYOUT_KEY = 'moth-layout-v1'

function loadLayout() {
  try {
    const raw = localStorage.getItem(LAYOUT_KEY)
    if (!raw) return null
    return JSON.parse(raw) as {
      leftWidth: number; rightWidth: number; terminalHeight: number; debugHeight: number
      rightTab?: RightTab; valueFormat?: ValueFormat
    }
  } catch { return null }
}

export default function App() {
  const saved = loadLayout()
  const [tab, setTab] = useState<RightTab>(saved?.rightTab ?? 'registers')
  const [valueFormat, setValueFormat] = useState<ValueFormat>(saved?.valueFormat ?? 'hex')
  const [leftWidth, setLeftWidth] = useState(() => clamp(saved?.leftWidth ?? DEFAULT_LEFT, LEFT_MIN, 520))
  const [rightWidth, setRightWidth] = useState(() => clamp(saved?.rightWidth ?? DEFAULT_RIGHT, RIGHT_MIN, 760))
  const [terminalHeight, setTerminalHeight] = useState(() => clamp(saved?.terminalHeight ?? DEFAULT_TERMINAL, TERMINAL_MIN, 520))
  const [debugHeight, setDebugHeight] = useState(() => clamp(saved?.debugHeight ?? DEFAULT_DEBUG, DEBUG_MIN, 520))
  const showExplorer = useMothStore((s) => s.showExplorer)
  const leftView = useMothStore((s) => s.leftView)
  // Right panel is visible only if at least one of its sections is open;
  // each section toggles independently from the activity bar.
  const rightVisible = useMothStore((s) => s.showDebugSection || s.showRegsMemSection)
  const showTerminal = useMothStore((s) => s.showTerminal)
  const terminalMaximized = useMothStore((s) => s.terminalMaximized)
  const editorFullscreen = useMothStore((s) => s.editorFullscreen)
  const setEditorFullscreen = useMothStore((s) => s.setEditorFullscreen)
  const showShortcutsHelp = useMothStore((s) => s.showShortcutsHelp)
  const showSettings = useMothStore((s) => s.showSettings)
  const showDebugSection = useMothStore((s) => s.showDebugSection)
  const showRegsMemSection = useMothStore((s) => s.showRegsMemSection)
  const toggleRegsMemSection = useMothStore((s) => s.toggleRegsMemSection)
  const changedCount = useMothStore((s) => s.changedRegs.filter((r) => r !== 'PC').length)
  const memoryRows = useMothStore((s) => s.memory.length)
  const commandRegistry = useCommandRegistry()
  useKeyboardShortcuts(commandRegistry)

  // Connect to the desktop bridge at launch so bridge-only commands
  // (Open File, Step Into, ...) are enabled immediately, without needing
  // an unrelated state change (like toggling Explorer) to re-render.
  // pywebview may inject its API after mount, hence the ready callback.
  useEffect(
    () => onBridgeReady(() => useMothStore.setState({ bridgeReady: true })),
    [],
  )

  // Apply the persisted theme to the whole document (CSS variables switch).
  const editorTheme = useMothStore((s) => s.editorTheme)
  const themePreference = useMothStore((s) => s.themePreference)
  const bridgeReady = useMothStore((s) => s.bridgeReady)
  useEffect(() => {
    document.documentElement.dataset.theme = editorTheme
  }, [editorTheme])

  // Qt WebEngine can report light on a dark desktop, so ask the OS directly
  // once the bridge is up, while the user is on the System theme.
  useEffect(() => {
    if (themePreference !== 'system' || !bridgeReady) return
    let cancelled = false
    void bridgeSystemTheme().then((theme) => {
      if (!cancelled && theme && useMothStore.getState().themePreference === 'system') {
        useMothStore.setState({ editorTheme: theme })
      }
    })
    return () => { cancelled = true }
  }, [themePreference, bridgeReady])

  const drag = useRef<{ kind: DragKind; x: number; y: number; left: number; right: number; term: number; debug: number; panelH?: number }>({
    kind: null, x: 0, y: 0, left: DEFAULT_LEFT, right: DEFAULT_RIGHT, term: DEFAULT_TERMINAL, debug: DEFAULT_DEBUG,
  })

  const tabs: RightTab[] = ['registers', 'memory']
  const formats: { id: ValueFormat; label: string }[] = [
    { id: 'hex', label: 'HEX' },
    { id: 'dec', label: 'DEC' },
    { id: 'bin', label: 'BIN' },
  ]
  // Tabs header adapts to the right-panel width (controlled by rightWidth state)
  // so REGISTERS/MEMORY never overlap the format selector on narrow panels.
  const tabsCompact = rightWidth < 380
  const tabsStacked = rightWidth < 300
  const tabLabel = (t: RightTab) => (tabsCompact ? (t === 'registers' ? 'REGS' : 'MEM') : t.toUpperCase())
  const formatSelector = (
    <div className="flex items-center gap-0.5 rounded-md border border-[var(--line)] bg-[var(--surface)] p-0.5 shrink-0" title="Value format (applies to Registers and Memory)">
      {formats.map((f) => (
        <button
          key={f.id}
          onClick={() => setValueFormat(f.id)}
          aria-pressed={valueFormat === f.id}
          className={`mono px-1.5 py-1 rounded text-[10px] transition-colors ${
            valueFormat === f.id
              ? 'bg-[var(--green-strong)] text-[var(--green-text-2)] font-semibold shadow-[inset_0_0_0_1px_rgba(127,208,111,0.5)]'
              : 'text-[var(--muted)] hover:text-[var(--text)]'
          }`}
        >
          {f.label}
        </button>
      ))}
    </div>
  )

  useEffect(() => {
    localStorage.setItem(LAYOUT_KEY, JSON.stringify({ leftWidth, rightWidth, terminalHeight, debugHeight, rightTab: tab, valueFormat }))
  }, [leftWidth, rightWidth, terminalHeight, debugHeight, tab, valueFormat])

  // Esc exits full-screen editor mode
  useEffect(() => {
    if (!editorFullscreen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        setEditorFullscreen(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [editorFullscreen, setEditorFullscreen])

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!drag.current.kind) return
      if (drag.current.kind === 'left') {
        const next = drag.current.left + (e.clientX - drag.current.x)
        if (next < LEFT_MIN - 50) { useMothStore.setState({ showExplorer: false }); drag.current.kind = null; document.body.style.cursor = ''; document.body.style.userSelect = ''; return }
        setLeftWidth(clamp(next, LEFT_MIN, 520))
      }
      if (drag.current.kind === 'right') {
        const next = drag.current.right - (e.clientX - drag.current.x)
        if (next < RIGHT_MIN - 60) { useMothStore.setState({ showRightPanel: false, showDebugSection: false, showRegsMemSection: false }); drag.current.kind = null; document.body.style.cursor = ''; document.body.style.userSelect = ''; return }
        setRightWidth(clamp(next, RIGHT_MIN, 760))
      }
      if (drag.current.kind === 'terminal') {
        const next = drag.current.term - (e.clientY - drag.current.y)
        if (next < TERMINAL_MIN - 30) { useMothStore.setState({ showTerminal: false }); drag.current.kind = null; document.body.style.cursor = ''; document.body.style.userSelect = ''; return }
        setTerminalHeight(clamp(next, TERMINAL_MIN, 520))
      }
      if (drag.current.kind === 'debug') {
        const next = drag.current.debug + (e.clientY - drag.current.y)
        const panelH = drag.current.panelH ?? 0
        const endDrag = () => { drag.current.kind = null; document.body.style.cursor = ''; document.body.style.userSelect = '' }
        // Dragged far enough up: Registers/Memory covers Run & Debug (its
        // activity-bar toggle turns off). Far enough down: vice versa.
        if (next < DEBUG_MIN - 50) { useMothStore.setState({ showDebugSection: false }); endDrag(); return }
        if (panelH > 0 && panelH - next < REGSMEM_MIN - 50) { useMothStore.setState({ showRegsMemSection: false }); endDrag(); return }
        setDebugHeight(clamp(next, DEBUG_MIN, panelH > 0 ? Math.max(DEBUG_MIN, panelH - REGSMEM_MIN) : 520))
      }
    }
    const onUp = () => { drag.current.kind = null; document.body.style.cursor = ''; document.body.style.userSelect = '' }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    return () => { window.removeEventListener('mousemove', onMove); window.removeEventListener('mouseup', onUp) }
  }, [])



  const startDrag = (kind: DragKind) => (e: React.MouseEvent) => {
    drag.current = { kind, x: e.clientX, y: e.clientY, left: leftWidth, right: rightWidth, term: terminalHeight, debug: debugHeight, panelH: kind === 'debug' ? (e.currentTarget.parentElement?.offsetHeight ?? 0) : 0 }
    document.body.style.cursor = (kind === 'terminal' || kind === 'debug') ? 'row-resize' : 'col-resize'
    document.body.style.userSelect = 'none'
  }

  const resetSize = (kind: DragKind) => () => {
    if (kind === 'left') setLeftWidth(DEFAULT_LEFT)
    if (kind === 'right') setRightWidth(DEFAULT_RIGHT)
    if (kind === 'terminal') setTerminalHeight(DEFAULT_TERMINAL)
    if (kind === 'debug') setDebugHeight(DEFAULT_DEBUG)
  }

  const openAndDrag = (kind: DragKind) => (e: React.MouseEvent) => {
    if (kind === 'left') { const w = LEFT_MIN; useMothStore.setState({ showExplorer: true }); setLeftWidth(w); drag.current = { kind, x: e.clientX, y: e.clientY, left: w, right: rightWidth, term: terminalHeight, debug: debugHeight }; document.body.style.cursor = 'col-resize' }
    if (kind === 'right') { const w = RIGHT_MIN; useMothStore.setState({ showRightPanel: true, showDebugSection: true, showRegsMemSection: true }); setRightWidth(w); drag.current = { kind, x: e.clientX, y: e.clientY, left: leftWidth, right: w, term: terminalHeight, debug: debugHeight }; document.body.style.cursor = 'col-resize' }
    if (kind === 'terminal') { const h = Math.max(160, TERMINAL_MIN); useMothStore.setState({ showTerminal: true }); setTerminalHeight(h); drag.current = { kind, x: e.clientX, y: e.clientY, left: leftWidth, right: rightWidth, term: h, debug: debugHeight }; document.body.style.cursor = 'row-resize' }
    document.body.style.userSelect = 'none'
  }

  // Full Screen Editor: app chrome hidden, editor fills the frame (Esc exits)
  if (editorFullscreen) {
    return (
      <div className="h-screen min-w-[0px] bg-[var(--bg)] text-[var(--text)] flex flex-col">
        <div className="h-full w-full overflow-hidden bg-[var(--bg)] flex flex-col">
          <EditorPanel />
        </div>
      </div>
    )
  }

  return (
    <div className="h-screen min-w-[1100px] bg-[var(--bg)] text-[var(--text)] flex flex-col">
      <div className="h-full w-full overflow-hidden bg-[var(--bg)] flex flex-col">
        <MenuBar registry={commandRegistry} />
        <div className="flex-1 min-h-0 flex">
          <ActivityBar />
          {showExplorer ? (
            <>
              {leftView === 'search' ? <SearchPanel width={leftWidth} /> : <Explorer width={leftWidth} />}
              <div onMouseDown={startDrag('left')} onDoubleClick={resetSize('left')} className="group relative w-[2px] cursor-col-resize bg-[var(--line)] hover:bg-[var(--accent)]/70 active:bg-[var(--accent)] transition-colors shrink-0" title="Drag to resize • Double-click to reset">
                <div className="absolute inset-y-0 -left-1.5 -right-1.5" />
              </div>
            </>
          ) : (
            <div onMouseDown={openAndDrag('left')} className="w-[4px] cursor-col-resize bg-transparent hover:bg-[var(--accent)]/40 shrink-0" title="Drag to open side panel" />
          )}

          <main className="flex-1 min-w-0 flex flex-col">
            {!(showTerminal && terminalMaximized) && (
            <div className="flex-1 min-h-0 flex">
              <EditorPanel />
              {rightVisible ? (
                <>
                  <div onMouseDown={startDrag('right')} onDoubleClick={resetSize('right')} className="group relative w-[2px] cursor-col-resize bg-[var(--line)] hover:bg-[var(--accent)]/70 active:bg-[var(--accent)] transition-colors shrink-0" title="Drag to resize • Double-click to reset">
                    <div className="absolute inset-y-0 -left-1.5 -right-1.5" />
                  </div>
                  <aside style={{ width: rightWidth }} className="min-w-0 shrink-0 border-l border-[var(--line)] bg-[var(--panel)] flex flex-col min-h-0">
                    {showDebugSection && (
                      <div style={{ height: showRegsMemSection ? debugHeight : undefined }} className={`${showRegsMemSection ? 'shrink-0' : 'flex-1'} min-h-0 overflow-auto flex flex-col`}>
                        <DebugToolbar registry={commandRegistry} />
                        <ExecutionState />
                        <MachineCodePanel />
                      </div>
                    )}

                    {showDebugSection && !showRegsMemSection && (
                      <div
                        onMouseDown={(e) => { useMothStore.setState({ showRegsMemSection: true }); startDrag('debug')(e) }}
                        className="relative h-[8px] shrink-0 cursor-row-resize bg-[var(--line)] hover:bg-[var(--accent)]/70 active:bg-[var(--accent)] transition-colors"
                        title="Drag down to open Registers / Memory"
                      >
                        <div className="absolute inset-x-0 -inset-y-1.5" />
                      </div>
                    )}

                    {showDebugSection && showRegsMemSection && (
                      <div onMouseDown={startDrag('debug')} onDoubleClick={resetSize('debug')} className="group relative h-[2px] cursor-row-resize bg-[var(--line)] hover:bg-[var(--accent)]/70 active:bg-[var(--accent)] transition-colors shrink-0" title="Drag to resize debug/registers area">
                        <div className="absolute inset-x-0 -top-1.5 -bottom-1.5" />
                      </div>
                    )}

                    {!showDebugSection && showRegsMemSection && (
                      <div
                        onMouseDown={(e) => { useMothStore.setState({ showDebugSection: true }); startDrag('debug')(e) }}
                        className="relative h-[8px] shrink-0 cursor-row-resize bg-[var(--line)] hover:bg-[var(--accent)]/70 active:bg-[var(--accent)] transition-colors"
                        title="Drag up to open Run & Debug"
                      >
                        <div className="absolute inset-x-0 -inset-y-1.5" />
                      </div>
                    )}

                    {showRegsMemSection && (
                      <div className="flex-1 min-h-0 flex flex-col">
                        <div className={`border-b border-[var(--line)] bg-[var(--panel-alt)] shrink-0 px-3 ${tabsStacked ? 'py-2 flex flex-col gap-1.5' : 'py-2 flex items-center gap-2'}`}>
                          <div className="flex items-center gap-2 w-full min-w-0">
                            <div role="tablist" aria-label="Registers and Memory" className="flex flex-1 min-w-0 items-center gap-0.5 rounded-md border border-[var(--line)] bg-[var(--surface)] p-0.5">
                              {tabs.map((t) => {
                                const active = tab === t
                                const badge = t === 'registers' ? changedCount : memoryRows
                                const showBadge = t === 'registers' ? changedCount > 0 : memoryRows > 0
                                return (
                                  <button
                                    key={t}
                                    role="tab"
                                    aria-selected={active}
                                    onClick={() => setTab(t)}
                                    title={t === 'registers' ? (changedCount ? `Registers — ${changedCount} register(s) changed in last step` : 'Registers') : `Memory — ${memoryRows} rows`}
                                    className={`flex flex-1 min-w-0 items-center justify-center gap-1.5 overflow-hidden rounded px-2 py-1.5 text-[11px] tracking-[0.06em] transition-colors ${
                                      active
                                        ? 'bg-[var(--green-strong)] text-[var(--green-text-2)] font-semibold shadow-[inset_0_0_0_1px_rgba(127,208,111,0.5)]'
                                        : 'text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--hover)]'
                                    }`}
                                  >
                                    <span className="min-w-0 truncate">{tabLabel(t)}</span>
                                    {showBadge && (
                                      <span className={`shrink-0 mono rounded-full text-[9px] leading-none px-1.5 py-[3px] ${
                                        t === 'registers'
                                          ? 'bg-[rgba(215,196,107,0.22)] text-[var(--yellow-bright-2)] border border-[rgba(215,196,107,0.45)]'
                                          : active
                                            ? 'bg-black/30 text-[var(--green-text)] border border-[rgba(255,255,255,0.18)]'
                                            : 'bg-[var(--line-dark)] text-[var(--muted)] border border-[var(--line)]'
                                      }`}>
                                        {badge}
                                      </span>
                                    )}
                                  </button>
                                )
                              })}
                            </div>
                            {!tabsStacked && formatSelector}
                            <button onClick={toggleRegsMemSection} title="Close registers/memory section" className="w-7 h-7 shrink-0 rounded flex items-center justify-center text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--hover)]">
                              <X size={14} />
                            </button>
                          </div>
                          {tabsStacked && (
                            <div className="flex items-center gap-2">
                              <span className="text-[9px] tracking-[0.08em] text-[var(--muted)]">FORMAT</span>
                              {formatSelector}
                            </div>
                          )}
                        </div>
                        <div className="flex-1 min-h-0 overflow-hidden">
                          {tab === 'registers' ? <RegistersPanel format={valueFormat} /> : <MemoryPanel format={valueFormat} />}
                        </div>
                      </div>
                    )}
                  </aside>
                </>
              ) : (
                <div onMouseDown={openAndDrag('right')} className="w-[4px] cursor-col-resize bg-transparent hover:bg-[var(--accent)]/40 shrink-0" title="Drag to open panel" />
              )}
            </div>
            )}

            {showTerminal ? (
              <>
                {!terminalMaximized && <div onMouseDown={startDrag('terminal')} onDoubleClick={resetSize('terminal')} className="group relative h-[2px] cursor-row-resize bg-[var(--line)] hover:bg-[var(--accent)]/70 active:bg-[var(--accent)] transition-colors shrink-0" title="Drag to resize • Double-click to reset">
                  <div className="absolute inset-x-0 -top-1.5 -bottom-1.5" />
                </div>}
                <TerminalPanel height={terminalHeight} maximized={terminalMaximized} />
              </>
            ) : (
              <div onMouseDown={openAndDrag('terminal')} className="h-[4px] cursor-row-resize bg-transparent hover:bg-[var(--accent)]/40 shrink-0" title="Drag to open terminal" />
            )}
          </main>
        </div>
        <StatusBar />
        {showShortcutsHelp && <ShortcutsHelpModal />}
        {showSettings && <SettingsModal />}
      </div>
    </div>
  )
}
