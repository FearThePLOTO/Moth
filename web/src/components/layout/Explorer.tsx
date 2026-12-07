import { ChevronDown, ChevronRight, FileCode2, FileJson, FilePlus2, FolderPlus, RefreshCw, Folder, FolderOpen, Pencil, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useMothStore } from '../../store/useMothStore'
import { CodeOutline } from '../editor/CodeOutline'

type Node = { type: 'file' | 'folder'; name: string; children?: Node[]; open?: boolean }

// Explorer starts empty: the seeded demo files stay hidden until opened
// from disk, so a fresh launch shows no files at all.
const initialTree: Node[] = []
const DEMO_SEED_FILES = new Set(['main.asm', 'utils.asm', 'moth.config.json'])

function iconFor(name: string) {
  if (name.endsWith('.json')) return FileJson
  return FileCode2
}

function uniqueName(nodes: Node[], base: string) {
  let name = base
  let i = 1
  const names = new Set(nodes.map((n) => n.name))
  while (names.has(name)) { i += 1; name = base.replace(/(\.[^.]+)?$/, `-${i}$1`) }
  return name
}

function sortTree(nodes: Node[]): Node[] {
  const sorted = [...nodes].sort((a, b) => {
    if (a.type !== b.type) return a.type === 'folder' ? -1 : 1
    return a.name.localeCompare(b.name)
  })
  for (const node of sorted) {
    if (node.children) node.children = sortTree(node.children)
  }
  return sorted
}

function buildTree(paths: string[]): Node[] {
  const roots: Node[] = []
  const folders = new Map<string, Node>()
  for (const path of paths) {
    const parts = path.split('/').filter(Boolean)
    if (parts.length === 0) continue
    let siblings = roots
    let prefix = ''
    for (let i = 0; i < parts.length - 1; i++) {
      prefix = prefix ? `${prefix}/${parts[i]}` : parts[i]
      let folder = folders.get(prefix)
      if (!folder) {
        folder = { type: 'folder', name: prefix, children: [], open: true }
        folders.set(prefix, folder)
        siblings.push(folder)
      }
      siblings = folder.children ?? []
    }
    siblings.push({ type: 'file', name: path })
  }
  return sortTree(roots)
}

export function Explorer({ width }: { width?: number }) {
  const fileName = useMothStore((s) => s.fileName)
  const setFileName = useMothStore((s) => s.setFileName)
  const projectPath = useMothStore((s) => s.projectPath)
  const projectName = useMothStore((s) => s.projectName)
  const projectFiles = useMothStore((s) => s.files)
  const openedFiles = useMothStore((s) => s.openedFiles)
  const openTabs = useMothStore((s) => s.openTabs)
  const openProjectFolder = useMothStore((s) => s.openProjectFolder)
  const [closedFolders, setClosedFolders] = useState<Set<string>>(new Set())
  const [projectOpen, setProjectOpen] = useState(true)
  const [tree, setTree] = useState<Node[]>(initialTree)
  const [hoverActions, setHoverActions] = useState(false)
  const [menu, setMenu] = useState<{ x: number; y: number; target?: string } | null>(null)
  const [renaming, setRenaming] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')

  // Keep the tree in sync with the store's file map: a file opened from
  // disk (Open File) must show up in Explorer. The seeded demo files stay
  // hidden unless explicitly opened from disk, so Explorer starts empty.
  useEffect(() => {
    if (projectPath) return
    setTree((prev) => {
      const existing = new Set<string>()
      const collect = (nodes: Node[]): void => {
        for (const node of nodes) {
          existing.add(node.name)
          if (node.children) collect(node.children)
        }
      }
      collect(prev)
      const missing = Object.keys(projectFiles).filter(
        (name) =>
          !name.includes('/') &&
          !existing.has(name) &&
          // A file open in a tab must always be visible in the Explorer;
          // seeded demo files stay hidden until opened.
          (!DEMO_SEED_FILES.has(name) || openedFiles.includes(name) || openTabs.includes(name)),
      )
      return missing.length > 0
        ? [...prev, ...missing.map((name) => ({ type: 'file', name }) as Node)]
        : prev
    })
  }, [projectFiles, projectPath, openedFiles, openTabs])

  useEffect(() => {
    const close = () => setMenu(null)
    window.addEventListener('click', close)
    return () => window.removeEventListener('click', close)
  }, [])

  const addFile = (folderName?: string) => {
    const name = uniqueName(tree, 'untitled.asm')
    const file: Node = { type: 'file', name }
    if (!folderName) {
      setTree((t) => [...t, file])
    } else {
      setTree((t) => t.map((n) => n.type === 'folder' && n.name === folderName ? { ...n, open: true, children: [...(n.children || []), { type: 'file', name: uniqueName(n.children || [], 'untitled.asm') }] } : n))
      setProjectOpen(true)
      setMenu(null)
      return
    }
    setFileName(name)
    setProjectOpen(true)
    setMenu(null)
  }

  const addFolder = () => {
    const name = uniqueName(tree, 'new-folder')
    setTree((t) => [...t, { type: 'folder', name, children: [], open: true }])
    setProjectOpen(true)
    setMenu(null)
  }

  const refresh = () => {
    if (!projectPath) {
      setTree(
        buildTree(
          Object.keys(projectFiles).filter(
            (name) =>
              !name.includes('/') &&
              (!DEMO_SEED_FILES.has(name) || openedFiles.includes(name) || openTabs.includes(name)),
          ),
        ),
      )
    }
    setMenu(null)
  }

  const startRename = (name: string) => {
    setRenaming(name)
    setRenameValue(name)
    setMenu(null)
  }

  const commitRename = () => {
    if (!renaming) return
    const next = renameValue.trim()
    if (next && next !== renaming) {
      setTree((t) => t.map((n) => n.name === renaming ? { ...n, name: next } : { ...n, children: n.children?.map((c) => c.name === renaming ? { ...c, name: next } : c) }))
      useMothStore.setState((s) => {
        const files = { ...s.files }
        if (Object.prototype.hasOwnProperty.call(files, renaming)) {
          files[next] = files[renaming]
          delete files[renaming]
        }
        const openTabs = s.openTabs.map((t) => (t === renaming ? next : t))
        const fileName2 = s.fileName === renaming ? next : s.fileName
        return { files, openTabs, fileName: fileName2 }
      })
    }
    setRenaming(null)
  }

  const deleteNode = (name: string) => {
    setTree((t) => t.filter((n) => n.name !== name).map((n) => ({ ...n, children: n.children?.filter((c) => c.name !== name) })))
    useMothStore.setState((s) => {
      const files = { ...s.files }
      delete files[name]
      const openTabs = s.openTabs.filter((t) => t !== name)
      if (s.fileName === name) {
        if (openTabs.length === 0) return { files, openTabs: [], fileName: '', code: '' }
        const nextName = openTabs[0]
        const code = files[nextName] ?? ''
        return { files, openTabs, fileName: nextName, code }
      }
      return { files, openTabs }
    })
    setMenu(null)
  }

  const toggleFolder = (name: string) => {
    setTree((t) => t.map((n) => n.name === name && n.type === 'folder' ? { ...n, open: !n.open } : n))
  }

  const renderFile = (name: string, depth = 0) => {
    const Icon = iconFor(name)
    const active = name === fileName
    const isRenaming = renaming === name
    return (
      <div key={name} onContextMenu={(e) => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY, target: name }) }}>
        {isRenaming ? (
          <div className="mx-1 px-2 py-1" style={{ paddingLeft: 12 + depth * 12 }}>
            <input
              autoFocus
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              onBlur={commitRename}
              onKeyDown={(e) => { if (e.key === 'Enter') commitRename(); if (e.key === 'Escape') setRenaming(null) }}
              className="w-full bg-[var(--surface-2)] border border-[var(--green-line-5)] rounded px-2 py-1 text-[12px] mono text-[var(--text)] outline-none"
            />
          </div>
        ) : (
          <button
            onClick={() => setFileName(name)}
            onDoubleClick={() => startRename(name)}
            className={`w-[calc(100%-8px)] mx-1 flex items-center gap-2 px-2 py-1.5 rounded-sm text-[13px] text-left ${active ? 'bg-[var(--hover-6)] text-[var(--text)]' : 'text-[var(--text-soft-2)] hover:bg-[var(--surface-5)]'}`}
            style={{ paddingLeft: 12 + depth * 12 }}
          >
            <Icon size={15} className={active ? 'text-[var(--accent)]' : 'text-[var(--green-muted)]'} />
            <span className="mono truncate">{name.split('/').pop() ?? name}</span>
          </button>
        )}
      </div>
    )
  }

  const displayTree = projectPath ? buildTree(Object.keys(projectFiles).sort()) : tree
  const toggleClosedFolder = (name: string) =>
    setClosedFolders((prev) => {
      const next = new Set(prev)
      if (next.has(name)) next.delete(name)
      else next.add(name)
      return next
    })

  return (
    <aside style={{ width: width ?? 240 }} className="min-w-0 border-r border-[var(--line)] bg-[var(--panel)] flex flex-col h-full relative">
      <div className="px-4 py-2.5 text-[11px] tracking-[0.12em] text-[var(--muted)] flex items-center justify-between">
        <span>EXPLORER</span>
        <button onClick={openProjectFolder} title="Open Project Folder (desktop)" className="p-1 rounded hover:bg-[var(--hover-2)] hover:text-[var(--text)] text-[var(--green-muted)]">
          <FolderOpen size={14} />
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-auto" onContextMenu={(e) => { if (e.target === e.currentTarget) { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY }) } }}>
        <div
          className="group flex items-center justify-between px-1.5 py-1 text-[11px] font-semibold text-[var(--text)] hover:bg-[var(--hover)]"
          onMouseEnter={() => setHoverActions(true)}
          onMouseLeave={() => setHoverActions(false)}
        >
          <button onClick={() => setProjectOpen((v) => !v)} className="flex items-center gap-1 min-w-0 flex-1 text-left">
            {projectOpen ? <ChevronDown size={14} className="shrink-0 text-[var(--muted)]" /> : <ChevronRight size={14} className="shrink-0 text-[var(--muted)]" />}
            <span className="truncate tracking-[0.02em]">{(projectPath ? (projectName ?? 'PROJECT') : 'MOTH WORKSPACE').toUpperCase()}</span>
          </button>
          <div className={`flex items-center gap-1 text-[var(--muted)] ${hoverActions ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}>
            <button onClick={() => addFile()} title="New File" className="p-1 rounded hover:bg-[var(--hover-2)] hover:text-[var(--text)]"><FilePlus2 size={14} /></button>
            <button onClick={addFolder} title="New Folder" className="p-1 rounded hover:bg-[var(--hover-2)] hover:text-[var(--text)]"><FolderPlus size={14} /></button>
            <button onClick={refresh} title="Refresh Explorer" className="p-1 rounded hover:bg-[var(--hover-2)] hover:text-[var(--text)]"><RefreshCw size={14} /></button>
          </div>
        </div>

        {projectOpen && (
          <div className="py-0.5">
            {displayTree.map((node) => {
              if (node.type === 'folder') {
                const isOpen = projectPath ? !closedFolders.has(node.name) : !!node.open
                return (
                  <div key={node.name}>
                    <button
                      onClick={() => (projectPath ? toggleClosedFolder(node.name) : toggleFolder(node.name))}
                      onContextMenu={(e) => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY, target: node.name }) }}
                      className="w-[calc(100%-8px)] mx-1 flex items-center gap-2 px-2 py-1.5 rounded-sm text-[13px] text-left text-[var(--text-soft-2)] hover:bg-[var(--surface-5)]"
                    >
                      {isOpen ? <ChevronDown size={14} className="text-[var(--muted)]" /> : <ChevronRight size={14} className="text-[var(--muted)]" />}
                      {isOpen ? <FolderOpen size={15} className="text-[var(--green-muted)]" /> : <Folder size={15} className="text-[var(--green-muted)]" />}
                      <span className="mono truncate">{node.name.split('/').pop() ?? node.name}</span>
                    </button>
                    {isOpen && (node.children || []).map((c) => renderFile(c.name, 1))}
                  </div>
                )
              }
              return renderFile(node.name, 0)
            })}
          </div>
        )}
        {displayTree.length === 0 && (
          <div className="px-3 py-6 text-center text-[11px] leading-5 text-[var(--muted-2)]">
            No files yet.
            <br />
            Open a file (Ctrl+O)
            <br />
            or a project folder (Ctrl+Shift+O).
          </div>
        )}
      </div>

      <CodeOutline />

      {menu && (
        <div
          className="fixed z-50 min-w-[170px] rounded-md border border-[var(--line)] bg-[var(--hover)] shadow-[0_10px_30px_rgba(0,0,0,.45)] py-1 text-[12px]"
          style={{ left: menu.x, top: menu.y }}
          onClick={(e) => e.stopPropagation()}
        >
          <button onClick={() => addFile()} className="w-full px-3 py-1.5 text-left hover:bg-[var(--hover-2)] flex items-center gap-2"><FilePlus2 size={14} />New File</button>
          <button onClick={addFolder} className="w-full px-3 py-1.5 text-left hover:bg-[var(--hover-2)] flex items-center gap-2"><FolderPlus size={14} />New Folder</button>
          {menu.target && <button onClick={() => startRename(menu.target!)} className="w-full px-3 py-1.5 text-left hover:bg-[var(--hover-2)] flex items-center gap-2"><Pencil size={14} />Rename</button>}
          {menu.target && <button onClick={() => deleteNode(menu.target!)} className="w-full px-3 py-1.5 text-left hover:bg-[var(--hover-2)] text-[var(--red-soft)] flex items-center gap-2"><Trash2 size={14} />Delete</button>}
        </div>
      )}
    </aside>
  )
}
