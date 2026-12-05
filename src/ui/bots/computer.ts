/** Plain words and small helpers for a bot's computer (Part B of the machines design). */
import type { Bot, BotComputer, BotComputerKind, BotComputerSetting, BotComputerState } from '@/api/types'

export const COMPUTER_CHOICES: { kind: BotComputerKind; title: string; blurb: string }[] = [
  { kind: 'own', title: 'Its own computer', blurb: 'Recommended. Agentry makes a sandbox for this bot the first time it needs one and keeps it between chats.' },
  { kind: 'desktop', title: 'A desktop it can use', blurb: 'Like its own computer, with a screen and a browser it drives. You can watch it work.' },
  { kind: 'sandbox', title: 'A sandbox you choose', blurb: 'One of your sandboxes, shared with whoever else uses it.' },
  { kind: 'server', title: 'This server, no sandbox', blurb: 'Works in a folder on the Agentry server.' },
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
