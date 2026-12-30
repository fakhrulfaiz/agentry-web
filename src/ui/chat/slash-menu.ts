/**
 * Items of the composer's `/` menu: groups in a fixed order (Commands
 * run on the backend, App commands run in the web app, Skills insert
 * `/name `, then the commands of the agent that is the chat's brain, under its
 * name, and the person's own ones it knows on this computer), a name that exists in several groups shown once (the command
 * wins, then the app command), and the filter ranking.
 */
import type { SearchableItem, SearchSource } from '@astryxdesign/core/Typeahead'
import type { AgentCommand } from '@/api/types'
import type { BrainCommand } from '@/coding/tools'
import type { AppCommand } from '@/commands/app-commands'

/** `Commands`, `App`, a skill group, the brain's name or {@link OWN_GROUP}. */
export type SlashGroup = string
/** The person's own skills and commands, which only the brain's program knows. */
export const OWN_GROUP = 'On this computer'

/** Groups whose rows are skills (they insert `/name `). */
export const SKILL_GROUPS: ReadonlySet<SlashGroup> = new Set(['Built-in', 'Library', 'This agent'])

/** The menu group of a skill: Agentry's and bundled skills are Built-in. */
export function skillGroup(kind: 'builtin' | 'library' | 'private' | 'bundled' | undefined): 'Built-in' | 'Library' | 'This agent' {
  return kind === 'library' ? 'Library' : kind === 'private' ? 'This agent' : 'Built-in'
}

export interface SlashItemData {
  group: SlashGroup
  name: string
  description: string
  /** Placeholder for text after the name; the row inserts `/name ` and waits for it. */
  hint?: string
  /** A backend command while a turn runs: shown dimmed, refused on run. */
  disabled: boolean
}

export type SlashItem = SearchableItem<SlashItemData>

export interface SlashInputs {
  commands: readonly AgentCommand[]
  app: readonly AppCommand[]
  skills: readonly { name: string; description?: string; kind?: 'builtin' | 'library' | 'private' | 'bundled' }[]
  /** The agent that is the chat's brain. */
  brain?: { name: string; commands: readonly BrainCommand[] } | undefined
  /** A turn is running: backend commands are greyed out. */
  busy: boolean
}

/** A program may name every option of a command, which would fill the row. */
const short = (hint: string): string => (hint.length > 40 ? `${hint.slice(0, 39)}…` : hint)

/** The menu rows in group order: Commands, App, skills as Built-in, Library, This agent, then the brain's. */
export function buildSlashItems({ commands, app, skills, brain, busy }: SlashInputs): SlashItem[] {
  const taken = new Set<string>()
  const row = (group: SlashGroup, name: string, description: string, hint: string | undefined, disabled = false): SlashItem | null => {
    if (taken.has(name)) return null
    taken.add(name)
    return { id: `${group}:${name}`, label: name, auxiliaryData: { group, name, description, ...(hint ? { hint } : {}), disabled } }
  }
  const rows = [
    ...commands.map((c) => row('Commands', c.name, c.description, c.input_hint, busy)),
    ...app.map((c) => row('App', c.name, c.description, c.hint)),
    ...(['Built-in', 'Library', 'This agent'] as const).flatMap((g) =>
      skills
        .filter((s) => skillGroup(s.kind) === g)
        // Agentry's own skills before the always-on bundled ones; otherwise the catalog order.
        .sort((a, b) => Number(a.kind === 'bundled') - Number(b.kind === 'bundled'))
        .map((s) => row(g, s.name, s.description ?? '', undefined))),
    ...(['builtin', 'user'] as const).flatMap((source) =>
      (brain?.commands ?? []).filter((c) => c.source === source).map((c) => row(source === 'user' ? OWN_GROUP : brain!.name, c.name, c.description, c.input_hint && short(c.input_hint)))),
  ]
  return rows.filter((item): item is SlashItem => item !== null)
}

/** 0 name prefix, 1 name substring, 2 description substring, `null` no match. */
function rank(data: SlashItemData, query: string): number | null {
  if (query === '') return 0
  const name = data.name.toLowerCase()
  if (name.startsWith(query)) return 0
  if (name.includes(query)) return 1
  if (data.description.toLowerCase().includes(query)) return 2
  return null
}

/** Search source over `items`: groups keep their order; within a group, better matches come first. */
export function slashSource(items: SlashItem[]): SearchSource<SlashItem> {
  const groups = [...new Set(items.map((item) => item.auxiliaryData!.group))]
  const search = (raw: string): SlashItem[] => {
    const query = raw.trim().toLowerCase()
    return items
      .map((item, index) => ({ item, index, r: rank(item.auxiliaryData!, query) }))
      .filter((x): x is { item: SlashItem; index: number; r: number } => x.r !== null)
      .sort((a, b) => groups.indexOf(a.item.auxiliaryData!.group) - groups.indexOf(b.item.auxiliaryData!.group) || a.r - b.r || a.index - b.index)
      .map((x) => x.item)
  }
  return { search, bootstrap: () => search('') }
}
