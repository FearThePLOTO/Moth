import { useEffect, useMemo, useState } from 'react'
import { X, Search, Keyboard } from 'lucide-react'
import { useMothStore } from '../../store/useMothStore'
import { useCommandRegistry, type Command } from '../../lib/commands'

const categoryOrder: Command['category'][] = ['File', 'Edit', 'View', 'Run', 'Debug', 'Help']

const extraShortcuts: { label: string; shortcut: string }[] = [
  { label: 'Zoom editor (mouse wheel over the code)', shortcut: 'Ctrl + Wheel' },
  { label: 'Exit full screen editor', shortcut: 'Esc' },
  { label: 'Toggle breakpoint (click the editor gutter)', shortcut: 'Gutter click' },
]

export function ShortcutsHelpModal() {
  const setShowShortcutsHelp = useMothStore((s) => s.setShowShortcutsHelp)
  const registry = useCommandRegistry()
  const [filter, setFilter] = useState('')

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowShortcutsHelp(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [setShowShortcutsHelp])

  const groups = useMemo(() => {
    const q = filter.trim().toLowerCase()
    const withShortcuts = registry.commands.filter((c) => !!c.shortcut)
    const matches = (label: string, shortcut: string) =>
      !q || label.toLowerCase().includes(q) || shortcut.toLowerCase().includes(q)
    return categoryOrder
      .map((category) => ({
        category,
        commands: withShortcuts.filter((c) => c.category === category && matches(c.label, c.shortcut ?? '')),
      }))
      .filter((g) => g.commands.length > 0)
  }, [registry, filter])

  const extra = extraShortcuts.filter((s) => !filter.trim() || `${s.label} ${s.shortcut}`.toLowerCase().includes(filter.trim().toLowerCase()))

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4"
      onMouseDown={(e) => { if (e.target === e.currentTarget) setShowShortcutsHelp(false) }}
      role="dialog"
      aria-modal="true"
      aria-label="Keyboard shortcuts"
    >
      <div className="w-full max-w-[640px] max-h-[82vh] flex flex-col rounded-xl border border-[var(--line)] bg-[#101212] shadow-[0_18px_60px_rgba(0,0,0,.7)] overflow-hidden">
        <div className="flex items-center gap-2 px-4 py-3 border-b border-[var(--line)] shrink-0">
          <Keyboard size={16} className="text-[var(--accent)]" />
          <span className="text-[13px] font-semibold text-[var(--text)]">Keyboard Shortcuts</span>
          <span className="text-[11px] text-[var(--muted)] hidden sm:inline">press Esc to close</span>
          <button
            onClick={() => setShowShortcutsHelp(false)}
            title="Close (Esc)"
            className="ml-auto text-[var(--muted)] hover:text-[var(--text)] hover:bg-[#141717] rounded p-1"
          >
            <X size={16} />
          </button>
        </div>

        <div className="px-4 py-2.5 border-b border-[var(--line)] shrink-0">
          <div className="relative">
            <Search size={14} className="absolute left-2 top-1/2 -translate-y-1/2 text-[var(--muted)]" />
            <input
              autoFocus
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Search shortcuts… (e.g. zoom, run, F5)"
              className="w-full bg-[#0f1111] border border-[#2a3330] focus:border-[#3f6a45] rounded px-7 py-1.5 text-[12px] text-[var(--text)] outline-none"
            />
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-auto px-4 py-3">
          {groups.length === 0 && extra.length === 0 && (
            <div className="text-[12px] text-[var(--muted)] py-4 text-center">No shortcuts match “{filter}”.</div>
          )}
          {groups.map((g) => (
            <div key={g.category} className="mb-4 last:mb-1">
              <div className="text-[10px] tracking-[0.14em] text-[var(--muted)] mb-1.5">{g.category.toUpperCase()}</div>
              <div className="rounded-lg border border-[var(--line)] overflow-hidden">
                {g.commands.map((cmd, i) => (
                  <div
                    key={cmd.id}
                    className={`flex items-center justify-between gap-4 px-3 py-2 bg-[#0d0f0f] ${i > 0 ? 'border-t border-[#1a1d1d]' : ''} hover:bg-[#141717]`}
                  >
                    <span className={`text-[12px] ${cmd.enabled ? 'text-[#d7ddd9]' : 'text-[#6f7b77]'}`}>{cmd.label}</span>
                    <kbd className="mono text-[11px] text-[#d7ffe0] bg-[#1a3a22] border border-[#3f6a45] rounded px-1.5 py-0.5 whitespace-nowrap">
                      {cmd.shortcut}
                    </kbd>
                  </div>
                ))}
              </div>
            </div>
          ))}

          {extra.length > 0 && (
            <div className="mb-1">
              <div className="text-[10px] tracking-[0.14em] text-[var(--muted)] mb-1.5">MOUSE &amp; OTHER</div>
              <div className="rounded-lg border border-[var(--line)] overflow-hidden">
                {extra.map((s, i) => (
                  <div key={s.label} className={`flex items-center justify-between gap-4 px-3 py-2 bg-[#0d0f0f] ${i > 0 ? 'border-t border-[#1a1d1d]' : ''} hover:bg-[#141717]`}>
                    <span className="text-[12px] text-[#d7ddd9]">{s.label}</span>
                    <kbd className="mono text-[11px] text-[#d7ffe0] bg-[#1a3a22] border border-[#3f6a45] rounded px-1.5 py-0.5 whitespace-nowrap">{s.shortcut}</kbd>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="px-4 py-2 border-t border-[var(--line)] text-[10px] text-[#6f7b77] shrink-0">
          Shortcuts marked unavailable in menus (greyed) are reserved for the real Moth backend in Phase 2.
        </div>
      </div>
    </div>
  )
}
