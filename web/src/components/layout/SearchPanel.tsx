import { ChevronDown, ChevronRight, X, CaseSensitive, Regex, WholeWord, Replace, ReplaceAll, Filter, ArrowUp, ArrowDown } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useMothStore } from '../../store/useMothStore'

type Match = { file: string; line: number; text: string; start: number; end: number }

function escapeRegExp(s: string) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') }

export function SearchPanel({ width }: { width?: number }) {
  const files = useMothStore((s) => s.files)
  const currentFile = useMothStore((s) => s.fileName)
  const setLeftView = useMothStore((s) => s.setLeftView)
  const requestReveal = useMothStore((s) => s.requestReveal)
  const setSearchHighlight = useMothStore((s) => s.setSearchHighlight)
  const searchMode = useMothStore((s) => s.searchMode)
  const [query, setQuery] = useState('')
  const [replaceText, setReplaceText] = useState('')
  const [showReplace, setShowReplace] = useState(true)
  const [showFilters, setShowFilters] = useState(false)
  const [include, setInclude] = useState('')
  const [exclude, setExclude] = useState('')
  const [caseSensitive, setCaseSensitive] = useState(false)
  const [wholeWord, setWholeWord] = useState(false)
  const [useRegex, setUseRegex] = useState(false)
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})
  const [history, setHistory] = useState<string[]>([])
  const [status, setStatus] = useState('')
  const searchInputRef = useRef<HTMLInputElement>(null)
  const replaceInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (searchMode === 'replace') {
      setShowReplace(true)
      setTimeout(() => replaceInputRef.current?.focus(), 0)
    } else {
      setTimeout(() => searchInputRef.current?.focus(), 0)
    }
  }, [searchMode])

  const filteredFiles = useMemo(() => {
    const inc = include.trim()
    const exc = exclude.trim()
    return Object.entries(files).filter(([name]) => {
      if (inc && !name.toLowerCase().includes(inc.toLowerCase())) return false
      if (exc && name.toLowerCase().includes(exc.toLowerCase())) return false
      return true
    })
  }, [files, include, exclude])

  const results = useMemo(() => {
    if (!query) return [] as Match[]
    const out: Match[] = []
    const flags = caseSensitive ? 'g' : 'gi'
    let re: RegExp | null = null
    try {
      if (useRegex) {
        const src = wholeWord ? `\\b(?:${query})\\b` : query
        re = new RegExp(src, flags)
      } else if (wholeWord) {
        re = new RegExp(`\\b${escapeRegExp(query)}\\b`, flags)
      }
    } catch {
      return []
    }
    for (const [file, content] of filteredFiles) {
      const lines = content.split('\n')
      lines.forEach((line, i) => {
        if (re) {
          re.lastIndex = 0
          let m: RegExpExecArray | null
          while ((m = re.exec(line))) {
            out.push({ file, line: i + 1, text: line, start: m.index, end: m.index + m[0].length })
            if (!m[0]) break
          }
        } else {
          const hay = caseSensitive ? line : line.toLowerCase()
          const needle = caseSensitive ? query : query.toLowerCase()
          let pos = 0
          while (true) {
            const idx = hay.indexOf(needle, pos)
            if (idx === -1) break
            out.push({ file, line: i + 1, text: line, start: idx, end: idx + needle.length })
            pos = idx + Math.max(1, needle.length)
          }
        }
      })
    }
    return out
  }, [filteredFiles, query, caseSensitive, wholeWord, useRegex])

  const grouped = useMemo(() => {
    const map = new Map<string, Match[]>()
    for (const r of results) {
      if (!map.has(r.file)) map.set(r.file, [])
      map.get(r.file)!.push(r)
    }
    return Array.from(map.entries())
  }, [results])

  useEffect(() => {
    if (!query) { setSearchHighlight(null); return }
    setSearchHighlight({ query, caseSensitive, wholeWord, useRegex })
  }, [query, caseSensitive, wholeWord, useRegex, setSearchHighlight])

  const [matchIndex, setMatchIndex] = useState(0)
  useEffect(() => { setMatchIndex(0) }, [query, caseSensitive, wholeWord, useRegex, include, exclude])

  const goMatch = (dir: 1 | -1) => {
    if (!results.length) return
    const next = (matchIndex + dir + results.length) % results.length
    setMatchIndex(next)
    const m = results[next]
    rememberQuery()
    requestReveal(m.file, m.line)
  }

  const rememberQuery = () => {
    const q = query.trim()
    if (!q) return
    setHistory((h) => [q, ...h.filter((x) => x !== q)].slice(0, 8))
  }

  const replaceInFile = (file: string, all: boolean) => {
    const content = files[file]
    if (!content || !query) return
    let next = content
    let count = 0
    try {
      if (useRegex || wholeWord) {
        const src = useRegex ? (wholeWord ? `\\b(?:${query})\\b` : query) : `\\b${escapeRegExp(query)}\\b`
        const reAll = new RegExp(src, caseSensitive ? 'g' : 'gi')
        count = (content.match(reAll) || []).length
        const re = new RegExp(src, caseSensitive ? (all ? 'g' : '') : (all ? 'gi' : 'i'))
        next = content.replace(re, replaceText)
      } else {
        const reAll = new RegExp(escapeRegExp(query), caseSensitive ? 'g' : 'gi')
        count = (content.match(reAll) || []).length
        if (all) {
          const re = new RegExp(escapeRegExp(query), caseSensitive ? 'g' : 'gi')
          next = content.replace(re, replaceText)
        } else {
          const hay = caseSensitive ? content : content.toLowerCase()
          const needle = caseSensitive ? query : query.toLowerCase()
          const idx = hay.indexOf(needle)
          if (idx >= 0) next = content.slice(0, idx) + replaceText + content.slice(idx + query.length)
        }
      }
    } catch { setStatus('Invalid search pattern.'); return }
    if (next === content) { setStatus('No replacement made.'); return }
    useMothStore.setState((s) => {
      const files2 = { ...s.files, [file]: next }
      return { files: files2, code: s.fileName === file ? next : s.code, consoleLines: [...s.consoleLines, `Replaced ${all ? count : 1} occurrence(s) in ${file}.`] }
    })
    setStatus(`Replaced ${all ? count : 1} occurrence(s) in ${file}.`)
  }

  const replaceAllProject = () => {
    rememberQuery()
    let total = 0
    for (const [, matches] of grouped) total += matches.length
    for (const [file] of grouped) replaceInFile(file, true)
    if (total > 0) {
      useMothStore.setState((s) => ({ consoleLines: [...s.consoleLines, `Replace All: ${total} occurrence(s) across ${grouped.length} file(s).`] }))
      setStatus(`Replace All: ${total} occurrence(s) across ${grouped.length} file(s).`)
    } else {
      setStatus('No matches to replace.')
    }
  }

  const renderSnippet = (m: Match) => {
    const before = m.text.slice(Math.max(0, m.start - 18), m.start)
    const mid = m.text.slice(m.start, m.end)
    const after = m.text.slice(m.end, m.end + 40)
    return (
      <div className="mono text-[12px] text-[var(--text-soft)] truncate pl-2">
        {before}<span className="bg-[var(--green-line-6)] text-[var(--green-text-5)] rounded-[2px] px-[1px]">{mid}</span>{after}
      </div>
    )
  }

  return (
    <aside style={{ width: width ?? 260 }} className="min-w-0 border-r border-[var(--line)] bg-[var(--panel)] flex flex-col h-full">
      <div className="px-4 py-2.5 text-[11px] tracking-[0.12em] text-[var(--muted)] flex items-center justify-between">
        <span>SEARCH</span>
        <button onClick={() => setLeftView('explorer')} title="Close search" className="text-[var(--muted)] hover:text-[var(--text)]"><X size={14} /></button>
      </div>

      <div className="p-2 border-b border-[var(--line)] space-y-2">
        <div className="flex gap-1 items-start">
          <button onClick={() => setShowReplace((v) => !v)} className="p-1 text-[var(--muted)] hover:text-[var(--text)] mt-1" title="Toggle Replace">
            {showReplace ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          </button>
          <div className="flex-1 min-w-0 space-y-2">
            <div className="relative">
              <input
                ref={searchInputRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') rememberQuery() }}
                placeholder="Search"
                list="moth-search-history"
                className="w-full bg-[var(--surface-2)] border border-[var(--line-strong)] focus:border-[var(--green-line-3)] rounded px-2 py-1.5 pr-[84px] text-[12px] text-[var(--text)] outline-none"
              />
              <datalist id="moth-search-history">
                {history.map((h) => <option key={h} value={h} />)}
              </datalist>
              <div className="absolute right-1 top-1 flex items-center gap-0.5">
                <button onClick={() => { const next = !caseSensitive; setCaseSensitive(next); const active = [next ? 'Match Case' : null, wholeWord ? 'Whole Word' : null, useRegex ? 'Regex' : null].filter(Boolean); setStatus(active.length ? `Active: ${active.join(', ')}` : 'No search options active') }} title="Match Case" aria-pressed={caseSensitive} className={`p-1 rounded border transition-colors ${caseSensitive ? 'text-[var(--green-text)] bg-[var(--green-strong)] border-[var(--green-bright)] shadow-[inset_0_0_0_1px_rgba(127,208,111,0.35)]' : 'text-[var(--muted)] border-transparent hover:text-[var(--text)] hover:bg-[var(--hover)]'}`}><CaseSensitive size={14} /></button>
                <button onClick={() => { const next = !wholeWord; setWholeWord(next); const active = [caseSensitive ? 'Match Case' : null, next ? 'Whole Word' : null, useRegex ? 'Regex' : null].filter(Boolean); setStatus(active.length ? `Active: ${active.join(', ')}` : 'No search options active') }} title="Match Whole Word" aria-pressed={wholeWord} className={`p-1 rounded border transition-colors ${wholeWord ? 'text-[var(--green-text)] bg-[var(--green-strong)] border-[var(--green-bright)] shadow-[inset_0_0_0_1px_rgba(127,208,111,0.35)]' : 'text-[var(--muted)] border-transparent hover:text-[var(--text)] hover:bg-[var(--hover)]'}`}><WholeWord size={14} /></button>
                <button onClick={() => { const next = !useRegex; setUseRegex(next); const active = [caseSensitive ? 'Match Case' : null, wholeWord ? 'Whole Word' : null, next ? 'Regex' : null].filter(Boolean); setStatus(active.length ? `Active: ${active.join(', ')}` : 'No search options active') }} title="Use Regular Expression" aria-pressed={useRegex} className={`p-1 rounded border transition-colors ${useRegex ? 'text-[var(--green-text)] bg-[var(--green-strong)] border-[var(--green-bright)] shadow-[inset_0_0_0_1px_rgba(127,208,111,0.35)]' : 'text-[var(--muted)] border-transparent hover:text-[var(--text)] hover:bg-[var(--hover)]'}`}><Regex size={14} /></button>
              </div>
            </div>

            {showReplace && (
              <div className="flex items-center gap-1">
                <input
                  ref={replaceInputRef}
                  value={replaceText}
                  onChange={(e) => setReplaceText(e.target.value)}
                  placeholder="Replace"
                  className="flex-1 min-w-0 bg-[var(--surface-2)] border border-[var(--line-strong)] focus:border-[var(--green-line-3)] rounded px-2 py-1.5 text-[12px] text-[var(--text)] outline-none"
                />
                <button title="Replace (current file)" onClick={() => { rememberQuery(); replaceInFile(currentFile, false) }} className="p-1.5 rounded text-[var(--muted)] hover:text-[var(--green-text)] hover:bg-[var(--green-bg-4)] active:bg-[var(--green-strong)] active:text-white border border-transparent hover:border-[var(--green-line-3)] active:border-[var(--green-bright)]"><Replace size={15} /></button>
                <button title="Replace All (project)" onClick={replaceAllProject} className="p-1.5 rounded text-[var(--muted)] hover:text-[var(--green-text)] hover:bg-[var(--green-bg-4)] active:bg-[var(--green-strong)] active:text-white border border-transparent hover:border-[var(--green-line-3)] active:border-[var(--green-bright)]"><ReplaceAll size={15} /></button>
              </div>
            )}

            <div className="flex flex-wrap gap-1 px-0.5">
              <span className={`text-[10px] px-1.5 py-0.5 rounded border ${caseSensitive ? 'text-[var(--green-text)] bg-[var(--green-strong)] border-[var(--green-bright)]' : 'text-[var(--muted)] bg-[var(--surface-4)] border-[var(--line-strong)]'}`}>Aa {caseSensitive ? 'ON' : 'OFF'}</span>
              <span className={`text-[10px] px-1.5 py-0.5 rounded border ${wholeWord ? 'text-[var(--green-text)] bg-[var(--green-strong)] border-[var(--green-bright)]' : 'text-[var(--muted)] bg-[var(--surface-4)] border-[var(--line-strong)]'}`}>Word {wholeWord ? 'ON' : 'OFF'}</span>
              <span className={`text-[10px] px-1.5 py-0.5 rounded border ${useRegex ? 'text-[var(--green-text)] bg-[var(--green-strong)] border-[var(--green-bright)]' : 'text-[var(--muted)] bg-[var(--surface-4)] border-[var(--line-strong)]'}`}>.* {useRegex ? 'ON' : 'OFF'}</span>
            </div>

            <button onClick={() => setShowFilters(v=>!v)} className="text-[11px] text-[var(--muted)] hover:text-[var(--text)] flex items-center gap-1">
              <Filter size={12} /> {showFilters ? 'Hide filters' : 'files to include/exclude'}
            </button>
            {showFilters && (
              <div className="space-y-1">
                <input value={include} onChange={(e)=>setInclude(e.target.value)} placeholder="files to include (e.g. .asm)" className="w-full bg-[var(--surface-2)] border border-[var(--line-strong)] rounded px-2 py-1 text-[11px] text-[var(--text)] outline-none" />
                <input value={exclude} onChange={(e)=>setExclude(e.target.value)} placeholder="files to exclude" className="w-full bg-[var(--surface-2)] border border-[var(--line-strong)] rounded px-2 py-1 text-[11px] text-[var(--text)] outline-none" />
              </div>
            )}
            {status && <div className="text-[11px] text-[var(--green-text)] bg-[var(--green-bg-4)] border border-[var(--green-line-3)] rounded px-2 py-1">{status}</div>}
          </div>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-auto">
        <div className="px-3 py-2 text-[11px] text-[var(--muted)] border-b border-[var(--line)] flex items-center justify-between gap-2">
          <span>{query ? `${results.length} results in ${grouped.length} files` : 'No search yet'}</span>
          <div className="flex items-center gap-1">
            {query && <span className="text-[10px] mr-1">{results.length ? `${matchIndex + 1}/${results.length}` : '0/0'}</span>}
            <button onClick={() => goMatch(-1)} title="Previous match" className="p-1 rounded hover:bg-[var(--hover)] hover:text-[var(--text)]"><ArrowUp size={13} /></button>
            <button onClick={() => goMatch(1)} title="Next match" className="p-1 rounded hover:bg-[var(--hover)] hover:text-[var(--text)]"><ArrowDown size={13} /></button>
          </div>
        </div>
        {!query && <div className="px-4 py-3 text-[12px] text-[var(--muted)]">Type to search across the project.</div>}
        {query && results.length === 0 && <div className="px-4 py-3 text-[12px] text-[var(--muted)]">No results found.</div>}

        {grouped.map(([file, matches]) => {
          const isCollapsed = !!collapsed[file]
          return (
            <div key={file} className="border-b border-[var(--line-soft)]">
              <button
                onClick={() => setCollapsed((c) => ({ ...c, [file]: !c[file] }))}
                className="w-full flex items-center gap-1 px-2 py-1.5 text-[12px] hover:bg-[var(--hover)] text-left"
              >
                {isCollapsed ? <ChevronRight size={14} className="text-[var(--muted)]" /> : <ChevronDown size={14} className="text-[var(--muted)]" />}
                <span className="text-[var(--text-2)] truncate">{file}</span>
                <span className="ml-auto text-[10px] text-[var(--muted)] bg-[var(--surface-6)] px-1.5 rounded">{matches.length}</span>
              </button>
              {!isCollapsed && matches.map((m, idx) => (
                <button
                  key={`${m.file}-${m.line}-${m.start}-${idx}`}
                  onClick={() => { rememberQuery(); requestReveal(m.file, m.line) }}
                  className="w-full px-6 py-1 hover:bg-[var(--surface-5)] text-left"
                  title={`${m.file}:${m.line}`}
                >
                  <div className="flex items-center gap-2 text-[10px] text-[var(--muted)]">
                    <span className="mono">Ln {m.line}, Col {m.start + 1}</span>
                  </div>
                  {renderSnippet(m)}
                </button>
              ))}
            </div>
          )
        })}
      </div>
    </aside>
  )
}
