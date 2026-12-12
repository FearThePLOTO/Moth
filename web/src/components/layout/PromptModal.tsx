import { useEffect, useState } from 'react'
import { Pencil } from 'lucide-react'
import { useMothStore, type PromptRequest } from '../../store/useMothStore'

export function PromptModal() {
  const request = useMothStore((s) => s.promptRequest)
  const dismiss = useMothStore((s) => s.dismissPrompt)
  if (!request) return null
  return <PromptDialog request={request} onDismiss={dismiss} />
}

function PromptDialog({ request, onDismiss }: { request: PromptRequest; onDismiss: () => void }) {
  const [value, setValue] = useState(request.value)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDismiss()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onDismiss])

  const submit = () => {
    const next = value.trim()
    if (!next) return
    onDismiss()
    request.action(next)
  }

  return (
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center bg-black/60 p-4"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onDismiss() }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="prompt-title"
    >
      <div className="w-full max-w-[440px] rounded-xl border border-[var(--line)] bg-[var(--panel-alt)] moth-panel overflow-hidden">
        <div className="flex items-center gap-2 px-4 py-3 border-b border-[var(--line)]">
          <Pencil size={15} className="text-[var(--accent)]" />
          <span id="prompt-title" className="text-[13px] font-semibold text-[var(--text)]">{request.title}</span>
        </div>
        <div className="px-4 py-4">
          <label className="block text-[11px] text-[var(--muted)] mb-1.5" htmlFor="prompt-input">
            {request.label}
          </label>
          <input
            id="prompt-input"
            autoFocus
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') submit() }}
            className="w-full bg-[var(--surface-2)] border border-[var(--line-strong)] rounded px-2.5 py-1.5 text-[12px] mono text-[var(--text)] outline-none focus:border-[var(--green-line-5)]"
          />
        </div>
        <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-[var(--line)]">
          <button
            onClick={onDismiss}
            className="rounded-md px-3 py-1.5 text-[12px] text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--hover)]"
          >
            Cancel
          </button>
          <button
            onClick={submit}
            disabled={!value.trim()}
            className="rounded-md border border-[var(--green-line-3)] bg-[var(--green-tag)] px-3 py-1.5 text-[12px] text-[var(--green-text)] hover:bg-[var(--green-strong)] disabled:opacity-50 disabled:cursor-default"
          >
            {request.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
