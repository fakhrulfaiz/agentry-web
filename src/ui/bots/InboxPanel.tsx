'use client'

/**
 * The inbox, docked beside the page: filter chips with counts (All, Needs you, Problems, Working, Finished,
 * Scheduled) and a From picker, over the rows each filter shows. The filter and sender are remembered.
 */
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { HStack } from '@astryxdesign/core/HStack'
import { List, ListItem } from '@astryxdesign/core/List'
import { Selector } from '@astryxdesign/core/Selector'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from '@/api/client'
import type { AgentSchedule, OAIAgentSession } from '@/api/types'
import { useProblems } from '@/problems/use-problems'
import { ProblemRows } from '@/ui/problems/ProblemRows'
import { FilterChips, useStoredChoice } from '@/ui/shared/FilterChips'
import { SnoozeButton } from '@/ui/shared/SnoozeButton'
import { useSnoozes } from '@/inbox/snoozes'
import { BotAvatar, botMascotOf } from './BotAvatar'
import { applyFrom, buildInbox, FROM_AGENTS, FROM_ANYONE, INBOX_EMPTY_TEXT, INBOX_FILTER_LABELS, INBOX_FILTERS, inboxCounts, type InboxFilter, type InboxRow } from './inbox-items'
import { NeedsYouPanel } from './NeedsYouPanel'
import { chatHref } from './room-navigation'
import { relativeTime } from './room-time'
import { useBotRoster } from './use-bot-roster'

const REFRESH_MS = 30_000

/** Chats and scheduled tasks beyond the bot roster; failures are not the Inbox's error. */
function useInboxSources() {
  const [sessions, setSessions] = useState<OAIAgentSession[]>([])
  const [schedules, setSchedules] = useState<AgentSchedule[]>([])
  const load = useCallback(async () => {
    if (document.visibilityState !== 'visible') return
    const [list, plans] = await Promise.all([api.listSessions({ limit: 50 }).catch(() => null), api.listSchedules({ limit: 50 }).catch(() => null)])
    if (list !== null) setSessions(list.data)
    if (plans !== null) setSchedules(plans.data)
  }, [])
  useEffect(() => {
    void load()
    const timer = window.setInterval(() => void load(), REFRESH_MS)
    return () => window.clearInterval(timer)
  }, [load])
  return { sessions, schedules }
}

export function InboxBody() {
  const router = useRouter()
  const roster = useBotRoster()
  const { problems, loaded: problemsLoaded, refresh: refreshProblems } = useProblems()
  const { sessions, schedules } = useInboxSources()
  const [filter, setFilter] = useStoredChoice<InboxFilter>('inbox-filter', 'all', INBOX_FILTERS)
  const [from, setFrom] = useState<string>(FROM_ANYONE)
  const now = new Date()

  const { list: snoozes } = useSnoozes()
  const data = useMemo(() => buildInbox({ roster, problems, sessions, schedules, snoozes, now: new Date() }), [roster, problems, sessions, schedules, snoozes])
  const view = applyFrom(data, roster.needs, from, roster.snoozed)
  const counts = inboxCounts(view)
  const loaded = roster.loaded && problemsLoaded

  const fromOptions = [
    { value: FROM_ANYONE, label: 'Anyone' },
    ...roster.bots.map((bot) => ({ value: bot.id, label: bot.name })),
    { value: FROM_AGENTS, label: 'Agents' },
  ]
  const rowsFor = (kind: InboxRow['filter']) => view.rows.filter((row) => row.filter === kind)
  const rows = (title: string, items: InboxRow[]) => items.length > 0 && (
    <List header={title} density="compact">
      {items.map((item) => (
        <ListItem
          key={item.id}
          label={item.label}
          description={item.description}
          startContent={item.bot === undefined ? undefined : <BotAvatar {...botMascotOf(item.bot)} size="sm" label={item.bot.name} />}
          endContent={(
            <HStack gap={1} vAlign="center">
              <Text type="supporting" color="secondary">{item.at ? relativeTime(item.at, now) : ''}</Text>
              {item.filter !== 'working' && <SnoozeButton id={item.id} mark={item.at} name={item.label} />}
            </HStack>
          )}
          href={item.href}
          onClickCapture={(e) => {
            if ((e.target as Element).closest('button, [role="menu"]') !== null) return
            e.preventDefault()
            router.push(item.href)
          }}
        />
      ))}
    </List>
  )
  const botHref = (problem: { bot_id: string | null; session_id: string | null; task_id: string | null }) =>
    problem.bot_id !== null ? chatHref(problem.bot_id, problem.session_id ?? undefined) : problem.session_id !== null ? `/c/${encodeURIComponent(problem.session_id)}` : problem.task_id !== null ? '/scheduled' : null
  const problemRows = (title: string, list: typeof problems) => list.length > 0 && (
    <VStack gap={1}>
      <Text type="supporting" color="secondary">{title}</Text>
      <ProblemRows problems={list} label={title} hrefFor={botHref} onChanged={() => void refreshProblems()} />
    </VStack>
  )

  const show = (kind: InboxFilter) => (filter === 'all' && kind !== 'snoozed') || filter === kind
  const needsOnly = from === FROM_ANYONE ? undefined : (need: { botId?: string }) => (need.botId ?? '') === from
  const empty = loaded && counts[filter] === 0

  return (
    <VStack gap={3}>
      <FilterChips
        label="Filter the inbox"
        value={filter}
        onChange={setFilter}
        chips={INBOX_FILTERS.filter((id) => id !== 'snoozed' || filter === id || counts.snoozed > 0).map((id) => ({ id, label: INBOX_FILTER_LABELS[id], count: counts[id] }))}
      />
      <HStack>
        <Selector label="From" size="sm" variant="secondary" value={from} onChange={setFrom} options={fromOptions} />
      </HStack>
      <VStack gap={4}>
        {show('needs') && counts.needs > 0 && <NeedsYouPanel hideWhenEmpty {...(needsOnly === undefined ? {} : { only: needsOnly })} />}
        {show('problems') && problemRows('Problems', view.problems)}
        {show('scheduled') && problemRows('Scheduled problems', view.scheduleProblems)}
        {show('working') && rows('Working', rowsFor('working'))}
        {show('scheduled') && rows('Scheduled', rowsFor('scheduled'))}
        {show('finished') && rows(filter === 'all' ? 'Recent' : 'Finished', rowsFor('finished'))}
        {show('snoozed') && view.snoozedNeeds.length > 0 && <NeedsYouPanel hideWhenEmpty isSnoozed {...(needsOnly === undefined ? {} : { only: needsOnly })} />}
        {show('snoozed') && rows('Snoozed chats', view.snoozed)}
        {empty && <EmptyState isCompact title={INBOX_EMPTY_TEXT[filter]} />}
      </VStack>
    </VStack>
  )
}
