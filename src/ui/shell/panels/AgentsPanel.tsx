'use client'

import { IconButton } from '@astryxdesign/core/IconButton'
import { Icon } from '@astryxdesign/core/Icon'
import { SideNavItem } from '@astryxdesign/core/SideNav'
import { PlusIcon, UserGroupIcon } from '@heroicons/react/24/outline'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import { api } from '@/api/client'
import type { OAIAgent } from '@/api/types'
import { avatarOf } from '@/agents/avatar'
import { AgentAvatar } from '@/ui/agents/AgentAvatar'
import type { ShellIdentity } from '../UserMenu'
import { PanelSection, SectionPanel } from './SectionPanel'

/** Agents: the saved agents, each one a click from its editor. */
export function AgentsPanel({ identity }: { identity: ShellIdentity }) {
  const pathname = usePathname() ?? ''
  const [agents, setAgents] = useState<OAIAgent[] | null>(null)
  useEffect(() => {
    let alive = true
    void api.listAgents().then((list) => { if (alive) setAgents(list.data.filter((agent) => !agent.built_in && agent.metadata?.kind !== 'bot')) }, () => { if (alive) setAgents([]) })
    return () => { alive = false }
  }, [pathname])
  return (
    <SectionPanel title="Agents" identity={identity} action={<Link href="/agents/new"><IconButton label="New agent" tooltip="New agent" size="sm" variant="ghost" icon={<Icon icon={PlusIcon} size="sm" />} /></Link>}>
      <PanelSection title="All agents" index={0}>
        <SideNavItem label="Overview" size="sm" icon={UserGroupIcon} href="/agents" isSelected={pathname === '/agents'} />
        {(agents ?? []).map((agent) => (
          <SideNavItem key={agent.id} label={agent.name ?? 'Untitled agent'} size="sm" icon={<AgentAvatar avatar={avatarOf(agent)} size="sm" />} href={`/agents/${encodeURIComponent(agent.id)}`} isSelected={pathname === `/agents/${agent.id}`} />
        ))}
      </PanelSection>
    </SectionPanel>
  )
}
