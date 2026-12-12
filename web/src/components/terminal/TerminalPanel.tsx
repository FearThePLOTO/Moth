import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { X, Maximize2, Minimize2, Copy, Eraser } from 'lucide-react'
import { getProblems, useMothStore, type TerminalTab } from '../../store/useMothStore'
import type { ProblemEntry } from '../../lib/mothBridge'

const TABS: TerminalTab[] = ['TERMINAL', 'PROBLEMS', 'DEBUG CONSOLE']

// Program output is stored with a `> ` marker and typed input with `< `.
// `<> ` is input typed while the program's prompt line was still open, so it
// belongs on the end of that prompt instead of a new line.
// The terminal shows output as plain text and input as a `>` prompt line.
const displayLine = (line: string) =>
  line.startsWith('> ')
    ? line.slice(2)
    : line.startsWith('<> ')
      ? `> ${line.slice(3)}`
      : line.startsWith('< ')
        ? `> ${line.slice(2)}`
        : line

// Engine trace lines look like "[0x00400000] li $v0, 4"; debugger events are
// the run/step/breakpoint/assemble messages.
const isTrace = (line: string) => /^\[0x[0-9a-f]+\]/.test(line)
const isDebugEvent = (line: string) =>
  /^(Breakpoint |State reset\.|Program finished\.|Run complete\.|Running\.\.\.|Stopping\.\.\.|Paused\.|Assemble failed|Source changed|Line \d+:|Error:)/.test(line)

export function TerminalPanel({ height = 110, maximized = false }: { height?: number; maximized?: boolean }) {
  const lines = useMothStore((s) => s.consoleLines)
  const outputOpen = useMothStore((s) => s.outputOpen)
  const toggleTerminal = useMothStore((s) => s.toggleTerminal)
  const toggleTerminalMax = useMothStore((s) => s.toggleTerminalMax)
  const waitingForInput = useMothStore((s) => s.waitingForInput)
  const pendingInput = useMothStore((s) => s.pendingInput)
  const setPendingInput = useMothStore((s) => s.setPendingInput)
  const submitInput = useMothStore((s) => s.submitInput)
  const lintErrors = useMothStore((s) => s.lintErrors)
  const runtimeError = useMothStore((s) => s.runtimeError)
  const problems = getProblems({ lintErrors, runtimeError })
  const formatProblem = (error: ProblemEntry) =>
    error.line === null ? error.message : `Line ${error.line}, Col ${error.column}: ${error.message}`
  const [problemFilter, setProblemFilter] = useState('')
  const filterQuery = problemFilter.trim().toLowerCase()
  const filteredProblems = filterQuery
    ? problems.filter((error) => formatProblem(error).toLowerCase().includes(filterQuery))
    : problems
  const fileName = useMothStore((s) => s.fileName)
  const requestReveal = useMothStore((s) => s.requestReveal)
  const tab = useMothStore((s) => s.terminalTab)
  const setTab = useMothStore((s) => s.setTerminalTab)
  const ref = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    if (ref.current) ref.current.scrollTop = ref.current.scrollHeight
  }, [lines, tab, waitingForInput])

  useEffect(() => {
    if (!waitingForInput) return
    setTab('TERMINAL')
    // Focus after the input renders.
    requestAnimationFrame(() => inputRef.current?.focus())
  }, [waitingForInput, setTab])

  const terminalLines = lines.filter((line) => !isTrace(line))
  const debugLines = lines.filter((line) => isTrace(line) || isDebugEvent(line))
  const visible =
    tab === 'DEBUG CONSOLE'
      ? debugLines
      : tab === 'PROBLEMS'
        ? []
        : terminalLines

  // Fold inline input echoes back onto the prompt line they answered.
  const rows: { line: string; inline?: string }[] = []
  for (const line of visible) {
    if (line.startsWith('<> ')) {
      if (rows.length > 0) rows[rows.length - 1].inline = line.slice(3)
      else rows.push({ line: `< ${line.slice(3)}` })
    } else {
      rows.push({ line })
    }
  }
  // A waiting prompt sits at the cursor. If the program printed that line
  // without a newline, the input goes on the same line.
  const inlineWaitRow =
    tab === 'TERMINAL' && waitingForInput && outputOpen &&
    rows.length > 0 && rows[rows.length - 1].line.startsWith('> ')
      ? rows.length - 1
      : -1

  // Clear only the view on screen so the terminal and debug console keep
  // their own history.
  const clearView = () => {
    if (tab === 'PROBLEMS') return
    useMothStore.setState((s) => ({
      consoleLines:
        tab === 'DEBUG CONSOLE'
          ? s.consoleLines.filter((line) => !isTrace(line) && !isDebugEvent(line))
          : s.consoleLines.filter(isTrace),
      outputOpen: false,
    }))
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.ctrlKey && e.key.toLowerCase() === 'l') {
      e.preventDefault()
      clearView()
    }
  }

  const copyPanel = () => {
    const text =
      tab === 'PROBLEMS'
        ? filteredProblems.map((error) => formatProblem(error)).join('\n')
        : tab === 'DEBUG CONSOLE'
          ? debugLines.join('\n')
          : terminalLines.map(displayLine).join('\n')
    if (!text) {
      return
    }
    try { void navigator.clipboard?.writeText(text) } catch { /* clipboard unavailable */ }
  }

  return (
    <section
      style={{ height: maximized ? '100%' : height }}
      onKeyDown={onKeyDown}
      className={`bg-[var(--surface)] flex flex-col min-h-0 ${maximized ? 'flex-1' : 'shrink-0'}`}
    >
      <div className="h-[34px] border-b border-[var(--line)] moth-toolbar flex items-center gap-1 px-3 text-[12px]" role="tablist" aria-label="Output panel">
        {TABS.map((t) => {
          const active = tab === t
          return (
            <button
              key={t}
              role="tab"
              aria-selected={active}
              onClick={() => setTab(t)}
              className={`relative h-full px-3 border-b rounded-t-[4px] transition-colors ${
                active
                  ? 'text-[var(--accent)] bg-[var(--surface-2)] border-[var(--green-line-3)] font-medium'
                  : 'text-[var(--muted)] border-transparent hover:text-[var(--text)] hover:bg-[var(--hover)]'
              }`}
            >
              {t}
              {t === 'PROBLEMS' && problems.length > 0 && (
                <span
                  className={`ml-1.5 inline-flex items-center justify-center min-w-[16px] h-[16px] px-1 rounded-full text-[10px] leading-none ${
                    active ? 'bg-[var(--red)] text-[var(--surface)]' : 'bg-[var(--red-bg)] text-[var(--red)]'
                  }`}
                >
                  {problems.length}
                </span>
              )}
            </button>
          )
        })}
        <button onClick={copyPanel} title={`Copy ${tab} content`} className="ml-auto text-[var(--muted)] hover:text-[var(--text)]">
          <Copy size={13} />
        </button>
        {tab !== 'PROBLEMS' && (
          <button onClick={clearView} title={`Clear ${tab} (Ctrl+L)`} aria-label={`Clear ${tab}`} className="ml-1 text-[var(--muted)] hover:text-[var(--text)]">
            <Eraser size={13} />
          </button>
        )}
        <button onClick={toggleTerminalMax} title={maximized ? 'Restore panel size' : 'Maximize panel'} className="ml-1 text-[var(--muted)] hover:text-[var(--text)]">
          {maximized ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
        </button>
        <button onClick={toggleTerminal} title="Close panel" className="ml-1 text-[var(--muted)] hover:text-[var(--text)]">
          <X size={14} />
        </button>
      </div>
      <div
        ref={ref}
        tabIndex={-1}
        onMouseDown={(e) => {
          // Ctrl+L is bound to this section, so the transcript must be able to
          // take focus when clicked. Waiting input keeps the caret in the field.
          if ((e.target as HTMLElement).closest('input, button, a')) return
          const target = waitingForInput ? inputRef.current : ref.current
          target?.focus()
        }}
        className="flex-1 min-h-0 overflow-auto p-3 mono text-[12px] leading-6 outline-none"
      >
        {tab === 'PROBLEMS' ? (
          problems.length > 0 ? (
            <>
              <input
                value={problemFilter}
                onChange={(e) => setProblemFilter(e.target.value)}
                placeholder="Filter"
                aria-label="Filter problems"
                className="mb-2 w-full bg-[var(--surface-2)] border border-[var(--line)] rounded px-2 py-1 text-[11px] text-[var(--text)] outline-none"
              />
              {filteredProblems.map((error, i) => {
                if (error.line === null) {
                  return (
                    <div
                      key={`${error.line}:${error.column}:${error.length}:${i}`}
                      title={error.address !== undefined ? `0x${error.address.toString(16).padStart(8, '0')}` : undefined}
                      className="text-[var(--red)]"
                    >
                      {formatProblem(error)}
                    </div>
                  )
                }
                const line = error.line
                return (
                  <button
                    key={`${line}:${error.column}:${error.length}:${i}`}
                    type="button"
                    onClick={() => requestReveal(fileName, line, error.column)}
                    className="block w-full text-left text-[var(--red)] hover:text-[var(--red-bright-2)] hover:underline"
                  >
                    {formatProblem(error)}
                  </button>
                )
              })}
            </>
          ) : (
            <></>
          )
        ) : (
          <>
            {rows.map((row, i) => {
              const line = row.line
              const isOut = line.startsWith('> ')
              const isIn = line.startsWith('< ')
              const isErr = !isOut && !isIn && line.toLowerCase().includes('error')
              const inlineWait = i === inlineWaitRow
              return (
                <div
                  key={i}
                  className={`${row.inline !== undefined || inlineWait ? 'flex items-baseline ' : ''}whitespace-pre-wrap ${
                    isIn
                      ? 'text-[var(--green)]'
                      : isOut
                        ? 'text-[var(--text-soft)]'
                        : isTrace(line)
                          ? 'text-[var(--text-soft)]'
                          : isErr
                            ? 'text-[var(--red)]'
                            : 'text-[var(--muted)]'
                  }`}
                >
                  <span className={row.inline !== undefined || inlineWait ? 'min-w-0 whitespace-pre-wrap' : undefined}>
                    {isOut ? line.slice(2) || ' ' : isIn ? `> ${line.slice(2)}` : line}
                    {row.inline !== undefined && <span className="text-[var(--green)]">&gt; {row.inline}</span>}
                  </span>
                  {inlineWait && (
                    <form
                      onSubmit={(e) => { e.preventDefault(); submitInput() }}
                      className="flex-1 min-w-[6rem] flex items-baseline"
                    >
                      <span aria-hidden className="text-[var(--green)]">&gt;</span>
                      <input
                        ref={inputRef}
                        autoFocus
                        value={pendingInput}
                        onChange={(e) => setPendingInput(e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); submitInput() } }}
                        aria-label="Terminal input"
                        autoComplete="off"
                        spellCheck={false}
                        className="flex-1 min-w-0 bg-transparent border-0 outline-none mono text-[12px] text-[var(--text)] caret-[var(--green)]"
                      />
                    </form>
                  )}
                </div>
              )
            })}
            {tab === 'TERMINAL' && waitingForInput && inlineWaitRow === -1 && (
              <form
                onSubmit={(e) => { e.preventDefault(); submitInput() }}
                className="flex items-center gap-2"
              >
                <span aria-hidden className="text-[var(--green)]">&gt;</span>
                <input
                  ref={inputRef}
                  autoFocus
                  value={pendingInput}
                  onChange={(e) => setPendingInput(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); submitInput() } }}
                  aria-label="Terminal input"
                  autoComplete="off"
                  spellCheck={false}
                  className="flex-1 min-w-0 bg-transparent border-0 outline-none mono text-[12px] text-[var(--text)] caret-[var(--green)]"
                />
              </form>
            )}
          </>
        )}
      </div>
    </section>
  )
}
