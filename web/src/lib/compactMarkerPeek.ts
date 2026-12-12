// The marker peek opened by "View Problem" reserves 3 + message lines, so a
// one-line error takes four editor lines: header, message, and two empty rows.
// Trim a line and let index.css tighten the padding to match.
// index.css caps the card at 560px, but Monaco still lays the message out at
// the editor's full width; clamp it so long messages stay inside the card.
import { MarkerNavigationWidget } from 'monaco-editor/editor/contrib/gotoError/browser/gotoErrorWidget'

type MarkerWidget = {
  domNode?: HTMLElement
  computeRequiredHeight(): number
  _doLayoutBody(heightInPixel: number, widthInPixel: number): void
  _onWidth(widthInPixel: number): void
}

const prototype = MarkerNavigationWidget.prototype as unknown as MarkerWidget
const requiredHeight = prototype.computeRequiredHeight

if (requiredHeight) {
  prototype.computeRequiredHeight = function (this: MarkerWidget) {
    return Math.max(2, requiredHeight.call(this) - 1)
  }
}

function cardWidth(widget: MarkerWidget, widthInPixel: number) {
  const card = widget.domNode?.clientWidth ?? 0
  return card > 0 ? Math.min(widthInPixel, card) : widthInPixel
}

const doLayoutBody = prototype._doLayoutBody
if (doLayoutBody) {
  prototype._doLayoutBody = function (this: MarkerWidget, heightInPixel: number, widthInPixel: number) {
    doLayoutBody.call(this, heightInPixel, cardWidth(this, widthInPixel))
  }
}

const onWidth = prototype._onWidth
if (onWidth) {
  prototype._onWidth = function (this: MarkerWidget, widthInPixel: number) {
    onWidth.call(this, cardWidth(this, widthInPixel))
  }
}
