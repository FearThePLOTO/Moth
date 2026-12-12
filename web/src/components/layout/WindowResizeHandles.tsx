import { useMothStore } from '../../store/useMothStore'
import {
  bridgeHasNativeWindowResize,
  bridgeWindowControlsAvailable,
  bridgeWindowSetBounds,
} from '../../lib/mothBridge'

type Edge = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw'

const MIN_WIDTH = 1100
const MIN_HEIGHT = 700

const HANDLES: { edge: Edge; className: string }[] = [
  { edge: 'n', className: 'top-0 left-3 right-3 h-[6px] cursor-ns-resize' },
  { edge: 's', className: 'bottom-0 left-3 right-3 h-[6px] cursor-ns-resize' },
  { edge: 'w', className: 'left-0 top-3 bottom-3 w-[6px] cursor-ew-resize' },
  { edge: 'e', className: 'right-0 top-3 bottom-3 w-[6px] cursor-ew-resize' },
  { edge: 'nw', className: 'top-0 left-0 w-[14px] h-[14px] cursor-nwse-resize' },
  { edge: 'ne', className: 'top-0 right-0 w-[14px] h-[14px] cursor-nesw-resize' },
  { edge: 'sw', className: 'bottom-0 left-0 w-[14px] h-[14px] cursor-nesw-resize' },
  { edge: 'se', className: 'bottom-0 right-0 w-[14px] h-[14px] cursor-nwse-resize' },
]

// A frameless window has no native edges to grab, so the UI draws its own
// invisible ones around the frame and drives the native bounds itself.
export function WindowResizeHandles() {
  const maximized = useMothStore((s) => s.windowMaximized)
  const bridgeReady = useMothStore((s) => s.bridgeReady)
  const available =
    bridgeReady && bridgeWindowControlsAvailable() && !bridgeHasNativeWindowResize()

  if (!available || maximized) return null

  const start = (edge: Edge) => (e: React.MouseEvent) => {
    if (e.button !== 0 || useMothStore.getState().windowMaximized) return
    e.preventDefault()
    const startX = e.screenX
    const startY = e.screenY
    const x = window.screenX
    const y = window.screenY
    const w = window.outerWidth
    const h = window.outerHeight
    const onMove = (ev: MouseEvent) => {
      const dx = ev.screenX - startX
      const dy = ev.screenY - startY
      let nx = x
      let ny = y
      let nw = w
      let nh = h
      if (edge.includes('w')) { nx = x + dx; nw = w - dx }
      if (edge.includes('e')) nw = w + dx
      if (edge.includes('n')) { ny = y + dy; nh = h - dy }
      if (edge.includes('s')) nh = h + dy
      if (nw < MIN_WIDTH) {
        if (edge.includes('w')) nx = x + w - MIN_WIDTH
        nw = MIN_WIDTH
      }
      if (nh < MIN_HEIGHT) {
        if (edge.includes('n')) ny = y + h - MIN_HEIGHT
        nh = MIN_HEIGHT
      }
      void bridgeWindowSetBounds(Math.round(nx), Math.round(ny), Math.round(nw), Math.round(nh))
    }
    const onUp = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  return (
    <>
      {HANDLES.map(({ edge, className }) => (
        <div
          key={edge}
          aria-hidden
          onMouseDown={start(edge)}
          className={`fixed z-[100] touch-none ${className}`}
        />
      ))}
    </>
  )
}
