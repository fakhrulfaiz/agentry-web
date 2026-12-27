'use client'

import { AppShell } from '@astryxdesign/core/AppShell'
import { BookOpenIcon, BuildingOffice2Icon, ChatBubbleLeftRightIcon, ClockIcon, GlobeAltIcon, PuzzlePieceIcon, RectangleStackIcon, ServerStackIcon, UserGroupIcon, ViewColumnsIcon } from '@heroicons/react/24/outline'
import * as stylex from '@stylexjs/stylex'
import dynamic from 'next/dynamic'
import { usePathname } from 'next/navigation'
import { Suspense, type ReactNode } from 'react'
import { BotIcon } from '@/ui/icons/BotIcon'
import { WorkflowIcon } from '@/ui/icons/WorkflowIcon'
import { useSkillsLoader } from '@/skills/skills-store'
import { AskAgentryLauncher } from './AskAgentryLauncher'
import { FeaturesProvider, useFeature } from './features'
import { NavRail, type RailItem } from './NavRail'
import { PhoneBar, PhoneBarProvider } from './PhoneBar'
import { Sidebar } from './Sidebar'
import { AgentsPanel } from './panels/AgentsPanel'
import { ArtifactsPanel } from './panels/ArtifactsPanel'
import { PanelHost } from './panels/PanelHost'
import { PanelWidthProvider } from './panels/panel-width'
import { PanelVisibleProvider } from './panels/use-panel-visible'
import { panelKindOf, type PanelKind } from './panels/panel-kind'
import { PluginsPanel } from './panels/PluginsPanel'
import { BotsPanel } from '@/ui/bots/BotsPanel'
import { SandboxesPanel } from './panels/SandboxesPanel'
import { ALL_FEATURES_ON, type Features } from '@/features/parse'
import type { ShellIdentity } from './UserMenu'
import { useIsPhone, usePhoneGuess } from './use-is-phone'
import { SettingsDialog, type SettingsDialogProps } from '@/ui/settings/SettingsDialog'

// Loaded with the first open of the drawer: a bot chat brings its cards and renderers.
const AgentryDrawerChat = dynamic(() => import('@/ui/bots/AgentryDrawerChat').then((module) => module.AgentryDrawerChat), { ssr: false })

const frame = stylex.create({ row: { display: 'flex', width: '100%', height: '100dvh', minWidth: 0 }, main: { flexGrow: 1, minWidth: 0, position: 'relative' } })

/** The rail: the Chats and Bots switch, then the pages of the mode. The page is read from the address, as Bot mode always was. */
function Rail() {
  const pathname = usePathname() ?? '/'
  const botsOn = useFeature('bots')
  const chatOn = useFeature('chat')
  // Showing only bots keeps the rail on the bots' pages; showing only chats leaves them out.
  const inBots = botsOn && (pathname.startsWith('/bots') || !chatOn)
  const pages: Array<Omit<RailItem, 'isCurrent' | 'startsGroup' | 'page'> & { at: string }> = inBots
    ? [
        { id: 'office', label: 'Office', href: '/bots/office', at: '/bots/office', icon: BuildingOffice2Icon },
        { id: 'kanban', label: 'Kanban', href: '/bots/kanban', at: '/bots/kanban', icon: ViewColumnsIcon },
        { id: 'routines', label: 'Routines', href: '/bots/scheduled', at: '/bots/scheduled', icon: ClockIcon },
        { id: 'files', label: 'Files', href: '/bots/files', at: '/bots/files', icon: RectangleStackIcon },
        { id: 'published', label: 'Published', href: '/bots/published', at: '/bots/published', icon: GlobeAltIcon },
        { id: 'apps', label: 'Apps', href: '/bots/apps', at: '/bots/apps', icon: PuzzlePieceIcon },
        { id: 'computers', label: 'Sandboxes & computers', href: '/bots/computers', at: '/bots/computers', icon: ServerStackIcon },
        { id: 'memory', label: 'Memory', href: '/bots/memory', at: '/bots/memory', icon: BookOpenIcon },
      ]
    : [
        { id: 'agents', label: 'Agents', href: '/agents', at: '/agents', icon: UserGroupIcon },
        { id: 'kanban', label: 'Kanban', href: '/kanban', at: '/kanban', icon: ViewColumnsIcon },
        { id: 'workflows', label: 'Workflows', href: '/workflows', at: '/workflows', icon: WorkflowIcon },
        { id: 'scheduled', label: 'Scheduled', href: '/scheduled', at: '/scheduled', icon: ClockIcon },
        { id: 'artifacts', label: 'Artifacts', href: '/artifacts', at: '/artifacts', icon: RectangleStackIcon },
        { id: 'published', label: 'Published', href: '/published', at: '/published', icon: GlobeAltIcon },
        { id: 'plugins', label: 'Plugins', href: '/plugins', at: '/plugins', icon: PuzzlePieceIcon },
        { id: 'sandboxes', label: 'Sandboxes', href: '/sandboxes', at: '/sandboxes', icon: ServerStackIcon },
        { id: 'memory', label: 'Memory', href: '/memory', at: '/memory', icon: BookOpenIcon },
      ]
  const items: RailItem[] = [
    ...(chatOn ? [{ id: 'chats', label: 'Chats', href: '/', icon: ChatBubbleLeftRightIcon, isCurrent: !inBots } satisfies RailItem] : []),
    ...(botsOn ? [{ id: 'bots', label: 'Bots', href: '/bots', icon: BotIcon, isCurrent: inBots } satisfies RailItem] : []),
    ...pages.map(({ at, ...page }, index): RailItem => ({ ...page, page: true, isCurrent: pathname.startsWith(at), ...(index === 0 ? { startsGroup: true } : {}) })),
  ]
  return <NavRail items={items} pagesKey={inBots ? 'bots' : 'chats'} />
}

/** The second panel beside the rail: the section's own list, or nothing on a page that uses the full width. */
function Panel({ identity }: { identity: ShellIdentity }) {
  const botsOn = useFeature('bots')
  const chatOn = useFeature('chat')
  const own = panelKindOf(usePathname() ?? '/')
  // Showing only bots, any other page keeps the bots beside it.
  const kind = own === 'chats' && botsOn && !chatOn ? 'bots' : own === 'bots' && !botsOn ? 'chats' : own
  const render = (shown: PanelKind) => {
    switch (shown) {
      case 'artifacts': return <ArtifactsPanel identity={identity} />
      case 'agents': return <AgentsPanel identity={identity} />
      case 'sandboxes': return <SandboxesPanel identity={identity} />
      case 'plugins': return <PluginsPanel identity={identity} />
      case 'bots': return <BotsPanel identity={identity} />
      // Kept loaded while another section shows, so it must not become a second bot list there.
      default: return chatOn ? <Sidebar identity={identity} isChats /> : null
    }
  }
  return <PanelWidthProvider><PanelHost kind={kind} render={render} /></PanelWidthProvider>
}

/** AppShell has a menu only beside a side panel; a phone has the menu alone, mounted all the time so its chats are there when it opens. */
const NO_PANEL = <></>

/** The signed-in frame: the rail, the section's panel and the page (below 768px one top row and a menu). */
export function Shell({ identity, settings, features, children }: { identity: ShellIdentity; settings: Omit<SettingsDialogProps, 'identity'>; features?: Features; children: ReactNode }) {
  useSkillsLoader()
  // Wide screens have the rail and the section panel; a phone has one top row (`PhoneBar`) and the sidebar as its menu.
  const narrow = useIsPhone()
  const defaultIsMobile = usePhoneGuess()
  const panelShown = !narrow && panelKindOf(usePathname() ?? '/') !== null
  return (
    <FeaturesProvider features={features ?? ALL_FEATURES_ON}>
      <PhoneBarProvider>
      <div {...stylex.props(frame.row)}>
        <Rail />
        {!narrow && <Panel identity={identity} />}
        <div {...stylex.props(frame.main)}>
          <PanelVisibleProvider visible={panelShown}>
          {/* No `key` by width: AppShell keeps the page mounted across the breakpoint, so what it holds survives a resize. */}
          <AppShell {...(narrow ? { sideNav: NO_PANEL, mobileNav: { hasToggle: false, defaultIsMobile, content: <Sidebar identity={identity} isPhone /> }, banner: <PhoneBar /> } : {})} variant="elevated" contentPadding={0}>
            {children}
          </AppShell>
          </PanelVisibleProvider>
        </div>
      </div>
      </PhoneBarProvider>
      <AskAgentryLauncher Chat={(features ?? ALL_FEATURES_ON).bots ? AgentryDrawerChat : undefined} />
      <Suspense fallback={null}>
        <SettingsDialog identity={identity} {...settings} />
      </Suspense>
    </FeaturesProvider>
  )
}
