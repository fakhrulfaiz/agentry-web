'use client'

import { CommandLineIcon, CpuChipIcon, LightBulbIcon, PuzzlePieceIcon, Squares2X2Icon, SquaresPlusIcon, WrenchScrewdriverIcon } from '@heroicons/react/24/outline'
import { usePathname, useSearchParams } from 'next/navigation'
import { pluginsTabOf, type PluginsTab } from '@/ui/plugins/tab'
import { useInBotMode, useSectionHref } from '../section-href'
import type { ShellIdentity } from '../UserMenu'
import { PanelRow } from './PanelList'
import { PanelSection, SectionPanel } from './SectionPanel'

const TABS: { id: PluginsTab; label: string; icon: typeof PuzzlePieceIcon }[] = [
  { id: 'tools', label: 'Tools', icon: WrenchScrewdriverIcon },
  { id: 'connectors', label: 'Connectors', icon: Squares2X2Icon },
  { id: 'addons', label: 'Add-ons', icon: SquaresPlusIcon },
  { id: 'mcp', label: 'MCP servers', icon: CommandLineIcon },
  { id: 'skills', label: 'Skills', icon: LightBulbIcon },
  { id: 'connect-agents', label: 'Connect agents', icon: CpuChipIcon },
]

/** Plugins (Apps in Bot mode): the page's tabs as a list, so each is one click. */
export function PluginsPanel({ identity }: { identity: ShellIdentity }) {
  const pathname = usePathname() ?? ''
  const href = useSectionHref()
  const title = useInBotMode() ? 'Apps' : 'Plugins'
  const tab = pluginsTabOf(useSearchParams()?.get('tab') ?? undefined)
  // A skill's own page belongs to Skills.
  const current: PluginsTab = pathname.startsWith(href('/plugins/skills')) ? 'skills' : tab
  return (
    <SectionPanel title={title} identity={identity}>
      <PanelSection title="Set up" index={0}>
        {TABS.map((entry) => (
          <PanelRow key={entry.id} label={entry.label} icon={entry.icon} href={href(entry.id === 'tools' ? '/plugins' : `/plugins?tab=${entry.id}`)} isSelected={current === entry.id} />
        ))}
      </PanelSection>
    </SectionPanel>
  )
}
