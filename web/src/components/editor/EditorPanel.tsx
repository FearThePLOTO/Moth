import { X } from 'lucide-react'
import { MonacoMipsEditor } from './MonacoMipsEditor'
import { SessionToolbar } from '../debug/SessionToolbar'
import type { CommandRegistry } from '../../lib/commands'
import { useMothStore } from '../../store/useMothStore'

export function EditorPanel({ registry }: { registry: CommandRegistry }) {
  const fileName = useMothStore((s) => s.fileName)
  const openTabs = useMothStore((s) => s.openTabs)
  const files = useMothStore((s) => s.files)
  const savedFiles = useMothStore((s) => s.savedFiles)
  const setFileName = useMothStore((s) => s.setFileName)
  const closeTab = useMothStore((s) => s.closeTab)
  const centeredLayout = useMothStore((s) => s.editorCenteredLayout)
  const projectPath = useMothStore((s) => s.projectPath)
  const projectName = useMothStore((s) => s.projectName)

  const hasOpenFile = openTabs.length > 0 && !!fileName

  return (
    <section className="min-w-0 flex-1 flex flex-col bg-[var(--bg)]">
      <div className="h-[40px] border-b border-[var(--line)] bg-[var(--panel)] moth-header flex items-end px-2 gap-1">
        <div className="flex items-end gap-1 min-w-0 flex-1 h-full overflow-x-auto overflow-y-hidden">
        {openTabs.map((tab) => {
          const active = tab === fileName
          const dirty = savedFiles[tab] !== undefined && files[tab] !== savedFiles[tab]
          return (
            <div
              key={tab}
              className={`h-[34px] px-3 flex items-center gap-2 rounded-t-md border border-b-0 text-[12px] shrink-0 ${
                active
                  ? 'moth-tab-active border-[var(--line)] text-[var(--text)]'
                  : 'border-transparent bg-transparent text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--hover-4)]'
              }`}
            >
              <button onClick={() => setFileName(tab)} className="flex items-center gap-2 min-w-0">
                <span className={`w-2 h-2 rounded-full ${active ? 'bg-[var(--accent)]' : 'bg-transparent border border-[var(--muted-5)]'}`} />
                <span className="mono max-w-[180px] truncate">{tab}</span>
                {dirty && <span role="img" aria-label="Unsaved changes" title="Unsaved changes" className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--yellow)]" />}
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
        <SessionToolbar registry={registry} variant="tabbar" />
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
        <SessionToolbar registry={registry} variant="floating" />
        {hasOpenFile ? (
          <div className={centeredLayout ? 'mx-auto h-full w-full max-w-[1100px] bg-[var(--surface-2)]' : 'h-full w-full min-w-0'}>
            <MonacoMipsEditor />
          </div>
        ) : (
          <div className="h-full w-full flex items-center justify-center bg-[var(--bg)]">
            <div className="text-center select-none">
              <div className="text-[28px] font-semibold tracking-[0.08em] text-[var(--line-dim-2)] mb-3">MOTH</div>
              <div className="text-[13px] text-[var(--muted)]">No file open</div>
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
