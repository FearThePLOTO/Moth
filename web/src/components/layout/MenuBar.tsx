import { useEffect, useRef, useState } from 'react'
import { PanelLeft, PanelRight, PanelBottom } from 'lucide-react'
import type { Command, CommandRegistry } from '../../lib/commands'
import { useMothStore } from '../../store/useMothStore'

const menus: { label: string; ids: Array<Command['id'] | '-'> }[] = [
  { label: 'File', ids: ['file.new', 'file.open', 'file.openFolder', 'file.save', 'file.saveAs', 'file.saveAll', 'file.closeTab'] },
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
        ? 'text-[var(--accent)] border-[var(--green-line)] bg-[var(--hover-5)]'
        : 'text-[var(--muted)] border-transparent hover:text-[var(--text)] hover:bg-[var(--hover)]'
    }`

  return (
    <div ref={rootRef} className="h-[38px] border-b border-[var(--line)] bg-[var(--panel-alt)] pl-2 pr-1 flex items-center gap-1 text-[12px] select-none shrink-0">
      <img
        src="./moth-icon.png"
        alt="Moth"
        draggable={false}
        className="h-7 w-7 object-contain rounded select-none shrink-0"
      />
      <span className="mr-1 text-[13px] font-semibold tracking-[0.18em] text-[var(--text)] select-none">
        MOTH
      </span>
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
                        ? 'hover:bg-[var(--hover-2)] text-[var(--text-2)] active:bg-[var(--green-strong)] active:text-[var(--green-text)] active:shadow-[inset_3px_0_0_var(--green-bright)]'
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
    </div>
  )
}
