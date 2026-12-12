// Monaco keeps the marker peek open and marks it stale when the error it
// shows is fixed or deleted. Close it instead of leaving a dead card over the
// code. The close control lives in the widget head, outside .marker-widget.
const CLOSE = '.peekview-actions .codicon-close'

function close(widget: Element) {
  widget.closest('.zone-widget')?.querySelector<HTMLElement>(CLOSE)?.click()
}

export function closeStaleMarkerPeeks(root: HTMLElement | null) {
  if (!root) return
  for (const widget of root.querySelectorAll('.marker-widget')) {
    if (widget.querySelector('.stale')) close(widget)
  }
}

export function closeAllMarkerPeeks(root: HTMLElement | null) {
  if (!root) return
  for (const widget of root.querySelectorAll('.marker-widget')) close(widget)
}
