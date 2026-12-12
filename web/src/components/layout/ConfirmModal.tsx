import { useEffect } from 'react'
import { AlertTriangle } from 'lucide-react'
import { useMothStore } from '../../store/useMothStore'

export function ConfirmModal() {
  const request = useMothStore((s) => s.confirmRequest)
  const dismiss = useMothStore((s) => s.dismissConfirm)

  useEffect(() => {
    if (!request) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') dismiss()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [request, dismiss])

  if (!request) return null

  const confirm = () => {
    const action = request.action
    dismiss()
    action()
  }

  return (
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center bg-black/60 p-4"
      onMouseDown={(e) => { if (e.target === e.currentTarget) dismiss() }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-title"
    >
      <div className="w-full max-w-[440px] rounded-xl border border-[var(--line)] bg-[var(--panel-alt)] moth-panel overflow-hidden">
        <div className="flex items-center gap-2 px-4 py-3 border-b border-[var(--line)]">
          <AlertTriangle size={16} className="text-[var(--red-bright)]" />
          <span id="confirm-title" className="text-[13px] font-semibold text-[var(--text)]">{request.title}</span>
        </div>
        <div className="px-4 py-4 text-[12px] leading-5 text-[var(--text-soft-2)]">{request.message}</div>
        <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-[var(--line)]">
          <button
            onClick={dismiss}
            className="rounded-md px-3 py-1.5 text-[12px] text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--hover)]"
          >
            Cancel
          </button>
          <button
            autoFocus
            onClick={confirm}
            className="rounded-md border border-[var(--red-bright)] bg-[var(--red-soft)]/20 px-3 py-1.5 text-[12px] text-[var(--red-bright)] hover:bg-[var(--red-soft)]/30"
          >
            {request.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
