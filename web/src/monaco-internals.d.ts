declare module 'monaco-editor/editor/contrib/gotoError/browser/gotoErrorWidget' {
  export class MarkerNavigationWidget {
    domNode?: HTMLElement
    computeRequiredHeight(): number
    _doLayoutBody(heightInPixel: number, widthInPixel: number): void
    _onWidth(widthInPixel: number): void
  }
}

declare module 'monaco-editor/editor/contrib/hover/browser/contentHoverWidget' {
  export class ContentHoverWidget {
    show(renderedHover: unknown): void
    handleContentsChanged(): void
    getDomNode(): HTMLElement | null
    readonly isVisible: boolean
  }
}
