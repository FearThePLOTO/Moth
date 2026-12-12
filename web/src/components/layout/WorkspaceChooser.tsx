import { useEffect } from 'react'
import { Folder, FolderOpen, X } from 'lucide-react'
import { useMothStore } from '../../store/useMothStore'

export function WorkspaceChooser() {
  const recentWorkspaces = useMothStore((s) => s.recentWorkspaces)
  const loadRecentWorkspaces = useMothStore((s) => s.loadRecentWorkspaces)
  const openWorkspace = useMothStore((s) => s.openWorkspace)
  const openProjectFolder = useMothStore((s) => s.openProjectFolder)
  const forgetRecentWorkspace = useMothStore((s) => s.forgetRecentWorkspace)
  const openWorkspaceFileDialog = useMothStore((s) => s.openWorkspaceFileDialog)
  const setShowWorkspaceChooser = useMothStore((s) => s.setShowWorkspaceChooser)
  const bridgeReady = useMothStore((s) => s.bridgeReady)
  const projectPath = useMothStore((s) => s.projectPath)

  const close = () => setShowWorkspaceChooser(false)

  useEffect(() => {
    loadRecentWorkspaces()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowWorkspaceChooser(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [loadRecentWorkspaces, setShowWorkspaceChooser])

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4"
      onMouseDown={(e) => { if (e.target === e.currentTarget) close() }}
      role="dialog"
      aria-modal="true"
      aria-label="Workspaces"
    >
      <div className="w-full max-w-[560px] max-h-[82vh] flex flex-col rounded-xl border border-[var(--line)] bg-[var(--panel-alt)] moth-panel overflow-hidden">
        <div className="flex items-center gap-2 px-4 py-3 border-b border-[var(--line)] shrink-0">
          <FolderOpen size={16} className="text-[var(--accent)]" />
          <span className="text-[13px] font-semibold text-[var(--text)]">Workspaces</span>
          <span className="text-[11px] text-[var(--muted)] hidden sm:inline">Esc to close</span>
          <button
            onClick={close}
            title="Close (Esc)"
            className="ml-auto text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--hover)] rounded p-1"
          >
            <X size={16} />
          </button>
        </div>

        <div className="px-4 pt-3 pb-1 shrink-0">
          <div className="text-[12px] text-[var(--text-2)]">Saved workspaces.</div>
          <div className="text-[11px] text-[var(--muted)] mt-0.5">
            {projectPath
              ? 'Choosing another workspace closes the current one.'
              : 'Open a recent workspace, or open a folder and save it as one.'}
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-auto px-4 py-3">
          {!bridgeReady && (
            <div className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-3 text-[12px] text-[var(--muted)]">
              Workspaces are available in the desktop app.
            </div>
          )}
          {bridgeReady && recentWorkspaces.length === 0 && (
            <div className="rounded-lg border border-dashed border-[var(--line-strong)] px-3 py-6 text-center text-[12px] text-[var(--muted)]">
              No saved workspaces yet. Open a folder, then File &gt; Save Workspace As.
            </div>
          )}
          {bridgeReady && recentWorkspaces.length > 0 && (
            <div className="rounded-lg border border-[var(--line)] overflow-hidden">
              {recentWorkspaces.map((item, index) => (
                <div
                  key={item.path}
                  className={`group flex items-center gap-1 bg-[var(--surface)] hover:bg-[var(--hover)] ${index > 0 ? 'border-t border-[var(--line-soft)]' : ''}`}
                >
                  <button
                    onClick={() => openWorkspace(item.path)}
                    className="flex-1 min-w-0 flex items-center gap-2.5 px-3 py-2 text-left"
                    title={item.path}
                  >
                    <Folder size={16} className="shrink-0 text-[var(--green-muted)]" />
                    <span className="min-w-0">
                      <span className="block text-[12px] text-[var(--text-2)] truncate">{item.name}</span>
                      <span className="block mono text-[10px] text-[var(--muted)] truncate">{item.path}</span>
                    </span>
                  </button>
                  <button
                    onClick={() => forgetRecentWorkspace(item.path)}
                    title={`Remove ${item.name} from recent workspaces`}
                    aria-label={`Remove ${item.name} from recent workspaces`}
                    className="mr-2 p-1 rounded text-[var(--muted)] opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:text-[var(--text)] hover:bg-[var(--hover-2)]"
                  >
                    <X size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 px-4 py-3 border-t border-[var(--line)] shrink-0">
          <button
            onClick={() => openWorkspaceFileDialog()}
            disabled={!bridgeReady}
            className="flex items-center gap-2 rounded-md border border-[var(--green-line-3)] bg-[var(--green-tag)] px-3 py-1.5 text-[12px] text-[var(--green-text)] hover:bg-[var(--green-strong)] disabled:opacity-50 disabled:cursor-default"
          >
            <FolderOpen size={14} />
            Open Workspace File...
          </button>
          <button
            onClick={() => openProjectFolder()}
            disabled={!bridgeReady}
            className="flex items-center gap-2 rounded-md border border-[var(--line-strong)] px-3 py-1.5 text-[12px] text-[var(--text-2)] hover:bg-[var(--hover)] disabled:opacity-50 disabled:cursor-default"
          >
            <Folder size={14} />
            New from Folder...
          </button>
          <button
            onClick={close}
            className="ml-auto rounded-md px-3 py-1.5 text-[12px] text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--hover)]"
          >
            {projectPath ? 'Cancel' : 'Start with a blank file'}
          </button>
        </div>
      </div>
    </div>
  )
}
