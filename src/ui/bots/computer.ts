/** Plain words and small helpers for a bot's computer (Part B of the machines design). */
import type { Bot, BotComputer, BotComputerKind, BotComputerSetting, BotComputerState, SandboxEnvironment } from '@/api/types'
import { HERE, locationOf, serviceLocations, type Location } from '@/sandboxes/services'

/** Said when Shared is chosen: bots on one computer see the same files. */
export const SHARED_WARNING = 'Bots on it can read each other’s files.'

export interface ComputerChoice { kind: BotComputerKind; title: string; blurb: string }

const ON_SERVICE: ComputerChoice[] = [
  { kind: 'shared', title: 'Shared computer', blurb: 'One sandbox for the bots on it, kept between chats.' },
  { kind: 'own', title: 'Its own computer', blurb: 'Its own sandbox, kept between chats.' },
  { kind: 'desktop', title: 'A desktop it can use', blurb: 'A screen and browser you can watch.' },
  { kind: 'sandbox', title: 'A sandbox you choose', blurb: 'Shared with others who use it.' },
]

/** What a bot can have at a location. One entry means there is nothing to choose. */
export function computerChoices(location: Pick<Location, 'provider'> | undefined): ComputerChoice[] {
  if (location?.provider === 'local') return [{ kind: 'server', title: 'A folder', blurb: 'On the Agentry server, without a sandbox.' }]
  if (location?.provider === 'host') {
    return [
      { kind: 'server', title: 'Its own folder', blurb: 'With a terminal and the app’s browser.' },
      { kind: 'sandbox', title: 'A folder you choose', blurb: 'Shared with others who use it.' },
    ]
  }
  return ON_SERVICE
}

/** Where a bot can work: this machine and the sandbox services. */
export const botLocations = (locations: readonly Location[]): Location[] => locations.filter((l) => l.id === HERE || l.provider === 'sandbox')

/** Where a bot's computer is; undefined when its service, or the sandbox chosen for it, is gone. */
export function computerLocation(computer: Pick<BotComputerSetting, 'kind' | 'environment_id' | 'service_id'>, locations: readonly Location[], sandboxes: readonly SandboxEnvironment[] | null): Location | undefined {
  if (computer.kind === 'server') return locations.find((l) => l.id === HERE)
  const services = serviceLocations(locations)
  if (computer.kind === 'sandbox') {
    const chosen = sandboxes?.find((env) => env.id === computer.environment_id)
    return chosen === undefined ? undefined : locationOf(chosen, locations)
  }
  if (computer.service_id === undefined) return services.find((l) => l.isDefault) ?? services[0]
  return services.find((l) => l.serviceId === undefined || l.serviceId === computer.service_id)
}

/** The computer in a few words: "This computer", "Shared computer", with the service's name once there are several. */
export function computerTitle(computer: Pick<BotComputerSetting, 'kind' | 'environment_id' | 'service_id'>, locations: readonly Location[]): string {
  if (computer.kind === 'server') return locations.find((l) => l.id === HERE)?.name ?? 'This server'
  if (computer.kind === 'sandbox') return locations.some((l) => l.provider === 'host') ? 'A sandbox or folder you choose' : 'A sandbox you choose'
  const title = ON_SERVICE.find((choice) => choice.kind === computer.kind)?.title ?? 'Computer'
  const at = serviceLocations(locations).length > 1 ? computerLocation(computer, locations, null) : undefined
  return at === undefined ? title : `${title} on ${at.name}`
}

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
