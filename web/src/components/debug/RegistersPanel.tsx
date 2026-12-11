import { useState } from 'react'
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
  { id: 'globals', label: 'Globals / Kernel', items: [
    { name: '$gp', meaning: 'global pointer' },
    { name: '$fp', meaning: 'frame pointer' },
    { name: '$k0', meaning: 'kernel 0' },
    { name: '$k1', meaning: 'kernel 1' },
  ] },
  { id: 'hilo', label: 'Hi / Lo', items: [
    { name: '$hi', meaning: 'multiply high' },
    { name: '$lo', meaning: 'multiply low' },
  ] },
]

function formatValue(v: number, format: ValueFormat): string {
  if (format === 'dec') return (v | 0).toString(10)
  if (format === 'bin') return (v >>> 0).toString(2).padStart(32, '0').replace(/(.{4})/g, '$1 ').trim()
  return formatHex(v)
}

export function RegistersPanel({ format }: { format: ValueFormat }) {
  const registers = useMothStore((s) => s.registers)
  const changedRegs = useMothStore((s) => s.changedRegs)
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})
  const [hideZero, setHideZero] = useState(false)

  const copyValue = (value: number) => {
    const text = formatValue(value, format)
    try { void navigator.clipboard?.writeText(text) } catch { /* clipboard unavailable */ }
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
        onClick={() => copyValue(value)}
        title={`${item.name}: ${item.meaning}, hex ${formatHex(value)}, dec ${value | 0}`}
        className={`w-full grid grid-cols-[52px_minmax(0,1fr)_auto] items-center gap-2 px-2 py-[5px] rounded text-left hover:bg-[var(--hover)] ${
          changed ? 'bg-[rgba(215,196,107,0.07)] shadow-[inset_2px_0_0_var(--yellow)]' : ''
        }`}
      >
        <span className={`mono text-[11px] ${changed ? 'text-[var(--yellow)]' : 'text-[var(--text-soft)]'}`}>{item.name}</span>
        <span className="text-[10px] text-[var(--muted)] truncate">{item.meaning}</span>
        <span
          key={`${item.name}-${value}-${format}`}
          className={`mono tabular-nums text-right ${format === 'bin' ? 'text-[10px]' : 'text-[11px]'} ${
            changed ? 'text-[var(--yellow-bright)] moth-value-flash px-0.5' : isZero ? 'text-[var(--muted-2)]' : 'text-[var(--cyan)]'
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
        onClick={() => copyValue(registers.PC)}
        title="Program counter"
        className="mx-3 mt-3 mb-1 flex items-center justify-between gap-2 rounded-md border border-[var(--line)] bg-[var(--surface)] px-2.5 py-2 text-left hover:bg-[var(--hover)] shrink-0"
      >
        <span className="flex items-center gap-2 min-w-0">
          <span className={`w-2 h-2 rounded-full shrink-0 ${pcChanged ? 'bg-[var(--yellow)]' : 'bg-[var(--accent)]'}`} />
          <span className="mono text-[12px] text-[var(--green)]">PC</span>
          <span className="text-[10px] text-[var(--muted)] truncate">program counter</span>
        </span>
        <span
          key={`PC-${registers.PC}-${format}`}
          className={`mono tabular-nums text-[12px] ${pcChanged ? 'text-[var(--yellow-bright)] moth-value-flash px-0.5' : 'text-[var(--cyan)]'}`}
        >
          {formatValue(registers.PC, format)}
        </span>
      </button>

      <div className="px-3 py-1 text-[10px] text-[var(--muted)] shrink-0 flex items-center justify-between gap-2">
        <span className="min-w-0 truncate">
          {changedNonPc ? `${changedNonPc} register${changedNonPc === 1 ? '' : 's'} changed:` : 'No changes yet'}
          {changedNonPc > 0 && <span className="text-[var(--yellow-bright)]"> {changedRegs.filter((r) => r !== 'PC').join(' ')}</span>}
        </span>
        <button
          type="button"
          onClick={() => setHideZero((v) => !v)}
          aria-pressed={hideZero}
          title="Hide zero registers"
          className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] ${hideZero ? 'moth-segment-active text-[var(--green-text-2)] font-semibold border-[var(--green-line-3)]' : 'text-[var(--muted)] bg-[var(--surface-2)] border-[var(--line-strong)] hover:text-[var(--text)] hover:bg-[var(--hover)]'}`}
        >
          Hide zero
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-2 pb-2">
        {groups.map((g) => {
          const isCollapsed = !!collapsed[g.id]
          const nonZero = g.items.filter((i) => registers[i.name] !== 0).length
          const visibleItems = hideZero ? g.items.filter((i) => registers[i.name] !== 0) : g.items
          if (hideZero && visibleItems.length === 0) return null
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
                  <span className="ml-auto text-[9px] mono rounded-full bg-[var(--surface-2)] text-[var(--accent)] px-1.5 py-px">{nonZero} nonzero</span>
                )}
              </button>
              {!isCollapsed && <div>{visibleItems.map(renderRow)}</div>}
            </div>
          )
        })}
      </div>
    </div>
  )
}
