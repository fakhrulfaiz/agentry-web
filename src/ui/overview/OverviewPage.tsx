'use client'

/**
 * Overview: the headline is the answer ("Nothing needs you."). Wide screens split in two: what needs you, what is working
 * now (a card per active bot with a live look at its screen) and what finished today; beside it every bot as a compact
 * row. Refreshes on focus and every 10 s, but only while the tab is visible.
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
import { useCallback, useEffect, useState } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { OAIAgentSession } from '@/api/types'
import { plainText } from '@/chat/plain-text'
import { goToLogin } from '@/chat/use-conversation'
import { AGENT_ICONS, avatarOf } from '@/agents/avatar'
import { BotAvatar, botMascotOf } from '@/ui/bots/BotAvatar'
import type { RoomStatus } from '@/ui/bots/room-status'
import { WithStatusMark } from '@/ui/bots/BotStatusMark'
import { botRows, type BotRow } from '@/ui/bots/bot-rows'
import { readyScreenEnvironment } from '@/ui/bots/live-thumbs'
import { botPanel } from '@/ui/bots/panel-store'
import { botChats, chatHref } from '@/ui/bots/room-navigation'
import { relativeTime } from '@/ui/bots/room-time'
import { useBotRoster } from '@/ui/bots/use-bot-roster'
import { botComputerRow } from '@/ui/bots/computer'
import { useProblems } from '@/problems/use-problems'
import { ProblemRows } from '@/ui/problems/ProblemRows'
import { IconTile } from '@/ui/shared/IconTile'
import { LiveScreenThumb } from '@/ui/shared/LiveScreenThumb'
import { ActiveBotCard, StateWord } from './ActiveBotCard'
import { finishedToday, lastActiveWords, runningNow, statusDetail, statusHeadline, type OverviewChat } from './overview-sections'

const REFRESH_MS = 10_000
const SESSIONS_LIMIT = 50
/** Finished chats shown before "Show all". */
const FINISHED_SHOWN = 5
/** Bots in these states lead as cards, in this order; the rest are quiet rows. */
const ACTIVE_ORDER: RoomStatus[] = ['needs you', 'working', 'queued']

const styles = stylex.create({
  // One card is the hero at full width; two or more sit side by side.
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

/** The face of a chat: a bot's mascot, or an agent's icon tile. */
function ChatFace({ chat }: { chat: OverviewChat }) {
  if (chat.bot !== undefined) return <BotAvatar {...botMascotOf(chat.bot)} size="sm" label={chat.bot.name} />
  const avatar = avatarOf(chat.agent ?? { id: chat.id })
  return <IconTile icon={AGENT_ICONS[avatar.icon]!.icon} hue={avatar.color} size="sm" />
}

function ChatRows({ label, chats, showTime }: { label: string; chats: OverviewChat[]; showTime: boolean }) {
  const now = new Date()
  return (
    <List aria-label={label} density="compact" hasDividers>
      {chats.map((chat) => (
        <Item
          key={chat.id}
          as="li"
          href={chat.href}
          startContent={<ChatFace chat={chat} />}
          label={chat.title}
          labelLines={1}
          description={showTime ? `${chat.who} · ${relativeTime(new Date(chat.atMs).toISOString(), now)}` : chat.who}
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
  const [sessions, setSessions] = useState<OAIAgentSession[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [showAll, setShowAll] = useState(false)
  const { refresh } = roster

  const load = useCallback(async () => {
    if (document.visibilityState !== 'visible') return
    try {
      // Both at once: the roster (bots, rooms, last lines) is the slow one and must not wait for the sessions list.
      const [list] = await Promise.all([api.listSessions({ limit: SESSIONS_LIMIT }), refresh()])
      setSessions(list.data)
      setError(null)
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      setError(err instanceof ApiError ? err.message : 'Could not load the overview.')
    }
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

  const loaded = roster.loaded && sessions !== null
  const now = new Date()
  const rows = botRows({ ...roster, query: '' })
  const active = ACTIVE_ORDER.flatMap((status) => rows.filter((row) => row.status === status))
  const idle = rows.filter((row) => !ACTIVE_ORDER.includes(row.status))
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
  const running = runningNow(sessions ?? [])
  const finished = finishedToday({ sessions: sessions ?? [], rooms: roster.rooms, bots: roster.bots, statusByRoomId: roster.statusByRoomId, lastAtByRoomId: roster.lastAtByRoomId, now: now })
  const shown = showAll ? finished : finished.slice(0, FINISHED_SHOWN)
  const botsWorking = rows.filter((row) => row.status === 'working' || row.status === 'queued').length
  const isEmpty = loaded && roster.bots.length === 0 && (sessions?.length ?? 0) === 0
  const nothingWorking = active.length === 0 && running.length === 0

  return (
    <Center axis="horizontal" paddingBlock={10} paddingInline={4}>
      <VStack gap={6} width="100%" maxWidth={1120} xstyle={styles.page} aria-busy={!loaded}>
        {!loaded && !isEmpty && <LoadingShape />}
        {loaded && !isEmpty && (
          <VStack gap={1}>
            <Heading level={1} xstyle={styles.headline}>{statusHeadline(needCount)}</Heading>
            <Text color="secondary">{statusDetail({ day: dayWords(now), botsWorking, chatsRunning: running.length, finished: finished.length })}</Text>
          </VStack>
        )}
        {(error ?? roster.error) !== null && (
          <Banner status="error" title={error ?? roster.error ?? ''} endContent={<Button label="Retry" size="sm" onClick={() => void load()} />} />
        )}
        {isEmpty && (
          <EmptyState
            icon={<Icon icon={Squares2X2Icon} size="lg" color="secondary" />}
            title="Nothing to show yet."
            description="Start a chat or make a bot and it shows up here."
            actions={<HStack gap={2}><Button label="New chat" onClick={() => router.push('/')} /><Button label="New bot" variant="secondary" onClick={() => router.push('/bots')} /></HStack>}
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
                  {problems.length > 0 && <ProblemRows problems={problems} label="Problems" hrefFor={(problem) => (problem.bot_id !== null ? chatHref(problem.bot_id, problem.session_id ?? undefined) : problem.session_id !== null ? `/c/${encodeURIComponent(problem.session_id)}` : problem.task_id !== null ? '/scheduled' : null)} onChanged={() => void refreshProblems()} />}
                </Section>
              )}
              <Section title="Working now">
                {nothingWorking && <Text color="secondary">No bot is working right now.</Text>}
                {active.length > 0 && <ul aria-label="Active bots" {...stylex.props(styles.cards)}>{active.map((row) => activeCard(row))}</ul>}
                {running.length > 0 && <ChatRows label="Chats running now" chats={running} showTime={false} />}
              </Section>
              {finished.length > 0 && (
                <Section title="Finished today">
                  <ChatRows label="Finished today" chats={shown} showTime />
                  {finished.length > FINISHED_SHOWN && (
                    <HStack><Button variant="ghost" size="sm" label={showAll ? 'Show fewer' : `Show all (${finished.length})`} onClick={() => setShowAll(!showAll)} /></HStack>
                  )}
                </Section>
              )}
            </VStack>
            {rows.length > 0 && (
              <Section title="Your bots">
                <List aria-label="Your bots" density="compact" hasDividers>
                  {[...active, ...idle].map((row) => {
                    const time = relativeTime(row.lastAt, now)
                    return (
                      <Item
                        key={row.bot.id}
                        as="li"
                        href={chatHref(row.bot.id)}
                        startContent={<WithStatusMark status={row.status}><BotAvatar {...botMascotOf(row.bot)} size="sm" label={row.bot.name} /></WithStatusMark>}
                        label={row.bot.name}
                        description={<StateWord status={row.status} weight="medium" />}
                        endContent={<Text type="supporting" color="secondary">{time}</Text>}
                      />
                    )
                  })}
                </List>
              </Section>
            )}
          </div>
        )}
      </VStack>
    </Center>
  )
}
