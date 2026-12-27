/**
 * What an agent is made of, read from its settings as they are in the form: the brain that answers and the parts it uses.
 * `mapPicture` (`src/agents/map-picture.ts`) places them, `AgentMapView` shows them. A part that is off, empty or does not
 * reach the brain is left out (`docs/brain.md` says what reaches which brain). A caller can put its own parts beside these
 * (`extra`). Pure and client-safe.
 */
import type { AgentPreset, AgentSkill, HostToolInfo, InstalledSkill, McpServer, OAIAgent, ToolGroupInfo } from '@/api/types'
import { APPROVAL_LEVELS, describeAllowKey } from '@/approvals/levels'
import { DEFAULT_MODEL, brainName, entryOf, isOutside, modelRows, type Brain } from '@/coding/brain'
import { HANDED_OVER_TOOLS, codingLogo, type CodingToolList, type Harness } from '@/coding/tools'
import { appName } from '@/connectors/catalog'
import { avatarOf, type AgentAvatar } from './avatar'
import { baseModes, effectiveModes } from './capabilities'
import { EFFORTS } from './efforts'
import { frameworkName } from './external'
import type { AgentForm } from './form'
import { toolTitle } from './tool-title'

/** The settings a picture is made from: the form's own fields. */
export type MapSettings = Pick<AgentForm, 'model' | 'effort' | 'instructions' | 'allTools' | 'tools' | 'deniedTools' | 'apps' | 'skills' | 'sendPolicy' | 'browser' | 'screen' | 'computers' | 'subagents' | 'maxSubagents' | 'delegation' | 'handOverCoding' | 'learning' | 'approvalMode' | 'alwaysAllow' | 'preset' | 'toolGroups'> & {
  /** Who answers, the default already filled in; `null` is Agentry's own loop. */
  brain: Brain | null
  /** The brain is the owner's default, not this agent's own choice. */
  isDefaultBrain: boolean
}

/** What the settings only name by id, read from the API. `null`: it could not be read, so nothing is said to be missing. */
export interface MapKnown {
  groups: readonly ToolGroupInfo[]
  presets: readonly AgentPreset[]
  tools: readonly HostToolInfo[]
  /** Connected apps. */
  apps: readonly string[] | null
  harnesses: readonly Harness[]
  agents: readonly OAIAgent[] | null
  /** The list of agents was cut: one that is not in it may still exist. */
  hasMoreAgents: boolean
  coding: CodingToolList | null
  skills: readonly AgentSkill[] | null
  library: readonly InstalledSkill[] | null
  /** The agent's private skills. */
  own: readonly InstalledSkill[]
  /** Its MCP servers: what it is called and where it connects. */
  servers: readonly { label: string; where: string }[]
}

/** What can be opened from the picture. */
export type MapTarget = { kind: 'agent' | 'external'; id: string } | { kind: 'link'; href: string }

export interface MapItem {
  title: string
  note?: string
  /** It is named in the settings and no longer exists, or cannot be used now. */
  isProblem?: boolean
  /** An app's or agent's logo. */
  logo?: string
  avatar?: AgentAvatar
  open?: MapTarget
}

export interface MapPart {
  id: string
  /** A name of `AgentMapView`'s icons. */
  icon: string
  title: string
  /** A short second line; empty for none. */
  note: string
  count?: number
  /** `before`: what starts it. `beside`: what the brain uses. `gated`: it asks first, by the approval level. */
  place: 'before' | 'beside' | 'gated'
  isProblem?: boolean
  logo?: string
  avatar?: AgentAvatar
  brain?: Brain | null
  facts?: readonly { label: string; value: string }[]
  texts?: readonly { title: string; body: string }[]
  lists?: readonly { title: string; items: readonly MapItem[] }[]
  open?: MapTarget
  /** The editor's section that changes it; absent when nothing here does. */
  edit?: string
  /** The page that changes it, when that is not in the editor. */
  editHref?: string
}

export interface AgentMap {
  brain: MapPart
  /** Before, beside (its knowledge, then who it hands work to) and gated parts, in reading order. */
  parts: MapPart[]
  /** The approvals around the gated parts. */
  gate: MapPart | null
}

export interface MapOptions {
  kind: 'agent' | 'bot'
  selfId?: string | undefined
  /** This computer's screen can be used here. */
  hasScreen: boolean
  /** The server lets agents learn. */
  hasLearning: boolean
  /** What reaches an agent as the brain all the same; `all` when it answers in the chat itself. */
  given?: { tools?: boolean; apps?: boolean; learning?: boolean; all?: boolean }
  /** The notes it keeps, when known. */
  notes?: number | undefined
  /** The caller's own parts. */
  extra?: readonly MapPart[]
}

/** More than this many agents (Agentry, always there, comes on top) become one part with a list. */
const MAX_OWN_PARTS = 3

/** Agents that get the chat's browser when they are the brain. */
const BROWSER_BRAINS = new Set(['claude-code', 'codex', 'gemini', 'opencode', 'hermes'])
/** Works inside its own sandbox and never asks, so no approval stands before it. */
const NEVER_ASKS = new Set(['codex'])

const names = (items: readonly MapItem[]): string => items.slice(0, 8).map((item) => item.title).join(', ')
const list = (title: string, items: readonly MapItem[]) => (items.length === 0 ? [] : [{ title, items }])

/** Which kinds of delegate its tool list and groups leave in: the API's own rule (`allowedKinds`), for a saved agent. */
export function delegateKinds(settings: Pick<MapSettings, 'allTools' | 'tools' | 'deniedTools'>, modes: Readonly<Record<string, 'loaded' | 'off'>>): { helpers: boolean; agents: boolean; coding: boolean; bots: boolean } {
  const denied = (name: string) => settings.deniedTools.includes(name) || settings.deniedTools.includes('delegate')
  const group = modes.helpers !== 'off'
  const allowed = settings.allTools || ['delegate', 'subagent', 'subagent_fork'].some((name) => settings.tools.includes(name))
  return {
    helpers: group && allowed && !(denied('subagent') && denied('subagent_fork')),
    agents: group && !denied('delegate_to_agent'),
    coding: group && !denied('subagent_claude_code'),
    bots: modes.bots !== 'off' && !denied('delegate_to_bot'),
  }
}

/** The mode of every tool group: the preset's, else the server default, with the agent's own changes. */
export const groupModes = (settings: Pick<MapSettings, 'preset' | 'toolGroups'>, known: Pick<MapKnown, 'groups' | 'presets'>, kind: 'agent' | 'bot') =>
  effectiveModes(baseModes([...known.groups], known.presets.find((preset) => preset.id === settings.preset) ?? null, kind), settings.toolGroups)

/** The tools left after the groups that are off, the agent's own list and what it hands over, by group. */
function toolLists(settings: MapSettings, known: MapKnown, modes: Readonly<Record<string, 'loaded' | 'off'>>, options: MapOptions) {
  const host = new Map(known.tools.map((tool) => [tool.name, tool.description]))
  const grouped = new Set(known.groups.flatMap((group) => group.tools.map((tool) => tool.name)))
  const isLeft = (name: string): boolean => !settings.deniedTools.includes(name)
    && !(settings.handOverCoding && HANDED_OVER_TOOLS.includes(name))
    // The agent's list only masks the host's tools; the others follow their group.
    && (settings.allTools || !host.has(name) || settings.tools.includes(name))
  const row = (name: string, description?: string | null): MapItem => ({ title: toolTitle(name), ...(description || host.get(name) ? { note: (description || host.get(name))! } : {}) })
  // Apps have their own part; the tools for learning and for MCP servers are there only when the agent has those.
  const skipped = new Set(['apps', ...(options.hasLearning && settings.learning?.enabled ? [] : ['learning']), ...(known.servers.length > 0 ? [] : ['mcp_resources'])])
  return [
    ...known.groups.filter((group) => modes[group.name] !== 'off' && !skipped.has(group.name)).map((group) => ({ title: group.title, items: group.tools.filter((tool) => isLeft(tool.name)).map((tool) => row(tool.name, tool.description)) })),
    { title: known.groups.length === 0 ? 'Tools' : 'Other', items: known.tools.filter((tool) => !grouped.has(tool.name) && isLeft(tool.name)).map((tool) => row(tool.name)) },
  ].filter((group) => group.items.length > 0)
}

function appsPart(settings: MapSettings, known: MapKnown): MapPart[] {
  const slugs = settings.apps === null ? known.apps ?? [] : Object.keys(settings.apps).filter((slug) => settings.apps![slug] === 'all' || settings.apps![slug]!.length > 0)
  if (slugs.length === 0) return []
  const items = slugs.map((slug): MapItem => {
    const grant = settings.apps?.[slug] ?? 'all'
    const missing = known.apps !== null && !known.apps.includes(slug)
    const reach = grant === 'all' ? 'All tools' : grant.join(', ')
    return { title: appName(slug), logo: slug, note: missing ? `Not connected · ${reach}` : reach, ...(missing ? { isProblem: true } : {}) }
  })
  return [{
    id: 'apps', icon: 'apps', title: 'Apps', note: names(items), count: items.length, place: 'gated', edit: 'apps',
    ...(items.some((item) => item.isProblem) ? { isProblem: true } : {}),
    facts: [{ label: 'Sending on your behalf', value: settings.sendPolicy === 'auto' ? 'Send without asking' : 'Ask every time' }],
    lists: list('Apps', items),
  }]
}

function skillsPart(settings: MapSettings, known: MapKnown): MapPart[] {
  const catalog = known.skills ?? []
  const note = (name: string): string => catalog.find((skill) => skill.name === name)?.description ?? ''
  const row = (name: string): MapItem => ({ title: name, ...(note(name) === '' ? {} : { note: note(name) }) })
  const builtin = settings.skills === null ? catalog.filter((skill) => skill.kind === 'builtin').map((skill) => row(skill.name))
    : settings.skills.builtin.map((name): MapItem => (known.skills === null || catalog.some((skill) => skill.name === name) ? row(name) : { title: name, note: 'No longer available', isProblem: true }))
  const library = (settings.skills?.library ?? []).map((id): MapItem => {
    const skill = known.library?.find((one) => one.id === id)
    if (skill !== undefined) return { title: skill.name, note: skill.description }
    return known.library === null ? { title: 'A library skill' } : { title: 'Deleted skill', note: 'No longer in your library', isProblem: true }
  })
  const own = known.own.filter((skill) => skill.status === 'active').map((skill): MapItem => ({ title: skill.name, note: skill.description }))
  const always = catalog.filter((skill) => skill.kind === 'bundled').map((skill) => row(skill.name))
  const all = [...own, ...library, ...builtin, ...always]
  if (all.length === 0) return []
  return [{
    id: 'skills', icon: 'skills', title: 'Skills', note: names(all), count: all.length, place: 'beside', edit: 'skills',
    ...(all.some((item) => item.isProblem) ? { isProblem: true } : {}),
    lists: [...list('Private', own), ...list('Library', library), ...list('Built-in', builtin), ...list('Always on', always)],
  }]
}

function learningPart(settings: MapSettings, options: MapOptions): MapPart[] {
  if (!options.hasLearning || settings.learning?.enabled !== true) return []
  const { memory, auto_approve: auto } = settings.learning
  return [{
    id: 'learning', icon: 'learning', title: 'Learning', note: memory ? 'Notes and skills' : 'Skills', place: 'beside', edit: 'learning',
    ...(options.notes === undefined || options.notes === 0 ? {} : { count: options.notes }),
    facts: [
      { label: 'Notes', value: !memory ? 'Off' : options.notes === undefined ? 'On' : String(options.notes) },
      { label: 'New skills', value: auto ? 'Approve automatically' : 'Ask me first' },
    ],
  }]
}

/** Coding agents its delegation lets it hand work to; one that is chosen and cannot be used stays, with the reason. */
function codingItems(settings: MapSettings, known: MapKnown): MapItem[] {
  if (known.coding === null) return []
  const { mode, agent_ids: ids } = settings.delegation
  return known.coding.data.flatMap((tool): MapItem[] => {
    const ready = tool.protocol === 'acp' ? tool.installed === true : tool.signed_in || tool.signed_in_here === true
    if (mode === 'any' ? !ready : !ids.includes(tool.id)) return []
    return [{ title: tool.name, logo: codingLogo(tool.id), note: ready ? (tool.id === known.coding!.preferred ? 'Used for coding first' : 'Ready') : tool.protocol === 'acp' ? 'Not installed' : 'Not signed in', ...(ready ? {} : { isProblem: true }) }]
  })
}

function savedItems(settings: MapSettings, known: MapKnown, selfId: string | undefined): MapItem[] {
  const { mode, agent_ids: ids } = settings.delegation
  const agents = (known.agents ?? []).filter((agent) => agent.id !== selfId)
  const row = (agent: OAIAgent): MapItem => ({ title: agent.name?.trim() || 'Untitled agent', avatar: avatarOf(agent), open: { kind: 'agent', id: agent.id }, ...(agent.description ? { note: agent.description } : {}) })
  if (mode === 'any') return agents.filter((agent) => !agent.built_in).map(row)
  const coding = new Set(known.coding?.data.map((tool) => tool.id))
  return ids.filter((id) => id !== selfId && !coding.has(id)).flatMap((id): MapItem[] => {
    const agent = agents.find((one) => one.id === id)
    if (agent !== undefined) return [row(agent)]
    // Without a whole list nothing says it is gone; an id that is no agent's may be a coding agent's.
    if (known.agents === null || known.coding === null || known.hasMoreAgents) return [{ title: 'Name not read' }]
    return [{ title: 'Deleted agent', note: 'No longer exists', isProblem: true }]
  })
}

function delegationParts(settings: MapSettings, known: MapKnown, modes: Readonly<Record<string, 'loaded' | 'off'>>, options: MapOptions): MapPart[] {
  const kinds = delegateKinds(settings, modes)
  const edit = 'subagents'
  const isOn = settings.subagents && settings.delegation.mode !== 'off'
  const coding = isOn && kinds.coding ? codingItems(settings, known) : []
  const saved = isOn && kinds.agents ? savedItems(settings, known, options.selfId) : []
  const builtin = isOn && kinds.agents ? (known.agents ?? []).filter((agent) => agent.built_in && agent.id !== options.selfId).map((agent): MapItem => ({ title: agent.name ?? 'Agentry', note: agent.description || 'Always available', avatar: avatarOf(agent) })) : []
  const parts: MapPart[] = []
  // Handing over all coding takes away its own helpers, which would write the code in the other agent's place.
  if (settings.subagents && kinds.helpers && !settings.handOverCoding) parts.push({ id: 'subagents', icon: 'subagents', title: 'Subagents', note: `Up to ${String(settings.maxSubagents)} at once`, place: 'beside', edit, facts: [{ label: 'Most at once', value: String(settings.maxSubagents) }] })
  const others = [...saved, ...(settings.handOverCoding ? [] : coding)]
  if (settings.delegation.mode === 'choose' && others.length <= MAX_OWN_PARTS) {
    parts.push(...[...others, ...builtin].map((item, i): MapPart => ({
      id: `agent-${String(i)}`, icon: 'agents', title: item.title, note: item.isProblem ? item.note ?? '' : 'Can hand work to it', place: 'beside', edit,
      ...(item.isProblem ? { isProblem: true } : {}), ...(item.logo === undefined ? {} : { logo: item.logo }), ...(item.avatar === undefined ? {} : { avatar: item.avatar }), ...(item.open === undefined ? {} : { open: item.open }),
      ...(item.note === undefined || item.isProblem ? {} : { texts: [{ title: item.logo === undefined ? 'Description' : 'Status', body: item.note }] }),
    })))
  } else if (others.length + builtin.length > 0) {
    parts.push({
      id: 'agents', icon: 'agents', title: 'Agents', note: names([...others, ...builtin]), count: others.length + builtin.length, place: 'beside', edit,
      ...(others.some((item) => item.isProblem) ? { isProblem: true } : {}),
      facts: [{ label: 'Can delegate to', value: settings.delegation.mode === 'any' ? 'Any' : 'Chosen agents' }],
      lists: [...list('Your agents', saved), ...list('Coding agents', settings.handOverCoding ? [] : coding), ...list('Built in', builtin)],
    })
  }
  if (settings.handOverCoding) {
    const ready = coding.filter((item) => !item.isProblem)
    parts.push({
      id: 'coding', icon: 'coding', title: 'All coding', note: coding.length === 0 ? (known.coding === null ? 'Handed over' : 'No agent to hand it to') : `Handed to ${names(ready.length > 0 ? ready : coding)}`, place: 'beside', edit,
      ...(ready.length === 0 && known.coding !== null ? { isProblem: true } : {}),
      ...(coding.length === 1 ? { logo: coding[0]!.logo! } : {}),
      lists: list('Handed over to', coding),
    })
  }
  return parts
}

function brainPart(settings: MapSettings, known: MapKnown): MapPart {
  const { brain } = settings
  const origin = settings.isDefaultBrain && brain !== null ? [{ label: 'Chosen by', value: 'Your default' }] : []
  const effort = EFFORTS.find((option) => option.value === settings.effort)?.label ?? settings.effort
  if (brain === null) {
    return {
      id: 'brain', icon: 'brain', title: 'Agentry', note: settings.model, place: 'beside', brain, edit: 'basics',
      facts: [...(settings.model === '' ? [] : [{ label: 'Model', value: settings.model }]), { label: 'Reasoning effort', value: effort }],
      ...(settings.instructions.trim() === '' ? {} : { texts: [{ title: 'Instructions', body: settings.instructions.trim() }] }),
    }
  }
  const entry = entryOf(brain, known.harnesses)
  const title = brainName(brain, known.harnesses)
  const rows = modelRows(brain, entry, null) ?? []
  const model = brain.model == null ? rows.find((row) => row.value === DEFAULT_MODEL)?.label ?? (entry?.default_model === undefined ? 'Default' : `Default (${entry.default_model})`) : rows.find((row) => row.value === brain.model)?.label ?? brain.model
  const gone = known.harnesses.length > 0 && entry === undefined
  const reason = gone ? 'Not available' : entry?.available === false ? entry.reason ?? 'Not available' : undefined
  return {
    id: 'brain', icon: 'brain', title, note: reason ?? (model === 'Default' ? (isOutside(brain) ? 'External agent' : 'Its default model') : model), place: 'beside', brain, edit: 'basics',
    ...(reason === undefined ? {} : { isProblem: true }),
    facts: [
      ...(reason === undefined ? [] : [{ label: 'Status', value: reason }]),
      ...(entry?.framework === undefined ? [] : [{ label: 'Framework', value: frameworkName(entry.framework) }]),
      { label: 'Model', value: model }, ...origin,
    ],
    ...(isOutside(brain) && !gone ? { open: { kind: 'external' as const, id: brain.runs_on } } : {}),
    ...(entry?.description === undefined ? {} : { texts: [{ title: 'Description', body: entry.description }] }),
  }
}

export function describeAgent(settings: MapSettings, known: MapKnown, options: MapOptions): AgentMap {
  const { brain } = settings
  const extra = options.extra ?? []
  const main = brainPart(settings, known)
  // An external agent brings everything itself.
  if (isOutside(brain)) return { brain: main, parts: extra.filter((part) => part.place !== 'gated'), gate: null }

  const modes = groupModes(settings, known, options.kind)
  const own = brain === null
  const given = options.given ?? {}
  const all = own || given.all === true
  const gated: MapPart[] = []
  if (!own) {
    gated.push({
      id: 'own', icon: 'own', title: 'Its own tools', note: `Set up in ${main.title}`, place: 'gated', edit: 'basics',
      facts: ['Tools', 'Skills', 'Subagents'].map((label) => ({ label, value: `${main.title}’s own` })),
    })
  }
  if (all || given.tools === true) {
    const lists = toolLists(settings, known, modes, options)
    const count = lists.reduce((sum, group) => sum + group.items.length, 0)
    const preset = known.presets.find((one) => one.id === settings.preset)?.name
    if (count > 0) gated.push({ id: 'tools', icon: 'tools', title: 'Tools', note: lists.map((group) => group.title).join(', '), count, place: 'gated', edit: 'tools', lists, ...(preset === undefined ? {} : { facts: [{ label: 'Preset', value: preset }] }) })
  }
  if (all && known.servers.length > 0) {
    const items = known.servers.map((server): MapItem => ({ title: server.label, note: server.where }))
    gated.push({ id: 'servers', icon: 'servers', title: items.length === 1 ? items[0]!.title : 'MCP servers', note: items.length === 1 ? 'MCP server' : names(items), ...(items.length === 1 ? {} : { count: items.length }), place: 'gated', edit: 'servers', lists: list(items.length === 1 ? 'MCP server' : 'MCP servers', items) })
  }
  if ((all || given.apps === true) && modes.apps !== 'off') gated.push(...appsPart(settings, known))
  if (settings.browser !== 'off' && (own || BROWSER_BRAINS.has(brain.tool))) {
    gated.push({ id: 'browser', icon: 'browser', title: 'Web browser', note: settings.browser === 'on' ? 'On' : 'Auto', place: 'gated', edit: 'browser', facts: [{ label: 'Web browser', value: settings.browser === 'on' ? 'On' : 'Auto' }] })
  }
  if (settings.screen && options.hasScreen) gated.push({ id: 'screen', icon: 'screen', title: 'This computer’s screen', note: 'Asks in each chat', place: 'gated', edit: 'screen', facts: [{ label: 'This computer’s screen', value: 'On' }] })
  if ((all || given.tools === true) && settings.computers !== 'off') {
    const value = settings.computers === 'use' ? 'Use' : 'Look'
    gated.push({ id: 'computers', icon: 'screen', title: 'Your computers', note: `${value}, asks in each chat`, place: 'gated', edit: 'computers', facts: [{ label: 'Your computers', value }] })
  }
  gated.push(...extra.filter((part) => part.place === 'gated'))

  const level = APPROVAL_LEVELS.find((one) => one.value === settings.approvalMode) ?? APPROVAL_LEVELS[0]!
  const asks = own || !NEVER_ASKS.has(brain.tool)
  const gate: MapPart | null = !asks || gated.length === 0 ? null : {
    id: 'approvals', icon: 'approvals', title: 'Approvals', note: level.title, place: 'gated', edit: 'approvals',
    facts: [{ label: 'Level', value: level.title }],
    texts: [{ title: 'When it asks', body: level.description }],
    lists: list('Always allowed', settings.alwaysAllow.map((key) => ({ title: describeAllowKey(key) }))),
  }
  const acts = gate === null ? gated.map((part): MapPart => ({ ...part, place: 'beside' })) : gated
  return {
    brain: main,
    parts: [
      ...extra.filter((part) => part.place === 'before'),
      ...(all ? skillsPart(settings, known) : []),
      ...(own || given.learning === true ? learningPart(settings, options) : []),
      ...acts,
      ...(all ? delegationParts(settings, known, modes, options) : []),
      ...extra.filter((part) => part.place === 'beside'),
    ],
    gate,
  }
}
