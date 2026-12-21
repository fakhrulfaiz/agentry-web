/**
 * The Overview's Coming up: the next runs of the bots' routines. One schedule read, then one session
 * read per routine shown (a routine's session names its bot); any failure shows nothing.
 */
import { api } from '@/api/client'
import type { Bot } from '@/api/types'

export interface ComingUp { id: string; title: string; at: string; bot?: Bot }

export async function loadComingUp(bots: readonly Bot[], limit = 4): Promise<ComingUp[]> {
  try {
    const tasks = (await api.listSchedules({ status: 'active', limit: 100 })).data
      .filter((task) => task.next_run_at !== null && Number.isFinite(Date.parse(task.next_run_at)))
      .sort((a, b) => Date.parse(a.next_run_at!) - Date.parse(b.next_run_at!))
    const rows = await Promise.all(tasks.slice(0, limit * 3).map(async (task) => {
      const session = await api.getSession(task.session_id).catch(() => null)
      const botId = session?.metadata?.bot_id
      const bot = bots.find((candidate) => candidate.id === botId)
      return bot === undefined ? null : { id: task.id, title: task.title, at: task.next_run_at!, bot }
    }))
    return rows.filter((row): row is ComingUp & { bot: Bot } => row !== null).slice(0, limit)
  } catch {
    return []
  }
}
