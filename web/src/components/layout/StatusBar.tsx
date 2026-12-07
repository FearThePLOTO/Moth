import { useMothStore } from '../../store/useMothStore'

export function StatusBar() {
  const statusMessage = useMothStore((s) => s.statusMessage)
  const cursorLine = useMothStore((s) => s.cursorLine)
  const cursorColumn = useMothStore((s) => s.cursorColumn)
  const lintErrors = useMothStore((s) => s.lintErrors)
  const lintingEnabled = useMothStore((s) => s.editorLiveLinting)
  const bridgeReady = useMothStore((s) => s.bridgeReady)
  const fileName = useMothStore((s) => s.fileName)
  const requestReveal = useMothStore((s) => s.requestReveal)

  const problemTitle =
    lintErrors.length === 0
      ? 'No problems found by the assembler'
      : lintErrors.map((error) => `Line ${error.line}: ${error.message}`).join('\n')

  return (
    <footer className="h-[30px] border-t border-[var(--line)] bg-[#0d0f0f] px-3 flex items-center justify-between text-[11px] text-[var(--muted)] gap-4 shrink-0">
      <div className="flex items-center gap-4 min-w-0">
        {statusMessage && <span className="text-[#cfe8c9] truncate">{statusMessage}</span>}
      </div>
      <div className="flex items-center gap-4 shrink-0">
        {bridgeReady && (lintErrors.length > 0 || lintingEnabled) && (
          <button
            type="button"
            title={problemTitle}
            onClick={() => {
              const first = lintErrors[0]
              if (first) requestReveal(fileName, first.line)
            }}
            className={
              lintErrors.length === 0
                ? 'text-[#7fd06f] cursor-default'
                : 'text-[#ff9a8a] hover:text-[#ffc0b5] cursor-pointer'
            }
          >
            {lintErrors.length === 0
              ? '✓ 0 problems'
              : `✕ ${lintErrors.length} problem${lintErrors.length === 1 ? '' : 's'}`}
          </button>
        )}
        <span className="mono">Ln {cursorLine}, Col {cursorColumn}</span>
        <span>MIPS  ·  UTF-8  ·  Spaces: 4</span>
      </div>
    </footer>
  )
}
