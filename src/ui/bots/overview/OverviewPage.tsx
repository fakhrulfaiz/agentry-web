'use client'

/**
 * Bot mode's first page: the headline is the answer ("Nothing needs you."). Wide screens split in two: what needs you, what
 * is working now (a card per active bot with a live look at its screen) and what finished today; beside it every bot by
 * department, with its menu. Refreshes on focus and every 10 s, but only while the tab is visible.
 */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Center } from '@astryxdesign/core/Center'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { Heading } from '@astryxdesign/core/Heading'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { Item } from '@astryxdesign/core/Item'
import { Link } from '@astryxdesign/core/Link'
import { List } from '@astryxdesign/core/List'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { Squares2X2Icon } from '@heroicons/react/24/outline'
import * as stylex from '@stylexjs/stylex'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'
import { plainText } from '@/chat/plain-text'
import { BotAvatar, botMascotOf } from '@/ui/bots/BotAvatar'
import type { RoomStatus } from '@/ui/bots/room-status'
import { WithStatusMark } from '@/ui/bots/BotStatusMark'
import { botRows, type BotRow } from '@/ui/bots/bot-rows'
import { BotMenu } from '@/ui/bots/BotMenu'
import { groupBots } from '@/ui/bots/bot-sections'
import { ComputerBadge } from '@/ui/bots/ComputerBadge'
import { DepartmentNameDialog } from '@/ui/bots/DepartmentDialogs'
import { useNewBot } from '@/ui/bots/use-new-bot'
import { readyScreenEnvironment } from '@/ui/bots/live-thumbs'
import { botPanel } from '@/ui/bots/panel-store'
import { botChats, chatHref } from '@/ui/bots/room-navigation'
import { relativeTime } from '@/ui/bots/room-time'
import { useBotRoster } from '@/ui/bots/use-bot-roster'
import { botComputerRow } from '@/ui/bots/computer'
import { useProblems } from '@/problems/use-problems'
import { ProblemRows } from '@/ui/problems/ProblemRows'
import { LiveScreenThumb } from '@/ui/shared/LiveScreenThumb'
import { ActiveBotCard, ReadyBotTile, StateWord } from './ActiveBotCard'
import { loadComingUp, type ComingUp } from './coming-up'
import { finishedRecently, finishedToday, lastActiveWords, nextRunWords, statusDetail, statusHeadline, type OverviewChat } from './overview-sections'

const REFRESH_MS = 10_000
/** Idle bots shown as tiles while none works; the full list is beside them. */
const READY_SHOWN = 6
/** Routine runs listed under Coming up. */
const COMING_SHOWN = 4
/** Finished chats shown before "Show all". */
const FINISHED_SHOWN = 5
/** Bots in these states lead as cards, in this order; the rest are quiet rows. */
const ACTIVE_ORDER: RoomStatus[] = ['needs you', 'working', 'queued']

const styles = stylex.create({
  // One card is the hero at full width; two or more sit side by side.
  tiles: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 240px), 1fr))', gap: 12, margin: 0, padding: 0, listStyle: 'none' },
  cards: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))', gap: 16, margin: 0, padding: 0, listStyle: 'none' },
  columns: {
    display: 'grid',
    gap: 32,
    alignItems: 'start',
    gridTemplateColumns: { default: 'minmax(0, 1fr)', '@media (min-width: 1100px)': 'minmax(0, 2fr) minmax(0, 1fr)' },
  },
  // Room under the last row so the floating Ask button never covers it.
  page: { paddingBlockStart: '1rem', paddingBlockEnd: 96 },
  // The day's answer, a step above page titles but not a display size.
  headline: { textWrap: 'balance', fontSize: 'var(--font-size-3xl)', fontWeight: 600, letterSpacing: '-0.02em', lineHeight: 1.2 },
})

/** "Friday, 5 December". */
function dayWords(now: Date): string {
  const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'long' }).format(now)
  const month = new Intl.DateTimeFormat('en-US', { month: 'long' }).format(now)
  return `${weekday}, ${now.getDate()} ${month}`
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <VStack gap={3} as="section" aria-label={title}>
      <Heading level={2}>{title}</Heading>
      {children}
    </VStack>
  )
}

function ChatRows({ label, chats }: { label: string; chats: OverviewChat[] }) {
  const now = new Date()
  return (
    <List aria-label={label} density="compact" hasDividers>
      {chats.map((chat) => (
        <Item
          key={chat.id}
          as="li"
          href={chat.href}
          {...(chat.bot === undefined ? {} : { startContent: <BotAvatar {...botMascotOf(chat.bot)} size="sm" label={chat.bot.name} /> })}
          label={chat.title}
          labelLines={1}
          description={`${chat.who} · ${relativeTime(new Date(chat.atMs).toISOString(), now)}`}
        />
      ))}
    </List>
  )
}

function LoadingShape() {
  return (
    <VStack gap={6} data-testid="overview-loading">
      <VStack gap={2}><Skeleton width={360} height={40} /><Skeleton width={280} height={20} /></VStack>
      <div {...stylex.props(styles.columns)}>
        <VStack gap={5}>
          <Skeleton height={300} index={0} />
          <VStack gap={2}><Skeleton height={48} index={1} /><Skeleton height={48} index={2} /><Skeleton height={48} index={3} /></VStack>
        </VStack>
        <VStack gap={2}><Skeleton height={48} index={1} /><Skeleton height={48} index={2} /><Skeleton height={48} index={3} /></VStack>
      </div>
    </VStack>
  )
}

export function OverviewPage() {
  const router = useRouter()
  const roster = useBotRoster()
  const { problems, refresh: refreshProblems } = useProblems()
  const needCount = roster.needs.length + problems.length
  const [showAll, setShowAll] = useState(false)
  const [naming, setNaming] = useState(false)
  const [menuError, setMenuError] = useState<string | null>(null)
  const { addBot, error: addError, busy } = useNewBot()
  const { refresh } = roster
  // The next routine runs; read when the bots are known, then once a minute.
  const [comingUp, setComingUp] = useState<ComingUp[]>([])
  const botIds = roster.bots.map((bot) => bot.id).join(',')
  const botsRef = useRef(roster.bots)
  botsRef.current = roster.bots
  useEffect(() => {
    if (botIds === '') { setComingUp([]); return }
    let live = true
    const read = () => { void loadComingUp(botsRef.current, COMING_SHOWN).then((rows) => { if (live) setComingUp(rows) }) }
    read()
    const timer = window.setInterval(read, 60_000)
    return () => { live = false; window.clearInterval(timer) }
  }, [botIds])

  const load = useCallback(async () => {
    if (document.visibilityState === 'visible') await refresh()
  }, [refresh])

  useEffect(() => {
    void load()
    const timer = window.setInterval(() => void load(), REFRESH_MS)
    const onWake = () => void load()
    window.addEventListener('focus', onWake)
    document.addEventListener('visibilitychange', onWake)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', onWake)
      document.removeEventListener('visibilitychange', onWake)
    }
  }, [load])

  const loaded = roster.loaded
  const now = new Date()
  const rows = botRows({ ...roster, query: '' })
  const active = ACTIVE_ORDER.flatMap((status) => rows.filter((row) => row.status === status))
  const lastLine = (row: BotRow) => {
    const chat = botChats(row.bot.id, roster.rooms)[0]
    return chat === undefined ? '' : plainText(roster.lastTextByRoomId[chat.id] ?? '')
  }
  /** What the hero card says where a screen would be. */
  const withoutScreen = (botId: string) => {
    const computer = botComputerRow(roster.computers, botId)
    if (computer?.kind === 'desktop') {
      if (computer.state === 'starting') return 'Computer starting'
      if (computer.state === 'unreachable') return 'Can’t reach its computer'
      if (computer.state !== 'ready') return 'Computer off'
    }
    return 'Working without a screen'
  }
  const activeCard = (row: BotRow) => {
    const environmentId = readyScreenEnvironment(roster.computers, row.bot.id)
    const href = chatHref(row.bot.id)
    const mascot = botMascotOf(row.bot)
    return (
      <ActiveBotCard
        key={row.bot.id}
        href={href}
        name={row.bot.name}
        status={row.status}
        avatar={<BotAvatar {...mascot} size="sm" label={row.bot.name} />}
        panelAvatar={<BotAvatar {...mascot} size="xl" label={row.bot.name} />}
        hue={mascot.color}
        panelText={withoutScreen(row.bot.id)}
        line={lastLine(row)}
        lastActive={lastActiveWords(relativeTime(row.lastAt, now))}
        screen={environmentId === null ? null : (
          <LiveScreenThumb
            environmentId={environmentId}
            label={`Watch ${row.bot.name}’s screen`}
            isLive={row.status !== 'needs you'}
            onOpen={() => { botPanel.open('watch'); router.push(href) }}
          />
        )}
      />
    )
  }
  const finishedInput = { rooms: roster.rooms, bots: roster.bots, statusByRoomId: roster.statusByRoomId, lastAtByRoomId: roster.lastAtByRoomId, now }
  const finished = finishedToday(finishedInput)
  // A day with nothing finished yet shows the newest from before instead of nothing.
  const recent = finished.length === 0 ? finishedRecently(finishedInput).slice(0, FINISHED_SHOWN) : []
  const ready = [...rows].filter((row) => !ACTIVE_ORDER.includes(row.status)).sort((a, b) => Date.parse(b.lastAt || '0') - Date.parse(a.lastAt || '0')).slice(0, READY_SHOWN)
  const readyTile = (row: BotRow) => (
    <ReadyBotTile
      key={row.bot.id}
      href={chatHref(row.bot.id)}
      name={row.bot.name}
      avatar={<BotAvatar {...botMascotOf(row.bot)} size="lg" label={row.bot.name} />}
      hue={botMascotOf(row.bot).color}
      line={lastLine(row)}
      lastActive={lastActiveWords(relativeTime(row.lastAt, now))}
    />
  )
  const shown = showAll ? finished : finished.slice(0, FINISHED_SHOWN)
  const botsWorking = rows.filter((row) => row.status === 'working' || row.status === 'queued').length
  const isEmpty = loaded && roster.bots.length === 0
  const grouped = groupBots(roster.bots, roster.departments)
  // The crowned bot leads without a heading; department names show once there is more than one section.
  const botGroups = [
    ...(grouped.crown === null ? [] : [{ id: 'crown', label: grouped.crown.name, hasHeading: false, bots: [grouped.crown] }]),
    ...grouped.sections.map((section) => ({ ...section, hasHeading: roster.departments.length > 0 })),
  ]
  const botItem = (row: BotRow) => (
    <Item
      key={row.bot.id}
      as="li"
      href={chatHref(row.bot.id)}
      startContent={<WithStatusMark status={row.status}><BotAvatar {...botMascotOf(row.bot)} size="sm" label={row.bot.name} /></WithStatusMark>}
      label={row.bot.crowned === true ? `👑 ${row.bot.name}` : row.bot.name}
      description={
        <HStack gap={2} align="center">
          <StateWord status={row.status} weight="medium" />
          <ComputerBadge row={botComputerRow(roster.computers, row.bot.id)} />
          <Text type="supporting" color="secondary">{relativeTime(row.lastAt, now)}</Text>
        </HStack>
      }
      endContent={<BotMenu bot={row.bot} departments={roster.departments} onError={setMenuError} />}
    />
  )
  const shownError = addError ?? menuError ?? roster.error

  return (
    <Center axis="horizontal" paddingBlock={10} paddingInline={4}>
      <VStack gap={6} width="100%" maxWidth={1120} xstyle={styles.page} aria-busy={!loaded}>
        {!loaded && <LoadingShape />}
        {loaded && !isEmpty && (
          <HStack gap={3} wrap="wrap" justify="between" align="end">
            <VStack gap={1}>
              <Heading level={1} xstyle={styles.headline}>{statusHeadline(needCount)}</Heading>
              <Text color="secondary">{statusDetail({ day: dayWords(now), botsWorking, finished: finished.length })}</Text>
            </VStack>
            <HStack gap={2} wrap="wrap">
              <Button label="New department" variant="secondary" onClick={() => setNaming(true)} />
              <Button label="New bot" variant="primary" isLoading={busy} onClick={() => void addBot()} />
            </HStack>
          </HStack>
        )}
        {shownError !== null && (
          <Banner status="error" title={shownError} endContent={<Button label="Retry" size="sm" onClick={() => void load()} />} />
        )}
        {isEmpty && (
          <EmptyState
            icon={<Icon icon={Squares2X2Icon} size="lg" color="secondary" />}
            title="No bots yet."
            actions={<Button label="New bot" variant="primary" isLoading={busy} onClick={() => void addBot()} />}
          />
        )}
        {loaded && !isEmpty && (
          <div {...stylex.props(styles.columns)}>
            <VStack gap={6}>
              {needCount > 0 && (
                <Section title="Needs you">
                  {roster.needs.length > 0 && <List aria-label="Needs you" density="compact" hasDividers>
                    {roster.needs.map((need) => (
                      <Item
                        key={need.actionId}
                        as="li"
                        label={<Link href={need.href}>{need.roomName}</Link>}
                        description={`${need.botName}: ${need.prompt}`}
                        endContent={<Button label="Open" size="sm" variant="secondary" onClick={() => router.push(need.href)} />}
                      />
                    ))}
                  </List>}
                  {problems.length > 0 && <ProblemRows problems={problems} label="Problems" hrefFor={(problem) => (problem.bot_id !== null ? chatHref(problem.bot_id, problem.session_id ?? undefined) : problem.session_id !== null ? `/c/${encodeURIComponent(problem.session_id)}` : problem.task_id !== null ? '/bots/scheduled' : null)} onChanged={() => void refreshProblems()} />}
                </Section>
              )}
              {active.length > 0 && (
                <Section title="Working now">
                  <ul aria-label="Active bots" {...stylex.props(styles.cards)}>{active.map((row) => activeCard(row))}</ul>
                </Section>
              )}
              {active.length === 0 && ready.length > 0 && (
                <Section title="Ready">
                  <ul aria-label="Ready bots" {...stylex.props(styles.tiles)}>{ready.map(readyTile)}</ul>
                </Section>
              )}
              {comingUp.length > 0 && (
                <Section title="Coming up">
                  <List aria-label="Coming up" density="compact" hasDividers>
                    {comingUp.map((run) => (
                      <Item
                        key={run.id}
                        as="li"
                        href={`/bots/scheduled/${encodeURIComponent(run.id)}`}
                        {...(run.bot === undefined ? {} : { startContent: <BotAvatar {...botMascotOf(run.bot)} size="sm" label={run.bot.name} /> })}
                        label={run.title}
                        labelLines={1}
                        description={[run.bot?.name, nextRunWords(run.at, now)].filter(Boolean).join(' · ')}
                      />
                    ))}
                  </List>
                </Section>
              )}
              {recent.length > 0 && (
                <Section title="Recent">
                  <ChatRows label="Recent" chats={recent} />
                </Section>
              )}
              {finished.length > 0 && (
                <Section title="Finished today">
                  <ChatRows label="Finished today" chats={shown} />
                  {finished.length > FINISHED_SHOWN && (
                    <HStack><Button variant="ghost" size="sm" label={showAll ? 'Show fewer' : `Show all (${finished.length})`} onClick={() => setShowAll(!showAll)} /></HStack>
                  )}
                </Section>
              )}
            </VStack>
            <Section title="Your bots">
              {botGroups.map((group) => (
                <VStack key={group.id} gap={1}>
                  {group.hasHeading && <Heading level={3}>{group.label}</Heading>}
                  {group.bots.length === 0
                    ? <Text type="supporting" color="secondary">No bots yet.</Text>
                    : (
                      <List aria-label={group.label} density="compact" hasDividers>
                        {group.bots.flatMap((bot) => rows.filter((row) => row.bot.id === bot.id)).map(botItem)}
                      </List>
                    )}
                </VStack>
              ))}
            </Section>
          </div>
        )}
        <DepartmentNameDialog isOpen={naming} department={null} onClose={() => setNaming(false)} onDone={() => void refresh()} />
      </VStack>
    </Center>
  )
}
