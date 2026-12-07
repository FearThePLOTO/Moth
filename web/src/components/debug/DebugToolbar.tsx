import { Play, Square, RotateCcw, StepForward, ArrowDown, ArrowUp, Circle, Bug, X } from 'lucide-react'
import type { ReactNode } from 'react'
import { useMothStore } from '../../store/useMothStore'
import type { CommandId, CommandRegistry } from '../../lib/commands'

export function DebugToolbar({ registry }: { registry: CommandRegistry }) {
  const toggleDebugSection = useMothStore((s) => s.toggleDebugSection)
  const programInput = useMothStore((s) => s.programInput)
  const setProgramInput = useMothStore((s) => s.setProgramInput)
  const waitingForInput = useMothStore((s) => s.waitingForInput)
  const inputService = useMothStore((s) => s.inputService)
  const pendingInput = useMothStore((s) => s.pendingInput)
  const setPendingInput = useMothStore((s) => s.setPendingInput)
  const submitInput = useMothStore((s) => s.submitInput)
  const bridgeReady = useMothStore((s) => s.bridgeReady)
  const inputLabel = inputService === 5 ? 'an integer' : inputService === 8 ? 'a line of text' : inputService === 12 ? 'a character' : 'a value'

  const btnBase =
    'px-2.5 py-1.5 rounded-md border text-[12px] flex items-center gap-1.5 transition-colors disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:border-[var(--line)]'

  const renderBtn = (id: CommandId, label: string, icon: ReactNode, primary = false) => {
    const cmd = registry.get(id)
    const enabled = !!cmd?.enabled
    const title = cmd?.shortcut ? `${cmd.label} (${cmd.shortcut})` : cmd?.label
    return (
      <button
        key={id}
        disabled={!enabled}
        onClick={() => registry.run(id)}
        title={title}
        className={
          btnBase +
          (primary
            ? ' text-[var(--green)] border-[var(--green-line-2)] bg-[var(--green-bg)] hover:bg-[var(--green-bg-2)] disabled:text-[var(--muted)] disabled:bg-[var(--hover)]'
            : ' border-[var(--line)] bg-[var(--hover)] text-[var(--muted)] hover:text-[var(--text)] hover:border-[var(--green-line-4)]')
        }
      >
        {icon}
        {label}
        {cmd?.shortcut && <span className="mono text-[10px] text-[var(--muted)]">{cmd.shortcut}</span>}
      </button>
    )
  }

  return (
    <div className="p-3 border-b border-[var(--line)] space-y-3">
      <div className="flex items-center justify-between">
        <div className="text-[11px] tracking-[0.1em] text-[var(--muted)]">RUN & DEBUG</div>
        <div className="flex items-center gap-2">
          <button onClick={toggleDebugSection} title="Close debug section" className="text-[var(--muted)] hover:text-[var(--text)]">
            <X size={14} />
          </button>
        </div>
      </div>

      {waitingForInput && (
        <div className="rounded-md border border-[var(--green-line)] bg-[var(--green-bg)] p-2">
          <div className="text-[11px] text-[var(--green-text-2)] mb-1.5">
            Program is waiting for {inputLabel}:
          </div>
          <div className="flex items-center gap-1.5">
            <input
              autoFocus
              value={pendingInput}
              onChange={(e) => setPendingInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') submitInput() }}
              placeholder="Type a value, then Enter"
              className="flex-1 min-w-0 mono text-[12px] bg-[var(--surface)] border border-[var(--line)] rounded px-2 py-1.5 text-[var(--text)] placeholder:text-[var(--muted-3)] focus:outline-none focus:border-[var(--green-strong)]"
            />
            <button
              onClick={submitInput}
              className="px-2.5 py-1.5 rounded-md border text-[12px] text-[var(--green)] border-[var(--green-line-2)] bg-[var(--green-bg)] hover:bg-[var(--green-bg-2)]"
            >
              Send
            </button>
          </div>
        </div>
      )}

      {/* RUN group */}
      <div>
        <div className="text-[10px] tracking-[0.12em] text-[var(--muted)] mb-1.5">RUN</div>
        <div className="flex flex-wrap gap-2">
          {renderBtn('run.run', 'Run', <Play size={13} fill="currentColor" />, true)}
          {renderBtn('run.stop', 'Stop', <Square size={12} />)}
          {renderBtn('run.restart', 'Restart', <RotateCcw size={13} />)}
        </div>
      </div>

      {/* DEBUG group — dedicated section, separate from Run */}
      <div className="rounded-lg border border-[var(--green-line)] bg-[var(--green-bg-3)] p-2.5">
        <div className="flex items-center gap-1.5 text-[10px] tracking-[0.12em] text-[var(--accent)] mb-2">
          <Bug size={12} />
          <span>DEBUG</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {renderBtn('debug.stepOver', 'Step Over', <StepForward size={13} />)}
          {renderBtn('debug.stepInto', 'Step Into', <ArrowDown size={13} />)}
          {renderBtn('debug.stepOut', 'Step Out', <ArrowUp size={13} />)}
          {renderBtn('debug.toggleBreakpoint', 'Breakpoint', <Circle size={11} fill="currentColor" />)}
        </div>
        {!bridgeReady && (
          <div className="text-[10px] text-[var(--muted)] mt-2">
            Step Into / Step Out are available in the desktop build.
          </div>
        )}
      </div>

      {/* PROGRAM INPUT group — values consumed by read syscalls */}
      <div>
        <div className="text-[10px] tracking-[0.12em] text-[var(--muted)] mb-1.5">PROGRAM INPUT</div>
        <textarea
          disabled={waitingForInput}
          value={programInput}
          onChange={(e) => setProgramInput(e.target.value)}
          rows={2}
          spellCheck={false}
          placeholder="Values for read syscalls, space-separated — e.g. 7 hello"
          className="w-full mono text-[12px] bg-[var(--surface)] border border-[var(--line)] rounded-md px-2 py-1.5 text-[var(--text)] placeholder:text-[var(--muted-3)] focus:outline-none focus:border-[var(--green-strong)] resize-y"
        />
        <div className="text-[10px] text-[var(--muted)] mt-1">
          Applied on the next Assemble / Run.
        </div>
      </div>
    </div>
  )
}
