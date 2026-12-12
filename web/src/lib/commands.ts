import { useMothStore } from '../store/useMothStore'
import { formatActiveEditor } from './activeEditor'
import { isMipsFile } from './fileTypes'

export type CommandId =
  | 'file.new' | 'file.open' | 'file.openWorkspaceFile' | 'file.workspaces' | 'file.saveWorkspaceAs' | 'file.renameWorkspace' | 'file.closeWorkspace' | 'file.save' | 'file.saveAs' | 'file.saveAll' | 'file.closeTab'
  | 'edit.undo' | 'edit.redo' | 'edit.find' | 'edit.replace' | 'edit.format'
  | 'view.toggleExplorer' | 'view.toggleTerminal' | 'view.toggleRightPanel'
  | 'view.zoomIn' | 'view.zoomOut' | 'view.resetZoom'
  | 'view.toggleWordWrap' | 'view.toggleLineNumbers' | 'view.toggleMinimap' | 'view.toggleCenteredLayout' | 'view.toggleFullscreen'
  | 'run.assemble' | 'run.run' | 'run.runNoDebug' | 'run.runToCursor' | 'run.stop' | 'run.restart'
  | 'debug.start' | 'debug.stepOver' | 'debug.stepInto' | 'debug.stepOut' | 'debug.toggleBreakpoint'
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
  const openWorkspaceFileDialog = useMothStore((s) => s.openWorkspaceFileDialog)
  const projectPath = useMothStore((s) => s.projectPath)
  const workspaceFile = useMothStore((s) => s.workspaceFile)
  const setShowWorkspaceChooser = useMothStore((s) => s.setShowWorkspaceChooser)
  const saveWorkspaceAs = useMothStore((s) => s.saveWorkspaceAs)
  const renameWorkspace = useMothStore((s) => s.renameWorkspace)
  const closeWorkspace = useMothStore((s) => s.closeWorkspace)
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
  const startDebug = useMothStore((s) => s.startDebug)
  const debugSession = useMothStore((s) => s.debugSession)
  const setStatusMessage = useMothStore((s) => s.setStatusMessage)
  const toggleShortcutsHelp = useMothStore((s) => s.toggleShortcutsHelp)

  const isMips = isMipsFile(fileName)

  const notify = (msg: string) => {
    setStatusMessage(msg)
    window.clearTimeout((notify as any)._t)
    ;(notify as any)._t = window.setTimeout(() => setStatusMessage(null), 2200)
  }

  const commands: Command[] = [
    { id: 'file.new', label: 'New File', category: 'File', shortcut: 'Ctrl+N', enabled: true, run: () => { createFile() } },
    { id: 'file.open', label: 'Open File...', category: 'File', shortcut: 'Ctrl+O', enabled: bridgeReady, run: () => { openFileDialog() } },
    { id: 'file.openWorkspaceFile', label: 'Open Workspace from File...', category: 'File', shortcut: 'Ctrl+Shift+O', enabled: bridgeReady, run: () => { openWorkspaceFileDialog() } },
    { id: 'file.workspaces', label: 'Workspaces...', category: 'File', enabled: true, run: () => { setShowWorkspaceChooser(true) } },
    { id: 'file.saveWorkspaceAs', label: 'Save Workspace As...', category: 'File', enabled: bridgeReady && !!projectPath, run: () => { saveWorkspaceAs() } },
    { id: 'file.renameWorkspace', label: 'Rename Workspace...', category: 'File', enabled: bridgeReady && !!workspaceFile, run: () => { renameWorkspace() } },
    { id: 'file.closeWorkspace', label: 'Close Workspace', category: 'File', enabled: !!projectPath, run: () => { closeWorkspace() } },
    { id: 'file.save', label: 'Save', category: 'File', shortcut: 'Ctrl+S', enabled: !!fileName, run: () => { if (bridgeReady) { saveToDisk(false) } else { notify(fileName ? 'Save unavailable (desktop build only)' : 'No file to save.') } } },
    { id: 'file.saveAs', label: 'Save As...', category: 'File', shortcut: 'Ctrl+Shift+S', enabled: bridgeReady, run: () => { saveToDisk(true) } },
    { id: 'file.saveAll', label: 'Save All', category: 'File', enabled: bridgeReady, run: () => { saveAllToDisk() } },
    { id: 'file.closeTab', label: 'Close Editor', category: 'File', shortcut: 'Ctrl+W', enabled: !!fileName, run: () => { closeActiveTab() } },

    { id: 'edit.undo', label: 'Undo', category: 'Edit', shortcut: 'Ctrl+Z', enabled: !!fileName, run: () => notify('Editor undo: Ctrl+Z') },
    { id: 'edit.redo', label: 'Redo', category: 'Edit', shortcut: 'Ctrl+Y', enabled: !!fileName, run: () => notify('Editor redo: Ctrl+Y') },
    { id: 'edit.find', label: 'Find', category: 'Edit', shortcut: 'Ctrl+F', enabled: true, run: () => { setSearchMode('find') } },
    { id: 'edit.replace', label: 'Replace', category: 'Edit', shortcut: 'Ctrl+H', enabled: true, run: () => { setSearchMode('replace') } },
    { id: 'edit.format', label: 'Format Document', category: 'Edit', shortcut: 'Shift+Alt+F', enabled: !!fileName, run: () => { formatActiveEditor() } },

    { id: 'view.toggleExplorer', label: 'Toggle Explorer', category: 'View', shortcut: 'Ctrl+B', enabled: true, run: () => { toggleExplorer() } },
    { id: 'view.toggleTerminal', label: 'Toggle Terminal', category: 'View', shortcut: 'Ctrl+`', enabled: true, run: () => { toggleTerminal() } },
    { id: 'view.toggleRightPanel', label: 'Toggle Right Panel', category: 'View', shortcut: 'Ctrl+Alt+B', enabled: true, run: () => { toggleRightPanel() } },
    { id: 'view.zoomIn', label: 'Zoom In', category: 'View', shortcut: 'Ctrl+=', enabled: !!fileName, run: () => { increaseFontSize() } },
    { id: 'view.zoomOut', label: 'Zoom Out', category: 'View', shortcut: 'Ctrl+-', enabled: !!fileName, run: () => { decreaseFontSize() } },
    { id: 'view.resetZoom', label: 'Reset Zoom', category: 'View', shortcut: 'Ctrl+0', enabled: !!fileName, run: () => { resetFontSize() } },
    { id: 'view.toggleWordWrap', label: 'Toggle Word Wrap', category: 'View', enabled: !!fileName, run: () => { toggleWordWrap() } },
    { id: 'view.toggleLineNumbers', label: 'Toggle Line Numbers', category: 'View', enabled: !!fileName, run: () => { toggleLineNumbers() } },
    { id: 'view.toggleMinimap', label: 'Toggle Minimap', category: 'View', enabled: !!fileName, run: () => { toggleMinimap() } },
    { id: 'view.toggleCenteredLayout', label: 'Toggle Centered Layout', category: 'View', enabled: !!fileName, run: () => { toggleCenteredLayout() } },
    { id: 'view.toggleFullscreen', label: 'Toggle Full Screen Editor', category: 'View', enabled: true, run: () => { toggleEditorFullscreen() } },

    { id: 'run.assemble', label: 'Assemble', category: 'Run', shortcut: 'Ctrl+Shift+A', enabled: bridgeReady && isMips, run: () => { if (bridgeReady) { assembleBackend() } else { notify('Assemble unavailable (desktop build only)') } } },
    { id: 'run.run', label: 'Run / Continue', category: 'Run', shortcut: 'F5', enabled: isMips && status !== 'running', run: () => { run() } },
    { id: 'run.runNoDebug', label: 'Run Without Debugging', category: 'Run', shortcut: 'Ctrl+F5', enabled: bridgeReady && isMips && status !== 'running', run: () => { runWithoutDebugging() } },
    { id: 'run.runToCursor', label: 'Run to Cursor', category: 'Run', shortcut: 'Ctrl+F10', enabled: isMips && status !== 'finished' && status !== 'running', run: () => { runToCursor() } },
    { id: 'run.stop', label: 'Stop', category: 'Run', shortcut: 'Shift+F5', enabled: status === 'running' || status === 'paused' || debugSession, run: () => { stop() } },
    { id: 'run.restart', label: 'Restart', category: 'Run', shortcut: 'Ctrl+Shift+F5', enabled: isMips && status !== 'running', run: () => { if (debugSession) { startDebug(true) } else { reset() } } },

    { id: 'debug.start', label: 'Debug', category: 'Debug', enabled: bridgeReady && isMips && status !== 'running', run: () => { startDebug() } },
    { id: 'debug.stepOver', label: 'Step Over', category: 'Debug', shortcut: 'F10', enabled: isMips && status !== 'finished' && status !== 'running', run: () => { step() } },
    { id: 'debug.stepInto', label: 'Step Into', category: 'Debug', shortcut: 'F11', enabled: bridgeReady && isMips && status !== 'finished' && status !== 'running', run: () => { stepInto() } },
    { id: 'debug.stepOut', label: 'Step Out', category: 'Debug', shortcut: 'Shift+F11', enabled: bridgeReady && isMips && status !== 'finished' && status !== 'running', run: () => { stepOut() } },
    { id: 'debug.toggleBreakpoint', label: 'Toggle Breakpoint', category: 'Debug', shortcut: 'F9', enabled: isMips && !!cursorLine, run: () => {
      if (!cursorLine) { notify('No current line'); return }
      toggleBreakpoint(cursorLine)
    } },

    { id: 'help.shortcuts', label: 'Keyboard Shortcuts', category: 'Help', shortcut: 'F1', enabled: true, run: () => { toggleShortcutsHelp() } },
  ]

  const get = (id: CommandId) => commands.find((c) => c.id === id)
  const runCommand = (id: CommandId) => {
    const cmd = get(id)
    if (!cmd) return
    if (!cmd.enabled) { notify(`${cmd.label} disabled`); return }
    cmd.run()
  }

  return { commands, get, run: runCommand }
}
