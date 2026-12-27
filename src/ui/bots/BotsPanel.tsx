'use client'

/**
 * Bot mode's panel beside the rail: Overview, Inbox and your bots by department, nothing more (a bot's chats and its brain are in
 * the bot's own panel, `BotDetails`). Folded, it is a strip of avatars. The drawer on a narrow screen keeps `BotSidebarRoster`.
 */
import { Badge } from '@astryxdesign/core/Badge'
import { Banner } from '@astryxdesign/core/Banner'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { MoreMenu } from '@astryxdesign/core/MoreMenu'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VStack } from '@astryxdesign/core/VStack'
import { ChevronDownIcon, ChevronRightIcon, InboxIcon, MagnifyingGlassIcon, PlusIcon, Squares2X2Icon } from '@heroicons/react/24/outline'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import type { BotDepartment } from '@/api/types'
import { useProblems } from '@/problems/use-problems'
import { useStoredChoice } from '@/ui/shared/FilterChips'
import { LiveScreenThumb } from '@/ui/shared/LiveScreenThumb'
import { PanelRow } from '@/ui/shell/panels/PanelList'
import { PanelSection, SectionPanel } from '@/ui/shell/panels/SectionPanel'
import type { ShellIdentity } from '@/ui/shell/UserMenu'
import { BotAvatar, botMascotOf } from './BotAvatar'
import { BotMenu } from './BotMenu'
import { BotSidebarRoster, RosterSkeleton } from './BotSidebarRoster'
import { botRows, type BotRow } from './bot-rows'
import { groupBots, useFolded, type BotSection } from './bot-sections'
import { WithStatusMark } from './BotStatusMark'
import { DeleteDepartmentDialog, DepartmentNameDialog } from './DepartmentDialogs'
import { liveThumbs } from './live-thumbs'
import { botPanel, useBotPanelView } from './panel-store'
import { chatHref } from './room-navigation'
import { useNoPicture } from './bot-screen'
import { relativeTime } from './room-time'
import { useBotRoster } from './use-bot-roster'
import { useNewBot } from './use-new-bot'

/** A department (or the bots in none) with its own menu and fold. */
function Department({ section, index, onRename, onDelete, children }: { section: BotSection; index: number; onRename(): void; onDelete(): void; children: React.ReactNode }) {
  const [folded, setFolded] = useFolded(section.id)
  return (
    <PanelSection
      title={section.label}
      index={index}
      endContent={
        <HStack gap={0} vAlign="center">
          {section.department !== null && <MoreMenu label={`Actions for ${section.label}`} size="sm" alignment="end" items={[{ label: 'Rename', onClick: onRename }, { label: 'Delete', onClick: onDelete }]} />}
          <IconButton label={`${folded ? 'Show' : 'Hide'} ${section.label}`} aria-expanded={!folded} size="sm" variant="ghost" icon={<Icon icon={folded ? ChevronRightIcon : ChevronDownIcon} size="sm" />} onClick={() => setFolded(!folded)} />
        </HStack>
      }
    >
      {folded ? null : section.bots.length === 0 ? <PanelRow label="No bots yet" isDisabled /> : children}
    </PanelSection>
  )
}

export function BotsPanel({ identity }: { identity: ShellIdentity }) {
  const pathname = usePathname() ?? ''
  const router = useRouter()
  const { bots, departments, rooms, statusByRoomId, lastAtByRoomId, routineByBotId, needs, computers, loaded, error, refresh } = useBotRoster()
  const { problems } = useProblems()
  const panelView = useBotPanelView()
  const [query, setQuery] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const [renaming, setRenaming] = useState<BotDepartment | null | undefined>(undefined)
  const [deleting, setDeleting] = useState<BotDepartment | null>(null)
  const { addBot, error: addError } = useNewBot()
  const [density, setDensity] = useStoredChoice<'comfortable' | 'compact'>('bot-roster-density', 'comfortable', ['comfortable', 'compact'])
  const [shape, setShape] = useStoredChoice<'open' | 'folded'>('bots-panel', 'open', ['open', 'folded'])
  useEffect(() => {
    const reload = () => { void refresh() }
    window.addEventListener('focus', reload)
    return () => window.removeEventListener('focus', reload)
  }, [refresh])

  const rows = botRows({ bots, rooms, statusByRoomId, lastAtByRoomId, routineByBotId, needs, query })
  const rowOf = new Map(rows.map((row) => [row.bot.id, row]))
  const { crown, sections } = groupBots(rows.map((row) => row.bot), departments)
  const thumbs = liveThumbs(rows, computers, useNoPicture(pathname, bots.map((bot) => bot.id)))
  const waiting = needs.length + problems.length

  const botRow = (row: BotRow) => {
    const { bot } = row
    const here = pathname === chatHref(bot.id)
    const thumb = thumbs.get(bot.id)
    const time = row.lastAt === '' ? '' : relativeTime(row.lastAt, new Date())
    return (
      <div key={bot.id}>
        <PanelRow
          label={bot.name}
          {...(density === 'compact' ? {} : { description: row.subtitle })}
          icon={<WithStatusMark status={row.status}><BotAvatar {...botMascotOf(bot)} size={density === 'compact' ? 'xs' : 'md'} label={bot.name} isSelected={here} /></WithStatusMark>}
          {...(time === '' ? {} : { end: time })}
          action={<BotMenu bot={bot} departments={departments} onError={setProblem} />}
          isSelected={here}
          href={chatHref(bot.id)}
        />
        {thumb !== undefined && (
          <VStack paddingInline={2} paddingBlock={1}>
            <LiveScreenThumb environmentId={thumb} label={`Watch ${bot.name}’s screen`} isLive onOpen={() => { botPanel.open('watch'); router.push(chatHref(bot.id)) }} />
          </VStack>
        )}
      </div>
    )
  }
  const rowsOf = (list: BotSection['bots']) => list.map((bot) => rowOf.get(bot.id)).filter((row): row is BotRow => row !== undefined).map(botRow)
  const shownError = addError ?? problem ?? error

  return (
    <SectionPanel
      title="Bots"
      identity={identity}
      fold={{ isCollapsed: shape === 'folded', onChange: (next) => setShape(next ? 'folded' : 'open'), rail: <BotSidebarRoster pathname={pathname} isCollapsed /> }}
      action={
        <HStack gap={0}>
          <MoreMenu label="Roster view" size="sm" items={[{ label: density === 'compact' ? 'Comfortable rows' : 'Compact rows', onClick: () => setDensity(density === 'compact' ? 'comfortable' : 'compact') }]} />
          <MoreMenu
            label="New"
            size="sm"
            icon={<PlusIcon />}
            items={[
              { label: 'New bot', onClick: () => void addBot() },
              { label: 'New department', onClick: () => setRenaming(null) },
              { label: 'Make a bot from an agent', href: '/agents' },
            ]}
          />
        </HStack>
      }
      topContent={<TextInput label="Search bots" isLabelHidden placeholder="Search bots" startIcon={MagnifyingGlassIcon} size="sm" hasClear width="100%" value={query} onChange={setQuery} />}
    >
      {shownError !== null && <Banner status="error" title={shownError} />}
      <PanelSection title="Home" index={0}>
        <PanelRow label="Overview" icon={Squares2X2Icon} href="/bots" isSelected={pathname === '/bots' && panelView !== 'inbox'} />
        <PanelRow label="Inbox" icon={InboxIcon} isSelected={panelView === 'inbox'} onClick={() => botPanel.toggle('inbox')} {...(waiting === 0 ? {} : { end: <Badge label={waiting} variant="warning" /> })} />
        {crown !== null && rowsOf([crown])}
      </PanelSection>
      {!loaded && <RosterSkeleton />}
      {sections.map((section, at) => (
        <Department key={section.id} section={section} index={at + 1} onRename={() => setRenaming(section.department)} onDelete={() => setDeleting(section.department)}>
          {rowsOf(section.bots)}
        </Department>
      ))}
      <DepartmentNameDialog isOpen={renaming !== undefined} department={renaming ?? null} onClose={() => setRenaming(undefined)} onDone={() => void refresh()} />
      <DeleteDepartmentDialog department={deleting} botCount={deleting === null ? 0 : bots.filter((bot) => bot.department_id === deleting.id).length} onClose={() => setDeleting(null)} onDone={() => void refresh()} />
    </SectionPanel>
  )
}
