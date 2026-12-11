import { Files, Search, Bug, Cpu, Settings } from 'lucide-react'
import { useMothStore } from '../../store/useMothStore'

export function ActivityBar() {
  const showExplorer = useMothStore((s) => s.showExplorer)
  const rightVisible = useMothStore((s) => s.showDebugSection || s.showRegsMemSection)
  const panelTab = useMothStore((s) => s.panelTab)
  const leftView = useMothStore((s) => s.leftView)
  const toggleExplorer = useMothStore((s) => s.toggleExplorer)
  const toggleRightPanel = useMothStore((s) => s.toggleRightPanel)
  const setLeftView = useMothStore((s) => s.setLeftView)
  const toggleSettings = useMothStore((s) => s.toggleSettings)

  // Explorer/Search switch the left sidebar; Bug/Cpu open the right panel on
  // their tab group and light up while that group is the one on screen.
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
      active: rightVisible && panelTab === 'state',
      onClick: () => {
        if (rightVisible && panelTab === 'state') toggleRightPanel()
        else useMothStore.setState({ showRightPanel: true, showDebugSection: true, showRegsMemSection: false, panelTab: 'state', panelTabRequest: { tab: 'state', nonce: Date.now() } })
      },
    },
    {
      icon: Cpu,
      label: 'Registers / Memory',
      active: rightVisible && panelTab === 'registers',
      onClick: () => {
        if (rightVisible && panelTab === 'registers') toggleRightPanel()
        else useMothStore.setState({ showRightPanel: true, showDebugSection: false, showRegsMemSection: true, panelTab: 'registers', panelTabRequest: { tab: 'registers', nonce: Date.now() } })
      },
    },
  ]

  return (
    <aside className="w-[56px] border-r border-[var(--line)] bg-[var(--bg-deep)] moth-sidebar flex flex-col items-center py-3 justify-between">
      <div className="flex flex-col gap-2">
        {items.map(({ icon: Icon, label, active, onClick }) => (
          <button
            key={label}
            title={label}
            onClick={onClick}
            aria-pressed={active}
            className={`w-10 h-10 rounded-lg flex items-center justify-center border transition-colors moth-emerald-hover ${active ? 'moth-active-tile text-[var(--green-text-2)]' : 'text-[var(--muted-4)] border-transparent hover:text-[var(--text)] hover:bg-[var(--panel-2)]'}`}
          >
            <Icon size={18} />
          </button>
        ))}
      </div>
      <button title="Settings" onClick={toggleSettings} className="w-10 h-10 rounded-lg flex items-center justify-center text-[var(--muted-4)] hover:text-[var(--text)] hover:bg-[var(--panel-2)]">
        <Settings size={18} />
      </button>
    </aside>
  )
}
