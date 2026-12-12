import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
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
import { WaitingInput } from './components/debug/WaitingInput'
import { RegistersPanel } from './components/debug/RegistersPanel'
import { MemoryPanel } from './components/debug/MemoryPanel'
import { useMothStore } from './store/useMothStore'
import { useCommandRegistry } from './lib/commands'
import { useKeyboardShortcuts } from './lib/useKeyboardShortcuts'
import { bridgeSystemTheme, onBridgeReady } from './lib/mothBridge'
import type { ValueFormat } from './types/moth'

type RightTab = 'state' | 'registers' | 'memory' | 'machinecode'
type DragKind = 'left' | 'right' | 'terminal' | null

const DEFAULT_LEFT = 240
const DEFAULT_RIGHT = 420
const DEFAULT_TERMINAL = 190
// Minimum sizes: a panel dragged below (min - slack) snaps closed instead of
// staying squeezed. Left min keeps Explorer/Search readable; right min keeps
// the RUN/DEBUG toolbar on top (and the Registers/Memory tabs) presentable.
const LEFT_MIN = 220
const RIGHT_MIN = 320
const TERMINAL_MIN = 130
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))
const LAYOUT_KEY = 'moth-layout-v1'

function loadLayout() {
  try {
    const raw = localStorage.getItem(LAYOUT_KEY)
    if (!raw) return null
    return JSON.parse(raw) as {
      leftWidth: number; rightWidth: number; terminalHeight: number
      rightTab?: RightTab; valueFormat?: ValueFormat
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
  const [measuredPanelWidth, setMeasuredPanelWidth] = useState<number | null>(null)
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

  useEffect(() => {
    const el = panelRef.current
    if (!el) return
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width
      if (w) setMeasuredPanelWidth(w)
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [rightVisible])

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

  const panelRef = useRef<HTMLElement | null>(null)
  const drag = useRef<{ kind: DragKind; x: number; y: number; left: number; right: number; term: number }>({
    kind: null, x: 0, y: 0, left: DEFAULT_LEFT, right: DEFAULT_RIGHT, term: DEFAULT_TERMINAL,
  })

  const tabs: RightTab[] = ['state', 'registers', 'memory', 'machinecode']
  const formats: { id: ValueFormat; label: string }[] = [
    { id: 'hex', label: 'HEX' },
    { id: 'dec', label: 'DEC' },
    { id: 'bin', label: 'BIN' },
  ]
  // Tabs header adapts to the right-panel width (controlled by rightWidth state)
  // so REGISTERS/MEMORY never overlap the format selector on narrow panels.
  const effectiveRightWidth = Math.min(rightWidth, Math.max(320, viewportWidth - 48 - (showExplorer ? leftWidth : 0) - 520))
  const tabsCompact = (measuredPanelWidth ?? effectiveRightWidth) < 380
  const tabsStacked = (measuredPanelWidth ?? effectiveRightWidth) < 300
  const tabLabels: Record<RightTab, string> = { state: 'STATE', registers: 'REGISTERS', memory: 'MEMORY', machinecode: 'MACHINE CODE' }
  const tabShortLabels: Record<RightTab, string> = { state: 'STATE', registers: 'REGS', memory: 'MEM', machinecode: 'CODE' }
  const tabLabel = (t: RightTab) => (tabsCompact ? tabShortLabels[t] : tabLabels[t])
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
    if (kind === 'terminal') { const h = Math.max(160, TERMINAL_MIN); useMothStore.setState({ showTerminal: true }); setTerminalHeight(h); drag.current = { kind, x: e.clientX, y: e.clientY, left: leftWidth, right: rightWidth, term: h }; document.body.style.cursor = 'row-resize' }
    document.body.style.userSelect = 'none'
  }

  // Full Screen Editor: app chrome hidden, editor fills the frame (Esc exits)
  if (editorFullscreen) {
    return (
      <div className="h-screen min-w-[0px] bg-[var(--bg)] text-[var(--text)] flex flex-col">
        <div className="h-full w-full overflow-hidden bg-[var(--bg)] flex flex-col">
          <EditorPanel registry={commandRegistry} />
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
                  <aside ref={panelRef} style={{ width: effectiveRightWidth }} className="min-w-0 shrink-0 bg-[var(--panel)] moth-panel flex flex-col min-h-0">
                    <WaitingInput />

                    <div className={`border-b border-[var(--line)] bg-[var(--panel-alt)] moth-toolbar shrink-0 px-3 ${tabsStacked ? 'py-2 flex flex-col gap-1.5' : 'h-10 flex items-center gap-2'}`}>
                      <div className="flex items-center gap-2 w-full min-w-0">
                        <div role="tablist" aria-label="Debug panel" className="flex flex-1 min-w-0 items-center gap-0.5 rounded-md border border-[var(--line)] bg-[var(--surface-2)] p-0.5">
                          {tabs.map((t) => {
                            const active = tab === t
                            const badge = t === 'registers' ? changedCount : 0
                            const showBadge = t === 'registers' && changedCount > 0
                            const title = t === 'registers' ? (changedCount ? `Registers: ${changedCount} changed` : 'Registers') : undefined
                            return (
                              <button
                                key={t}
                                id={`right-tab-${t}`}
                                role="tab"
                                aria-selected={active}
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
                                className={`flex flex-1 min-w-0 items-center justify-center gap-1.5 overflow-hidden rounded px-2 py-1 text-[11px] tracking-[0.06em] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] transition-colors ${
                                  active
                                    ? 'moth-tab-dark text-[var(--green-text)] font-semibold'
                                    : 'text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--hover)]'
                                }`}
                              >
                                {t === 'state' && !active && debugSession && runStatus === 'paused' && (
                                  <span className="w-1.5 h-1.5 rounded-full bg-[var(--green)] shrink-0" />
                                )}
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
                        {(tab === 'registers' || tab === 'memory') && !tabsStacked && formatSelector}
                        <button onClick={toggleRightPanel} className="w-7 h-7 shrink-0 rounded flex items-center justify-center text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--hover)]">
                          <X size={14} />
                        </button>
                      </div>
                      {tabsStacked && (tab === 'registers' || tab === 'memory') && (
                        <div className="flex items-center gap-2">
                          <span className="text-[9px] tracking-[0.08em] text-[var(--muted)]">FORMAT</span>
                          {formatSelector}
                        </div>
                      )}
                    </div>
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
