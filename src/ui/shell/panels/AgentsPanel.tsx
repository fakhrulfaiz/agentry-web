'use client'

import { IconButton } from '@astryxdesign/core/IconButton'
import { Icon } from '@astryxdesign/core/Icon'
import { BookOpenIcon, PlusIcon, UserGroupIcon } from '@heroicons/react/24/outline'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import { api } from '@/api/client'
import type { OAIAgent } from '@/api/types'
import { avatarOf } from '@/agents/avatar'
import { externalHref } from '@/agents/external'
import { useExternalAgents } from '@/coding/use-harnesses'
import { AgentAvatar } from '@/ui/agents/AgentAvatar'
import { ExternalAgentTile } from '@/ui/agents/ExternalAgentTile'
import type { ShellIdentity } from '../UserMenu'
import { PanelRow } from './PanelList'
import { usePanelState } from './panel-feed'
import { PanelSection, SectionPanel } from './SectionPanel'

/** Agents: the saved agents, each one a click from its editor, then the external agents. */
export function AgentsPanel({ identity }: { identity: ShellIdentity }) {
  const pathname = usePathname() ?? ''
  const router = useRouter()
  const [tab, setTab] = usePanelState<'yours' | 'library'>('agents.tab', 'yours')
  const show = (next: 'yours' | 'library') => { setTab(next); if (pathname !== '/agents') router.push('/agents') }
  const opened = useSearchParams()?.get('external') ?? null
  const external = useExternalAgents()[0] ?? []
  const [agents, setAgents] = useState<OAIAgent[] | null>(null)
  useEffect(() => {
    let alive = true
    void api.listAgents().then((list) => { if (alive) setAgents(list.data.filter((agent) => !agent.built_in && agent.metadata?.kind !== 'bot')) }, () => { if (alive) setAgents([]) })
    return () => { alive = false }
  }, [pathname])
  return (
    <SectionPanel title="Agents" identity={identity} action={<IconButton label="New agent" tooltip="New agent" variant="ghost" href="/agents/new" as={Link} icon={<Icon icon={PlusIcon} />} />}>
      <PanelSection title="Agents" index={0}>
        <PanelRow label="Yours" icon={UserGroupIcon} isSelected={pathname === '/agents' && tab === 'yours' && opened === null} end={agents === null ? undefined : agents.length + external.length} onClick={() => show('yours')} />
        <PanelRow label="Library" icon={BookOpenIcon} isSelected={pathname === '/agents' && tab === 'library'} onClick={() => show('library')} />
      </PanelSection>
      {agents !== null && agents.length > 0 && <PanelSection title="Agentry agents" index={1}>
        {agents.map((agent) => (
          <PanelRow key={agent.id} label={agent.name ?? 'Untitled agent'} icon={<AgentAvatar avatar={avatarOf(agent)} size="xs" />} href={`/agents/${encodeURIComponent(agent.id)}`} isSelected={pathname === `/agents/${agent.id}`} />
        ))}
      </PanelSection>}
      {external.length > 0 && <PanelSection title="External agents" index={2}>
        {external.map((agent) => (
          <PanelRow key={agent.id} label={agent.name} icon={<ExternalAgentTile name={agent.name} framework={agent.framework} size={20} />} href={externalHref(agent.id)} isSelected={pathname === '/agents' && opened === agent.id} />
        ))}
      </PanelSection>}
    </SectionPanel>
  )
}
