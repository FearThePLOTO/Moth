import { ChevronDown, ChevronRight, ChevronsDownUp, File, FileCode2, FileJson, FilePlus2, FolderPlus, RefreshCw, Folder, FolderOpen, Pencil, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useMothStore } from '../../store/useMothStore'
import { CodeOutline } from '../editor/CodeOutline'

type Node = { type: 'file' | 'folder'; name: string; children?: Node[] }
type MenuState = { x: number; y: number; target?: string; kind: 'root' | 'file' | 'folder' }

function iconFor(name: string) {
  const ext = name.toLowerCase().split('.').pop() ?? ''
  if (ext === 'json') return FileJson
  if (['asm', 's', 'mips', 'txt', 'md', 'c', 'h', 'py', 'js', 'ts', 'tsx', 'jsx', 'html', 'css'].includes(ext)) {
    return FileCode2
  }
  return File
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

function buildTree(folders: string[], files: string[]): Node[] {
  const roots: Node[] = []
  const byPath = new Map<string, Node>()
  const ensureFolder = (path: string): Node => {
    const existing = byPath.get(path)
    if (existing) return existing
    const parts = path.split('/').filter(Boolean)
    const node: Node = { type: 'folder', name: parts[parts.length - 1], children: [] }
    byPath.set(path, node)
    if (parts.length === 1) {
      roots.push(node)
    } else {
      ensureFolder(parts.slice(0, -1).join('/')).children!.push(node)
    }
    return node
  }
  for (const folder of folders) {
    if (folder) ensureFolder(folder)
  }
  for (const file of files) {
    const parts = file.split('/').filter(Boolean)
    if (parts.length === 0) continue
    const node: Node = { type: 'file', name: parts[parts.length - 1] }
    if (parts.length === 1) {
      roots.push(node)
    } else {
      ensureFolder(parts.slice(0, -1).join('/')).children!.push(node)
    }
  }
  return sortTree(roots)
}

function joinPath(folder: string, name: string) {
  return folder ? `${folder}/${name}` : name
}

function baseName(path: string) {
  return path.split('/').pop() ?? path
}

function parentPath(path: string) {
  const index = path.lastIndexOf('/')
  return index < 0 ? '' : path.slice(0, index)
}

function isUnder(key: string, path: string) {
  return key === path || key.startsWith(`${path}/`)
}

function namesAt(folders: string[], files: string[], folder: string) {
  const prefix = folder ? `${folder}/` : ''
  const names = new Set<string>()
  for (const path of [...folders, ...files]) {
    if (!path.startsWith(prefix)) continue
    const rest = path.slice(prefix.length)
    if (rest && !rest.includes('/')) names.add(rest)
  }
  return names
}

function uniqueName(names: Set<string>, base: string) {
  let name = base
  let index = 1
  while (names.has(name)) {
    index += 1
    name = base.replace(/(\.[^.]+)?$/, `-${index}$1`)
  }
  return name
}

export function Explorer({ width }: { width?: number }) {
  const fileName = useMothStore((s) => s.fileName)
  const setFileName = useMothStore((s) => s.setFileName)
  const openWorkspaceEntry = useMothStore((s) => s.openWorkspaceEntry)
  const projectPath = useMothStore((s) => s.projectPath)
  const projectName = useMothStore((s) => s.projectName)
  const projectFiles = useMothStore((s) => s.files)
  const savedFiles = useMothStore((s) => s.savedFiles)
  const workspaceFiles = useMothStore((s) => s.workspaceFiles)
  const projectFolders = useMothStore((s) => s.projectFolders)
  const setShowWorkspaceChooser = useMothStore((s) => s.setShowWorkspaceChooser)
  const createFile = useMothStore((s) => s.createFile)
  const createFolder = useMothStore((s) => s.createFolder)
  const refreshWorkspace = useMothStore((s) => s.refreshWorkspace)
  const renameEntry = useMothStore((s) => s.renameEntry)
  const deleteEntry = useMothStore((s) => s.deleteEntry)
  const requestConfirm = useMothStore((s) => s.requestConfirm)

  const [scratchFolders, setScratchFolders] = useState<string[]>([])
  const [openFolders, setOpenFolders] = useState<Set<string>>(new Set())
  const [projectOpen, setProjectOpen] = useState(true)
  const [menu, setMenu] = useState<MenuState | null>(null)
  const [renaming, setRenaming] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')

  // Workspace files come from the disk scan so files opened from outside the
  // workspace do not appear in its tree.
  const scratchNames = projectPath ? workspaceFiles : Object.keys(projectFiles)
  const dirtyFiles = new Set(
    scratchNames.filter((name) => {
      const saved = savedFiles[name]
      return saved !== undefined && projectFiles[name] !== undefined && projectFiles[name] !== saved
    }),
  )
  const folderDirty = (folder: string) => {
    for (const name of dirtyFiles) if (isUnder(name, folder)) return true
    return false
  }

  const revealFolder = (folder: string) => {
    if (!folder) return
    const parts = folder.split('/')
    setOpenFolders((prev) => {
      const next = new Set(prev)
      for (let i = 1; i <= parts.length; i += 1) next.add(parts.slice(0, i).join('/'))
      return next
    })
  }

  const collapseAll = () => {
    setOpenFolders(new Set())
    setMenu(null)
  }

  useEffect(() => {
    const close = () => setMenu(null)
    window.addEventListener('click', close)
    return () => window.removeEventListener('click', close)
  }, [])

  const addFile = (folder = '') => {
    if (folder) revealFolder(folder)
    if (projectPath) {
      createFile(folder)
      setProjectOpen(true)
      setMenu(null)
      return
    }
    const name = uniqueName(namesAt(scratchFolders, scratchNames, folder), 'untitled.asm')
    const path = joinPath(folder, name)
    setFileName(path)
    setProjectOpen(true)
    setMenu(null)
  }

  const addFolder = (folder = '') => {
    if (folder) revealFolder(folder)
    if (projectPath) {
      createFolder(folder)
      setProjectOpen(true)
      setMenu(null)
      return
    }
    const name = uniqueName(namesAt(scratchFolders, scratchNames, folder), 'new-folder')
    setScratchFolders((prev) => [...prev, joinPath(folder, name)])
    setProjectOpen(true)
    setMenu(null)
  }

  const refresh = () => {
    if (projectPath) refreshWorkspace()
    setMenu(null)
  }

  const startRename = (path: string) => {
    setRenaming(path)
    setRenameValue(baseName(path))
    setMenu(null)
  }

  const commitRename = () => {
    if (!renaming) return
    const next = renameValue.trim()
    if (!next || /[/\\]/.test(next) || next === baseName(renaming)) {
      setRenaming(null)
      return
    }
    const oldPath = renaming
    renameEntry(oldPath, next)
    const nextPath = joinPath(parentPath(oldPath), next)
    const remap = (path: string) => (isUnder(path, oldPath) ? nextPath + path.slice(oldPath.length) : path)
    // Renaming a folder must not collapse it or its open children. Old keys
    // stay behind in case the rename fails; stale paths are harmless.
    setOpenFolders((prev) => new Set([...prev, ...Array.from(prev, remap)]))
    if (!projectPath) setScratchFolders((prev) => prev.map(remap))
    setRenaming(null)
  }

  const askDelete = (path: string, kind: 'file' | 'folder') => {
    setMenu(null)
    const remove = () => {
      deleteEntry(path)
      if (!projectPath) {
        setScratchFolders((prev) => prev.filter((item) => !isUnder(item, path)))
      }
    }
    if (projectPath) {
      requestConfirm({
        title: kind === 'folder' ? 'Delete folder' : 'Delete file',
        message: `Delete "${baseName(path)}"? This cannot be undone.`,
        confirmLabel: 'Delete',
        action: remove,
      })
    } else {
      remove()
    }
  }

  const toggleFolder = (path: string) => {
    setOpenFolders((prev) => {
      const next = new Set(prev)
      if (next.has(path)) next.delete(path)
      else next.add(path)
      return next
    })
  }

  const renderRename = (depth: number) => (
    <div className="mx-1 px-2 py-1" style={{ paddingLeft: 8 + depth * 12 }}>
      <input
        autoFocus
        value={renameValue}
        onChange={(e) => setRenameValue(e.target.value)}
        onBlur={commitRename}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commitRename()
          if (e.key === 'Escape') setRenaming(null)
        }}
        className="w-full bg-[var(--surface-2)] border border-[var(--green-line-5)] rounded px-2 py-1 text-[12px] mono text-[var(--text)] outline-none"
      />
    </div>
  )

  const renderNode = (node: Node, depth = 0, parent = ''): ReactNode => {
    const path = joinPath(parent, node.name)
    if (node.type === 'folder') {
      const isOpen = openFolders.has(path)
      return (
        <div key={path}>
          {renaming === path ? renderRename(depth) : (
          <button
            onClick={() => toggleFolder(path)}
            onContextMenu={(e) => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY, target: path, kind: 'folder' }) }}
            aria-expanded={isOpen}
            title={path}
            className="relative w-[calc(100%-8px)] mx-1 flex items-center gap-2 px-2 py-1 rounded-sm text-[13px] text-left text-[var(--text-soft-2)] hover:bg-[var(--surface-5)]"
            style={{ paddingLeft: 8 + depth * 12 }}
          >
            {depth > 0 && (
              <span
                aria-hidden
                className="pointer-events-none absolute inset-y-0"
                style={{
                  left: 8,
                  width: depth * 12,
                  backgroundImage: 'repeating-linear-gradient(to right, var(--tree-guide) 0 1px, transparent 1px 12px)',
                }}
              />
            )}
            {isOpen ? <ChevronDown size={14} className="shrink-0 text-[var(--muted)]" /> : <ChevronRight size={14} className="shrink-0 text-[var(--muted)]" />}
            {isOpen ? <FolderOpen size={15} className="shrink-0 text-[var(--green-muted)]" /> : <Folder size={15} className="shrink-0 text-[var(--green-muted)]" />}
            <span className="mono min-w-0 truncate">{node.name}</span>
            {folderDirty(path) && <span role="img" aria-label="Unsaved changes" title="Unsaved changes" className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--yellow)]" />}
          </button>
          )}
          {isOpen && (node.children ?? []).map((child) => renderNode(child, depth + 1, path))}
        </div>
      )
    }

    const Icon = iconFor(node.name)
    const active = path === fileName
    const dirty = dirtyFiles.has(path)
    return (
      <div key={path} onContextMenu={(e) => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY, target: path, kind: 'file' }) }}>
        {renaming === path ? renderRename(depth) : (
          <button
            onClick={() => (projectPath ? openWorkspaceEntry(path) : setFileName(path))}
            title={path}
            className={`relative w-[calc(100%-8px)] mx-1 flex items-center gap-2 px-2 py-1 rounded-sm text-[13px] text-left ${active ? 'moth-file-active text-[var(--text)]' : 'text-[var(--text-soft-2)] hover:bg-[var(--surface-5)]'}`}
            style={{ paddingLeft: 8 + depth * 12 }}
          >
            {depth > 0 && (
              <span
                aria-hidden
                className="pointer-events-none absolute inset-y-0"
                style={{
                  left: 8,
                  width: depth * 12,
                  backgroundImage: 'repeating-linear-gradient(to right, var(--tree-guide) 0 1px, transparent 1px 12px)',
                }}
              />
            )}
            <span aria-hidden className="w-[14px] shrink-0" />
            <Icon size={15} className={active ? 'text-[var(--accent)]' : 'text-[var(--green-muted)]'} />
            <span className="mono min-w-0 truncate">{node.name}</span>
            {dirty && <span role="img" aria-label="Unsaved changes" title="Unsaved changes" className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--yellow)]" />}
          </button>
        )}
      </div>
    )
  }

  const folders = projectPath ? projectFolders : scratchFolders
  const files = scratchNames
  // Typing updates `files` on every keystroke, so keep the tree build out of
  // that path; it only needs to rerun when the folder or file list changes.
  const displayTree = useMemo(() => buildTree(folders, files), [folders, files])
  const menuFolder = menu?.kind === 'folder' ? menu.target : undefined

  return (
    <aside style={{ width: width ?? 240 }} className="min-w-0 bg-[var(--panel)] moth-sidebar flex flex-col h-full relative">
      <div className="px-4 py-2.5 text-[11px] tracking-[0.12em] text-[var(--muted)] flex items-center justify-between">
        <span>EXPLORER</span>
        <button onClick={() => setShowWorkspaceChooser(true)} title="Workspaces (desktop)" className="p-1 rounded hover:bg-[var(--hover-2)] hover:text-[var(--text)] text-[var(--green-muted)]">
          <FolderOpen size={14} />
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-auto" onContextMenu={(e) => { if (e.target === e.currentTarget) { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY, kind: 'root' }) } }}>
        <div
          className="group flex items-center justify-between px-1.5 py-1.5 text-[12px] font-semibold text-[var(--text)] hover:bg-[var(--hover)]"
        >
          <button onClick={() => setProjectOpen((v) => !v)} aria-expanded={projectOpen} title={projectPath ? (projectName ?? projectPath) : 'Moth Workspace'} className="flex items-center gap-1 min-w-0 flex-1 text-left">
            {projectOpen ? <ChevronDown size={14} className="shrink-0 text-[var(--muted)]" /> : <ChevronRight size={14} className="shrink-0 text-[var(--muted)]" />}
            <span className="truncate tracking-[0.02em]">{projectPath ? (projectName ?? 'Workspace') : 'Moth Workspace'}</span>
          </button>
          <div className="flex items-center gap-0.5 text-[var(--muted)]">
            <button onClick={() => addFile()} title="New File" className="p-1 rounded hover:bg-[var(--hover-2)] hover:text-[var(--text)]"><FilePlus2 size={14} /></button>
            <button onClick={() => addFolder()} title="New Folder" className="p-1 rounded hover:bg-[var(--hover-2)] hover:text-[var(--text)]"><FolderPlus size={14} /></button>
            <button onClick={refresh} title="Refresh Explorer" className="p-1 rounded hover:bg-[var(--hover-2)] hover:text-[var(--text)]"><RefreshCw size={14} /></button>
            <button onClick={collapseAll} title="Collapse All Folders" className="p-1 rounded hover:bg-[var(--hover-2)] hover:text-[var(--text)]"><ChevronsDownUp size={14} /></button>
          </div>
        </div>

        {projectOpen && (
          <div className="py-0.5">
            {displayTree.map((node) => renderNode(node))}
          </div>
        )}
        {displayTree.length === 0 && projectOpen && (
          <div className="px-3 py-6 text-center text-[11px] leading-5 text-[var(--muted-2)]">
            No files yet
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
          {menu.kind !== 'file' && (
            <>
              <button onClick={() => addFile(menuFolder)} className="w-full px-3 py-1.5 text-left hover:bg-[var(--hover-2)] flex items-center gap-2"><FilePlus2 size={14} />New File</button>
              <button onClick={() => addFolder(menuFolder)} className="w-full px-3 py-1.5 text-left hover:bg-[var(--hover-2)] flex items-center gap-2"><FolderPlus size={14} />New Folder</button>
            </>
          )}
          {menu.target && <button onClick={() => startRename(menu.target!)} className="w-full px-3 py-1.5 text-left hover:bg-[var(--hover-2)] flex items-center gap-2"><Pencil size={14} />Rename</button>}
          {menu.target && <button onClick={() => askDelete(menu.target!, menu.kind === 'folder' ? 'folder' : 'file')} className="w-full px-3 py-1.5 text-left hover:bg-[var(--hover-2)] text-[var(--red-soft)] flex items-center gap-2"><Trash2 size={14} />Delete</button>}
        </div>
      )}
    </aside>
  )
}
