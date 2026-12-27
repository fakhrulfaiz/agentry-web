/** Which bots get a live screen picture in the roster: working, its desktop ready, and only the first few. */
import type { BotComputer } from '@/api/types'
import type { BotRow } from './bot-rows'
import { botComputerRow } from './computer'

export const LIVE_THUMB_LIMIT = 3

/** The bot's desktop environment when it is ready to show a screen; otherwise null. */
export function readyScreenEnvironment(computers: readonly BotComputer[], botId: string): string | null {
  const row = botComputerRow(computers, botId)
  return row !== undefined && row.kind === 'desktop' && row.state === 'ready' ? row.environment_id : null
}

/** Bot id -> environment id for the first `limit` working bots (in row order) whose desktop is ready, except those in `without`. */
export function liveThumbs(rows: readonly BotRow[], computers: readonly BotComputer[], without: ReadonlySet<string> = new Set(), limit = LIVE_THUMB_LIMIT): Map<string, string> {
  const picked = new Map<string, string>()
  for (const row of rows) {
    if (picked.size >= limit) break
    if ((row.status !== 'working' && row.status !== 'queued') || without.has(row.bot.id)) continue
    const environmentId = readyScreenEnvironment(computers, row.bot.id)
    if (environmentId !== null) picked.set(row.bot.id, environmentId)
  }
  return picked
}
