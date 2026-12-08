import { useRef, useState } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { useMothStore } from '../../store/useMothStore'
import { formatHex } from '../../lib/machineDefaults'
import type { RegisterName, ValueFormat } from '../../types/moth'

type RegItem = { name: RegisterName; meaning: string }

const groups: { id: string; label: string; items: RegItem[] }[] = [
  { id: 'zero', label: 'Zero / AT', items: [
    { name: '$zero', meaning: 'always 0' },
    { name: '$at', meaning: 'assembler temp' },
  ] },
  { id: 'args', label: 'Arguments', items: [
    { name: '$a0', meaning: 'argument 1' },
    { name: '$a1', meaning: 'argument 2' },
    { name: '$a2', meaning: 'argument 3' },
    { name: '$a3', meaning: 'argument 4' },
  ] },
  { id: 'ret', label: 'Return values', items: [
    { name: '$v0', meaning: 'return value / syscall #' },
    { name: '$v1', meaning: 'return value 2' },
  ] },
  { id: 'temp', label: 'Temporaries', items: [
    { name: '$t0', meaning: 'temp 0' }, { name: '$t1', meaning: 'temp 1' },
    { name: '$t2', meaning: 'temp 2' }, { name: '$t3', meaning: 'temp 3' },
    { name: '$t4', meaning: 'temp 4' }, { name: '$t5', meaning: 'temp 5' },
    { name: '$t6', meaning: 'temp 6' }, { name: '$t7', meaning: 'temp 7' },
    { name: '$t8', meaning: 'temp 8' }, { name: '$t9', meaning: 'temp 9' },
  ] },
  { id: 'saved', label: 'Saved', items: [
    { name: '$s0', meaning: 'saved 0' }, { name: '$s1', meaning: 'saved 1' },
    { name: '$s2', meaning: 'saved 2' }, { name: '$s3', meaning: 'saved 3' },
    { name: '$s4', meaning: 'saved 4' }, { name: '$s5', meaning: 'saved 5' },
    { name: '$s6', meaning: 'saved 6' }, { name: '$s7', meaning: 'saved 7' },
  ] },
  { id: 'stack', label: 'Stack & Link', items: [
    { name: '$sp', meaning: 'stack pointer' },
    { name: '$ra', meaning: 'return address' },
  ] },
]

function formatValue(v: number, format: ValueFormat): string {
  if (format === 'dec') return (v >>> 0).toString(10)
  if (format === 'bin') return (v >>> 0).toString(2).padStart(32, '0').replace(/(.{4})/g, '$1 ').trim()
  return formatHex(v)
}

export function RegistersPanel({ format }: { format: ValueFormat }) {
  const registers = useMothStore((s) => s.registers)
  const changedRegs = useMothStore((s) => s.changedRegs)
  const setStatusMessage = useMothStore((s) => s.setStatusMessage)
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})
  const timerRef = useRef<number | null>(null)

  const copyValue = (label: string, value: number) => {
    const text = formatValue(value, format)
    try { void navigator.clipboard?.writeText(text) } catch { /* clipboard unavailable */ }
    setStatusMessage(`Copied ${label} = ${text}`)
    if (timerRef.current) window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => setStatusMessage(null), 2200)
  }

  const pcChanged = changedRegs.includes('PC')
  const changedNonPc = changedRegs.filter((r) => r !== 'PC').length

  const renderRow = (item: RegItem) => {
    const value = registers[item.name]
    const changed = changedRegs.includes(item.name)
    const isZero = value === 0
    return (
      <button
        key={item.name}
        onClick={() => copyValue(item.name, value)}
        title={`${item.name} — ${item.meaning} · hex ${formatHex(value)} · dec ${value >>> 0} (click to copy)`}
        className={`w-full grid grid-cols-[52px_minmax(0,1fr)_auto] items-center gap-2 px-2 py-[5px] rounded text-left hover:bg-[var(--hover)] ${
          changed ? 'bg-[rgba(215,196,107,0.07)] shadow-[inset_2px_0_0_var(--yellow)]' : ''
        }`}
      >
        <span className={`mono text-[11px] ${changed ? 'text-[var(--yellow)]' : 'text-[var(--text-soft)]'}`}>{item.name}</span>
        <span className="text-[10px] text-[var(--muted)] truncate">{item.meaning}</span>
        <span
          key={`${item.name}-${value}-${format}`}
          className={`mono tabular-nums text-right ${format === 'bin' ? 'text-[10px]' : 'text-[11px]'} ${
            changed ? 'text-[var(--yellow-bright)] moth-value-flash px-0.5' : isZero ? 'text-[var(--muted-2)]' : 'text-[var(--text-1)]'
          }`}
        >
          {formatValue(value, format)}
        </span>
      </button>
    )
  }

  return (
    <div className="min-h-0 h-full flex flex-col">
      {/* PC strip — PC is special, not buried in the grid */}
      <button
        onClick={() => copyValue('PC', registers.PC)}
        title="Program Counter — next instruction address (click to copy)"
        className="mx-3 mt-3 mb-1 flex items-center justify-between gap-2 rounded-md border border-[var(--green-line)] bg-[var(--green-bg)] px-2.5 py-2 text-left hover:bg-[var(--green-bg-6)] shrink-0"
      >
        <span className="flex items-center gap-2 min-w-0">
          <span className={`w-2 h-2 rounded-full shrink-0 ${pcChanged ? 'bg-[var(--yellow)]' : 'bg-[var(--accent)]'}`} />
          <span className="mono text-[12px] text-[var(--green)]">PC</span>
          <span className="text-[10px] text-[var(--muted)] truncate">program counter</span>
        </span>
        <span
          key={`PC-${registers.PC}-${format}`}
          className={`mono tabular-nums text-[12px] ${pcChanged ? 'text-[var(--yellow-bright)] moth-value-flash px-0.5' : 'text-[var(--text-1)]'}`}
        >
          {formatValue(registers.PC, format)}
        </span>
      </button>

      <div className="px-3 py-1 text-[10px] text-[var(--muted)] shrink-0">
        {changedNonPc ? `${changedNonPc} register${changedNonPc === 1 ? '' : 's'} changed:` : 'no changes yet'}
        {changedNonPc > 0 && <span className="text-[var(--yellow-bright)]"> {changedRegs.filter((r) => r !== 'PC').join(' ')}</span>}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-2 pb-2">
        {groups.map((g) => {
          const isCollapsed = !!collapsed[g.id]
          const nonZero = g.items.filter((i) => registers[i.name] !== 0).length
          return (
            <div key={g.id} className="mb-1">
              <button
                onClick={() => setCollapsed((c) => ({ ...c, [g.id]: !c[g.id] }))}
                className="w-full flex items-center gap-1.5 px-1.5 py-1.5 rounded text-left hover:bg-[var(--hover)]"
                title={isCollapsed ? `Expand ${g.label}` : `Collapse ${g.label}`}
              >
                {isCollapsed ? <ChevronRight size={13} className="text-[var(--muted)]" /> : <ChevronDown size={13} className="text-[var(--muted)]" />}
                <span className="text-[10px] tracking-[0.1em] text-[var(--muted)]">{g.label}</span>
                {nonZero > 0 && (
                  <span className="ml-auto text-[9px] mono rounded-full bg-[var(--green-bg-5)] text-[var(--accent)] px-1.5 py-px">{nonZero} nonzero</span>
                )}
              </button>
              {!isCollapsed && <div>{g.items.map(renderRow)}</div>}
            </div>
          )
        })}
      </div>
    </div>
  )
}
