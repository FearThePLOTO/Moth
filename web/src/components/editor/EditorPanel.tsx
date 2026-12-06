import { X } from 'lucide-react'
import { MonacoMipsEditor } from './MonacoMipsEditor'
import { useMothStore } from '../../store/useMothStore'

export function EditorPanel() {
  const fileName = useMothStore((s) => s.fileName)
  const openTabs = useMothStore((s) => s.openTabs)
  const setFileName = useMothStore((s) => s.setFileName)
  const closeTab = useMothStore((s) => s.closeTab)
  const centeredLayout = useMothStore((s) => s.editorCenteredLayout)

  const hasOpenFile = openTabs.length > 0 && !!fileName

  return (
    <section className="min-w-0 flex-1 flex flex-col bg-[var(--bg)]">
      <div className="h-[40px] border-b border-[var(--line)] bg-[#101111] flex items-end px-2 gap-1 overflow-x-auto overflow-y-hidden">
        {openTabs.map((tab) => {
          const active = tab === fileName
          return (
            <div
              key={tab}
              className={`h-[34px] px-3 flex items-center gap-2 rounded-t-md border border-b-0 text-[12px] shrink-0 ${
                active
                  ? 'border-[var(--line)] bg-[var(--bg)] text-[var(--text)]'
                  : 'border-transparent bg-transparent text-[var(--muted)] hover:text-[var(--text)] hover:bg-[#151818]'
              }`}
            >
              <button onClick={() => setFileName(tab)} className="flex items-center gap-2 min-w-0">
                <span className={`w-2 h-2 rounded-full ${active ? 'bg-[var(--accent)]' : 'bg-transparent border border-[#4a5552]'}`} />
                <span className="mono max-w-[180px] truncate">{tab}</span>
              </button>
              <button
                onClick={(e) => { e.stopPropagation(); closeTab(tab) }}
                className="text-[var(--muted)] hover:text-[var(--text)] hover:bg-[#1d2322] rounded p-0.5"
                title={`Close ${tab}`}
              >
                <X size={13} />
              </button>
            </div>
          )
        })}
      </div>
      <div className="px-3 py-1.5 border-b border-[var(--line)] text-[11px] text-[var(--muted)] flex items-center gap-2 bg-[#0d0f0f]">
        <span>moth-project</span>
        {hasOpenFile && (
          <>
            <span className="text-[#5f6a66]">/</span>
            <span className="text-[#cfd6d1] mono">{fileName}</span>
          </>
        )}
      </div>
      <div className="flex-1 min-h-0 relative">
        {hasOpenFile ? (
          <div className={centeredLayout ? 'mx-auto h-full w-full max-w-[1100px] bg-[#0f1111]' : 'h-full w-full min-w-0'}>
            <MonacoMipsEditor />
          </div>
        ) : (
          <div className="h-full w-full flex items-center justify-center bg-[var(--bg)]">
            <div className="text-center select-none">
              <div className="text-[28px] font-semibold tracking-[0.08em] text-[#2a2f2e] mb-3">MOTH</div>
              <div className="text-[13px] text-[var(--muted)]">Open a file from the Explorer to start editing</div>
              <div className="text-[12px] text-[#6f7b77] mt-2">Ctrl+` to toggle terminal</div>
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
