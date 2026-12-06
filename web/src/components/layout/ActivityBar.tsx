import { Files, Search, Bug, Cpu, Settings } from 'lucide-react'
import { useMothStore } from '../../store/useMothStore'

export function ActivityBar() {
  const showExplorer = useMothStore((s) => s.showExplorer)
  const showDebugSection = useMothStore((s) => s.showDebugSection)
  const showRegsMemSection = useMothStore((s) => s.showRegsMemSection)
  const leftView = useMothStore((s) => s.leftView)
  const toggleExplorer = useMothStore((s) => s.toggleExplorer)
  const toggleDebugSection = useMothStore((s) => s.toggleDebugSection)
  const toggleRegsMemSection = useMothStore((s) => s.toggleRegsMemSection)
  const setLeftView = useMothStore((s) => s.setLeftView)

  // Each activity-bar icon independently toggles its own right-panel section:
  // Bug = Run & Debug, Cpu = Registers/Memory. Both may be on at once
  // (stacked); neither is on at startup.
  const items = [
    {
      icon: Files,
      label: 'Explorer',
      active: showExplorer && leftView === 'explorer',
      onClick: () => { if (showExplorer && leftView === 'explorer') toggleExplorer(); else { setLeftView('explorer'); useMothStore.setState({ showExplorer: true }) } },
    },
    {
      icon: Search,
      label: 'Search',
      active: showExplorer && leftView === 'search',
      onClick: () => { if (showExplorer && leftView === 'search') toggleExplorer(); else { setLeftView('search'); useMothStore.setState({ showExplorer: true }) } },
    },
    {
      icon: Bug,
      label: 'Run & Debug',
      active: showDebugSection,
      onClick: () => toggleDebugSection(),
    },
    {
      icon: Cpu,
      label: 'Registers / Memory',
      active: showRegsMemSection,
      onClick: () => toggleRegsMemSection(),
    },
  ]

  return (
    <aside className="w-[56px] border-r border-[var(--line)] bg-[#0c0d0d] flex flex-col items-center py-3 justify-between">
      <div className="flex flex-col gap-2">
        {items.map(({ icon: Icon, label, active, onClick }) => (
          <button
            key={label}
            title={label}
            onClick={onClick}
            aria-pressed={active}
            className={`w-10 h-10 rounded-lg flex items-center justify-center border transition-colors ${active ? 'text-[#eaffea] bg-[#2f6a3a] border-[#7fd06f] shadow-[inset_0_0_0_1px_rgba(127,208,111,0.5)]' : 'text-[#7f8a86] border-transparent hover:text-[var(--text)] hover:bg-[#141616]'}`}
          >
            <Icon size={18} />
          </button>
        ))}
      </div>
      <button title="Settings (coming soon)" onClick={() => useMothStore.setState((s) => ({ consoleLines: [...s.consoleLines, 'Settings are not available in this MVP yet.'] }))} className="w-10 h-10 rounded-lg flex items-center justify-center text-[#7f8a86] hover:text-[var(--text)] hover:bg-[#141616]">
        <Settings size={18} />
      </button>
    </aside>
  )
}
