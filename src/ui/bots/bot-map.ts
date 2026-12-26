/** What only a bot has in the picture of what it is made of (`src/agents/map.ts`): where its messages come from, its routines, its computer and the bots it can ask. */
import { delegateKinds, groupModes, type MapKnown, type MapPart, type MapSettings } from '@/agents/map'
import type { AgentSchedule, Bot, BotComputer, ChannelBinding, SandboxEnvironment } from '@/api/types'
import { isOutside } from '@/coding/brain'
import { environmentName } from '@/ui/sandboxes/format'
import { HERE, type Location } from '@/sandboxes/services'
import { computerLocation, computerOf, computerStateText, computerTitle } from './computer'

/** What the details read about a bot; `null` while it is not known. */
export interface BotFacts {
  bot: Bot
  bots: readonly Bot[]
  locations: readonly Location[]
  computer: BotComputer | undefined
  /** All of them, also those a chat cannot run in now. */
  sandboxes: readonly SandboxEnvironment[] | null
  routines: readonly AgentSchedule[] | null
  channels: readonly ChannelBinding[] | null
}

const channelName = (provider: string): string => provider.charAt(0).toUpperCase() + provider.slice(1).replaceAll('_', ' ')

export function botParts({ bot, bots, locations, computer: row, sandboxes, routines, channels }: BotFacts, settings: MapSettings, known: MapKnown): MapPart[] {
  const parts: MapPart[] = []
  const linked = channels?.filter((channel) => channel.agent_id === bot.id) ?? []
  if (linked.length > 0) {
    parts.push({
      id: 'channels', icon: 'messages', title: 'Channels', note: linked.map((channel) => channelName(channel.provider)).join(', '), count: linked.length, place: 'before', editHref: '/settings/channels',
      lists: [{ title: 'Channels', items: linked.map((channel) => ({ title: channelName(channel.provider), note: channel.platform_user_id })) }],
    })
  }
  if (routines !== null && routines.length > 0) {
    const active = routines.filter((routine) => routine.status === 'active').length
    parts.push({
      id: 'routines', icon: 'clock', title: 'Routines', note: active === routines.length ? 'Active' : active === 0 ? 'None active' : `${String(active)} active`, count: routines.length, place: 'before', edit: 'routines',
      lists: [{ title: 'Routines', items: routines.map((routine) => ({ title: routine.title, note: routine.status === 'active' && routine.next_run_at !== null ? `Next: ${new Date(routine.next_run_at).toLocaleString()}` : routine.status === 'active' ? 'No next run' : routine.status.charAt(0).toUpperCase() + routine.status.slice(1) })) }],
    })
  }
  // An external agent runs elsewhere: neither the computer nor the other bots reach it.
  if (isOutside(settings.brain)) return parts

  if (settings.brain === null && delegateKinds(settings, groupModes(settings, known, 'bot')).bots) {
    const scope = bot.contact_scope
    const others = bots.filter((other) => other.id !== bot.id && (scope === null || other.crowned === true || scope.includes(other.id)))
    if (others.length > 0) {
      parts.push({
        id: 'bots', icon: 'messages', title: 'Bots it can ask', note: others.map((other) => other.name).slice(0, 8).join(', '), count: others.length, place: 'beside', edit: 'behaviour',
        lists: [{ title: 'Bots', items: others.map((other) => ({ title: other.name, note: other.presence === 'paused' ? `@${other.handle} · Paused` : `@${other.handle}`, open: { kind: 'link' as const, href: `/bots/${encodeURIComponent(other.id)}` } })) }],
      })
    }
  }
  const saved = computerOf(bot)
  const { kind } = saved
  const title = computerTitle(saved, locations)
  const isServiceGone = kind !== 'server' && kind !== 'sandbox' && computerLocation(saved, locations, null) === undefined
  const sandbox = saved.environment_id === null || kind === 'server' ? undefined : sandboxes?.find((one) => one.id === saved.environment_id)
  const isGone = kind === 'sandbox' && saved.environment_id !== null && sandboxes !== null && sandbox === undefined
  const state = row === undefined || row.kind !== saved.kind || (kind === 'server' && locations.some((l) => l.id === HERE && l.provider === 'host')) ? undefined : computerStateText(row.kind, row.state)
  parts.push({
    id: 'computer', icon: 'computer', title: 'Where it works', note: isGone ? 'Removed sandbox' : isServiceGone ? 'Its sandbox service is not connected' : title, place: 'beside', edit: 'where',
    ...(isGone || isServiceGone || row?.state === 'unreachable' ? { isProblem: true } : {}),
    facts: [
      { label: 'Works on', value: isGone ? 'Removed sandbox' : title },
      ...(sandbox === undefined ? [] : [{ label: 'Name', value: environmentName(sandbox) }]),
      ...(state === undefined ? [] : [{ label: 'Now', value: state }]),
      ...(kind === 'server' ? [] : [{ label: 'Records its screen', value: bot.record_screen === false ? 'Off' : 'On' }]),
    ],
  })
  return parts
}
