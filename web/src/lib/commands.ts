import { useMothStore } from '../store/useMothStore'
import { formatActiveEditor } from '../components/editor/MonacoMipsEditor'

export type CommandId =
  | 'file.new' | 'file.open' | 'file.openFolder' | 'file.save' | 'file.saveAs' | 'file.saveAll' | 'file.closeTab'
  | 'edit.undo' | 'edit.redo' | 'edit.find' | 'edit.replace' | 'edit.format'
  | 'view.toggleExplorer' | 'view.toggleTerminal' | 'view.toggleRightPanel'
  | 'view.zoomIn' | 'view.zoomOut' | 'view.resetZoom'
  | 'view.toggleWordWrap' | 'view.toggleLineNumbers' | 'view.toggleMinimap' | 'view.toggleCenteredLayout' | 'view.toggleFullscreen'
  | 'run.assemble' | 'run.run' | 'run.runNoDebug' | 'run.runToCursor' | 'run.stop' | 'run.restart'
  | 'debug.stepOver' | 'debug.stepInto' | 'debug.stepOut' | 'debug.toggleBreakpoint'
  | 'help.shortcuts'

export type Command = {
  id: CommandId
  label: string
  category: 'File' | 'Edit' | 'View' | 'Run' | 'Debug' | 'Help'
  shortcut?: string
  enabled: boolean
  run: () => void
}

export type CommandRegistry = {
  commands: Command[]
  get: (id: CommandId) => Command | undefined
  run: (id: CommandId) => void
}

function isEditableTarget(target: EventTarget | null) {
  const el = target as HTMLElement | null
  if (!el) return false
  const tag = el.tagName?.toLowerCase()
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return true
  if (el.isContentEditable) return true
  // Monaco uses textareas/inputs but also contenteditable areas; treat generic editable role as editable.
  if (el.closest?.('.monaco-editor')) return true
  return false
}

export function isTextEditingContext(target: EventTarget | null) {
  return isEditableTarget(target)
}

export function useCommandRegistry(): CommandRegistry {
  const createFile = useMothStore((s) => s.createFile)
  const closeActiveTab = useMothStore((s) => s.closeActiveTab)
  const fileName = useMothStore((s) => s.fileName)
  const setSearchMode = useMothStore((s) => s.setSearchMode)
  const toggleExplorer = useMothStore((s) => s.toggleExplorer)
  const toggleTerminal = useMothStore((s) => s.toggleTerminal)
  const toggleRightPanel = useMothStore((s) => s.toggleRightPanel)
  const increaseFontSize = useMothStore((s) => s.increaseFontSize)
  const decreaseFontSize = useMothStore((s) => s.decreaseFontSize)
  const resetFontSize = useMothStore((s) => s.resetFontSize)
  const toggleWordWrap = useMothStore((s) => s.toggleWordWrap)
  const toggleLineNumbers = useMothStore((s) => s.toggleLineNumbers)
  const toggleMinimap = useMothStore((s) => s.toggleMinimap)
  const toggleCenteredLayout = useMothStore((s) => s.toggleCenteredLayout)
  const toggleEditorFullscreen = useMothStore((s) => s.toggleEditorFullscreen)
  const bridgeReady = useMothStore((s) => s.bridgeReady)
  const assembleBackend = useMothStore((s) => s.assembleBackend)
  const openFileDialog = useMothStore((s) => s.openFileDialog)
  const openProjectFolder = useMothStore((s) => s.openProjectFolder)
  const saveToDisk = useMothStore((s) => s.saveToDisk)
  const saveAllToDisk = useMothStore((s) => s.saveAllToDisk)
  const run = useMothStore((s) => s.run)
  const runWithoutDebugging = useMothStore((s) => s.runWithoutDebugging)
  const runToCursor = useMothStore((s) => s.runToCursor)
  const step = useMothStore((s) => s.step)
  const stepInto = useMothStore((s) => s.stepInto)
  const stepOut = useMothStore((s) => s.stepOut)
  const stop = useMothStore((s) => s.stop)
  const reset = useMothStore((s) => s.reset)
  const status = useMothStore((s) => s.status)
  const cursorLine = useMothStore((s) => s.cursorLine)
  const toggleBreakpoint = useMothStore((s) => s.toggleBreakpoint)
  const setStatusMessage = useMothStore((s) => s.setStatusMessage)
  const toggleShortcutsHelp = useMothStore((s) => s.toggleShortcutsHelp)

  const notify = (msg: string) => {
    setStatusMessage(msg)
    window.clearTimeout((notify as any)._t)
    ;(notify as any)._t = window.setTimeout(() => setStatusMessage(null), 2200)
  }

  const commands: Command[] = [
    { id: 'file.new', label: 'New File', category: 'File', shortcut: 'Ctrl+N', enabled: true, run: () => { createFile(); notify('New file created.') } },
    { id: 'file.open', label: 'Open File...', category: 'File', shortcut: 'Ctrl+O', enabled: bridgeReady, run: () => { openFileDialog(); notify('Choose a MIPS file to open…') } },
    { id: 'file.openFolder', label: 'Open Project Folder...', category: 'File', shortcut: 'Ctrl+Shift+O', enabled: bridgeReady, run: () => { openProjectFolder(); notify('Choose a project folder to open…') } },
    { id: 'file.save', label: 'Save', category: 'File', shortcut: 'Ctrl+S', enabled: !!fileName, run: () => { if (bridgeReady) { saveToDisk(false); notify('Saving…') } else { notify(fileName ? `Saved ${fileName} (demo state).` : 'No file to save.') } } },
    { id: 'file.saveAs', label: 'Save As...', category: 'File', shortcut: 'Ctrl+Shift+S', enabled: bridgeReady, run: () => { saveToDisk(true); notify('Choose where to save…') } },
    { id: 'file.saveAll', label: 'Save All', category: 'File', enabled: bridgeReady, run: () => { saveAllToDisk(); notify('Saving all files…') } },
    { id: 'file.closeTab', label: 'Close Editor', category: 'File', shortcut: 'Ctrl+W', enabled: !!fileName, run: () => { closeActiveTab(); notify('Closed editor tab.') } },

    { id: 'edit.undo', label: 'Undo', category: 'Edit', shortcut: 'Ctrl+Z', enabled: !!fileName, run: () => notify('Use editor undo (Ctrl+Z) inside the editor.') },
    { id: 'edit.redo', label: 'Redo', category: 'Edit', shortcut: 'Ctrl+Y', enabled: !!fileName, run: () => notify('Use editor redo (Ctrl+Y) inside the editor.') },
    { id: 'edit.find', label: 'Find', category: 'Edit', shortcut: 'Ctrl+F', enabled: true, run: () => { setSearchMode('find'); notify('Find opened.') } },
    { id: 'edit.replace', label: 'Replace', category: 'Edit', shortcut: 'Ctrl+H', enabled: true, run: () => { setSearchMode('replace'); notify('Replace opened.') } },
    { id: 'edit.format', label: 'Format Document', category: 'Edit', shortcut: 'Shift+Alt+F', enabled: !!fileName, run: () => { formatActiveEditor(); notify('Formatted document.') } },

    { id: 'view.toggleExplorer', label: 'Toggle Explorer', category: 'View', shortcut: 'Ctrl+B', enabled: true, run: () => { toggleExplorer(); notify('Toggled explorer.') } },
    { id: 'view.toggleTerminal', label: 'Toggle Terminal', category: 'View', shortcut: 'Ctrl+`', enabled: true, run: () => { toggleTerminal(); notify('Toggled terminal.') } },
    { id: 'view.toggleRightPanel', label: 'Toggle Right Panel', category: 'View', shortcut: 'Ctrl+Alt+B', enabled: true, run: () => { toggleRightPanel(); notify('Toggled right panel.') } },
    { id: 'view.zoomIn', label: 'Zoom In', category: 'View', shortcut: 'Ctrl+=', enabled: !!fileName, run: () => { increaseFontSize(); notify('Editor zoom in.') } },
    { id: 'view.zoomOut', label: 'Zoom Out', category: 'View', shortcut: 'Ctrl+-', enabled: !!fileName, run: () => { decreaseFontSize(); notify('Editor zoom out.') } },
    { id: 'view.resetZoom', label: 'Reset Zoom', category: 'View', shortcut: 'Ctrl+0', enabled: !!fileName, run: () => { resetFontSize(); notify('Editor zoom reset.') } },
    { id: 'view.toggleWordWrap', label: 'Toggle Word Wrap', category: 'View', enabled: !!fileName, run: () => { toggleWordWrap(); notify('Toggled word wrap.') } },
    { id: 'view.toggleLineNumbers', label: 'Toggle Line Numbers', category: 'View', enabled: !!fileName, run: () => { toggleLineNumbers(); notify('Toggled line numbers.') } },
    { id: 'view.toggleMinimap', label: 'Toggle Minimap', category: 'View', enabled: !!fileName, run: () => { toggleMinimap(); notify('Toggled minimap.') } },
    { id: 'view.toggleCenteredLayout', label: 'Toggle Centered Layout', category: 'View', enabled: !!fileName, run: () => { toggleCenteredLayout(); notify('Toggled centered layout.') } },
    { id: 'view.toggleFullscreen', label: 'Toggle Full Screen Editor', category: 'View', enabled: true, run: () => { toggleEditorFullscreen(); notify('Toggled full screen editor.') } },

    { id: 'run.assemble', label: 'Assemble', category: 'Run', shortcut: 'Ctrl+Shift+A', enabled: bridgeReady, run: () => { assembleBackend(); notify(bridgeReady ? 'Assembling with Moth backend…' : 'Assemble is available in the desktop build.') } },
    { id: 'run.run', label: 'Run / Continue', category: 'Run', shortcut: 'F5', enabled: !!fileName && status !== 'finished' && status !== 'running', run: () => { run(); notify('Run started.') } },
    { id: 'run.runNoDebug', label: 'Run Without Debugging', category: 'Run', shortcut: 'Ctrl+F5', enabled: bridgeReady && !!fileName && status !== 'finished' && status !== 'running', run: () => { runWithoutDebugging(); notify('Running without debugging...') } },
    { id: 'run.runToCursor', label: 'Run to Cursor', category: 'Run', shortcut: 'Ctrl+F10', enabled: !!fileName && status !== 'finished' && status !== 'running', run: () => { runToCursor(); notify('Running to cursor...') } },
    { id: 'run.stop', label: 'Stop', category: 'Run', shortcut: 'Shift+F5', enabled: status === 'running' || status === 'paused', run: () => { stop(); notify('Execution paused/stopped.') } },
    { id: 'run.restart', label: 'Restart', category: 'Run', shortcut: 'Ctrl+Shift+F5', enabled: !!fileName && status !== 'running', run: () => { reset(); notify('Restarted.') } },

    { id: 'debug.stepOver', label: 'Step Over', category: 'Debug', shortcut: 'F10', enabled: !!fileName && status !== 'finished' && status !== 'running', run: () => { step(); notify('Stepped.') } },
    { id: 'debug.stepInto', label: 'Step Into', category: 'Debug', shortcut: 'F11', enabled: bridgeReady && !!fileName && status !== 'finished' && status !== 'running', run: () => { stepInto(); notify('Stepped into.') } },
    { id: 'debug.stepOut', label: 'Step Out', category: 'Debug', shortcut: 'Shift+F11', enabled: bridgeReady && !!fileName && status !== 'finished' && status !== 'running', run: () => { stepOut(); notify('Stepped out.') } },
    { id: 'debug.toggleBreakpoint', label: 'Toggle Breakpoint', category: 'Debug', shortcut: 'F9', enabled: !!fileName && !!cursorLine, run: () => {
      if (!cursorLine) { notify('No current line to toggle breakpoint.'); return }
      toggleBreakpoint(cursorLine); notify(`Toggled breakpoint at line ${cursorLine}.`)
    } },

    { id: 'help.shortcuts', label: 'Keyboard Shortcuts', category: 'Help', shortcut: 'F1', enabled: true, run: () => { toggleShortcutsHelp() } },
  ]

  const get = (id: CommandId) => commands.find((c) => c.id === id)
  const runCommand = (id: CommandId) => {
    const cmd = get(id)
    if (!cmd) return
    if (!cmd.enabled) { notify(`${cmd.label} is disabled.`); return }
    cmd.run()
  }

  return { commands, get, run: runCommand }
}
