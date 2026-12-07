import { useEffect, useMemo, useRef, useState } from 'react'
import { useMothStore } from '../../store/useMothStore'
import { formatHex } from '../../lib/machineDefaults'
import type { MemoryRow, ValueFormat } from '../../types/moth'

type SegmentId = 'data' | 'text' | 'stack'

const segments: { id: SegmentId; label: string }[] = [
  { id: 'data', label: '.data' },
  { id: 'text', label: '.text' },
  { id: 'stack', label: '.stack' },
]

const TEXT_START = 0x00400000
const DATA_START = 0x10010000
const STACK_FLOOR = 0x7ff00000

function inSegment(address: number, segment: SegmentId): boolean {
  if (segment === 'text') return address >= TEXT_START && address < DATA_START
  if (segment === 'data') return address >= DATA_START && address < STACK_FLOOR
  return address >= STACK_FLOOR
}

function segmentForAddress(address: number): SegmentId {
  if (address >= STACK_FLOOR) return 'stack'
  if (address >= DATA_START) return 'data'
  return 'text'
}

const pointerPriority = ['$sp', '$a0', '$a1', '$a2', '$a3', '$v0', '$v1', '$at', '$s0', '$s1', '$s2', '$s3', '$s4', '$s5', '$s6', '$s7']

// MIPS memory is little-endian (matches the engine's BYTE_ORDER), so the
// first byte is the least significant one.
function wordLE(bytes: number[]): number {
  return bytes.reduce((acc, b, i) => (acc | (b << (8 * i))) >>> 0, 0)
}

function formatWord(bytes: number[], format: ValueFormat): string {
  const w = wordLE(bytes)
  if (format === 'dec') return (w >>> 0).toString(10)
  if (format === 'bin') return w.toString(2).padStart(32, '0').replace(/(.{4})/g, '$1 ').trim()
  return formatHex(w)
}

function parseAddress(input: string): number | null {
  const t = input.trim().toLowerCase()
  if (!t) return null
  const n = t.startsWith('0x') ? Number.parseInt(t, 16) : Number.parseInt(t, 10)
  return Number.isFinite(n) ? (n >>> 0) : null
}

export function MemoryPanel({ format }: { format: ValueFormat }) {
  const memory = useMothStore((s) => s.memory)
  const registers = useMothStore((s) => s.registers)
  const setStatusMessage = useMothStore((s) => s.setStatusMessage)
  const [segment, setSegment] = useState<SegmentId>('data')
  const [changedKeys, setChangedKeys] = useState<Set<string>>(new Set())
  const [jumpAddr, setJumpAddr] = useState('')
  const [focusAddress, setFocusAddress] = useState<number | null>(null)
  const prevRef = useRef<MemoryRow[] | null>(null)
  const timerRef = useRef<number | null>(null)
  const rowRefs = useRef<Record<number, HTMLTableRowElement | null>>({})

  // Highlight bytes that changed vs the previous memory snapshot.
  useEffect(() => {
    const prev = prevRef.current
    if (prev) {
      const next = new Set<string>()
      memory.forEach((row) => {
        const p = prev.find((r) => r.address === row.address)
        row.bytes.forEach((b, i) => {
          if (p && p.bytes[i] !== b) next.add(`${row.address}:${i}`)
        })
      })
      setChangedKeys(next)
    }
    prevRef.current = memory
  }, [memory])

  const copyText = (text: string, label: string) => {
    try { void navigator.clipboard?.writeText(text) } catch { /* clipboard unavailable */ }
    setStatusMessage(`Copied ${label} = ${text}`)
    if (timerRef.current) window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => setStatusMessage(null), 2200)
  }

  const pointerTag = (row: MemoryRow): string | null => {
    for (const name of pointerPriority) {
      const v = registers[name as keyof typeof registers]
      if (v >= row.address && v < row.address + Math.max(1, row.bytes.length)) return name
    }
    return null
  }

  const visibleRows = useMemo(() => memory.filter((row) => inSegment(row.address, segment)), [memory, segment])

  const jumpTo = (address: number, label: string) => {
    const seg = segmentForAddress(address)
    setSegment(seg)
    // Align to the row start (4-byte word rows).
    const rowAddr = (address & ~3) >>> 0
    setFocusAddress(rowAddr)
    setStatusMessage(`Memory: ${label} = ${formatHex(address)}`)
    if (timerRef.current) window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => setStatusMessage(null), 2200)
  }

  useEffect(() => {
    if (focusAddress === null) return
    // Try exact row, then nearest row in the same segment.
    const exact = rowRefs.current[focusAddress]
    if (exact) { exact.scrollIntoView({ block: 'center' }); return }
    const rows = visibleRows
    if (rows.length === 0) return
    let nearest = rows[0]
    for (const row of rows) {
      if (Math.abs(row.address - focusAddress) < Math.abs(nearest.address - focusAddress)) nearest = row
    }
    rowRefs.current[nearest.address]?.scrollIntoView({ block: 'center' })
  }, [focusAddress, visibleRows])

  const submitJump = () => {
    const addr = parseAddress(jumpAddr)
    if (addr === null) { setStatusMessage('Enter a hex/decimal address (e.g. 0x7FFFFFFC).'); return }
    jumpTo(addr, 'address')
  }

  return (
    <div className="p-3 min-h-0 h-full flex flex-col">
      <div className="flex items-center gap-1.5 mb-2 shrink-0 flex-wrap">
        {segments.map((s) => (
          <button
            key={s.id}
            onClick={() => { setSegment(s.id); setFocusAddress(null) }}
            aria-pressed={segment === s.id}
            title={`${s.label} segment`}
            className={`mono text-[11px] px-2 py-1 rounded border transition-colors ${
              segment === s.id
                ? 'text-[var(--green-text-2)] font-semibold bg-[var(--green-strong)] border-[var(--green-bright)] shadow-[inset_0_0_0_1px_rgba(127,208,111,0.5)]'
                : 'text-[var(--muted)] bg-[var(--surface-4)] border-[var(--line-strong)] hover:text-[var(--text)] hover:bg-[var(--hover)]'
            }`}
          >
            {s.label}
          </button>
        ))}
        <span className="mx-1 h-4 w-px bg-[var(--line)]" />
        {(['$sp', '$pc', '$gp'] as const).map((name) => {
          const value = name === '$pc' ? registers.PC : (registers[name as keyof typeof registers] as number)
          return (
            <button
              key={name}
              onClick={() => jumpTo((value ?? 0) >>> 0, name)}
              title={`Jump to ${name} (${formatHex(((value ?? 0) as number) >>> 0)})`}
              className="mono text-[10px] px-1.5 py-1 rounded border text-[var(--green-text-3)] bg-[var(--green-bg)] border-[var(--green-line-2)] hover:bg-[var(--green-bg-2)]"
            >
              {name}
            </button>
          )
        })}
        <span className="ml-auto text-[10px] text-[var(--muted-4)]">
          {`${visibleRows.length} rows`}
        </span>
      </div>

      <div className="flex items-center gap-1.5 mb-2 shrink-0">
        <input
          value={jumpAddr}
          onChange={(e) => setJumpAddr(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); submitJump() } }}
          placeholder="Go to address (0x...)"
          className="min-w-0 flex-1 mono text-[11px] bg-[var(--surface-2)] border border-[var(--line-strong)] focus:border-[var(--green-line-3)] rounded px-2 py-1 text-[var(--text)] outline-none placeholder:text-[var(--muted-3)]"
        />
        <button onClick={submitJump} className="mono text-[11px] px-2 py-1 rounded border text-[var(--muted)] bg-[var(--surface-4)] border-[var(--line-strong)] hover:text-[var(--text)] hover:bg-[var(--hover)]">Go</button>
      </div>

      {visibleRows.length === 0 ? (
        <div className="flex-1 min-h-0 flex items-center justify-center border border-[var(--line)] rounded-md">
          <div className="text-center px-4">
            <div className="mono text-[12px] text-[var(--muted)]">{segment === 'text' ? '.text' : segment === 'stack' ? '.stack' : '.data'} segment</div>
            <div className="text-[11px] text-[var(--muted-2)] mt-1">
              No rows in this segment yet — assemble or run a program first.
            </div>
          </div>
        </div>
      ) : (
        <div className="flex-1 min-h-0 overflow-auto border border-[var(--line)] rounded-md">
          <table className="w-full text-[11px] mono">
            <thead className="bg-[var(--surface-3)] text-[var(--muted)] sticky top-0 z-10">
              <tr>
                <th className="text-left font-medium px-2 py-2 border-b border-[var(--line)]">Address</th>
                <th className="text-left font-medium px-2 py-2 border-b border-[var(--line)]">Value ({format.toUpperCase()})</th>
                <th className="text-left font-medium px-2 py-2 border-b border-[var(--line)]">ASCII</th>
              </tr>
            </thead>
            <tbody>
              {visibleRows.map((row) => {
                const tag = pointerTag(row)
                const rowChanged = row.bytes.some((_, i) => changedKeys.has(`${row.address}:${i}`))
                const focused = focusAddress !== null && (row.address === ((focusAddress & ~3) >>> 0))
                return (
                  <tr
                    key={row.address}
                    ref={(el) => { rowRefs.current[row.address] = el }}
                    className={`border-b border-[var(--line-soft)] last:border-0 hover:bg-[var(--hover)] ${focused ? 'bg-[var(--green-bg-7)] outline outline-1 outline-[var(--green-line-3)]' : ''}`}
                  >
                    <td className="px-2 py-1.5 whitespace-nowrap">
                      <button
                        onClick={() => copyText(formatHex(row.address), 'address')}
                        title="Copy address"
                        className="text-[var(--accent)] hover:text-[var(--green-text)]"
                      >
                        {formatHex(row.address)}
                      </button>
                      {tag && (
                        <span title={`Points here: ${tag}`} className="ml-1.5 rounded bg-[var(--green-tag)] border border-[var(--green-line-3)] text-[var(--green-text-3)] text-[9px] px-1 py-px align-middle">
                          {tag}
                        </span>
                      )}
                    </td>
                    <td className="px-2 py-1.5 whitespace-nowrap">
                      {format === 'hex' ? (
                        <span>
                          {row.bytes.map((b, i) => (
                            <span
                              key={`${row.address}-${i}-${b}`}
                              className={changedKeys.has(`${row.address}:${i}`) ? 'moth-value-flash bg-[rgba(215,196,107,0.22)] text-[var(--yellow-bright)] rounded-[2px] px-px' : 'text-[var(--text-soft)]'}
                            >
                              {b.toString(16).padStart(2, '0')}
                            </span>
                          )).reduce<React.ReactNode[]>((acc, el, i) => (i === 0 ? [el] : [...acc, ' ', el]), [])}
                        </span>
                      ) : (
                        <span
                          key={`${row.address}-${format}`}
                          className={`${format === 'bin' ? 'text-[10px]' : ''} ${rowChanged ? 'text-[var(--yellow-bright)] moth-value-flash px-0.5' : 'text-[var(--text-soft)]'}`}
                        >
                          {formatWord(row.bytes, format)}
                        </span>
                      )}
                    </td>
                    <td className="px-2 py-1.5 text-[var(--muted)] whitespace-nowrap">
                      {row.ascii.replace(/[^\x20-\x7e]/g, '.')}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
