import type * as Monaco from 'monaco-editor'

// The editor instance currently mounted, so menu commands (Format
// Document) can reach it without prop drilling through the layout tree.
let activeEditor: Monaco.editor.IStandaloneCodeEditor | null = null

export function setActiveEditor(editor: Monaco.editor.IStandaloneCodeEditor | null) {
  activeEditor = editor
}

export function formatActiveEditor() {
  const editor = activeEditor
  if (!editor) return
  const pos = editor.getPosition()
  const sel = editor.getSelection()
  void editor.getAction('editor.action.formatDocument')?.run().then(() => {
    // Keep the caret where the user was; formatting can move it.
    if (sel) editor.setSelection(sel)
    if (pos) editor.setPosition(pos)
    if (pos) editor.revealPositionInCenterIfOutsideViewport(pos)
  })
}
