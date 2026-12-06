import type * as Monaco from 'monaco-editor'

export const MOTH_THEME = 'moth-dark'

export function defineMothTheme(monaco: typeof Monaco) {
  monaco.editor.defineTheme(MOTH_THEME, {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'comment', foreground: '6f8a78', fontStyle: 'italic' },
      { token: 'keyword', foreground: '6fbe63', fontStyle: 'bold' },
      { token: 'variable.predefined', foreground: 'd7c46b' },
      { token: 'variable', foreground: 'd7c46b' },
      { token: 'number', foreground: 'cfae70' },
      { token: 'string', foreground: '9fd38a' },
      { token: 'type.identifier', foreground: '8ecf9b' },
      { token: 'identifier', foreground: 'd8ddd6' },
      { token: 'delimiter', foreground: '9aa5a0' },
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
