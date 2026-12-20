'use client'

import { SideNavItem } from '@astryxdesign/core/SideNav'
import { Text } from '@astryxdesign/core/Text'
import { ServerStackIcon } from '@heroicons/react/24/outline'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import { api } from '@/api/client'
import type { SandboxEnvironment } from '@/api/types'
import type { ShellIdentity } from '../UserMenu'
import { PanelSection, SectionPanel } from './SectionPanel'

/** Sandboxes: the named environments, each with its state. */
export function SandboxesPanel({ identity }: { identity: ShellIdentity }) {
  const pathname = usePathname() ?? ''
  const [environments, setEnvironments] = useState<SandboxEnvironment[] | null>(null)
  useEffect(() => {
    let alive = true
    void api.listSandboxEnvironments().then((page) => { if (alive) setEnvironments(page.data) }, () => { if (alive) setEnvironments([]) })
    return () => { alive = false }
  }, [])
  return (
    <SectionPanel title="Sandboxes" identity={identity}>
      <PanelSection title="Environments" index={0}>
        <SideNavItem label="Overview" size="sm" icon={ServerStackIcon} href="/sandboxes" isSelected={pathname === '/sandboxes'} />
        {(environments ?? []).map((environment) => (
          <SideNavItem key={environment.id} label={environment.name || 'Untitled sandbox'} size="sm" href={`/sandboxes/${encodeURIComponent(environment.id)}`} isSelected={pathname === `/sandboxes/${environment.id}`} endContent={<Text type="supporting" color="secondary">{environment.status}</Text>} />
        ))}
      </PanelSection>
    </SectionPanel>
  )
}
