import { useEffect, useRef, useState } from 'react'
import { X, Maximize2, Minimize2, Copy } from 'lucide-react'
import { getProblems, useMothStore, type TerminalTab } from '../../store/useMothStore'
import type { ProblemEntry } from '../../lib/mothBridge'

const TABS: TerminalTab[] = ['TERMINAL', 'PROBLEMS', 'DEBUG CONSOLE']

export function TerminalPanel({ height = 190, maximized = false }: { height?: number; maximized?: boolean }) {
  const lines = useMothStore((s) => s.consoleLines)
  const showDebugSection = useMothStore((s) => s.showDebugSection)
  const showRegsMemSection = useMothStore((s) => s.showRegsMemSection)
  const toggleTerminal = useMothStore((s) => s.toggleTerminal)
  const toggleTerminalMax = useMothStore((s) => s.toggleTerminalMax)
  const waitingForInput = useMothStore((s) => s.waitingForInput)
  const inputService = useMothStore((s) => s.inputService)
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
  const inputLabel = inputService === 5 ? 'integer' : inputService === 8 ? 'text' : inputService === 12 ? 'character' : 'value'
  const ref = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    if (ref.current) ref.current.scrollTop = ref.current.scrollHeight
  }, [lines, tab])

  useEffect(() => {
    if (!waitingForInput) return
    setTab('TERMINAL')
    // Focus after the input renders.
    requestAnimationFrame(() => inputRef.current?.focus())
  }, [waitingForInput, setTab])

  // Engine trace lines look like "[0x00400000] li $v0, 4"; debugger events are
  // the run/step/breakpoint/assemble messages. The Debug Console shows those,
  // while the Terminal keeps program I/O and file messages.
  const isTrace = (line: string) => /^\[0x[0-9a-f]+\]/.test(line)
  const isDebugEvent = (line: string) =>
    /^(Breakpoint |State reset\.|Program finished\.|Run complete\.|Running\.\.\.|Stopping\.\.\.|Paused\.|Assemble failed|Source changed|Line \d+:|Error:)/.test(line)
  const terminalLines = lines.filter((line) => !isTrace(line))
  const debugLines = lines.filter((line) => isTrace(line) || isDebugEvent(line))
  const visible =
    tab === 'DEBUG CONSOLE'
      ? debugLines
      : tab === 'PROBLEMS'
        ? []
        : terminalLines

  const copyPanel = () => {
    const text =
      tab === 'PROBLEMS'
        ? filteredProblems.map((error) => formatProblem(error)).join('\n')
        : tab === 'DEBUG CONSOLE'
          ? debugLines.join('\n')
          : terminalLines.join('\n')
    if (!text) {
      return
    }
    try { void navigator.clipboard?.writeText(text) } catch { /* clipboard unavailable */ }
  }

  return (
    <section style={{ height: maximized ? '100%' : height }} className={`bg-[var(--surface)] flex flex-col min-h-0 ${maximized ? 'flex-1' : 'shrink-0'}`}>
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
        <button onClick={toggleTerminalMax} title={maximized ? 'Restore panel size' : 'Maximize panel'} className="ml-1 text-[var(--muted)] hover:text-[var(--text)]">
          {maximized ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
        </button>
        <button onClick={toggleTerminal} title="Close panel" className="ml-1 text-[var(--muted)] hover:text-[var(--text)]">
          <X size={14} />
        </button>
      </div>
      <div ref={ref} className="flex-1 min-h-0 overflow-auto p-3 mono text-[12px] leading-6">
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
          visible.map((line, i) => {
            const isOut = line.startsWith('>')
            const isIn = line.startsWith('<')
            const isErr = line.toLowerCase().includes('error')
            const isPc = line.startsWith('[')
            return (
              <div key={i} className={isOut ? 'text-[var(--green)]' : isIn ? 'text-[var(--accent)]' : isErr ? 'text-[var(--red)]' : isPc ? 'text-[var(--text-soft)]' : 'text-[var(--muted)]'}>
                {isOut || isIn || isPc ? line : <><span className="text-[var(--muted-3)] mr-2">$</span>{line}</>}
              </div>
            )
          })
        )}
      </div>
      {waitingForInput && !showDebugSection && !showRegsMemSection && (
        <form
          onSubmit={(e) => { e.preventDefault(); submitInput() }}
          className="border-t border-[var(--line)] shrink-0 flex items-center gap-2 px-3 h-[38px] bg-[var(--bg)]"
        >
          <span className="mono text-[12px] text-[var(--cyan)]">&gt;</span>
          <span className="mono text-[11px] text-[var(--muted)] shrink-0">Input ({inputLabel})</span>
          <input
            ref={inputRef}
            autoFocus
            value={pendingInput}
            onChange={(e) => setPendingInput(e.target.value)}
            placeholder="Value"
            className="flex-1 min-w-0 mono text-[12px] bg-transparent text-[var(--text)] placeholder:text-[var(--muted-3)] focus:outline-none"
          />
          <button
            type="submit"
            className="px-2.5 py-1 rounded-md border text-[12px] text-[var(--green)] border-[var(--green-line-2)] bg-[var(--surface-2)] moth-emerald-hover hover:bg-[var(--hover)] shrink-0"
          >
            Send
          </button>
        </form>
      )}
    </section>
  )
}
