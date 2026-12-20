'use client'

import { SideNavItem } from '@astryxdesign/core/SideNav'
import { CommandLineIcon, CpuChipIcon, LightBulbIcon, PuzzlePieceIcon, Squares2X2Icon, WrenchScrewdriverIcon } from '@heroicons/react/24/outline'
import { usePathname, useSearchParams } from 'next/navigation'
import { pluginsTabOf, type PluginsTab } from '@/ui/plugins/tab'
import type { ShellIdentity } from '../UserMenu'
import { PanelSection, SectionPanel } from './SectionPanel'

const TABS: { id: PluginsTab; label: string; icon: typeof PuzzlePieceIcon }[] = [
  { id: 'tools', label: 'Tools', icon: WrenchScrewdriverIcon },
  { id: 'connectors', label: 'Connectors', icon: Squares2X2Icon },
  { id: 'mcp', label: 'MCP servers', icon: CommandLineIcon },
  { id: 'skills', label: 'Skills', icon: LightBulbIcon },
  { id: 'connect-agents', label: 'Connect agents', icon: CpuChipIcon },
]

/** Plugins: the page's tabs as a list, so each is one click. */
export function PluginsPanel({ identity }: { identity: ShellIdentity }) {
  const pathname = usePathname() ?? ''
  const tab = pluginsTabOf(useSearchParams()?.get('tab') ?? undefined)
  // A skill's own page belongs to Skills.
  const current: PluginsTab = pathname.startsWith('/plugins/skills') ? 'skills' : tab
  return (
    <SectionPanel title="Plugins" identity={identity}>
      <PanelSection title="Plugins" index={0}>
        {TABS.map((entry) => (
          <SideNavItem key={entry.id} label={entry.label} size="sm" icon={entry.icon} href={entry.id === 'tools' ? '/plugins' : `/plugins?tab=${entry.id}`} isSelected={current === entry.id} />
        ))}
      </PanelSection>
    </SectionPanel>
  )
}
