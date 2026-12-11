import { useMothStore } from '../../store/useMothStore'

export function WaitingInput() {
  const waitingForInput = useMothStore((s) => s.waitingForInput)
  const inputService = useMothStore((s) => s.inputService)
  const pendingInput = useMothStore((s) => s.pendingInput)
  const setPendingInput = useMothStore((s) => s.setPendingInput)
  const submitInput = useMothStore((s) => s.submitInput)
  const inputLabel = inputService === 5 ? 'integer' : inputService === 8 ? 'text' : inputService === 12 ? 'character' : 'value'

  if (!waitingForInput) return null

  return (
    <div className="mx-3 mt-2 rounded-md border border-[var(--green-line)] bg-[var(--surface-2)] moth-card p-2 shrink-0">
      <div className="text-[11px] text-[var(--green-text-2)] mb-1.5">
        Input <span className="text-[var(--muted)]">({inputLabel})</span>
      </div>
      <div className="flex items-center gap-1.5">
        <input
          autoFocus
          value={pendingInput}
          onChange={(e) => setPendingInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') submitInput() }}
          placeholder="Value"
          className="flex-1 min-w-0 mono text-[12px] bg-[var(--surface)] border border-[var(--line)] rounded px-2 py-1.5 text-[var(--text)] placeholder:text-[var(--muted-3)] focus:outline-none focus:border-[var(--green-strong)]"
        />
        <button
          onClick={submitInput}
          className="px-2.5 py-1.5 rounded-md border text-[12px] text-[var(--green)] border-[var(--green-line-2)] bg-[var(--surface-2)] moth-emerald-hover hover:bg-[var(--hover)]"
        >
          Send
        </button>
      </div>
    </div>
  )
}
