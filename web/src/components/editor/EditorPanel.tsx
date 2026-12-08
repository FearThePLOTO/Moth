import { Play, Square, X } from 'lucide-react'
import { isMipsFile } from '../../lib/fileTypes'
import { MonacoMipsEditor } from './MonacoMipsEditor'
import { useMothStore } from '../../store/useMothStore'

export function EditorPanel() {
  const fileName = useMothStore((s) => s.fileName)
  const openTabs = useMothStore((s) => s.openTabs)
  const setFileName = useMothStore((s) => s.setFileName)
  const closeTab = useMothStore((s) => s.closeTab)
  const status = useMothStore((s) => s.status)
  const run = useMothStore((s) => s.run)
  const stop = useMothStore((s) => s.stop)
  const running = status === 'running'
  const canRun = isMipsFile(fileName) && !running
  const centeredLayout = useMothStore((s) => s.editorCenteredLayout)
  const projectPath = useMothStore((s) => s.projectPath)
  const projectName = useMothStore((s) => s.projectName)

  const hasOpenFile = openTabs.length > 0 && !!fileName

  return (
    <section className="min-w-0 flex-1 flex flex-col bg-[var(--bg)]">
      <div className="h-[40px] border-b border-[var(--line)] bg-[var(--panel)] flex items-end px-2 gap-1">
        <div className="flex items-end gap-1 min-w-0 flex-1 h-full overflow-x-auto overflow-y-hidden">
        {openTabs.map((tab) => {
          const active = tab === fileName
          return (
            <div
              key={tab}
              className={`h-[34px] px-3 flex items-center gap-2 rounded-t-md border border-b-0 text-[12px] shrink-0 ${
                active
                  ? 'border-[var(--line)] bg-[var(--bg)] text-[var(--text)]'
                  : 'border-transparent bg-transparent text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--hover-4)]'
              }`}
            >
              <button onClick={() => setFileName(tab)} className="flex items-center gap-2 min-w-0">
                <span className={`w-2 h-2 rounded-full ${active ? 'bg-[var(--accent)]' : 'bg-transparent border border-[var(--muted-5)]'}`} />
                <span className="mono max-w-[180px] truncate">{tab}</span>
              </button>
              <button
                onClick={(e) => { e.stopPropagation(); closeTab(tab) }}
                className="text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--hover-3)] rounded p-0.5"
                title={`Close ${tab}`}
              >
                <X size={13} />
              </button>
            </div>
          )
        })}
        </div>
        <div className="h-full flex items-center shrink-0 pl-1 pb-[3px]">
          <button
            onClick={() => (running ? stop() : run())}
            disabled={!running && !canRun}
            title={running ? 'Stop (Shift+F5)' : 'Run (F5)'}
            aria-label={running ? 'Stop' : 'Run'}
            className={`w-7 h-7 rounded flex items-center justify-center transition-colors disabled:opacity-35 disabled:cursor-not-allowed ${
              running
                ? 'text-[var(--red-bright)] hover:bg-[var(--hover)]'
                : 'text-[var(--muted)] hover:text-[var(--accent)] hover:bg-[var(--hover)]'
            }`}
          >
            {running ? <Square size={12} fill="currentColor" /> : <Play size={13} fill="currentColor" />}
          </button>
        </div>
      </div>
      <div className="px-3 py-1.5 border-b border-[var(--line)] text-[11px] text-[var(--muted)] flex items-center gap-2 bg-[var(--surface)]">
        <span>{projectPath ? (projectName ?? 'project') : 'moth workspace'}</span>
        {hasOpenFile && (
          <>
            <span className="text-[var(--muted-6)]">/</span>
            <span className="text-[var(--text-soft)] mono">{fileName}</span>
          </>
        )}
      </div>
      <div className="flex-1 min-h-0 relative">
        {hasOpenFile ? (
          <div className={centeredLayout ? 'mx-auto h-full w-full max-w-[1100px] bg-[var(--surface-2)]' : 'h-full w-full min-w-0'}>
            <MonacoMipsEditor />
          </div>
        ) : (
          <div className="h-full w-full flex items-center justify-center bg-[var(--bg)]">
            <div className="text-center select-none">
              <div className="text-[28px] font-semibold tracking-[0.08em] text-[var(--line-dim-2)] mb-3">MOTH</div>
              <div className="text-[13px] text-[var(--muted)]">Open a file from the Explorer to start editing</div>
              <div className="text-[12px] text-[var(--muted-2)] mt-2">Ctrl+` to toggle terminal</div>
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
