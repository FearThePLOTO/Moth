import { useEffect, useRef, useState } from 'react'
import { useMothStore } from '../../store/useMothStore'
import { formatHex } from '../../lib/demoSimulator'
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

export function MemoryPanel({ format }: { format: ValueFormat }) {
  const memory = useMothStore((s) => s.memory)
  const registers = useMothStore((s) => s.registers)
  const setStatusMessage = useMothStore((s) => s.setStatusMessage)
  const [segment, setSegment] = useState<SegmentId>('data')
  const [changedKeys, setChangedKeys] = useState<Set<string>>(new Set())
  const prevRef = useRef<MemoryRow[] | null>(null)
  const timerRef = useRef<number | null>(null)

  // Highlight bytes that changed vs the previous memory snapshot (works now
  // and with the real CPU memory in Phase 2).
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

  const visibleRows = memory.filter((row) => inSegment(row.address, segment))

  return (
    <div className="p-3 min-h-0 h-full flex flex-col">
      <div className="flex items-center gap-1.5 mb-2 shrink-0 flex-wrap">
        {segments.map((s) => (
          <button
            key={s.id}
            onClick={() => setSegment(s.id)}
            aria-pressed={segment === s.id}
            title={`${s.label} segment`}
            className={`mono text-[11px] px-2 py-1 rounded border transition-colors ${
              segment === s.id
                ? 'text-[#eaffea] font-semibold bg-[#2f6a3a] border-[#7fd06f] shadow-[inset_0_0_0_1px_rgba(127,208,111,0.5)]'
                : 'text-[var(--muted)] bg-[#121515] border-[#2a3330] hover:text-[var(--text)] hover:bg-[#141717]'
            }`}
          >
            {s.label}
          </button>
        ))}
        <span className="ml-auto text-[10px] text-[#7f8a86]">
          {`${visibleRows.length} rows`}
        </span>
      </div>

      {visibleRows.length === 0 ? (
        <div className="flex-1 min-h-0 flex items-center justify-center border border-[var(--line)] rounded-md">
          <div className="text-center px-4">
            <div className="mono text-[12px] text-[var(--muted)]">{segment === 'text' ? '.text' : segment === 'stack' ? '.stack' : '.data'} segment</div>
            <div className="text-[11px] text-[#6f7b77] mt-1">
              No rows in this segment yet — assemble or run a program first.
            </div>
          </div>
        </div>
      ) : (
        <div className="flex-1 min-h-0 overflow-auto border border-[var(--line)] rounded-md">
          <table className="w-full text-[11px] mono">
            <thead className="bg-[#121414] text-[var(--muted)] sticky top-0 z-10">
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
                return (
                  <tr key={row.address} className="border-b border-[#1a1d1d] last:border-0 hover:bg-[#141717]">
                    <td className="px-2 py-1.5 whitespace-nowrap">
                      <button
                        onClick={() => copyText(formatHex(row.address), 'address')}
                        title="Copy address"
                        className="text-[var(--accent)] hover:text-[#d7ffe0]"
                      >
                        {formatHex(row.address)}
                      </button>
                      {tag && (
                        <span title={`Points here: ${tag}`} className="ml-1.5 rounded bg-[#1a3a22] border border-[#3f6a45] text-[#bfe8b5] text-[9px] px-1 py-px align-middle">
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
                              className={changedKeys.has(`${row.address}:${i}`) ? 'moth-value-flash bg-[rgba(215,196,107,0.22)] text-[#e8d78a] rounded-[2px] px-px' : 'text-[#cfd6d1]'}
                            >
                              {b.toString(16).padStart(2, '0')}
                            </span>
                          )).reduce<React.ReactNode[]>((acc, el, i) => (i === 0 ? [el] : [...acc, ' ', el]), [])}
                        </span>
                      ) : (
                        <span
                          key={`${row.address}-${format}`}
                          className={`${format === 'bin' ? 'text-[10px]' : ''} ${rowChanged ? 'text-[#e8d78a] moth-value-flash px-0.5' : 'text-[#cfd6d1]'}`}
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
