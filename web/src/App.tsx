import { useEffect, useRef, useState } from 'react'
import { Activity, Binary, Cpu, MemoryStick, Square, X } from 'lucide-react'
import { MenuBar } from './components/layout/MenuBar'
import { ActivityBar } from './components/layout/ActivityBar'
import { Explorer } from './components/layout/Explorer'
import { SearchPanel } from './components/layout/SearchPanel'
import { StatusBar } from './components/layout/StatusBar'
import { ShortcutsHelpModal } from './components/layout/ShortcutsHelpModal'
import { SettingsModal } from './components/layout/SettingsModal'
import { WorkspaceChooser } from './components/layout/WorkspaceChooser'
import { ConfirmModal } from './components/layout/ConfirmModal'
import { PromptModal } from './components/layout/PromptModal'
import { EditorPanel } from './components/editor/EditorPanel'
import { TerminalPanel } from './components/terminal/TerminalPanel'
import { ExecutionState } from './components/debug/ExecutionState'
import { MachineCodePanel } from './components/debug/MachineCodePanel'
import { CallStackPanel } from './components/debug/CallStackPanel'
import { RegistersPanel } from './components/debug/RegistersPanel'
import { MemoryPanel } from './components/debug/MemoryPanel'
import { useMothStore } from './store/useMothStore'
import { useCommandRegistry } from './lib/commands'
import { useKeyboardShortcuts } from './lib/useKeyboardShortcuts'
import { bridgeSystemTheme, bridgeWindowClose, onBridgeReady } from './lib/mothBridge'
import { WindowResizeHandles } from './components/layout/WindowResizeHandles'
import type { ValueFormat } from './types/moth'

type RightTab = 'state' | 'registers' | 'memory' | 'machinecode'
type DragKind = 'left' | 'right' | 'terminal' | null

const tabIcons = { state: Activity, registers: Cpu, memory: MemoryStick, machinecode: Binary }
const tabTitles: Record<RightTab, string> = {
  state: 'State',
  registers: 'Registers',
  memory: 'Memory',
  machinecode: 'Machine code',
}

const DEFAULT_LEFT = 240
const DEFAULT_RIGHT = 420
const DEFAULT_TERMINAL = 110
// Panels shrink to a thin rail before they collapse, like VS Code. The
// terminal keeps its header plus one full output line before collapsing;
// side panels stop at a width that still fits icon tabs and one readable
// column.
const LEFT_MIN = 140
const RIGHT_MIN = 200
const TERMINAL_MIN = 84
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))
const LAYOUT_KEY = 'moth-layout-v2'
const LEGACY_LAYOUT_KEY = 'moth-layout-v1'

function loadLayout() {
  try {
    const raw = localStorage.getItem(LAYOUT_KEY)
    if (raw) {
      return JSON.parse(raw) as {
        leftWidth: number; rightWidth: number; terminalHeight: number
        rightTab?: RightTab; valueFormat?: ValueFormat
      }
    }
    const legacy = localStorage.getItem(LEGACY_LAYOUT_KEY)
    if (!legacy) return null
    // v1 remembered the old tall terminal; start compact once while keeping
    // the panel widths, tab, and value format.
    return {
      ...(JSON.parse(legacy) as {
        leftWidth: number; rightWidth: number; terminalHeight: number
        rightTab?: RightTab; valueFormat?: ValueFormat
      }),
      terminalHeight: DEFAULT_TERMINAL,
    }
  } catch { return null }
}

export default function App() {
  const saved = loadLayout()
  const [tab, setTab] = useState<RightTab>(saved?.rightTab && ['state', 'registers', 'memory', 'machinecode'].includes(saved.rightTab) ? saved.rightTab : 'state')
  const [valueFormat, setValueFormat] = useState<ValueFormat>(saved?.valueFormat ?? 'hex')
  const [leftWidth, setLeftWidth] = useState(() => clamp(saved?.leftWidth ?? DEFAULT_LEFT, LEFT_MIN, 520))
  const [rightWidth, setRightWidth] = useState(() => clamp(saved?.rightWidth ?? DEFAULT_RIGHT, RIGHT_MIN, 760))
  const [viewportWidth, setViewportWidth] = useState(() => window.innerWidth)
  const [terminalHeight, setTerminalHeight] = useState(() => clamp(saved?.terminalHeight ?? DEFAULT_TERMINAL, TERMINAL_MIN, 520))
  const showExplorer = useMothStore((s) => s.showExplorer)
  const projectPath = useMothStore((s) => s.projectPath)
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
  const showWorkspaceChooser = useMothStore((s) => s.showWorkspaceChooser)
  const toggleRightPanel = useMothStore((s) => s.toggleRightPanel)
  const changedCount = useMothStore((s) => s.changedRegs.filter((r) => r !== 'PC').length)
  const runStatus = useMothStore((s) => s.status)
  const debugSession = useMothStore((s) => s.debugSession)
  const stopRun = useMothStore((s) => s.stop)
  const panelTabRequest = useMothStore((s) => s.panelTabRequest)
  const commandRegistry = useCommandRegistry()
  useKeyboardShortcuts(commandRegistry)

  // Activity-bar icons follow the tab that is actually visible.
  useEffect(() => {
    const group = tab === 'registers' || tab === 'memory' ? 'registers' : 'state'
    if (useMothStore.getState().panelTab !== group) useMothStore.setState({ panelTab: group })
  }, [tab])

  useEffect(() => {
    if (panelTabRequest) setTab(panelTabRequest.tab)
  }, [panelTabRequest])

  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  // Connect to the desktop bridge at launch so bridge-only commands
  // (Open File, Step Into, ...) are enabled immediately, without needing
  // an unrelated state change (like toggling Explorer) to re-render.
  // pywebview may inject its API after mount, hence the ready callback.
  useEffect(
    () => onBridgeReady(() => useMothStore.setState({ bridgeReady: true })),
    [],
  )

  // The Python shell routes every close (our X button, Alt+F4, taskbar)
  // through here: save everything, then confirm the native close. It also
  // pushes native maximize/restore changes (Win+Up, double-click) back in.
  useEffect(() => {
    const w = window as unknown as {
      __mothPrepareClose?: () => Promise<void>
      __mothSetMaximized?: (v: boolean) => void
    }
    w.__mothPrepareClose = async () => {
      if (await useMothStore.getState().saveBeforeClose()) await bridgeWindowClose()
    }
    w.__mothSetMaximized = (v: boolean) => useMothStore.setState({ windowMaximized: v })
    return () => {
      delete w.__mothPrepareClose
      delete w.__mothSetMaximized
    }
  }, [])

  // Apply the persisted theme to the whole document (CSS variables switch).
  const editorTheme = useMothStore((s) => s.editorTheme)
  const themePreference = useMothStore((s) => s.themePreference)
  const bridgeReady = useMothStore((s) => s.bridgeReady)
  useEffect(() => {
    document.documentElement.dataset.theme = editorTheme
  }, [editorTheme])

  // Reopen the workspace from the last session, or the most recently opened
  // one when this install has no saved session yet.
  useEffect(() => {
    if (!bridgeReady) return
    useMothStore.getState().restoreLastWorkspace()
  }, [bridgeReady])

  // Folders can change outside the app; rescan when the window regains focus
  // so the Explorer reflects added or removed files.
  useEffect(() => {
    if (!bridgeReady) return
    const refresh = () => {
      const state = useMothStore.getState()
      if (state.projectPath) state.refreshWorkspace()
    }
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [bridgeReady])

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

  const drag = useRef<{ kind: DragKind; x: number; y: number; left: number; right: number; term: number }>({
    kind: null, x: 0, y: 0, left: DEFAULT_LEFT, right: DEFAULT_RIGHT, term: DEFAULT_TERMINAL,
  })

  const tabs: RightTab[] = ['state', 'registers', 'memory', 'machinecode']
  const formats: { id: ValueFormat; label: string }[] = [
    { id: 'hex', label: 'HEX' },
    { id: 'dec', label: 'DEC' },
    { id: 'bin', label: 'BIN' },
  ]
  // Keep the editor readable on narrow windows; the panel itself may shrink
  // down to RIGHT_MIN.
  const effectiveRightWidth = Math.min(rightWidth, Math.max(200, viewportWidth - 48 - (showExplorer ? leftWidth : 0) - 520))
  const formatSelector = (
    <div className="flex items-center gap-0.5 rounded-md border border-[var(--line)] bg-[var(--surface)] p-0.5 shrink-0" title="Value format">
      {formats.map((f) => (
        <button
          key={f.id}
          onClick={() => setValueFormat(f.id)}
          aria-pressed={valueFormat === f.id}
          className={`mono px-1.5 py-1 rounded text-[10px] transition-colors ${
            valueFormat === f.id
              ? 'moth-segment-active text-[var(--green-text)] font-semibold'
              : 'text-[var(--muted)] hover:text-[var(--text)]'
          }`}
        >
          {f.label}
        </button>
      ))}
    </div>
  )

  useEffect(() => {
    localStorage.setItem(LAYOUT_KEY, JSON.stringify({ leftWidth, rightWidth, terminalHeight, rightTab: tab, valueFormat }))
  }, [leftWidth, rightWidth, terminalHeight, tab, valueFormat])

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
        if (next < LEFT_MIN) { useMothStore.setState({ showExplorer: false }); drag.current.kind = null; document.body.style.cursor = ''; document.body.style.userSelect = ''; return }
        setLeftWidth(clamp(next, LEFT_MIN, 520))
      }
      if (drag.current.kind === 'right') {
        const next = drag.current.right - (e.clientX - drag.current.x)
        if (next < RIGHT_MIN) { useMothStore.setState({ showRightPanel: false, showDebugSection: false, showRegsMemSection: false }); drag.current.kind = null; document.body.style.cursor = ''; document.body.style.userSelect = ''; return }
        setRightWidth(clamp(next, RIGHT_MIN, 760))
      }
      if (drag.current.kind === 'terminal') {
        const next = drag.current.term - (e.clientY - drag.current.y)
        if (next < TERMINAL_MIN) { useMothStore.setState({ showTerminal: false }); drag.current.kind = null; document.body.style.cursor = ''; document.body.style.userSelect = ''; return }
        setTerminalHeight(clamp(next, TERMINAL_MIN, 520))
      }
    }
    const onUp = () => { drag.current.kind = null; document.body.style.cursor = ''; document.body.style.userSelect = '' }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    return () => { window.removeEventListener('mousemove', onMove); window.removeEventListener('mouseup', onUp) }
  }, [])



  const startDrag = (kind: DragKind) => (e: React.MouseEvent) => {
    drag.current = { kind, x: e.clientX, y: e.clientY, left: leftWidth, right: rightWidth, term: terminalHeight }
    document.body.style.cursor = kind === 'terminal' ? 'row-resize' : 'col-resize'
    document.body.style.userSelect = 'none'
  }

  const resetSize = (kind: DragKind) => () => {
    if (kind === 'left') setLeftWidth(DEFAULT_LEFT)
    if (kind === 'right') setRightWidth(DEFAULT_RIGHT)
    if (kind === 'terminal') setTerminalHeight(DEFAULT_TERMINAL)
  }

  const openAndDrag = (kind: DragKind) => (e: React.MouseEvent) => {
    if (kind === 'left') { const w = LEFT_MIN; useMothStore.setState({ showExplorer: true }); setLeftWidth(w); drag.current = { kind, x: e.clientX, y: e.clientY, left: w, right: rightWidth, term: terminalHeight }; document.body.style.cursor = 'col-resize' }
    if (kind === 'right') { const w = RIGHT_MIN; useMothStore.setState({ showRightPanel: true, showDebugSection: true, showRegsMemSection: true }); setRightWidth(w); drag.current = { kind, x: e.clientX, y: e.clientY, left: leftWidth, right: w, term: terminalHeight }; document.body.style.cursor = 'col-resize' }
    if (kind === 'terminal') { const h = Math.max(DEFAULT_TERMINAL, TERMINAL_MIN); useMothStore.setState({ showTerminal: true }); setTerminalHeight(h); drag.current = { kind, x: e.clientX, y: e.clientY, left: leftWidth, right: rightWidth, term: h }; document.body.style.cursor = 'row-resize' }
    document.body.style.userSelect = 'none'
  }

  // Full Screen Editor: app chrome hidden, editor fills the frame (Esc exits)
  if (editorFullscreen) {
    return (
      <div className="h-screen min-w-[0px] bg-[var(--bg)] text-[var(--text)] flex flex-col">
        <div className="h-full w-full overflow-hidden bg-[var(--bg)] flex flex-col">
          <EditorPanel registry={commandRegistry} />
        </div>
        <WindowResizeHandles />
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
              {/* Keep Explorer mounted while Search is open so folder state survives. */}
              <div className={leftView === 'search' ? 'hidden' : 'contents'}>
                <Explorer key={projectPath ?? 'scratch'} width={leftWidth} />
              </div>
              {leftView === 'search' && <SearchPanel width={leftWidth} />}
              <div onMouseDown={startDrag('left')} onDoubleClick={resetSize('left')} className="group relative w-px cursor-col-resize bg-[var(--line)] hover:bg-[var(--line-strong)] active:bg-[var(--line-strong)] transition-colors shrink-0" title="Drag to resize">
                <div className="absolute inset-y-0 -left-1.5 -right-1.5" />
              </div>
            </>
          ) : (
            <div onMouseDown={openAndDrag('left')} className="w-[4px] cursor-col-resize bg-transparent hover:bg-[var(--line-strong)] shrink-0" title="Drag to open side panel" />
          )}

          <main className="flex-1 min-w-0 flex flex-col">
            {!(showTerminal && terminalMaximized) && (
            <div className="flex-1 min-h-0 flex">
              <EditorPanel registry={commandRegistry} />
              {rightVisible ? (
                <>
                  <div onMouseDown={startDrag('right')} onDoubleClick={resetSize('right')} className="group relative w-px cursor-col-resize bg-[var(--line)] hover:bg-[var(--line-strong)] active:bg-[var(--line-strong)] transition-colors shrink-0" title="Drag to resize">
                    <div className="absolute inset-y-0 -left-1.5 -right-1.5" />
                  </div>
                  <aside style={{ width: effectiveRightWidth }} className="min-w-0 shrink-0 bg-[var(--panel)] moth-panel flex flex-col min-h-0">
                    <div className="border-b border-[var(--line)] bg-[var(--panel-alt)] moth-toolbar shrink-0 px-2 h-10 flex items-center gap-1.5">
                      <div role="tablist" aria-label="Debug panel" className="flex flex-1 min-w-0 items-center gap-0.5 rounded-md border border-[var(--line)] bg-[var(--surface-2)] p-0.5">
                        {tabs.map((t) => {
                          const active = tab === t
                          const Icon = tabIcons[t]
                          const showBadge = t === 'registers' && changedCount > 0
                          const title = t === 'registers' && changedCount ? `Registers: ${changedCount} changed` : tabTitles[t]
                          return (
                            <button
                              key={t}
                              id={`right-tab-${t}`}
                              role="tab"
                              aria-selected={active}
                              aria-label={title}
                              tabIndex={active ? 0 : -1}
                              onClick={() => setTab(t)}
                              onKeyDown={(e) => {
                                const idx = tabs.indexOf(t)
                                let next: RightTab | undefined
                                if (e.key === 'ArrowRight') next = tabs[(idx + 1) % tabs.length]
                                else if (e.key === 'ArrowLeft') next = tabs[(idx - 1 + tabs.length) % tabs.length]
                                else if (e.key === 'Home') next = tabs[0]
                                else if (e.key === 'End') next = tabs[tabs.length - 1]
                                if (next) { e.preventDefault(); setTab(next); document.getElementById(`right-tab-${next}`)?.focus() }
                              }}
                              title={title}
                              className={`flex flex-1 min-w-0 items-center justify-center gap-1 rounded px-1.5 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] transition-colors ${
                                active
                                  ? 'moth-tab-dark text-[var(--green-text)]'
                                  : 'text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--hover)]'
                              }`}
                            >
                              {t === 'state' && !active && debugSession && runStatus === 'paused' && (
                                <span className="w-1.5 h-1.5 rounded-full bg-[var(--green)] shrink-0" />
                              )}
                              <Icon size={15} aria-hidden />
                              {showBadge && (
                                <span className="shrink-0 mono rounded-full text-[9px] leading-none px-1 py-[2px] bg-[rgba(215,196,107,0.22)] text-[var(--yellow-bright-2)] border border-[rgba(215,196,107,0.45)]">
                                  {changedCount}
                                </span>
                              )}
                            </button>
                          )
                        })}
                      </div>
                      {runStatus === 'running' && (
                        <button onClick={stopRun} title="Stop run" aria-label="Stop run" className="w-7 h-7 shrink-0 rounded flex items-center justify-center text-[var(--red-soft)] hover:text-[var(--red-bright)] hover:bg-[var(--hover)]">
                          <Square size={12} fill="currentColor" />
                        </button>
                      )}
                      <button onClick={toggleRightPanel} title="Close panel" aria-label="Close panel" className="w-7 h-7 shrink-0 rounded flex items-center justify-center text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--hover)]">
                        <X size={14} />
                      </button>
                    </div>
                    {(tab === 'registers' || tab === 'memory') && (
                      <div className="flex items-center justify-end gap-2 border-b border-[var(--line)] px-3 py-1.5 shrink-0">
                        <span className="text-[9px] tracking-[0.08em] text-[var(--muted)]">FORMAT</span>
                        {formatSelector}
                      </div>
                    )}
                    <div className="flex-1 min-h-0 overflow-hidden flex flex-col">
                      {tab === 'state' && <div className="flex-1 min-h-0 overflow-auto"><ExecutionState /><CallStackPanel /></div>}
                      {tab === 'registers' && <RegistersPanel format={valueFormat} />}
                      {tab === 'memory' && <MemoryPanel format={valueFormat} />}
                      {tab === 'machinecode' && <MachineCodePanel />}
                    </div>
                  </aside>
                </>
              ) : (
                <div onMouseDown={openAndDrag('right')} className="w-[4px] cursor-col-resize bg-transparent hover:bg-[var(--accent)]/40 shrink-0" title="Drag to open panel" />
              )}
            </div>
            )}

            {showTerminal ? (
              <>
                {!terminalMaximized && <div onMouseDown={startDrag('terminal')} onDoubleClick={resetSize('terminal')} className="group relative h-px cursor-row-resize bg-[var(--line)] hover:bg-[var(--line-strong)] active:bg-[var(--line-strong)] transition-colors shrink-0" title="Drag to resize">
                  <div className="absolute inset-x-0 -top-1.5 -bottom-1.5" />
                </div>}
                <TerminalPanel height={terminalHeight} maximized={terminalMaximized} />
              </>
            ) : (
              <div onMouseDown={openAndDrag('terminal')} className="h-[4px] cursor-row-resize bg-transparent hover:bg-[var(--accent)]/40 shrink-0" title="Drag to open terminal" />
            )}
          </main>
        </div>
        <WindowResizeHandles />
        <StatusBar />
        {showShortcutsHelp && <ShortcutsHelpModal />}
        {showSettings && <SettingsModal />}
        {showWorkspaceChooser && <WorkspaceChooser />}
        <ConfirmModal />
        <PromptModal />
      </div>
    </div>
  )
}
