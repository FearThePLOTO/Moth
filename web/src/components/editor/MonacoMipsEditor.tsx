import { useEffect, useRef } from 'react'
import * as monaco from 'monaco-editor'
import '../../lib/compactMarkerPeek'
import '../../lib/hoverLayout'
import EditorWorker from 'monaco-editor/editor/editor.worker?worker'
import { isMipsFile } from '../../lib/fileTypes'
import { bridgeLint } from '../../lib/mothBridge'
import { registerMipsLanguage, MIPS_LANGUAGE_ID } from '../../lib/mipsLanguage'
import { defineMothTheme, MOTH_LIGHT_THEME, MOTH_THEME } from '../../lib/mothTheme'
import { setActiveEditor } from '../../lib/activeEditor'
import { closeAllMarkerPeeks, closeStaleMarkerPeeks } from '../../lib/markerPeek'
import { getProblems, useMothStore } from '../../store/useMothStore'

// Monaco needs a worker factory. Without it the ESM build tries to import
// webWorkerBootstrap.js at runtime and fails in the bundled app. The MIPS
// language is Monarch-only, so the generic editor worker is all we need.
declare global {
  interface Window {
    MonacoEnvironment?: monaco.Environment
  }
}
window.MonacoEnvironment = {
  getWorker: () => new EditorWorker(),
}

let registered = false

export interface MonacoScrollInfo {
  firstLine: number
  lastLine: number
  percent: number
}

export function MonacoMipsEditor({ onScrollInfo }: { onScrollInfo?: (info: MonacoScrollInfo) => void }) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null)
  const decorationsRef = useRef<string[]>([])
  const bpDecorationsRef = useRef<string[]>([])
  const breakpointHintRef = useRef<string[]>([])
  const hintLineRef = useRef<number | null>(null)
  const editorTheme = useMothStore((s) => s.editorTheme)
  const code = useMothStore((s) => s.code)
  const fileName = useMothStore((s) => s.fileName)
  const isMips = isMipsFile(fileName)
  const setCode = useMothStore((s) => s.setCode)
  const currentLine = useMothStore((s) => s.currentLine)
  const breakpoints = useMothStore((s) => s.breakpoints)
  const revealRequest = useMothStore((s) => s.revealRequest)
  const searchHighlight = useMothStore((s) => s.searchHighlight)
  const editorFontSize = useMothStore((s) => s.editorFontSize)
  const editorWordWrap = useMothStore((s) => s.editorWordWrap)
  const editorShowLineNumbers = useMothStore((s) => s.editorShowLineNumbers)
  const editorShowMinimap = useMothStore((s) => s.editorShowMinimap)
  const lintErrors = useMothStore((s) => s.lintErrors)
  const runtimeError = useMothStore((s) => s.runtimeError)
  const setLintErrors = useMothStore((s) => s.setLintErrors)
  const lintingEnabled = useMothStore((s) => s.editorLiveLinting)
  const bridgeReady = useMothStore((s) => s.bridgeReady)
  const searchDecorationsRef = useRef<string[]>([])
  const scrollCallbackRef = useRef(onScrollInfo)
  const lintSequenceRef = useRef(0)

  useEffect(() => {
    scrollCallbackRef.current = onScrollInfo
  }, [onScrollInfo])

  useEffect(() => {
    const container = containerRef.current
    if (!container || editorRef.current) return

    if (!registered) {
      registerMipsLanguage(monaco)
      defineMothTheme(monaco)
      registered = true
    }

    const settings = useMothStore.getState()
    const editor = monaco.editor.create(container, {
      value: code,
      language: isMipsFile(settings.fileName) ? MIPS_LANGUAGE_ID : 'plaintext',
      theme: settings.editorTheme === 'light' ? MOTH_LIGHT_THEME : MOTH_THEME,
      fontFamily: '"JetBrains Mono", ui-monospace, monospace',
      fontSize: settings.editorFontSize,
      lineHeight: Math.round(settings.editorFontSize * 1.6),
      wordWrap: settings.editorWordWrap ? 'on' : 'off',
      lineNumbers: settings.editorShowLineNumbers ? 'on' : 'off',
      minimap: {
        enabled: settings.editorShowMinimap,
        scale: 1,
        showSlider: 'always',
        renderCharacters: false,
        maxColumn: 140,
      },
      roundedSelection: false,
      scrollBeyondLastLine: false,
      automaticLayout: true,
      padding: { top: 14, bottom: 14 },
      glyphMargin: true,
      lineNumbersMinChars: 3,
      renderLineHighlight: 'all',
      cursorBlinking: 'smooth',
      smoothScrolling: true,
      tabSize: 4,
      // Our editor sits below the app chrome; letting Monaco place the hover
      // above the line hides its header under the menu bar at the editor top.
      hover: { above: false },
    })

    editor.onDidChangeModelContent(() => {
      setCode(editor.getValue())
    })

    editor.onDidChangeCursorPosition((e) => {
      const state = useMothStore.getState()
      if (state.cursorLine !== e.position.lineNumber || state.cursorColumn !== e.position.column) {
        state.setCursorPosition(e.position.lineNumber, e.position.column)
      }
    })

    // VS Code-style hint: a faint red dot follows the cursor over an empty
    // breakpoint cell. It is a decoration, not part of the breakpoint list.
    const setBreakpointHint = (line: number | null) => {
      if (hintLineRef.current === line) return
      hintLineRef.current = line
      breakpointHintRef.current = editor.deltaDecorations(
        breakpointHintRef.current,
        line === null ? [] : [{
          range: new monaco.Range(line, 1, line, 1),
          options: {
            glyphMarginClassName: 'moth-breakpoint-hint',
          },
        }],
      )
    }

    editor.onMouseDown((e) => {
      if (e.target.type === monaco.editor.MouseTargetType.GUTTER_GLYPH_MARGIN && e.target.position && isMipsFile(useMothStore.getState().fileName)) {
        useMothStore.getState().toggleBreakpoint(e.target.position.lineNumber)
        setBreakpointHint(null)
      }
    })

    editor.onMouseMove((e) => {
      const state = useMothStore.getState()
      if (!isMipsFile(state.fileName)) {
        setBreakpointHint(null)
        return
      }
      const line = e.target.type === monaco.editor.MouseTargetType.GUTTER_GLYPH_MARGIN ? e.target.position?.lineNumber : null
      setBreakpointHint(line && !state.breakpoints.includes(line) ? line : null)
    })
    editor.onMouseLeave(() => setBreakpointHint(null))

    editor.addCommand(monaco.KeyCode.F9, () => {
      const state = useMothStore.getState()
      const pos = editor.getPosition()
      if (pos && isMipsFile(state.fileName)) state.toggleBreakpoint(pos.lineNumber)
    })

    // Visible scroll position (first/last line + percent) for the overlay indicator
    const reportScroll = () => {
      const cb = scrollCallbackRef.current
      if (!cb) return
      const model = editor.getModel()
      if (!model) return
      const lineHeight = Math.max(1, Math.round(useMothStore.getState().editorFontSize * 1.6))
      const lineCount = model.getLineCount()
      const firstLine = Math.min(lineCount, Math.max(1, Math.floor(editor.getScrollTop() / lineHeight) + 1))
      const visible = Math.ceil(editor.getLayoutInfo().height / lineHeight)
      const lastLine = Math.min(lineCount, firstLine + Math.max(0, visible - 1))
      const viewportHeight = editor.getLayoutInfo().height
      const denom = Math.max(1, editor.getScrollHeight() - viewportHeight)
      const percent = Math.min(100, Math.max(0, Math.round((editor.getScrollTop() / denom) * 100)))
      cb({ firstLine, lastLine, percent })
    }
    const scrollDisposable = editor.onDidScrollChange(reportScroll)

    // Ctrl/Cmd + mouse wheel zoom (synced with the store font size)
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return
      if (editor.getLayoutInfo().width === 0) return
      e.preventDefault()
      const state = useMothStore.getState()
      if (e.deltaY < 0) state.increaseFontSize()
      else if (e.deltaY > 0) state.decreaseFontSize()
    }
    container.addEventListener('wheel', onWheel, { passive: false })

    editorRef.current = editor
    setActiveEditor(editor)
    // Monaco measures character widths when the editor is created, but the
    // web fonts may still be loading at that moment (font-display: swap).
    // The caret then advances with the fallback metrics while the glyphs
    // render wider, so the caret drifts behind the text while typing.
    // Remeasure as soon as the fonts are ready.
    const remeasure = () => monaco.editor.remeasureFonts()
    void document.fonts?.ready.then(remeasure)
    document.fonts?.addEventListener('loadingdone', remeasure)
    reportScroll()
    return () => {
      document.fonts?.removeEventListener('loadingdone', remeasure)
      container.removeEventListener('wheel', onWheel)
      scrollDisposable.dispose()
      setActiveEditor(null)
      editor.dispose()
      editorRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Relayout whenever the container itself resizes (Explorer/right-panel
  // toggles, divider drags, fullscreen) — flex resizes don't fire a window
  // resize, which automaticLayout alone can miss, leaving black gaps.
  // Separate effect so it also installs on hot-reloaded editors.
  useEffect(() => {
    const container = containerRef.current
    const editor = editorRef.current
    if (!container || !editor || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => {
      editor.layout()
    })
    observer.observe(container)
    return () => observer.disconnect()
  }, [])

  // Switch the Monaco theme together with the app theme.
  useEffect(() => {
    monaco.editor.setTheme(editorTheme === 'light' ? MOTH_LIGHT_THEME : MOTH_THEME)
  }, [editorTheme])

  // Plain text for anything that is not a MIPS source.
  useEffect(() => {
    const model = editorRef.current?.getModel()
    if (model) monaco.editor.setModelLanguage(model, isMips ? MIPS_LANGUAGE_ID : 'plaintext')
  }, [isMips, fileName])

  // Apply display settings (zoom / wrap / line numbers / minimap)
  useEffect(() => {
    const editor = editorRef.current
    if (!editor) return
    editor.updateOptions({
      fontSize: editorFontSize,
      lineHeight: Math.round(editorFontSize * 1.6),
      wordWrap: editorWordWrap ? 'on' : 'off',
      lineNumbers: editorShowLineNumbers ? 'on' : 'off',
      minimap: {
        enabled: editorShowMinimap,
        scale: 1,
        showSlider: 'always',
        renderCharacters: false,
        maxColumn: 140,
      },
    })
  }, [editorFontSize, editorWordWrap, editorShowLineNumbers, editorShowMinimap])

  // Sync external code resets (file switch, programmatic changes). Read the
  // latest store value instead of the render prop: with fast typing a
  // keystroke can land between render and effect, and setValue() with the
  // stale text would wipe the last character and leave the caret before it.
  useEffect(() => {
    const editor = editorRef.current
    if (!editor) return
    const latest = useMothStore.getState().code
    if (editor.getValue() !== latest) {
      editor.setValue(latest)
    }
  }, [code])

  // Live linting: debounce keystrokes, then ask the real assembler. The
  // sequence guard drops responses for code that has already changed.
  useEffect(() => {
    if (!lintingEnabled || !isMips) {
      lintSequenceRef.current += 1
      setLintErrors([])
      return
    }
    if (!bridgeReady) return
    const sequence = ++lintSequenceRef.current
    const timer = window.setTimeout(() => {
      void bridgeLint(code).then((errors) => {
        if (sequence === lintSequenceRef.current && errors) setLintErrors(errors)
      })
    }, 350)
    return () => window.clearTimeout(timer)
  }, [code, lintingEnabled, bridgeReady, isMips, setLintErrors])

  // Show the one problems list (assembler diagnostics + located runtime
  // error) as Monaco markers on the exact token spans.
  useEffect(() => {
    const editor = editorRef.current
    const model = editor?.getModel()
    if (!model) return
    const lineCount = model.getLineCount()
    const problems = getProblems({ lintErrors, runtimeError })
    monaco.editor.setModelMarkers(
      model,
      'moth',
      isMips ? problems.flatMap((error) => {
        if (error.line === null) return []
        const line = Math.min(Math.max(1, error.line), lineCount)
        const maxColumn = Math.max(1, model.getLineMaxColumn(line))
        const startColumn = Math.min(Math.max(1, error.column), maxColumn)
        return [{
          severity: monaco.MarkerSeverity.Error,
          message: error.message,
          source: 'moth',
          startLineNumber: line,
          startColumn,
          endLineNumber: line,
          endColumn: startColumn + Math.max(1, error.length),
        }]
      }) : [],
    )
    // A fixed or deleted error leaves Monaco's peek stale instead of closing
    // it. Close it here so the panel never outlives the problem it shows.
    const root = containerRef.current
    if (problems.length === 0) {
      closeAllMarkerPeeks(root)
    } else {
      closeStaleMarkerPeeks(root)
      queueMicrotask(() => closeStaleMarkerPeeks(root))
    }
  }, [lintErrors, runtimeError, isMips, fileName])

  // Highlight current debug line
  useEffect(() => {
    const editor = editorRef.current
    if (!editor) return
    const model = editor.getModel()
    if (!model) return

    if (currentLine && currentLine > 0 && currentLine <= model.getLineCount()) {
      decorationsRef.current = editor.deltaDecorations(decorationsRef.current, [
        {
          range: new monaco.Range(currentLine, 1, currentLine, 1),
          options: {
            isWholeLine: true,
            className: 'moth-current-line',
            glyphMarginClassName: 'moth-current-glyph',
            linesDecorationsClassName: 'moth-current-line-margin',
          },
        },
      ])
      editor.revealLineInCenter(currentLine)
    } else {
      decorationsRef.current = editor.deltaDecorations(decorationsRef.current, [])
    }
  }, [currentLine])

  // Breakpoint decorations
  useEffect(() => {
    const editor = editorRef.current
    if (!editor) return
    bpDecorationsRef.current = editor.deltaDecorations(bpDecorationsRef.current,
      isMips ? breakpoints.map((line) => ({
        range: new monaco.Range(line, 1, line, 1),
        options: {
          glyphMarginClassName: 'moth-breakpoint-glyph',
          glyphMarginHoverMessage: { value: 'Breakpoint' },
        },
      })) : []
    )
  }, [breakpoints, isMips])

  // Reveal requested line (from search results / code outline)
  useEffect(() => {
    const editor = editorRef.current
    if (!editor || !revealRequest) return
    const model = editor.getModel()
    if (!model) return
    const line = Math.max(1, Math.min(revealRequest.line, model.getLineCount()))
    const column = Math.min(Math.max(1, revealRequest.column ?? 1), Math.max(1, model.getLineMaxColumn(line)))
    editor.revealLineInCenter(line)
    editor.setPosition({ lineNumber: line, column })
    editor.focus()
  }, [revealRequest])

  // Search match highlights
  useEffect(() => {
    const editor = editorRef.current
    if (!editor) return
    const model = editor.getModel()
    if (!model) return
    if (!searchHighlight || !searchHighlight.query) {
      searchDecorationsRef.current = editor.deltaDecorations(searchDecorationsRef.current, [])
      return
    }
    const { query, caseSensitive, wholeWord, useRegex } = searchHighlight
    const text = model.getValue()
    const lines = text.split('\n')
    const decos: monaco.editor.IModelDeltaDecoration[] = []
    let re: RegExp | null = null
    try {
      if (useRegex) {
        const src = wholeWord ? `\b(?:${query})\b` : query
        re = new RegExp(src, caseSensitive ? 'g' : 'gi')
      } else if (wholeWord) {
        re = new RegExp(`\b${query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\b`, caseSensitive ? 'g' : 'gi')
      }
    } catch {
      searchDecorationsRef.current = editor.deltaDecorations(searchDecorationsRef.current, [])
      return
    }
    lines.forEach((line, i) => {
      if (re) {
        re.lastIndex = 0
        let m: RegExpExecArray | null
        while ((m = re.exec(line))) {
          decos.push({ range: new monaco.Range(i + 1, m.index + 1, i + 1, m.index + 1 + m[0].length), options: { inlineClassName: 'moth-search-hit' } })
          if (!m[0]) break
        }
      } else {
        const hay = caseSensitive ? line : line.toLowerCase()
        const needle = caseSensitive ? query : query.toLowerCase()
        let pos = 0
        while (true) {
          const idx = hay.indexOf(needle, pos)
          if (idx === -1) break
          decos.push({ range: new monaco.Range(i + 1, idx + 1, i + 1, idx + 1 + needle.length), options: { inlineClassName: 'moth-search-hit' } })
          pos = idx + Math.max(1, needle.length)
        }
      }
    })
    searchDecorationsRef.current = editor.deltaDecorations(searchDecorationsRef.current, decos)
  }, [searchHighlight, code])

  return <div ref={containerRef} className="h-full w-full min-w-0 overflow-hidden" />
}
