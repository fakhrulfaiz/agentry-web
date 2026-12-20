'use client'

import { AppShell } from '@astryxdesign/core/AppShell'
import { ChatBubbleLeftRightIcon } from '@heroicons/react/24/outline'
import * as stylex from '@stylexjs/stylex'
import { usePathname } from 'next/navigation'
import { Suspense, type ReactNode } from 'react'
import { BotIcon } from '@/ui/icons/BotIcon'
import { useSkillsLoader } from '@/skills/skills-store'
import { AskAgentryLauncher } from './AskAgentryLauncher'
import { FeaturesProvider, useFeature } from './features'
import { NavRail, type RailItem } from './NavRail'
import { Sidebar } from './Sidebar'
import { ALL_FEATURES_ON, type Features } from '@/features/parse'
import type { ShellIdentity } from './UserMenu'
import { SettingsDialog, type SettingsDialogProps } from '@/ui/settings/SettingsDialog'

const frame = stylex.create({ row: { display: 'flex', width: '100%', height: '100dvh', minWidth: 0 }, main: { flexGrow: 1, minWidth: 0, position: 'relative' } })

/** The rail's sections: Chats, and Bots when the API has them on. The section is read from the address, as Bot mode always was. */
function Rail() {
  const pathname = usePathname() ?? '/'
  const botsOn = useFeature('bots')
  const inBots = botsOn && pathname.startsWith('/bots')
  const items: RailItem[] = [
    { id: 'chats', label: 'Chats', href: '/', icon: ChatBubbleLeftRightIcon, isCurrent: !inBots },
    ...(botsOn ? [{ id: 'bots', label: 'Bots', href: '/bots', icon: BotIcon, isCurrent: inBots } satisfies RailItem] : []),
  ]
  return <NavRail items={items} />
}

/** The signed-in frame: the sidebar (a drawer below 768px) beside the page. */
export function Shell({ identity, settings, features, children }: { identity: ShellIdentity; settings: Omit<SettingsDialogProps, 'identity'>; features?: Features; children: ReactNode }) {
  useSkillsLoader()
  return (
    <FeaturesProvider features={features ?? ALL_FEATURES_ON}>
      <div {...stylex.props(frame.row)}>
        <Rail />
        <div {...stylex.props(frame.main)}>
          <AppShell sideNav={<Sidebar identity={identity} />} variant="elevated" contentPadding={0}>
            {children}
          </AppShell>
        </div>
      </div>
      <AskAgentryLauncher />
      <Suspense fallback={null}>
        <SettingsDialog identity={identity} {...settings} />
      </Suspense>
    </FeaturesProvider>
  )
}
