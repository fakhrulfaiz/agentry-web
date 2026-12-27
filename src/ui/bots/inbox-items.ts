/** Groups the roster for the inbox: chats being worked on, then the latest activity; and the Inbox's filters. */
import type { Bot, OAIAgentSession, AgentSchedule, Problem, Snooze } from '@/api/types'
import { isBotSession } from '@/ui/bots/overview/overview-sections'
import { sessionTitle } from '@/ui/shell/group'
import { asleep } from '@/inbox/snoozes'
import { botRows } from './bot-rows'
import { chatHref } from './room-navigation'
import type { BotRosterState } from './use-bot-roster'

export interface InboxItem { bot: Bot; href: string; at: string; status: string }

const RECENT_LIMIT = 20

export function inboxSections(roster: Pick<BotRosterState, 'bots' | 'rooms' | 'statusByRoomId' | 'lastAtByRoomId' | 'routineByBotId' | 'needs'>) {
  const needing = new Set(roster.needs.map((need) => need.roomId))
  const working: InboxItem[] = []
  const recent: InboxItem[] = []
  // `botRows` is already ordered newest first.
  for (const row of botRows({ ...roster, query: '' })) {
    if (row.roomId === null || needing.has(row.roomId) || row.status === 'needs you') continue
    const status = roster.statusByRoomId[row.roomId]
    const item = { bot: row.bot, href: chatHref(row.bot.id), at: row.lastAt, status: row.subtitle }
    if (status === 'working' || status === 'queued') working.push(item)
    else if (row.lastAt !== '') recent.push(item)
  }
  return { working, recent: recent.slice(0, RECENT_LIMIT) }
}

export type InboxFilter = 'all' | 'needs' | 'problems' | 'working' | 'finished' | 'scheduled' | 'snoozed'
export const INBOX_FILTERS: readonly InboxFilter[] = ['all', 'needs', 'problems', 'working', 'finished', 'scheduled', 'snoozed']
export const INBOX_FILTER_LABELS: Record<InboxFilter, string> = { all: 'All', needs: 'Needs you', problems: 'Problems', working: 'Working', finished: 'Finished', scheduled: 'Scheduled', snoozed: 'Snoozed' }
/** One line shown when a filter has nothing in it. */
export const INBOX_EMPTY_TEXT: Record<InboxFilter, string> = {
  all: 'Nothing for you yet. When something needs your approval or finishes, it shows here.',
  needs: 'Nothing needs you right now.',
  problems: 'No problems. Failed or stuck work shows here.',
  working: 'Nothing is working right now.',
  finished: 'Nothing finished in the last 7 days.',
  scheduled: 'No scheduled results yet.',
  snoozed: 'Nothing is snoozed.',
}

/** The From picker's value for chats that are not a bot's. */
export const FROM_AGENTS = 'agents'
export const FROM_ANYONE = 'any'
const FINISHED_DAYS = 7

/** A non-need Inbox row; needs keep their own approve/deny rows. */
export interface InboxRow {
  id: string
  filter: 'working' | 'finished' | 'scheduled'
  /** A bot id, or `FROM_AGENTS`. */
  from: string
  label: string
  description: string
  href: string
  at: string
  bot?: Bot
}

export interface InboxData {
  rows: InboxRow[]
  /** Rows that sleep; one with something new in it is back in `rows`. */
  snoozed: InboxRow[]
  /** Open problems that are not scheduled-task failures (those sit under Scheduled). */
  problems: Problem[]
  scheduleProblems: Problem[]
}

export function buildInbox(input: {
  roster: Pick<BotRosterState, 'bots' | 'rooms' | 'statusByRoomId' | 'lastAtByRoomId' | 'routineByBotId' | 'needs'>
  problems: readonly Problem[]
  sessions: readonly OAIAgentSession[]
  schedules: readonly AgentSchedule[]
  snoozes?: readonly Snooze[]
  now: Date
}): InboxData {
  const cutoff = input.now.getTime() - FINISHED_DAYS * 86_400_000
  const rows: InboxRow[] = []
  const { working, recent } = inboxSections(input.roster)
  for (const item of working) rows.push({ id: `w:${item.href}`, filter: 'working', from: item.bot.id, label: item.bot.name, description: item.status, href: item.href, at: item.at, bot: item.bot })
  for (const item of recent) {
    if (Date.parse(item.at) >= cutoff) rows.push({ id: `f:${item.href}`, filter: 'finished', from: item.bot.id, label: item.bot.name, description: item.status, href: item.href, at: item.at, bot: item.bot })
  }
  for (const session of input.sessions) {
    if (isBotSession(session)) continue
    const at = new Date(session.last_active_at * 1000).toISOString()
    const base = { from: FROM_AGENTS, label: sessionTitle(session), description: session.agent.name?.trim() || 'Chat', href: `/c/${encodeURIComponent(session.id)}`, at }
    if (session.status === 'in_progress') rows.push({ id: `w:${session.id}`, filter: 'working', ...base })
    else if (session.status === 'idle' && session.last_active_at * 1000 >= cutoff) rows.push({ id: `f:${session.id}`, filter: 'finished', ...base })
  }
  for (const schedule of input.schedules) {
    const run = schedule.last_run
    if (run === null || Date.parse(run.delivered_at) < cutoff) continue
    rows.push({ id: `s:${schedule.id}`, filter: 'scheduled', from: FROM_AGENTS, label: schedule.title, description: 'Ran on schedule', href: `/c/${encodeURIComponent(run.session_id)}`, at: run.delivered_at })
  }
  rows.sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
  const sleeps = (row: InboxRow) => row.filter !== 'working' && asleep(input.snoozes ?? [], row.id, row.at, input.now.getTime()) !== undefined
  return {
    rows: rows.filter((row) => !sleeps(row)),
    snoozed: rows.filter(sleeps),
    problems: input.problems.filter((problem) => problem.kind !== 'schedule_failed'),
    scheduleProblems: input.problems.filter((problem) => problem.kind === 'schedule_failed'),
  }
}

const problemFrom = (problem: Problem) => problem.bot_id ?? FROM_AGENTS

/** Rows, problems and needs after the From picker. */
export function applyFrom(data: InboxData, needs: BotRosterState['needs'], from: string, snoozedNeeds: BotRosterState['needs'] = []) {
  if (from === FROM_ANYONE) return { rows: data.rows, snoozed: data.snoozed, snoozedNeeds, problems: data.problems, scheduleProblems: data.scheduleProblems, needs }
  return {
    rows: data.rows.filter((row) => row.from === from),
    snoozed: data.snoozed.filter((row) => row.from === from),
    snoozedNeeds: snoozedNeeds.filter((need) => (need.botId ?? '') === from),
    problems: data.problems.filter((problem) => problemFrom(problem) === from),
    scheduleProblems: data.scheduleProblems.filter((problem) => problemFrom(problem) === from),
    needs: needs.filter((need) => (need.botId ?? '') === from),
  }
}

export function inboxCounts(view: ReturnType<typeof applyFrom>): Record<InboxFilter, number> {
  const count = (filter: InboxRow['filter']) => view.rows.filter((row) => row.filter === filter).length
  const counts = {
    needs: view.needs.length,
    problems: view.problems.length,
    working: count('working'),
    finished: count('finished'),
    scheduled: count('scheduled') + view.scheduleProblems.length,
  }
  return { all: counts.needs + counts.problems + counts.working + counts.finished + counts.scheduled, ...counts, snoozed: view.snoozed.length + view.snoozedNeeds.length }
}
