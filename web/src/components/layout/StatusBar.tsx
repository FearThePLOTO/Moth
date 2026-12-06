import { useMothStore } from '../../store/useMothStore'

export function StatusBar() {
  const statusMessage = useMothStore((s) => s.statusMessage)
  const cursorLine = useMothStore((s) => s.cursorLine)
  const cursorColumn = useMothStore((s) => s.cursorColumn)
  return (
    <footer className="h-[30px] border-t border-[var(--line)] bg-[#0d0f0f] px-3 flex items-center justify-between text-[11px] text-[var(--muted)] gap-4 shrink-0">
      <div className="flex items-center gap-4 min-w-0">
        {statusMessage && <span className="text-[#cfe8c9] truncate">{statusMessage}</span>}
      </div>
      <div className="flex items-center gap-4 shrink-0">
        <span className="mono">Ln {cursorLine}, Col {cursorColumn}</span>
        <span>MIPS  ·  UTF-8  ·  Spaces: 4</span>
      </div>
    </footer>
  )
}
