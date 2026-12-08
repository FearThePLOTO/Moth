import type * as Monaco from 'monaco-editor'

export const MOTH_THEME = 'moth-dark'
export const MOTH_LIGHT_THEME = 'moth-light'

export type MothThemeName = typeof MOTH_THEME | typeof MOTH_LIGHT_THEME

const darkRules: Monaco.editor.ITokenThemeRule[] = [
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
]

// Same token classes in both themes, tuned per background so every kind
// stays distinct and readable on black and on white.
const lightRules: Monaco.editor.ITokenThemeRule[] = [
  { token: 'comment', foreground: '647568', fontStyle: 'italic' },
  { token: 'keyword', foreground: '2E7D32' },
  { token: 'keyword.directive', foreground: '1F6F63' },
  { token: 'variable.predefined', foreground: '8A6A12' },
  { token: 'variable', foreground: '8A6A12' },
  { token: 'number', foreground: '7A6A2A' },
  { token: 'number.hex', foreground: '227A5F' },
  { token: 'number.binary', foreground: '227A5F' },
  { token: 'string', foreground: '3F7A2F' },
  { token: 'type.identifier', foreground: '7A6410' },
  { token: 'identifier', foreground: '3A413C' },
  { token: 'delimiter', foreground: '5F6A64' },
]

export function defineMothTheme(monaco: typeof Monaco) {
  monaco.editor.defineTheme(MOTH_THEME, {
    base: 'vs-dark',
    inherit: true,
    rules: darkRules,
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

  monaco.editor.defineTheme(MOTH_LIGHT_THEME, {
    base: 'vs',
    inherit: true,
    rules: lightRules,
    colors: {
      'editor.background': '#fbfcf9',
      'editor.foreground': '#1f2520',
      'editorLineNumber.foreground': '#7d8781',
      'editorLineNumber.activeForeground': '#4f5a55',
      'editor.lineHighlightBackground': '#eef3ea',
      'editor.lineHighlightBorder': '#dde5d8',
      'editor.selectionBackground': '#cfe3c8',
      'editor.inactiveSelectionBackground': '#e2eddd',
      'editorCursor.foreground': '#2f7a3a',
      'editorIndentGuide.background1': '#e0e5dd',
      'editorIndentGuide.activeBackground1': '#b9c4b6',
      'editorGutter.background': '#fbfcf9',
      'scrollbarSlider.background': '#c3ccc088',
      'scrollbarSlider.hoverBackground': '#aeb9abaa',
      'scrollbarSlider.activeBackground': '#5fae5288',
      'editorWidget.background': '#ffffff',
      'editorWidget.border': '#c6cec2',
    },
  })
}
