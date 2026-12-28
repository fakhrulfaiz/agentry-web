'use client'

/**
 * Bot mode's messenger contact list: searchable bots, with the
 * shared needs inbox kept quiet when it has nothing to say.
 */
import { Badge } from '@astryxdesign/core/Badge'
import { Banner } from '@astryxdesign/core/Banner'
import { HStack } from '@astryxdesign/core/HStack'
import { StackItem } from '@astryxdesign/core/Layout'
import { List, ListItem } from '@astryxdesign/core/List'
import { MoreMenu } from '@astryxdesign/core/MoreMenu'
import { SideNavItem } from '@astryxdesign/core/SideNav'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { StatusDot } from '@astryxdesign/core/StatusDot'
import { Text } from '@astryxdesign/core/Text'
import { Tooltip } from '@astryxdesign/core/Tooltip'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VStack } from '@astryxdesign/core/VStack'
import { useProblems } from '@/problems/use-problems'
import { InboxIcon, MagnifyingGlassIcon, PlusIcon } from '@heroicons/react/24/outline'
import * as stylex from '@stylexjs/stylex'
import type { StyleXStyles } from '@stylexjs/stylex'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { BotAvatar, botMascotOf } from './BotAvatar'
import { brainOf } from '@/coding/brain'
import { WithBrainMark } from './BrainMark'
import { WithStatusMark, statusVariant, statusWords } from './BotStatusMark'
import type { RoomStatus } from './room-status'
import { useStoredChoice } from '@/ui/shared/FilterChips'
import { liveThumbs } from './live-thumbs'
import { LiveScreenThumb } from '@/ui/shared/LiveScreenThumb'
import { IconTile } from '@/ui/shared/IconTile'
import { botRows, type BotRow } from './bot-rows'
import { groupBots, useFolded, type BotSection } from './bot-sections'
import { ComputerBadge } from './ComputerBadge'
import { botComputerRow } from './computer'
import { BotMenu } from './BotMenu'
import { DeleteDepartmentDialog, DepartmentNameDialog } from './DepartmentDialogs'
import { SectionHeader } from '@/ui/shell/SectionHeader'
import type { BotDepartment } from '@/api/types'
import { botPanel } from './panel-store'
import { chatHref } from './room-navigation'
import { useNoPicture } from './bot-screen'
import { useNewBot } from './use-new-bot'
import { relativeTime } from './room-time'
import { useBotRoster } from './use-bot-roster'

const styles = stylex.create({
  // A selected contact reads as a quiet grey row, not a solid accent block.
  roster: { '--color-accent-muted': 'var(--color-background-muted)' },
})

/** A section label that starts on the same line as the row icons. */
function sectionLabel(text: string) {
  return <VStack paddingInline={2}><Text type="supporting" color="secondary">{text}</Text></VStack>
}

/** A row's quiet right-hand activity time, omitted before the first message. */
function timeText(iso: string | undefined): string | undefined {
  if (!iso) return undefined
  const label = relativeTime(iso, new Date())
  return label === '' ? undefined : label
}

/** One folding section: the Bots section or a department, with its own menu. */
function RosterSection({ section, renderRow, rowFor, onRename, onDelete }: {
  section: BotSection
  renderRow(row: BotRow): React.ReactNode
  rowFor(bot: BotSection['bots'][number]): BotRow | undefined
  onRename(): void
  onDelete(): void
}) {
  const [folded, setFolded] = useFolded(section.id)
  const statuses = section.bots.map((bot) => rowFor(bot)?.status)
  const attention: RoomStatus | undefined = statuses.find((v) => v === 'needs you') ?? statuses.find((v) => v === 'working' || v === 'queued')
  const variant = attention === undefined ? null : statusVariant(attention)
  const folding = folded ? (
    <HStack gap={1} vAlign="center">
      <Text type="supporting" color="secondary">{section.bots.length}</Text>
      {attention !== undefined && variant !== null && <StatusDot variant={variant} isPulsing label={statusWords(attention)} tooltip={statusWords(attention)} />}
    </HStack>
  ) : undefined
  return (
    <VStack gap={0}>
      <HStack gap={1} vAlign="center">
        <StackItem size="fill"><SectionHeader label={section.label} isOpen={!folded} onToggle={() => setFolded(!folded)} trailing={folding} /></StackItem>
        {section.department !== null && (
          <MoreMenu label={`Actions for ${section.label}`} size="sm" alignment="end" items={[
            { label: 'Rename', onClick: onRename },
            { label: 'Delete', onClick: onDelete },
          ]} />
        )}
      </HStack>
      {!folded && (section.bots.length === 0
        ? <VStack paddingInline={2}><Text type="supporting" color="secondary">No bots yet.</Text></VStack>
        : <List density="balanced" xstyle={styles.roster as unknown as StyleXStyles}>
            {section.bots.map((bot) => rowFor(bot)).filter((row): row is BotRow => row !== undefined).map(renderRow)}
          </List>)}
    </VStack>
  )
}

export function BotSidebarRoster({ pathname, isCollapsed }: { pathname: string | null; isCollapsed: boolean }) {
  const router = useRouter()
  const { bots, departments, rooms, statusByRoomId, lastAtByRoomId, routineByBotId, needs, computers, loaded, error, refresh } = useBotRoster()
  const { problems } = useProblems()
  const [query, setQuery] = useState('')
  const { addBot, error: addError } = useNewBot()
  const [renaming, setRenaming] = useState<BotDepartment | null | undefined>(undefined)
  const [deleting, setDeleting] = useState<BotDepartment | null>(null)
  const [menuError, setMenuError] = useState<string | null>(null)
  const [density, setDensity] = useStoredChoice<'comfortable' | 'compact'>('bot-roster-density', 'comfortable', ['comfortable', 'compact'])
  const isCompact = density === 'compact'

  useEffect(() => {
    const reload = () => { void refresh() }
    window.addEventListener('focus', reload)
    return () => window.removeEventListener('focus', reload)
  }, [refresh])

  const rows = botRows({ bots, rooms, statusByRoomId, lastAtByRoomId, routineByBotId, needs, query })
  const rowByBot = new Map(rows.map((row) => [row.bot.id, row]))
  const grouped = groupBots(rows.map((row) => row.bot), departments)

  const thumbs = liveThumbs(rows, computers, useNoPicture(pathname, bots.map((bot) => bot.id)))

  function renderRow(row: BotRow) {
    const time = timeText(row.lastAt)
    const href = chatHref(row.bot.id)
    const thumb = thumbs.get(row.bot.id)
    if (isCompact) {
      return (
        <Tooltip key={row.bot.id} placement="end" content={[row.subtitle, time].filter((part) => part !== undefined && part !== '').join(' · ')}>
          <ListItem
            label={<HStack gap={1} vAlign="center"><Text weight="semibold">{row.bot.name}</Text>{row.bot.crowned === true && <Text aria-label="Crowned">👑</Text>}</HStack>}
            startContent={<WithBrainMark brain={brainOf(row.bot)}><WithStatusMark status={row.status}><BotAvatar {...botMascotOf(row.bot)} size="sm" label={row.bot.name} isSelected={pathname === href} /></WithStatusMark></WithBrainMark>}
            href={href}
            isSelected={pathname === href}
            onClickCapture={(e) => { e.preventDefault(); router.push(href) }}
          />
        </Tooltip>
      )
    }
    return (
      <ListItem
        key={row.bot.id}
        label={<HStack gap={1} vAlign="center"><Text weight="semibold">{row.bot.name}</Text>{row.bot.crowned === true && <Text aria-label="Crowned">👑</Text>}<ComputerBadge row={botComputerRow(computers, row.bot.id)} /></HStack>}
        description={thumb === undefined ? row.subtitle : (
          <VStack gap={1}>
            <span>{row.subtitle}</span>
            <LiveScreenThumb
              environmentId={thumb}
              label={`Watch ${row.bot.name}’s screen`}
              isLive
              onOpen={() => { botPanel.open('watch'); router.push(href) }}
            />
          </VStack>
        )}
        startContent={<WithBrainMark brain={brainOf(row.bot)}><WithStatusMark status={row.status}><BotAvatar {...botMascotOf(row.bot)} size="md" label={row.bot.name} isSelected={pathname === href} /></WithStatusMark></WithBrainMark>}
        endContent={
          <HStack gap={1} vAlign="center">
            {time !== undefined && <Text type="supporting" color="secondary">{time}</Text>}
            <BotMenu bot={row.bot} departments={departments} onError={setMenuError} />
          </HStack>
        }
        href={href}
        isSelected={pathname === href}
        // Item's link row renders an anchor that swallows a plain onClick; capture still reaches it.
        onClickCapture={(e) => {
          e.preventDefault()
          // The live screen opens Watch itself.
          if (!(e.target instanceof Element && e.target.closest('[data-screen-thumb]'))) router.push(href)
        }}
      />
    )
  }

  if (isCollapsed) {
    return (
      <VStack gap={1}>
        {error !== null && <Banner status="error" title={error} />}
        {[...rows].sort((a, b) => Number(b.bot.crowned === true) - Number(a.bot.crowned === true)).map((row) => {
          const href = chatHref(row.bot.id)
          const selected = pathname === href
          return (
            <SideNavItem
              key={row.bot.id}
              label={row.bot.name}
              size="sm"
              href={href}
              icon={<WithBrainMark brain={brainOf(row.bot)}><WithStatusMark status={row.status}><BotAvatar {...botMascotOf(row.bot)} size="sm" label={row.bot.name} isSelected={selected} /></WithStatusMark></WithBrainMark>}
              isSelected={selected}
              onClick={(e) => { e.preventDefault(); router.push(href) }}
            />
          )
        })}
      </VStack>
    )
  }

  return (
    <VStack gap={2}>
      <HStack gap={1} width="100%" vAlign="center">
        <TextInput
          label="Search bots"
          isLabelHidden
          placeholder="Search"
          startIcon={MagnifyingGlassIcon}
          size="sm"
          hasClear
          width="100%"
          value={query}
          onChange={setQuery}
        />
        <MoreMenu
          label="Roster view"
          size="sm"
          items={[{ label: isCompact ? 'Comfortable rows' : 'Compact rows', onClick: () => setDensity(isCompact ? 'comfortable' : 'compact') }]}
        />
        <MoreMenu
          label="New"
          size="sm"
          icon={<PlusIcon />}
          items={[
            { label: 'New bot', onClick: () => void addBot() },
            { label: 'New department', onClick: () => setRenaming(null) },
            { label: 'Make a bot from an agent', href: '/agents' },
            { label: 'All bots', href: '/bots' },
          ]}
        />
      </HStack>
      {(addError ?? menuError ?? error) !== null && <Banner status="error" title={addError ?? menuError ?? error ?? ''} />}
      {!loaded && <RosterSkeleton />}
      <SideNavItem
        label="Inbox"
        size="sm"
        icon={InboxIcon}
        onClick={() => botPanel.toggle('inbox')}
        {...(needs.length + problems.length === 0 ? {} : { endContent: <Badge label={needs.length + problems.length} variant="warning" /> })}
      />
      {grouped.crown !== null && rowByBot.get(grouped.crown.id) !== undefined && (
        <List density="balanced" xstyle={styles.roster as unknown as StyleXStyles}>
          {renderRow(rowByBot.get(grouped.crown.id)!)}
        </List>
      )}
      {grouped.sections.map((section) => (
        <RosterSection
          key={section.id}
          section={section}
          renderRow={renderRow}
          rowFor={(bot) => rowByBot.get(bot.id)}
          onRename={() => setRenaming(section.department)}
          onDelete={() => setDeleting(section.department)}
        />
      ))}
      <DepartmentNameDialog isOpen={renaming !== undefined} department={renaming ?? null} onClose={() => setRenaming(undefined)} onDone={() => void refresh()} />
      <DeleteDepartmentDialog department={deleting} botCount={deleting === null ? 0 : bots.filter((bot) => bot.department_id === deleting.id).length} onClose={() => setDeleting(null)} onDone={() => void refresh()} />
    </VStack>
  )
}

/** Rows in the shape of the roster (avatar, a name) while it loads; the lines are staggered so they shimmer in turn. */
export function RosterSkeleton() {
  return (
    <VStack gap={2} role="status" aria-label="Loading your bots">
      {[0, 1, 2, 3].map((index) => (
        <HStack key={index} gap={2} vAlign="center">
          <Skeleton width={28} height={28} radius="rounded" index={index} />
          <Skeleton width={`${String(64 - index * 9)}%`} height={14} index={index} />
        </HStack>
      ))}
    </VStack>
  )
}
