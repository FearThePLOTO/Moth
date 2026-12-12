// Monaco builds the marker hover's status bar with a narrow placeholder and
// swaps in "No quick fixes available" once code actions resolve. That swap
// happens after the card was measured, and the gotoError path never asks for
// a second measurement: the first hover keeps the old width, the status bar
// wraps, and the taller content is clipped by the scroll container. Re-measure
// whenever the rendered content changes so the card always fits its text.
import { ContentHoverWidget } from 'monaco-editor/editor/contrib/hover/browser/contentHoverWidget'

type HoverWidget = {
  show(renderedHover: unknown): void
  handleContentsChanged(): void
  getDomNode(): HTMLElement | null
  readonly isVisible: boolean
}

const prototype = ContentHoverWidget.prototype as unknown as HoverWidget
const originalShow = prototype.show
const watched = new WeakSet<HTMLElement>()

if (originalShow) {
  prototype.show = function (this: HoverWidget, renderedHover: unknown) {
    originalShow.call(this, renderedHover)
    const node = this.getDomNode()
    if (!node || watched.has(node)) return
    watched.add(node)
    let scheduled = false
    const observer = new MutationObserver(() => {
      if (scheduled) return
      scheduled = true
      // Measure after the browser has laid the new text out.
      requestAnimationFrame(() => {
        scheduled = false
        if (this.isVisible) this.handleContentsChanged()
      })
    })
    observer.observe(node, { childList: true, subtree: true, characterData: true })
  }
}
