import { useEffect, useRef, useState } from 'react'
import { PanelLeft, PanelRight, PanelBottom, Minus, Square, Copy, X } from 'lucide-react'
import type { Command, CommandRegistry } from '../../lib/commands'
import { useMothStore } from '../../store/useMothStore'
import {
  bridgeWindowClose,
  bridgeWindowControlsAvailable,
  bridgeWindowIsMaximized,
  bridgeWindowMinimize,
  bridgeWindowMove,
  bridgeWindowToggleMaximize,
} from '../../lib/mothBridge'

const menus: { label: string; ids: Array<Command['id'] | '-'> }[] = [
  { label: 'File', ids: ['file.new', 'file.open', 'file.openWorkspaceFile', 'file.workspaces', '-', 'file.saveWorkspaceAs', 'file.renameWorkspace', 'file.closeWorkspace', '-', 'file.save', 'file.saveAs', 'file.saveAll', 'file.closeTab'] },
  { label: 'Edit', ids: ['edit.undo', 'edit.redo', 'edit.find', 'edit.replace', 'edit.format'] },
  { label: 'View', ids: ['view.toggleExplorer', 'view.toggleTerminal', 'view.toggleRightPanel', '-', 'view.zoomIn', 'view.zoomOut', 'view.resetZoom', '-', 'view.toggleWordWrap', 'view.toggleLineNumbers', 'view.toggleMinimap', 'view.toggleCenteredLayout', '-', 'view.toggleFullscreen'] },
  { label: 'Run', ids: ['run.assemble', 'run.run', 'run.runNoDebug', 'run.runToCursor', '-', 'run.stop', 'run.restart'] },
  { label: 'Debug', ids: ['debug.stepOver', 'debug.stepInto', 'debug.stepOut', 'run.runToCursor', '-', 'debug.toggleBreakpoint'] },
  { label: 'Help', ids: ['help.shortcuts'] },
]

export function MenuBar({ registry }: { registry: CommandRegistry }) {
  const [open, setOpen] = useState<string | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)

  const showExplorer = useMothStore((s) => s.showExplorer)
  const showTerminal = useMothStore((s) => s.showTerminal)
  const rightVisible = useMothStore((s) => s.showDebugSection || s.showRegsMemSection)
  const toggleExplorer = useMothStore((s) => s.toggleExplorer)
  const toggleTerminal = useMothStore((s) => s.toggleTerminal)
  const toggleRightPanel = useMothStore((s) => s.toggleRightPanel)
  const bridgeReady = useMothStore((s) => s.bridgeReady)
  const windowMaximized = useMothStore((s) => s.windowMaximized)
  const setWindowMaximized = useMothStore((s) => s.setWindowMaximized)
  const saveBeforeClose = useMothStore((s) => s.saveBeforeClose)
  const windowControls = bridgeReady && bridgeWindowControlsAvailable()

  useEffect(() => {
    if (!windowControls) return
    void bridgeWindowIsMaximized().then(setWindowMaximized)
  }, [windowControls, setWindowMaximized])

  const toggleMaximize = () => {
    void bridgeWindowToggleMaximize().then(setWindowMaximized)
  }

  const closeWindow = () => {
    void (async () => {
      if (await saveBeforeClose()) await bridgeWindowClose()
    })()
  }

  // Dragging the empty titlebar moves the frameless window; buttons keep
  // their clicks because the drag never starts on a button.
  const startWindowDrag = (e: React.MouseEvent) => {
    if (e.button !== 0 || windowMaximized) return
    if ((e.target as HTMLElement).closest('button')) return
    const startX = e.screenX
    const startY = e.screenY
    const winX = window.screenX
    const winY = window.screenY
    const onMove = (ev: MouseEvent) => {
      void bridgeWindowMove(winX + ev.screenX - startX, winY + ev.screenY - startY)
    }
    const onUp = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  const titlebarDoubleClick = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('button')) return
    toggleMaximize()
  }

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(null)
    }
    window.addEventListener('mousedown', onDown)
    return () => window.removeEventListener('mousedown', onDown)
  }, [])

  const panelBtn = (active: boolean) =>
    `w-8 h-8 rounded flex items-center justify-center border transition-colors ${
      active
        ? 'moth-segment-active text-[var(--accent)] border-[var(--green-line)]'
        : 'text-[var(--muted)] border-transparent hover:text-[var(--text)] hover:bg-[var(--hover)]'
    }`

  const winBtn =
    'w-[46px] flex items-center justify-center text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--hover)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--accent)]'

  return (
    <div ref={rootRef} onMouseDown={startWindowDrag} onDoubleClick={titlebarDoubleClick} className="h-[38px] border-b border-[var(--line)] bg-[var(--panel-alt)] moth-header pl-2 pr-1 flex items-center gap-1 text-[12px] select-none shrink-0">
      <img
        src="./moth-icon.png"
        alt="Moth"
        draggable={false}
        className="h-7 w-7 mr-1 object-contain rounded select-none shrink-0"
      />
      {menus.map((menu) => (
        <div key={menu.label} className="relative">
          <button
            onClick={() => setOpen((v) => (v === menu.label ? null : menu.label))}
            onMouseEnter={() => { if (open) setOpen(menu.label) }}
            className={`px-2.5 py-1 rounded hover:bg-[var(--surface-7)] ${open === menu.label ? 'bg-[var(--green-tag)] text-[var(--green-text)]' : 'text-[var(--text-soft)]'}`}
          >
            {menu.label}
          </button>
          {open === menu.label && (
            <div className="absolute top-full left-0 mt-1 min-w-[240px] rounded-md border border-[var(--line)] bg-[var(--hover)] shadow-[0_10px_30px_rgba(0,0,0,.45)] py-1 z-50">
              {menu.ids.map((id, idx) => {
                if (id === '-') return <div key={`sep-${idx}`} className="my-1 border-t border-[var(--line-soft)]" />
                const cmd = registry.get(id)
                if (!cmd) return null
                return (
                  <button
                    key={id}
                    disabled={!cmd.enabled}
                    onClick={() => { registry.run(id); setOpen(null) }}
                    className={`w-full px-3 py-1.5 text-left flex items-center justify-between gap-6 transition-colors ${
                      cmd.enabled
                        ? 'hover:bg-[var(--hover-2)] text-[var(--text-2)] active:bg-[var(--green-strong)] active:text-[var(--green-text)]'
                        : 'text-[var(--muted-2)] cursor-default'
                    }`}
                  >
                    <span>{cmd.label}</span>
                    {cmd.shortcut && <span className="text-[11px] text-[var(--muted)]">{cmd.shortcut}</span>}
                  </button>
                )
              })}
            </div>
          )}
        </div>
      ))}

      <div className="ml-auto flex items-center gap-1 shrink-0">
        <button onClick={toggleExplorer} title="Toggle Explorer (Ctrl+B)" className={panelBtn(showExplorer)}>
          <PanelLeft size={16} />
        </button>
        <button onClick={toggleTerminal} title="Toggle Terminal (Ctrl+`)" className={panelBtn(showTerminal)}>
          <PanelBottom size={16} />
        </button>
        <button onClick={toggleRightPanel} title="Toggle Right Panel (Ctrl+Alt+B)" className={panelBtn(rightVisible)}>
          <PanelRight size={16} />
        </button>
      </div>
      {windowControls && (
        <div className="flex items-stretch self-stretch -mr-1 ml-2 shrink-0" role="group" aria-label="Window controls">
          <button
            onClick={() => void bridgeWindowMinimize()}
            title="Minimize"
            aria-label="Minimize"
            className={winBtn}
          >
            <Minus size={16} />
          </button>
          <button
            onClick={toggleMaximize}
            title={windowMaximized ? 'Restore' : 'Maximize'}
            aria-label={windowMaximized ? 'Restore' : 'Maximize'}
            className={winBtn}
          >
            {windowMaximized ? <Copy size={13} /> : <Square size={13} />}
          </button>
          <button
            onClick={closeWindow}
            title="Close"
            aria-label="Close"
            className="w-[46px] flex items-center justify-center text-[var(--muted)] hover:text-white hover:bg-[#e81123] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--accent)]"
          >
            <X size={16} />
          </button>
        </div>
      )}
    </div>
  )
}
