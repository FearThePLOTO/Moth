import type * as Monaco from 'monaco-editor'

export const MOTH_THEME = 'moth-dark'
export const MOTH_LIGHT_THEME = 'moth-light'

export type MothThemeName = typeof MOTH_THEME | typeof MOTH_LIGHT_THEME

const darkRules: Monaco.editor.ITokenThemeRule[] = [
  { token: 'comment', foreground: '777F7D', fontStyle: 'italic' },
  { token: 'keyword', foreground: '19B9B2' },
  { token: 'keyword.directive', foreground: '19B9B2' },
  { token: 'variable.predefined', foreground: 'E8D36B' },
  { token: 'variable', foreground: 'E8D36B' },
  { token: 'number', foreground: 'D5B96B' },
  { token: 'number.hex', foreground: 'D5B96B' },
  { token: 'number.binary', foreground: 'D5B96B' },
  { token: 'string', foreground: '83D96C' },
  { token: 'type.identifier', foreground: 'C28BE8' },
  { token: 'identifier', foreground: 'D5D5D5' },
  { token: 'delimiter', foreground: '858585' },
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
      'editor.background': '#030303',
      'editor.foreground': '#d5d5d5',
      'editorLineNumber.foreground': '#707070',
      'editorLineNumber.activeForeground': '#a0a0a0',
      'editor.lineHighlightBackground': '#07130d',
      'editor.lineHighlightBorder': '#0a281b',
      'editor.selectionBackground': '#0a281b',
      'editor.inactiveSelectionBackground': '#071a11',
      'editorCursor.foreground': '#16c878',
      'editorIndentGuide.background1': '#102a24',
      'editorIndentGuide.activeBackground1': '#176B4A',
      'editorGutter.background': '#030303',
      'scrollbarSlider.background': '#176B4A',
      'scrollbarSlider.hoverBackground': '#176B4A',
      'scrollbarSlider.activeBackground': '#176B4A',
      'editorWidget.background': '#050505',
      'editorWidget.border': '#176B4A',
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
      'scrollbarSlider.activeBackground': '#3f8a4a88',
      'editorWidget.background': '#ffffff',
      'editorWidget.border': '#c6cec2',
    },
  })
}
