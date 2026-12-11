import { ArrowDown, ArrowUp, Bug, Play, RotateCcw, Square, StepForward } from 'lucide-react'
import type { ReactNode } from 'react'
import { useMothStore } from '../../store/useMothStore'
import type { CommandId, CommandRegistry } from '../../lib/commands'

const iconBtn =
  'w-7 h-7 flex items-center justify-center rounded transition-colors disabled:opacity-40 disabled:cursor-not-allowed'
const idleBtn = 'text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--hover)]'

export function SessionToolbar({
  registry,
  variant,
}: {
  registry: CommandRegistry
  variant: 'tabbar' | 'floating'
}) {
  const debugSession = useMothStore((s) => s.debugSession)
  const status = useMothStore((s) => s.status)

  const renderIcon = (id: CommandId, label: string, icon: ReactNode, className = '') => {
    const cmd = registry.get(id)
    const title = cmd?.shortcut ? `${cmd.label} (${cmd.shortcut})` : cmd?.label
    return (
      <button
        key={id}
        disabled={!cmd?.enabled}
        onClick={() => registry.run(id)}
        title={title}
        aria-label={label}
        className={`${iconBtn} ${className}`}
      >
        {icon}
      </button>
    )
  }

  if (variant === 'tabbar') {
    if (debugSession) return null
    if (status === 'running') {
      return (
        <div className="flex items-center gap-1 shrink-0 pb-1.5 pr-1">
          {renderIcon(
            'run.stop',
            'Stop',
            <Square size={12} />,
            'text-[var(--red-soft)] hover:text-[var(--red-bright)] hover:bg-[var(--hover)]',
          )}
        </div>
      )
    }
    return (
      <div className="flex items-center gap-1 shrink-0 pb-1.5 pr-1">
        {renderIcon(
          'run.run',
          'Run',
          <Play size={14} fill="currentColor" />,
          'text-[var(--accent)] hover:bg-[var(--hover)]',
        )}
        {renderIcon('debug.start', 'Debug', <Bug size={14} />, idleBtn)}
      </div>
    )
  }

  if (!debugSession) return null
  return (
    <div
      className="absolute left-1/2 top-3 z-30 flex -translate-x-1/2 items-center gap-0.5 rounded-md border border-[var(--line)] bg-[var(--surface)] px-1.5 py-1"
      role="toolbar"
      aria-label="Debug session"
    >
      {renderIcon('run.run', 'Continue', <Play size={13} fill="currentColor" />, 'text-[var(--accent)] hover:bg-[var(--hover)]')}
      {renderIcon('debug.stepOver', 'Step Over', <StepForward size={14} />, idleBtn)}
      {renderIcon('debug.stepInto', 'Step Into', <ArrowDown size={14} />, idleBtn)}
      {renderIcon('debug.stepOut', 'Step Out', <ArrowUp size={14} />, idleBtn)}
      {renderIcon('run.restart', 'Restart', <RotateCcw size={13} />, idleBtn)}
      {renderIcon(
        'run.stop',
        'Stop',
        <Square size={12} />,
        'text-[var(--red-soft)] hover:text-[var(--red-bright)] hover:bg-[var(--hover)]',
      )}
    </div>
  )
}
