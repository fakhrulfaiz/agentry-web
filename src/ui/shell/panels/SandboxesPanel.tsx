'use client'

import { ServerStackIcon } from '@heroicons/react/24/outline'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import { api } from '@/api/client'
import type { SandboxEnvironment } from '@/api/types'
import { pickable } from '@/ui/shared/choose-folder'
import { environmentLook } from '@/ui/sandboxes/format'
import { useInBotMode, useSectionHref } from '../section-href'
import type { ShellIdentity } from '../UserMenu'
import { PanelRow } from './PanelList'
import { PanelSection, SectionPanel } from './SectionPanel'

/** Sandboxes (Sandboxes & computers in Bot mode): the named environments, each with its state. */
export function SandboxesPanel({ identity }: { identity: ShellIdentity }) {
  const pathname = usePathname() ?? ''
  const href = useSectionHref()
  const inBots = useInBotMode()
  const [environments, setEnvironments] = useState<SandboxEnvironment[] | null>(null)
  useEffect(() => {
    let alive = true
    void api.listSandboxEnvironments().then((page) => { if (alive) setEnvironments(pickable(page.data)) }, () => { if (alive) setEnvironments([]) })
    return () => { alive = false }
  }, [])
  return (
    <SectionPanel title={inBots ? 'Sandboxes & computers' : 'Sandboxes'} identity={identity}>
      <PanelSection title="Environments" index={0}>
        <PanelRow label="Overview" icon={ServerStackIcon} href={href('/sandboxes')} isSelected={pathname === href('/sandboxes')} />
        {(environments ?? []).map((environment) => (
          <PanelRow key={environment.id} label={environment.name || 'Untitled sandbox'} href={href(`/sandboxes/${encodeURIComponent(environment.id)}`)} isSelected={pathname === href(`/sandboxes/${environment.id}`)} end={environmentLook(environment).text} />
        ))}
      </PanelSection>
    </SectionPanel>
  )
}
