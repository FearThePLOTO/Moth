import { useMothStore } from '../../store/useMothStore'
import { formatHex } from '../../lib/machineDefaults'

export function ExecutionState() {
  const pc = useMothStore((s) => s.pc)
  const currentInstruction = useMothStore((s) => s.currentInstruction)
  const currentLine = useMothStore((s) => s.currentLine)
  const cycles = useMothStore((s) => s.cycles)
  const stepIndex = useMothStore((s) => s.stepIndex)

  const chip = (label: string, value: string, opts?: { accent?: boolean; title?: string; grow?: boolean }) => (
    <span
      title={opts?.title}
      className={`flex items-baseline gap-1.5 rounded-md border px-2 py-1 min-w-0 ${
        opts?.accent ? 'border-[var(--green-line)] bg-[var(--green-bg)]' : 'border-[var(--line)] bg-[var(--panel-alt)]'
      } ${opts?.grow ? 'flex-1' : ''}`}
    >
      <span className="text-[9px] tracking-[0.08em] text-[var(--muted)] shrink-0">{label}</span>
      <span className={`mono tabular-nums text-[11px] truncate ${opts?.accent ? 'text-[var(--green)]' : 'text-[var(--text-1)]'}`}>
        {value}
      </span>
    </span>
  )

  return (
    <div className="px-3 pt-2.5 pb-3 border-b border-[var(--line)]">
      <div className="flex flex-wrap gap-1.5">
        {chip('PC', formatHex(pc), { accent: true, title: 'Program Counter' })}
        {chip('INSTR', currentInstruction, { grow: true, title: currentInstruction })}
        {chip('LINE', currentLine ? String(currentLine) : '-')}
        {chip('STEP', String(stepIndex))}
        {chip('CYCLES', String(cycles))}
      </div>
    </div>
  )
}
