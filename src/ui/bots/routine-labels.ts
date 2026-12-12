/**
 * Human copy for a bot's next proactive routine, or nothing when schedules
 * cannot be read — a subtitle is never worth breaking the roster for.
 */
import { api } from '@/api/client'
import type { AgentSchedule, Bot } from '@/api/types'
import { describeTiming } from '@/schedule/describe'

function nextRun(task: AgentSchedule): number {
  if (task.next_run_at === null) return Number.POSITIVE_INFINITY
  const time = Date.parse(task.next_run_at)
  return Number.isNaN(time) ? Number.POSITIVE_INFINITY : time
}

/** One schedule read plus one session lookup per bot; any failure yields no labels. */
export async function loadRoutineLabels(bots: readonly Bot[]): Promise<Record<string, string>> {
  try {
    const tasks = (await api.listSchedules({ status: 'active', limit: 100 })).data
    const labels: Record<string, string> = {}
    if (tasks.length === 0) return labels
    const lookups = await Promise.all(
      bots.map(async (bot) => ({
        bot,
        sessions: await api.listSessions({ metadata: { bot_id: bot.id }, limit: 100 }),
      })),
    )
    for (const { bot, sessions } of lookups) {
      const sessionIds = new Set(sessions.data.map(session => session.id))
      const matching = tasks.filter(task => sessionIds.has(task.session_id)).sort((a, b) => nextRun(a) - nextRun(b))
      const next = matching[0]
      if (next !== undefined) labels[bot.id] = describeTiming(next.timing)
    }
    return labels
  } catch {
    return {}
  }
}
