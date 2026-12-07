import type * as Monaco from 'monaco-editor'

export const MOTH_THEME = 'moth-dark'

export function defineMothTheme(monaco: typeof Monaco) {
  monaco.editor.defineTheme(MOTH_THEME, {
    base: 'vs-dark',
    inherit: true,
    rules: [
      // One distinct color per token kind, kept inside the Moth family:
      // greens for code structure, gold for registers, cream for labels,
      // warm sand for numbers, mint for strings, muted green for comments.
      { token: 'comment', foreground: '6E8B78', fontStyle: 'italic' },
      { token: 'keyword', foreground: '8FD77C' },
      { token: 'keyword.directive', foreground: '6FB3A0' },
      { token: 'variable.predefined', foreground: 'E3C878' },
      { token: 'variable', foreground: 'E3C878' },
      { token: 'number', foreground: 'C9B98E' },
      { token: 'number.hex', foreground: '9FD8B4' },
      { token: 'number.binary', foreground: '9FD8B4' },
      { token: 'string', foreground: '8ECF9B' },
      { token: 'type.identifier', foreground: 'F0E6B0' },
      { token: 'identifier', foreground: 'C8D2CC' },
      { token: 'delimiter', foreground: '8B9792' },
    ],
    colors: {
      'editor.background': '#0f1111',
      'editor.foreground': '#e6ece7',
      'editorLineNumber.foreground': '#4f5a55',
      'editorLineNumber.activeForeground': '#8ea097',
      'editor.lineHighlightBackground': '#18211b',
      'editor.lineHighlightBorder': '#243329',
      'editor.selectionBackground': '#26402d',
      'editor.inactiveSelectionBackground': '#1d2b22',
      'editorCursor.foreground': '#6fbe63',
      'editorIndentGuide.background1': '#1f2423',
      'editorIndentGuide.activeBackground1': '#3a4a42',
      'editorGutter.background': '#0f1111',
      'scrollbarSlider.background': '#2a332d88',
      'scrollbarSlider.hoverBackground': '#3a4a40aa',
      'scrollbarSlider.activeBackground': '#5fae5288',
      'editorWidget.background': '#141717',
      'editorWidget.border': '#2a3330',
    },
  })
}
