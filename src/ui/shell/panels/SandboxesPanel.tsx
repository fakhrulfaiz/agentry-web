'use client'

import { ServerStackIcon } from '@heroicons/react/24/outline'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import { api } from '@/api/client'
import type { SandboxEnvironment } from '@/api/types'
import { environmentLook } from '@/ui/sandboxes/format'
import type { ShellIdentity } from '../UserMenu'
import { PanelRow } from './PanelList'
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
        <PanelRow label="Overview" icon={ServerStackIcon} href="/sandboxes" isSelected={pathname === '/sandboxes'} />
        {(environments ?? []).map((environment) => (
          <PanelRow key={environment.id} label={environment.name || 'Untitled sandbox'} href={`/sandboxes/${encodeURIComponent(environment.id)}`} isSelected={pathname === `/sandboxes/${environment.id}`} end={environmentLook(environment).text} />
        ))}
      </PanelSection>
    </SectionPanel>
  )
}
