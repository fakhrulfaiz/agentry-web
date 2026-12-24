'use client'

/**
 * The Plugins page body: Tools (everything an agent can call), the places tools
 * come from (Connectors, Add-ons, MCP servers), Skills and Connect agents. The tab is in
 * the URL (`?tab=`) so a link can open any of them.
 */
import { usePanelVisible } from '@/ui/shell/panels/use-panel-visible'
import { Tab, TabList } from '@astryxdesign/core/TabList'
import { VStack } from '@astryxdesign/core/VStack'
import { useSectionHref } from '@/ui/shell/section-href'
import { useSearchParams } from 'next/navigation'
import type { ReactNode } from 'react'
import { pluginsTabOf, type PluginsTab } from './tab'
import { Entrance } from '@/ui/shared/Entrance'


export function PluginsPage({ tab, connectors, addons, mcp, tools, skills, connectAgents }: { tab: PluginsTab; connectors: ReactNode; addons: ReactNode; mcp: ReactNode; tools: ReactNode; skills: ReactNode; connectAgents?: ReactNode }) {
  const href = useSectionHref()
  // The section panel lists the same tabs; they stay here only where the panel is not shown.
  const hasPanel = usePanelVisible()
  const params = useSearchParams()
  // Every panel is already here, so switching only changes the address: a router navigation would re-render the page on the server.
  const current = params === null ? tab : pluginsTabOf(params.get('tab') ?? undefined)
  const choose = (value: string) => {
    window.history.replaceState(null, '', href(`/plugins?tab=${pluginsTabOf(value)}`))
  }
  const panel = current === 'connectors' ? connectors : current === 'addons' ? addons : current === 'mcp' ? mcp : current === 'tools' ? tools : current === 'skills' ? skills : connectAgents ?? connectors
  return (
    <VStack gap={5}>
      {!hasPanel && <TabList value={current} onChange={choose} hasDivider aria-label="Plugins">
        <Tab value="tools" label="Tools" />
        <Tab value="connectors" label="Connectors" />
        <Tab value="addons" label="Add-ons" />
        <Tab value="mcp" label="MCP servers" />
        <Tab value="skills" label="Skills" />
        {connectAgents !== undefined && <Tab value="connect-agents" label="Connect agents" />}
      </TabList>}
      <Entrance key={current}>
        {panel}
      </Entrance>
    </VStack>
  )
}
