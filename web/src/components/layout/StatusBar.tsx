import { isMipsFile } from '../../lib/fileTypes'
import { getProblems, useMothStore } from '../../store/useMothStore'

export function StatusBar() {
  const cursorLine = useMothStore((s) => s.cursorLine)
  const cursorColumn = useMothStore((s) => s.cursorColumn)
  const lintErrors = useMothStore((s) => s.lintErrors)
  const runtimeError = useMothStore((s) => s.runtimeError)
  const problems = getProblems({ lintErrors, runtimeError })
  const lintingEnabled = useMothStore((s) => s.editorLiveLinting)
  const bridgeReady = useMothStore((s) => s.bridgeReady)
  const fileName = useMothStore((s) => s.fileName)
  const requestReveal = useMothStore((s) => s.requestReveal)
  const isMips = isMipsFile(fileName)

  const problemTitle =
    problems.length === 0
      ? 'No problems'
      : problems
          .map((error) =>
            error.line === null
              ? error.message
              : `Line ${error.line}, Col ${error.column}: ${error.message}`,
          )
          .join('\n')

  return (
    <footer className="h-[30px] border-t border-[var(--line)] bg-[var(--bg-deep)] px-3 flex items-center justify-end text-[11px] text-[var(--muted)] gap-4 shrink-0">
      <div className="flex items-center gap-4 shrink-0">
        {bridgeReady && isMips && (problems.length > 0 || lintingEnabled) && (
          <button
            type="button"
            title={problemTitle}
            onClick={() => {
              const first = problems[0]
              if (first && first.line !== null) {
                requestReveal(fileName, first.line, first.column)
              } else {
                useMothStore.setState({ showTerminal: true, terminalTab: 'PROBLEMS' })
              }
            }}
            className={
              problems.length === 0
                ? 'text-[var(--green-muted-3)] cursor-default'
                : 'text-[var(--red-bright)] hover:text-[var(--red-bright-2)] cursor-pointer'
            }
          >
            {problems.length === 0
              ? '✓ 0 problems'
              : `✕ ${problems.length} problem${problems.length === 1 ? '' : 's'}`}
          </button>
        )}
        <span className="mono">Ln {cursorLine}, Col {cursorColumn}</span>
        <span>{isMips ? 'MIPS' : 'Plain Text'}  ·  UTF-8  ·  Spaces: 4</span>
      </div>
    </footer>
  )
}
