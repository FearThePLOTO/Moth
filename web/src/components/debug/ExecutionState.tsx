import { useMothStore } from '../../store/useMothStore'
import { formatHex } from '../../lib/machineDefaults'

export function ExecutionState() {
  const pc = useMothStore((s) => s.pc)
  const currentInstruction = useMothStore((s) => s.currentInstruction)
  const currentLine = useMothStore((s) => s.currentLine)
  const stepIndex = useMothStore((s) => s.stepIndex)
  const programInput = useMothStore((s) => s.programInput)
  const setProgramInput = useMothStore((s) => s.setProgramInput)
  const waitingForInput = useMothStore((s) => s.waitingForInput)

  const chip = (label: string, value: string, opts?: { accent?: boolean; title?: string; grow?: boolean }) => (
    <span
      title={opts?.title}
      className={`flex items-baseline gap-1.5 rounded-md border px-2 py-1 min-w-0 ${
        opts?.accent ? 'moth-segment-active border-[var(--green-line)]' : 'border-[var(--line)] bg-[var(--panel-alt)]'
      } ${opts?.grow ? 'flex-1' : ''}`}
    >
      <span className="text-[9px] tracking-[0.08em] text-[var(--muted)] shrink-0">{label}</span>
      <span className={`mono tabular-nums text-[11px] truncate ${opts?.accent ? 'text-[var(--green)]' : 'text-[var(--text-1)]'}`}>
        {value}
      </span>
    </span>
  )

  return (
    <div className="px-3 py-3 flex flex-col gap-3">
      <div className="flex flex-wrap gap-1.5">
        {chip('PC', formatHex(pc), { accent: true, title: 'Program counter' })}
        {chip('INSTR', currentInstruction, { grow: true, title: currentInstruction })}
        {chip('LINE', currentLine ? String(currentLine) : '-')}
        {chip('STEP', String(stepIndex))}
      </div>
      <textarea
        disabled={waitingForInput}
        value={programInput}
        onChange={(e) => setProgramInput(e.target.value)}
        rows={2}
        spellCheck={false}
        aria-label="Program input"
        placeholder="Program input"
        className="w-full mono text-[12px] bg-[var(--surface)] border border-[var(--line)] rounded-md px-2 py-1.5 text-[var(--text)] placeholder:text-[var(--muted-3)] focus:outline-none focus:border-[var(--green-strong)] resize-y"
      />
    </div>
  )
}
