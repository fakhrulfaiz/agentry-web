/** What each bot is up to, as the 3D office shows it. Pure: everything comes from the bot roster. */
import type { BotComputer, Room } from '@/api/types'
import type { BotRow } from '../bot-rows'
import { botComputerRow, computerStateText } from '../computer'
import { liveThumbs, readyScreenEnvironment } from '../live-thumbs'
import type { Need } from '../NeedsYouPanel'
import { botChats, chatHref } from '../room-navigation'

export interface BotActivity {
  /** Floating above the bot: what needs you, or what it is working on. */
  bubble: string | null
  /** It is waiting for you: the character hops. */
  isCalling: boolean
  /** Where talking to it goes: the chat that needs you, else the bot. */
  href: string
  /** Its desktop, when ready to show a screen; `isLive` ones refresh every few seconds. */
  screen: { environmentId: string; isLive: boolean } | null
  /** "Starting", "Asleep…" and the like when its computer is not simply ready. */
  computerNote: string | null
  /** What its computer screen says when there is no live picture; null when the API lists none. */
  computer: { title: string; detail: string; state: BotComputer['state']; environmentId: string | null } | null
}

const COMPUTER_TITLE = { shared: 'Shared computer', own: 'Own computer', desktop: 'Desktop', sandbox: 'Sandbox', server: 'This server' } as const

const BUBBLE_LENGTH = 60

const short = (text: string) => {
  const line = text.replace(/[*_`#>]/g, '').replace(/\s+/g, ' ').trim()
  return line.length > BUBBLE_LENGTH ? `${line.slice(0, BUBBLE_LENGTH - 1)}…` : line
}

export function officeActivity(input: {
  rows: readonly BotRow[]
  rooms: readonly Room[]
  statusByRoomId: Record<string, string>
  lastTextByRoomId: Record<string, string>
  needs: readonly Need[]
  computers: readonly BotComputer[]
  /** The card each bot is working on, when its chat says nothing. */
  cardByBotId?: ReadonlyMap<string, string>
}): Map<string, BotActivity> {
  const live = liveThumbs(input.rows, input.computers)
  return new Map(
    input.rows.map(({ bot, status }) => {
      const need = input.needs.find((n) => n.botId === bot.id)
      let bubble: string | null = null
      if (need) bubble = short(`Needs you: ${need.prompt}`)
      else if (status === 'working' || status === 'queued') {
        const chat = botChats(bot.id, input.rooms).find((room) => input.statusByRoomId[room.id] !== 'available')
        bubble = short((chat && input.lastTextByRoomId[chat.id]) || input.cardByBotId?.get(bot.id) || 'Working…')
      }
      const computer = botComputerRow(input.computers, bot.id)
      const environmentId = readyScreenEnvironment(input.computers, bot.id)
      const computerNote =
        computer && computer.kind !== 'server' && (computer.state === 'asleep' || computer.state === 'starting' || computer.state === 'unreachable')
          ? computerStateText(computer.kind, computer.state)
          : null
      return [
        bot.id,
        {
          bubble,
          isCalling: need !== undefined,
          href: need?.href ?? chatHref(bot.id),
          screen: environmentId === null ? null : { environmentId, isLive: live.has(bot.id) },
          computerNote,
          computer: computer
            ? {
                // This computer is called that, whatever kind the bot was set to.
                title: computer.name === 'This computer' ? computer.name : COMPUTER_TITLE[computer.kind],
                detail: computer.name === 'This computer' ? computerStateText(computer.kind, computer.state) : computer.name ?? computerStateText(computer.kind, computer.state),
                state: computer.state,
                environmentId: computer.environment_id,
              }
            : null,
        },
      ]
    }),
  )
}
