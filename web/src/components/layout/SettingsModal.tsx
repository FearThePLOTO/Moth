import { useEffect } from 'react'
import { X, Settings, Keyboard } from 'lucide-react'
import { useMothStore } from '../../store/useMothStore'

export function SettingsModal() {
  const setShowSettings = useMothStore((s) => s.setShowSettings)
  const toggleShortcutsHelp = useMothStore((s) => s.toggleShortcutsHelp)
  const editorWordWrap = useMothStore((s) => s.editorWordWrap)
  const editorShowLineNumbers = useMothStore((s) => s.editorShowLineNumbers)
  const editorShowMinimap = useMothStore((s) => s.editorShowMinimap)
  const editorCenteredLayout = useMothStore((s) => s.editorCenteredLayout)
  const editorLiveLinting = useMothStore((s) => s.editorLiveLinting)
  const toggleWordWrap = useMothStore((s) => s.toggleWordWrap)
  const toggleLineNumbers = useMothStore((s) => s.toggleLineNumbers)
  const toggleMinimap = useMothStore((s) => s.toggleMinimap)
  const toggleCenteredLayout = useMothStore((s) => s.toggleCenteredLayout)
  const toggleLiveLinting = useMothStore((s) => s.toggleLiveLinting)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowSettings(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [setShowSettings])

  const rows: { label: string; hint: string; value: boolean; toggle: () => void }[] = [
    { label: 'Word Wrap', hint: 'Wrap long lines in the editor', value: editorWordWrap, toggle: toggleWordWrap },
    { label: 'Line Numbers', hint: 'Show the editor gutter numbers', value: editorShowLineNumbers, toggle: toggleLineNumbers },
    { label: 'Minimap', hint: 'Show the editor minimap', value: editorShowMinimap, toggle: toggleMinimap },
    { label: 'Centered Layout', hint: 'Cap the editor width at 1100px', value: editorCenteredLayout, toggle: toggleCenteredLayout },
    { label: 'Live Linting', hint: 'Check the code with the assembler as you type', value: editorLiveLinting, toggle: toggleLiveLinting },
  ]

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4"
      onMouseDown={(e) => { if (e.target === e.currentTarget) setShowSettings(false) }}
      role="dialog"
      aria-modal="true"
      aria-label="Settings"
    >
      <div className="w-full max-w-[520px] rounded-xl border border-[var(--line)] bg-[#101212] shadow-[0_18px_60px_rgba(0,0,0,.7)] overflow-hidden">
        <div className="flex items-center gap-2 px-4 py-3 border-b border-[var(--line)]">
          <Settings size={16} className="text-[var(--accent)]" />
          <span className="text-[13px] font-semibold text-[var(--text)]">Settings</span>
          <span className="text-[11px] text-[var(--muted)] hidden sm:inline">press Esc to close</span>
          <button
            onClick={() => setShowSettings(false)}
            title="Close (Esc)"
            className="ml-auto text-[var(--muted)] hover:text-[var(--text)] hover:bg-[#141717] rounded p-1"
          >
            <X size={16} />
          </button>
        </div>

        <div className="px-4 py-3">
          <div className="text-[10px] tracking-[0.14em] text-[var(--muted)] mb-1.5">EDITOR</div>
          <div className="rounded-lg border border-[var(--line)] overflow-hidden">
            {rows.map((row, i) => (
              <div
                key={row.label}
                className={`flex items-center justify-between gap-4 px-3 py-2 bg-[#0d0f0f] ${i > 0 ? 'border-t border-[#1a1d1d]' : ''}`}
              >
                <div className="min-w-0">
                  <div className="text-[12px] text-[#d7ddd9]">{row.label}</div>
                  <div className="text-[10px] text-[var(--muted)] truncate">{row.hint}</div>
                </div>
                <button
                  onClick={row.toggle}
                  role="switch"
                  aria-checked={row.value}
                  aria-label={row.label}
                  className={`shrink-0 w-9 h-5 rounded-full border transition-colors relative ${
                    row.value ? 'bg-[#2f6a3a] border-[#7fd06f]' : 'bg-[#141717] border-[var(--line)]'
                  }`}
                >
                  <span
                    className={`absolute top-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded-full transition-all ${
                      row.value ? 'left-[18px] bg-[#eaffea]' : 'left-[3px] bg-[#6f7b77]'
                    }`}
                  />
                </button>
              </div>
            ))}
          </div>

          <button
            onClick={() => { setShowSettings(false); toggleShortcutsHelp() }}
            className="mt-3 w-full flex items-center justify-center gap-2 rounded-md border border-[var(--line)] bg-[#141717] px-3 py-2 text-[12px] text-[#d7ddd9] hover:border-[#3a4a3a] hover:bg-[#182418]"
          >
            <Keyboard size={14} />
            Keyboard Shortcuts
          </button>
        </div>

        <div className="px-4 py-2 border-t border-[var(--line)] text-[10px] text-[#6f7b77]">
          Settings are saved on this machine and restored on the next launch.
        </div>
      </div>
    </div>
  )
}
