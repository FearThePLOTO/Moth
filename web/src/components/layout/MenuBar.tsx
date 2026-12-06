import { useEffect, useRef, useState } from 'react'
import { PanelLeft, PanelRight, PanelBottom, Minus, Square, Minimize2, X } from 'lucide-react'
import type { Command, CommandRegistry } from '../../lib/commands'
import { useMothStore } from '../../store/useMothStore'

const menus: { label: string; ids: Array<Command['id'] | '-'> }[] = [
  { label: 'File', ids: ['file.new', 'file.open', 'file.save', 'file.saveAs', 'file.closeTab'] },
  { label: 'Edit', ids: ['edit.undo', 'edit.redo', 'edit.find', 'edit.replace'] },
  { label: 'View', ids: ['view.toggleExplorer', 'view.toggleTerminal', 'view.toggleRightPanel', '-', 'view.zoomIn', 'view.zoomOut', 'view.resetZoom', '-', 'view.toggleWordWrap', 'view.toggleLineNumbers', 'view.toggleMinimap', 'view.toggleCenteredLayout', '-', 'view.toggleFullscreen'] },
  { label: 'Run', ids: ['run.assemble', 'run.run', 'run.runNoDebug', '-', 'run.stop', 'run.restart'] },
  { label: 'Debug', ids: ['debug.stepOver', 'debug.stepInto', 'debug.stepOut', '-', 'debug.toggleBreakpoint'] },
  { label: 'Help', ids: ['help.shortcuts'] },
]

export function MenuBar({ registry }: { registry: CommandRegistry }) {
  const [open, setOpen] = useState<string | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const msgTimerRef = useRef<number | null>(null)

  const showExplorer = useMothStore((s) => s.showExplorer)
  const showTerminal = useMothStore((s) => s.showTerminal)
  const rightVisible = useMothStore((s) => s.showDebugSection || s.showRegsMemSection)
  const editorFullscreen = useMothStore((s) => s.editorFullscreen)
  const toggleExplorer = useMothStore((s) => s.toggleExplorer)
  const toggleTerminal = useMothStore((s) => s.toggleTerminal)
  const toggleRightPanel = useMothStore((s) => s.toggleRightPanel)
  const toggleEditorFullscreen = useMothStore((s) => s.toggleEditorFullscreen)
  const setStatusMessage = useMothStore((s) => s.setStatusMessage)

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(null)
    }
    window.addEventListener('mousedown', onDown)
    return () => window.removeEventListener('mousedown', onDown)
  }, [])

  const flashMsg = (msg: string) => {
    setStatusMessage(msg)
    if (msgTimerRef.current) window.clearTimeout(msgTimerRef.current)
    msgTimerRef.current = window.setTimeout(() => setStatusMessage(null), 2600)
  }

  const panelBtn = (active: boolean) =>
    `w-8 h-8 rounded flex items-center justify-center border transition-colors ${
      active
        ? 'text-[var(--accent)] border-[#2d3f2c] bg-[#141a14]'
        : 'text-[var(--muted)] border-transparent hover:text-[var(--text)] hover:bg-[#141717]'
    }`

  const winBtn =
    'w-[42px] h-[38px] flex items-center justify-center text-[var(--muted)] hover:text-[var(--text)] hover:bg-[#1c2120] active:bg-[#2a332d] transition-colors'

  return (
    <div ref={rootRef} className="h-[38px] border-b border-[var(--line)] bg-[#101212] pl-2 pr-1 flex items-center gap-1 text-[12px] select-none shrink-0">
      <img
        src="/moth-banner.gif"
        alt="MOTH"
        draggable={false}
        className="h-7 w-auto max-w-[170px] object-contain rounded select-none shrink-0 mr-1"
      />
      {menus.map((menu) => (
        <div key={menu.label} className="relative">
          <button
            onClick={() => setOpen((v) => (v === menu.label ? null : menu.label))}
            onMouseEnter={() => { if (open) setOpen(menu.label) }}
            className={`px-2.5 py-1 rounded hover:bg-[#1a1f1e] ${open === menu.label ? 'bg-[#1a3a22] text-[#d7ffe0]' : 'text-[#cfd6d1]'}`}
          >
            {menu.label}
          </button>
          {open === menu.label && (
            <div className="absolute top-full left-0 mt-1 min-w-[240px] rounded-md border border-[var(--line)] bg-[#141717] shadow-[0_10px_30px_rgba(0,0,0,.45)] py-1 z-50">
              {menu.ids.map((id, idx) => {
                if (id === '-') return <div key={`sep-${idx}`} className="my-1 border-t border-[#1a1d1d]" />
                const cmd = registry.get(id)
                if (!cmd) return null
                return (
                  <button
                    key={id}
                    disabled={!cmd.enabled}
                    onClick={() => { registry.run(id); setOpen(null) }}
                    className={`w-full px-3 py-1.5 text-left flex items-center justify-between gap-6 transition-colors ${
                      cmd.enabled
                        ? 'hover:bg-[#1b2020] text-[#d7ddd9] active:bg-[#2f6a3a] active:text-[#d7ffe0] active:shadow-[inset_3px_0_0_#7fd06f]'
                        : 'text-[#6f7b77] cursor-default'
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
        <span className="w-px h-5 bg-[var(--line)] mx-1.5" />
        <button
          onClick={() => flashMsg('Minimize is available in the desktop build.')}
          title="Minimize (desktop build)"
          className={winBtn}
        >
          <Minus size={15} />
        </button>
        <button
          onClick={() => toggleEditorFullscreen()}
          title={editorFullscreen ? 'Restore (Esc)' : 'Maximize editor'}
          aria-pressed={editorFullscreen}
          className={winBtn}
        >
          {editorFullscreen ? <Minimize2 size={14} /> : <Square size={13} />}
        </button>
        <button
          onClick={() => { window.close(); flashMsg('This web demo cannot close itself — close the browser tab, or use the desktop build.') }}
          title="Close (desktop build)"
          className={`${winBtn} hover:!bg-[#a33327] hover:!text-white active:!bg-[#8c2b21]`}
        >
          <X size={16} />
        </button>
      </div>
    </div>
  )
}
