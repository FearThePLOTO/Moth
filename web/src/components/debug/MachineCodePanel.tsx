import { useEffect, useRef } from 'react'
import { useMothStore } from '../../store/useMothStore'
import { formatHex } from '../../lib/machineDefaults'

export function MachineCodePanel() {
  const instructions = useMothStore((s) => s.machineCode)
  const pc = useMothStore((s) => s.pc)
  const fileName = useMothStore((s) => s.fileName)
  const requestReveal = useMothStore((s) => s.requestReveal)
  const currentRowRef = useRef<HTMLTableRowElement | null>(null)

  useEffect(() => {
    currentRowRef.current?.scrollIntoView({ block: 'nearest' })
  }, [pc])

  return (
    <div className="px-3 py-2.5 flex flex-col flex-1 min-h-0">
      <div className="flex items-center justify-between mb-2">
        <span className="text-[11px] tracking-[0.1em] text-[var(--muted)]">MACHINE CODE</span>
        <span className="text-[10px] text-[var(--muted-4)]">{instructions.length} instructions</span>
      </div>
      {instructions.length === 0 ? (
        <></>
      ) : (
        <div className="flex-1 min-h-0 overflow-auto border border-[var(--line)] moth-card rounded-md">
          <table className="w-full text-[11px] mono">
            <thead className="bg-[var(--surface-2)] text-[var(--muted)] sticky top-0 z-10">
              <tr>
                <th className="text-left font-medium px-2 py-1.5 border-b border-[var(--line)]">Address</th>
                <th className="text-left font-medium px-2 py-1.5 border-b border-[var(--line)]">Line</th>
                <th className="text-left font-medium px-2 py-1.5 border-b border-[var(--line)]">Word</th>
                <th className="text-left font-medium px-2 py-1.5 border-b border-[var(--line)]">Instruction</th>
              </tr>
            </thead>
            <tbody>
              {instructions.map((ins) => {
                const current = ins.address === pc
                return (
                  <tr
                    key={`${ins.address}-${ins.line}`}
                    ref={(el) => { if (ins.address === pc) currentRowRef.current = el }}
                    onClick={() => { if (fileName) requestReveal(fileName, ins.line) }}
                    className={`cursor-pointer border-b border-[var(--line-soft)] last:border-0 hover:bg-[var(--hover)] ${current ? 'bg-[var(--surface-2)] moth-row-active text-[var(--green-text-3)]' : 'text-[var(--text-soft)]'}`}
                  >
                    <td className="px-2 py-1 whitespace-nowrap">{formatHex(ins.address)}</td>
                    <td className="px-2 py-1 text-[var(--muted)]">{ins.line}</td>
                    <td className="px-2 py-1 whitespace-nowrap">{ins.word === null || ins.word === undefined ? '-' : formatHex(ins.word)}</td>
                    <td className="px-2 py-1 whitespace-nowrap">{ins.text}</td>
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
