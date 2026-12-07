import { useMemo, useState } from 'react'
import { ChevronDown, ChevronRight, FunctionSquare, Database, Globe, Bookmark } from 'lucide-react'
import { useMothStore } from '../../store/useMothStore'
import { parseMipsOutline, type OutlineKind } from '../../lib/mipsOutline'

const kindIcon: Record<OutlineKind, typeof FunctionSquare> = {
  section: Bookmark,
  function: FunctionSquare,
  data: Database,
  global: Globe,
}

const kindClass: Record<OutlineKind, string> = {
  section: 'text-[var(--accent)]',
  function: 'text-[var(--text-soft)]',
  data: 'text-[var(--green-muted-2)]',
  global: 'text-[var(--yellow)]',
}

export function CodeOutline() {
  const code = useMothStore((s) => s.code)
  const fileName = useMothStore((s) => s.fileName)
  const requestReveal = useMothStore((s) => s.requestReveal)
  const [collapsed, setCollapsed] = useState(false)

  const symbols = useMemo(() => parseMipsOutline(code), [code])

  return (
    <div className="border-t border-[var(--line)] flex flex-col min-h-0 max-h-[42%] shrink-0">
      <button
        onClick={() => setCollapsed((v) => !v)}
        className="flex items-center gap-1.5 px-3 py-2 text-[11px] tracking-[0.12em] text-[var(--muted)] hover:text-[var(--text)] shrink-0"
        title={collapsed ? 'Expand outline' : 'Collapse outline'}
      >
        {collapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
        <span>OUTLINE</span>
        <span className="ml-auto text-[10px] text-[var(--muted-2)]">{symbols.length || ''}</span>
      </button>
      {!collapsed && (
        <div className="flex-1 min-h-0 overflow-auto pb-2">
          {symbols.length === 0 ? (
            <div className="px-4 py-2 text-[11px] text-[var(--muted-2)]">
              No sections or labels in this file yet.
            </div>
          ) : (
            symbols.map((sym, i) => {
              const Icon = kindIcon[sym.kind]
              return (
                <button
                  key={`${sym.line}-${sym.label}-${i}`}
                  onClick={() => requestReveal(fileName, sym.line)}
                  title={`${sym.label} — line ${sym.line} (${sym.section})`}
                  className="w-full flex items-center gap-2 px-3 py-[5px] text-left hover:bg-[var(--hover)] group"
                >
                  <Icon size={13} className={`shrink-0 ${kindClass[sym.kind]}`} />
                  <span className={`mono text-[12px] truncate ${sym.kind === 'section' ? 'font-semibold' : ''} ${kindClass[sym.kind]}`}>
                    {sym.label}
                  </span>
                  <span className="ml-auto mono text-[10px] text-[var(--muted-2)] shrink-0 group-hover:text-[var(--muted)]">
                    :{sym.line}
                  </span>
                </button>
              )
            })
          )}
        </div>
      )}
    </div>
  )
}
