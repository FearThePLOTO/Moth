import { useMothStore } from '../../store/useMothStore'

export function CallStackPanel() {
  const currentLabel = useMothStore((s) => s.currentLabel)
  const callStack = useMothStore((s) => s.callStack)
  const fileName = useMothStore((s) => s.fileName)
  const currentLine = useMothStore((s) => s.currentLine)
  const machineCode = useMothStore((s) => s.machineCode)
  const requestReveal = useMothStore((s) => s.requestReveal)
  const frames = [...callStack].reverse()

  // Frames carry the caller name and the address to return to, so the call
  // site is the instruction just before that address.
  const callSiteLine = (returnAddress: number): number | null =>
    machineCode.find((i) => i.address === returnAddress - 4)?.line ?? null

  const reveal = (line: number | null) => {
    if (line && fileName) requestReveal(fileName, line)
  }

  const location = (line: number | null) => (line ? `${fileName}:${line}` : '-')

  return (
    <div className="p-3">
      <div className="rounded-lg border border-[var(--line)] moth-card overflow-hidden">
        <div className="px-3 py-2 bg-[var(--surface-2)] text-[12px] font-semibold text-[var(--text)] border-b border-[var(--line)]">
          Call Stack
        </div>
        <button
          type="button"
          onClick={() => reveal(currentLine)}
          className="w-full flex items-center gap-2 px-3 py-2 bg-[var(--surface-2)] moth-row-active text-left hover:bg-[var(--hover)]"
        >
          <span className="text-[var(--green)] font-bold w-3 text-center">›</span>
          <span className="mono text-[12px] text-[var(--text)]">{currentLabel ?? '-'}</span>
          <span className="ml-auto mono text-[11px] text-[var(--muted)]">{location(currentLine)}</span>
        </button>
        {frames.map((frame, i) => {
          const line = callSiteLine(frame.returnAddress)
          return (
            <button
              key={`${frame.returnAddress}-${i}`}
              type="button"
              onClick={() => reveal(line)}
              title={`$sp 0x${frame.savedSp.toString(16)}`}
              className="w-full flex items-center gap-2 px-3 py-2 border-t border-[var(--line)] text-left hover:bg-[var(--hover)]"
            >
              <span className="w-3" />
              <span className="mono text-[12px] text-[var(--text-2)]">{frame.label ?? '-'}</span>
              <span className="ml-auto mono text-[11px] text-[var(--muted)]">{location(line)}</span>
            </button>
          )
        })}
        {frames.length === 0 && currentLabel === null && (
          <div className="px-3 py-2 text-[11px] text-[var(--muted)] border-t border-[var(--line)]">No call stack</div>
        )}
      </div>
    </div>
  )
}
