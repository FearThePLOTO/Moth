import { useEffect, useRef } from 'react'
import { X, Maximize2, Minimize2 } from 'lucide-react'
import { useMothStore, type TerminalTab } from '../../store/useMothStore'

const TABS: TerminalTab[] = ['TERMINAL', 'PROBLEMS', 'DEBUG CONSOLE']

export function TerminalPanel({ height = 190, maximized = false }: { height?: number; maximized?: boolean }) {
  const lines = useMothStore((s) => s.consoleLines)
  const toggleTerminal = useMothStore((s) => s.toggleTerminal)
  const toggleTerminalMax = useMothStore((s) => s.toggleTerminalMax)
  const waitingForInput = useMothStore((s) => s.waitingForInput)
  const inputService = useMothStore((s) => s.inputService)
  const pendingInput = useMothStore((s) => s.pendingInput)
  const setPendingInput = useMothStore((s) => s.setPendingInput)
  const submitInput = useMothStore((s) => s.submitInput)
  const bridgeReady = useMothStore((s) => s.bridgeReady)
  const lintErrors = useMothStore((s) => s.lintErrors)
  const fileName = useMothStore((s) => s.fileName)
  const requestReveal = useMothStore((s) => s.requestReveal)
  const tab = useMothStore((s) => s.terminalTab)
  const setTab = useMothStore((s) => s.setTerminalTab)
  const inputLabel = inputService === 5 ? 'integer' : inputService === 8 ? 'text' : inputService === 12 ? 'character' : 'value'
  const ref = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (ref.current) ref.current.scrollTop = ref.current.scrollHeight
  }, [lines, tab])

  // Engine trace lines look like "[0x00400000] li $v0, 4"; debugger events are
  // the run/step/breakpoint/assemble messages. The Debug Console shows those,
  // while the Terminal keeps program I/O and file messages.
  const isTrace = (line: string) => /^\[0x[0-9a-f]+\]/.test(line)
  const isDebugEvent = (line: string) =>
    /^(Breakpoint |State reset\.|Program finished\.|Run complete\.|Running\.\.\.|Stopping\.\.\.|Paused\.|Assemble failed|Line \d+:|Error:)/.test(line)
  const terminalLines = lines.filter((line) => !isTrace(line))
  const debugLines = lines.filter((line) => isTrace(line) || isDebugEvent(line))
  const visible =
    tab === 'DEBUG CONSOLE'
      ? (debugLines.length ? debugLines : ['Run or step the program to see the execution trace.'])
      : tab === 'PROBLEMS'
        ? []
        : (terminalLines.length ? terminalLines : ['Program output appears here.'])

  return (
    <section style={{ height: maximized ? '100%' : height }} className={`border-t border-[var(--line)] bg-[#0d0f0f] flex flex-col min-h-0 ${maximized ? 'flex-1' : 'shrink-0'}`}>
      <div className="h-[34px] border-b border-[var(--line)] flex items-center gap-1 px-3 text-[12px]" role="tablist" aria-label="Output panel">
        {TABS.map((t) => {
          const active = tab === t
          return (
            <button
              key={t}
              role="tab"
              aria-selected={active}
              onClick={() => setTab(t)}
              className={`relative h-full px-3 border-b-2 rounded-t-[4px] transition-colors ${
                active
                  ? 'text-[var(--accent)] bg-[var(--accent-soft)] border-[var(--accent)] font-medium'
                  : 'text-[var(--muted)] border-transparent hover:text-[var(--text)] hover:bg-[#141717]'
              }`}
            >
              {t}
              {t === 'PROBLEMS' && lintErrors.length > 0 && (
                <span
                  className={`ml-1.5 inline-flex items-center justify-center min-w-[16px] h-[16px] px-1 rounded-full text-[10px] leading-none ${
                    active ? 'bg-[var(--red)] text-[#0d0f0f]' : 'bg-[#3a2222] text-[var(--red)]'
                  }`}
                >
                  {lintErrors.length}
                </span>
              )}
            </button>
          )
        })}
        <span className="ml-auto text-[10px] text-[#7f8a86] mono">{bridgeReady ? 'moth desktop' : 'moth demo'}</span>
        <button onClick={toggleTerminalMax} title={maximized ? 'Restore panel size' : 'Maximize panel'} className="ml-2 text-[var(--muted)] hover:text-[var(--text)]">
          {maximized ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
        </button>
        <button onClick={toggleTerminal} title="Close panel" className="ml-1 text-[var(--muted)] hover:text-[var(--text)]">
          <X size={14} />
        </button>
      </div>
      <div ref={ref} className="flex-1 min-h-0 overflow-auto p-3 mono text-[12px] leading-6">
        {tab === 'PROBLEMS' ? (
          lintErrors.length > 0 ? (
            lintErrors.map((error, i) => (
              <button
                key={`${error.line}:${error.column}:${i}`}
                type="button"
                onClick={() => requestReveal(fileName, error.line)}
                title="Jump to this line"
                className="block w-full text-left text-[var(--red)] hover:text-[#ffc0b5] hover:underline"
              >
                Line {error.line}, Col {error.column}: {error.message}
              </button>
            ))
          ) : (
            <div className="text-[var(--muted)]">No problems detected.</div>
          )
        ) : (
          visible.map((line, i) => {
            const isOut = line.startsWith('>')
            const isErr = line.toLowerCase().includes('error')
            const isPc = line.startsWith('[')
            return (
              <div key={i} className={isOut ? 'text-[var(--green)]' : isErr ? 'text-[var(--red)]' : isPc ? 'text-[#cfd6d1]' : 'text-[var(--muted)]'}>
                {isOut ? line : isPc ? line : <><span className="text-[#55605c] mr-2">$</span>{line}</>}
              </div>
            )
          })
        )}
      </div>
      {waitingForInput && (
        <form
          onSubmit={(e) => { e.preventDefault(); submitInput() }}
          className="border-t border-[var(--line)] shrink-0 flex items-center gap-2 px-3 h-[38px] bg-[#0d0f0f]"
        >
          <span className="mono text-[12px] text-[var(--accent)]">&gt;</span>
          <span className="mono text-[11px] text-[var(--muted)] shrink-0">Enter {inputLabel}:</span>
          <input
            autoFocus
            value={pendingInput}
            onChange={(e) => setPendingInput(e.target.value)}
            placeholder="Type a value, then Enter"
            className="flex-1 min-w-0 mono text-[12px] bg-transparent text-[var(--text)] placeholder:text-[#55605c] focus:outline-none"
          />
          <button
            type="submit"
            className="px-2.5 py-1 rounded-md border text-[12px] text-[var(--green)] border-[#2f4a30] bg-[#121a13] hover:bg-[#182418] shrink-0"
          >
            Send
          </button>
        </form>
      )}
    </section>
  )
}
