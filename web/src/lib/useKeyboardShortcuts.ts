import { useEffect } from 'react'
import type { CommandRegistry } from './commands'
import { isTextEditingContext } from './commands'

function match(e: KeyboardEvent, shortcut: string) {
  const parts = shortcut.toLowerCase().split('+').map((p) => p.trim())
  const wantCtrl = parts.includes('ctrl') || parts.includes('cmd')
  const wantShift = parts.includes('shift')
  const wantAlt = parts.includes('alt')
  const key = parts.filter((p) => !['ctrl', 'cmd', 'shift', 'alt'].includes(p))[0]
  if (!!(e.ctrlKey || e.metaKey) !== wantCtrl) return false
  if (!!e.shiftKey !== wantShift) return false
  if (!!e.altKey !== wantAlt) return false
  const k = e.key.toLowerCase()
  const norm = key === '`' ? '`' : key
  // Ctrl+= and Ctrl+Shift+= (which produces '+') both mean Zoom In
  if (norm === '=') return wantCtrl && !wantAlt && (k === '=' || k === '+')
  return k === norm || (norm === 'f5' && k === 'f5') || (norm === 'f9' && k === 'f9') || (norm === 'f10' && k === 'f10') || (norm === 'f11' && k === 'f11')
}

export function useKeyboardShortcuts(registry: CommandRegistry) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // Ignore bare modifier presses
      if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return

      // Let Monaco handle undo/redo inside editor text context
      const editing = isTextEditingContext(e.target)
      const key = e.key.toLowerCase()
      const ctrl = e.ctrlKey || e.metaKey
      if (editing && ctrl && !e.shiftKey && (key === 'z' || key === 'y')) return

      for (const cmd of registry.commands) {
        if (!cmd.shortcut) continue
        if (match(e, cmd.shortcut)) {
          // For find/replace we intentionally override browser/editor defaults.
          e.preventDefault()
          e.stopPropagation()
          registry.run(cmd.id)
          return
        }
      }
    }

    window.addEventListener('keydown', onKeyDown, { capture: true })
    return () => window.removeEventListener('keydown', onKeyDown, { capture: true } as any)
  }, [registry])
}
