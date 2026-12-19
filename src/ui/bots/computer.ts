/** Plain words and small helpers for a bot's computer (Part B of the machines design). */
import type { Bot, BotComputer, BotComputerKind, BotComputerSetting, BotComputerState } from '@/api/types'

/** Said when Shared is chosen: bots on one computer see the same files. */
export const SHARED_WARNING = 'Bots on it can read each other’s files.'

export const COMPUTER_CHOICES: { kind: BotComputerKind; title: string; blurb: string }[] = [
  { kind: 'shared', title: 'Shared computer', blurb: 'One sandbox for the bots on it, kept between chats.' },
  { kind: 'own', title: 'Its own computer', blurb: 'Its own sandbox, kept between chats.' },
  { kind: 'desktop', title: 'A desktop it can use', blurb: 'A screen and browser you can watch.' },
  { kind: 'sandbox', title: 'A sandbox you choose', blurb: 'Shared with others who use it.' },
  { kind: 'server', title: 'This server, no sandbox', blurb: 'A folder on the Agentry server.' },
]

/** The bot's computer, read from older APIs too (a sandbox id means a sandbox, none means this server). */
export function computerOf(bot: Pick<Bot, 'computer' | 'environment_id'>): BotComputerSetting {
  if (bot.computer !== undefined) return bot.computer
  return bot.environment_id ? { kind: 'sandbox', environment_id: bot.environment_id } : { kind: 'server', environment_id: null }
}

/** What the details page says about the state; `none` depends on the kind. */
export function computerStateText(kind: BotComputerKind, state: BotComputerState): string {
  switch (state) {
    case 'ready': return 'Ready'
    case 'asleep': return 'Asleep, wakes on the next message'
    case 'starting': return 'Starting'
    case 'unreachable': return 'Can’t reach its machine'
    default: return kind === 'server' ? 'Runs on this server' : 'Not created yet'
  }
}

/** The bot's own row (not a chat override) in the computers list. */
export function botComputerRow(rows: readonly BotComputer[], botId: string): BotComputer | undefined {
  return rows.find((row) => row.bot_id === botId && row.room_id === undefined)
}

/** Only the two states worth a badge on a roster row. */
export function badgeState(row: BotComputer | undefined): 'starting' | 'unreachable' | null {
  return row?.state === 'starting' || row?.state === 'unreachable' ? row.state : null
}

export { screenSocketUrl, screenUrl, streamUrl } from '@/ui/shared/DesktopScreen'
