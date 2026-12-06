import { useEffect, useRef, useState } from 'react'
import { X, Maximize2, Minimize2 } from 'lucide-react'
import { useMothStore } from '../../store/useMothStore'
import { bridgeAvailable } from '../../lib/mothBridge'

type Tab = 'TERMINAL' | 'OUTPUT' | 'PROBLEMS' | 'DEBUG CONSOLE'

export function TerminalPanel({ height = 190, maximized = false }: { height?: number; maximized?: boolean }) {
  const lines = useMothStore((s) => s.consoleLines)
  const toggleTerminal = useMothStore((s) => s.toggleTerminal)
  const toggleTerminalMax = useMothStore((s) => s.toggleTerminalMax)
  const waitingForInput = useMothStore((s) => s.waitingForInput)
  const inputService = useMothStore((s) => s.inputService)
  const pendingInput = useMothStore((s) => s.pendingInput)
  const setPendingInput = useMothStore((s) => s.setPendingInput)
  const submitInput = useMothStore((s) => s.submitInput)
  const inputLabel = inputService === 5 ? 'integer' : inputService === 8 ? 'text' : inputService === 12 ? 'character' : 'value'
  const [tab, setTab] = useState<Tab>('TERMINAL')
  const ref = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (ref.current) ref.current.scrollTop = ref.current.scrollHeight
  }, [lines, tab])

  const outputLines = lines.filter((l) => l.startsWith('>') || l.toLowerCase().includes('output'))
  const problemLines = lines.filter((l) => l.toLowerCase().includes('error') || l.toLowerCase().includes('warning'))
  const visible =
    tab === 'OUTPUT' ? (outputLines.length ? outputLines : ['No output yet.']) :
    tab === 'PROBLEMS' ? (problemLines.length ? problemLines : ['No problems detected.']) :
    lines

  return (
    <section style={{ height: maximized ? '100%' : height }} className={`border-t border-[var(--line)] bg-[#0d0f0f] flex flex-col min-h-0 ${maximized ? 'flex-1' : 'shrink-0'}`}>
      <div className="h-[34px] border-b border-[var(--line)] flex items-center gap-4 px-3 text-[12px]">
        {(['TERMINAL', 'OUTPUT', 'PROBLEMS', 'DEBUG CONSOLE'] as Tab[]).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`py-2 border-b ${tab === t ? 'text-[var(--text)] border-[var(--accent)]' : 'text-[var(--muted)] border-transparent hover:text-[var(--text)]'}`}
          >
            {t}
          </button>
        ))}
        <span className="ml-auto text-[10px] text-[#7f8a86] mono">{bridgeAvailable() ? 'moth desktop' : 'moth demo'}</span>
        <button onClick={toggleTerminalMax} title={maximized ? 'Restore panel size' : 'Maximize panel'} className="ml-2 text-[var(--muted)] hover:text-[var(--text)]">
          {maximized ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
        </button>
        <button onClick={toggleTerminal} title="Close panel" className="ml-1 text-[var(--muted)] hover:text-[var(--text)]">
          <X size={14} />
        </button>
      </div>
      <div ref={ref} className="flex-1 min-h-0 overflow-auto p-3 mono text-[12px] leading-6">
        {visible.map((line, i) => {
          const isOut = line.startsWith('>')
          const isErr = line.toLowerCase().includes('error')
          const isPc = line.startsWith('[')
          return (
            <div key={i} className={isOut ? 'text-[var(--green)]' : isErr ? 'text-[var(--red)]' : isPc ? 'text-[#cfd6d1]' : 'text-[var(--muted)]'}>
              {isOut ? line : isPc ? line : <><span className="text-[#55605c] mr-2">$</span>{line}</>}
            </div>
          )
        })}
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
