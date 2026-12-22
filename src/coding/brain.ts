/**
 * A brain: Agentry's own loop with a model, a coding tool (Claude Code, Codex, Gemini CLI, OpenCode, your own ACP agent)
 * with one of its models, or one of your agents that run outside Agentry (`runs_on`) with one of its own. One picker lists
 * them all, grouped by who runs the loop. Generic: no bot imports.
 */
import type { Harness } from './tools'

/** A coding tool as the brain; a null model is the tool's own. */
export interface ToolBrain {
  tool: string
  model?: string | null
}

/** One of your agents that run outside Agentry; a null model is that agent's own. */
export interface OutsideBrain {
  runs_on: string
  model?: string | null
}

/** What an agent, a bot or the default stores when Agentry's own loop is not the one that answers. */
export type Brain = ToolBrain | OutsideBrain

export const isOutside = (brain: Brain | null | undefined | 'default'): brain is OutsideBrain => brain != null && typeof brain === 'object' && 'runs_on' in brain

/** The fields an agent, bot or chat record says it with. */
export interface BrainRecord {
  brain?: ToolBrain | null | undefined
  runs_on?: string | null | undefined
  model?: string | null | undefined
}

/** A record's brain: `null` is Agentry's own loop on purpose, `undefined` is not chosen. */
export function brainOf(record: BrainRecord): Brain | null | undefined {
  if (typeof record.runs_on === 'string') return { runs_on: record.runs_on, model: record.model ?? null }
  return record.brain ?? (record.brain === null || record.runs_on === null ? null : undefined)
}

/**
 * The update that makes `next` a record's brain and clears what it had, in one request (the API refuses a tool beside one
 * of your agents). `stored` is the record as read (`{}` for a new one), `standard` the owner's default, which counts when
 * the record chose nothing.
 */
export function brainFields(next: Brain | null | 'default', stored: BrainRecord, standard: Brain | null = null): { brain?: ToolBrain | 'default' | null; runs_on?: string | null; model?: string | null } {
  const clearTool = stored.brain === undefined ? {} : { brain: 'default' as const }
  const clearOutside = stored.runs_on === undefined ? {} : { runs_on: 'default' }
  if (next === 'default') return { ...clearTool, ...clearOutside }
  if (isOutside(next)) return { ...clearTool, runs_on: next.runs_on, model: next.model ?? null }
  if (next !== null) return { ...clearOutside, brain: next }
  const chosen = brainOf(stored)
  return isOutside(chosen === undefined ? standard : chosen) ? { runs_on: null } : { brain: null }
}

const TOOL = 'brain:'
const OUTSIDE = 'runs-on:'

/** The picker value of a brain. */
export const brainValue = (brain: Brain): string => `${isOutside(brain) ? `${OUTSIDE}${brain.runs_on}` : `${TOOL}${brain.tool}`}${brain.model == null ? '' : `|${brain.model}`}`

/** The brain a picker value names, or `undefined` for a model of Agentry's own loop. */
export function parseBrainValue(value: string): Brain | undefined {
  const prefix = [TOOL, OUTSIDE].find((candidate) => value.startsWith(candidate))
  if (prefix === undefined) return undefined
  const [id = '', ...model] = value.slice(prefix.length).split('|')
  const own = model.length === 0 ? {} : { model: model.join('|') }
  return prefix === OUTSIDE ? { runs_on: id, ...own } : { tool: id, ...own }
}

const entryOf = (brain: Brain, harnesses: readonly Harness[]): Harness | undefined => harnesses.find((entry) => entry.id === (isOutside(brain) ? brain.runs_on : `coding:${brain.tool}`))

/** Who a brain is, in words; an agent the list no longer has keeps a readable name. */
export function brainName(brain: Brain, harnesses: readonly Harness[]): string {
  return entryOf(brain, harnesses)?.name ?? (isOutside(brain) ? brain.runs_on.slice(brain.runs_on.indexOf('/') + 1) : brain.tool)
}

/** Who a brain is and with which of its models: "Echo · fast". */
export function brainLabel(brain: Brain, harnesses: readonly Harness[]): string {
  if (brain.model == null) return brainName(brain, harnesses)
  return `${brainName(brain, harnesses)} · ${entryOf(brain, harnesses)?.models?.find((model) => model.id === brain.model)?.label ?? brain.model}`
}

/** A model id as usage and traces keep it, in words: one of your agents is stored there as `<its id>` or `<its id>@<model>`. */
export function modelName(id: string, harnesses: readonly Harness[]): string {
  const entry = harnesses.find((candidate) => candidate.kind === 'agent' && (id === candidate.id || id.startsWith(`${candidate.id}@`)))
  if (entry === undefined) return id
  return brainLabel({ runs_on: entry.id, model: id === entry.id ? null : id.slice(entry.id.length + 1) }, harnesses)
}

type Option = { value: string; label: string; description?: string; disabled?: boolean }
type Section = { type: 'section'; title: string; options: Option[] }

/** One agent's rows: its default and the models it offers. One that is not ready is a greyed row with the reason. */
function rows(harness: Harness, of: (model?: string) => Brain, current: Brain | null, defaultLabel: string, label: (model: string) => string): Option[] {
  if (!harness.available) return [{ value: brainValue(of()), label: defaultLabel, description: harness.reason ?? 'Not available', disabled: true }]
  const known = (harness.models ?? []).filter((model) => model.blocked !== true)
  const mine = current !== null && brainValue({ ...current, model: null }) === brainValue(of()) ? current.model ?? null : null
  const saved = mine !== null && !known.some((model) => model.id === mine) ? [{ value: brainValue(of(mine)), label: label(mine) }] : []
  return [{ value: brainValue(of()), label: defaultLabel }, ...saved, ...known.map((model) => ({ value: brainValue(of(model.id)), label: label(model.label) }))]
}

/** "Your agents", the ones that run outside Agentry; no section without any. The chosen one stays listed when it is gone. */
export function outsideSections(harnesses: readonly Harness[], current: Brain | null): Section[] {
  const agents = harnesses.filter((harness) => harness.kind === 'agent')
  const gone = isOutside(current) && !agents.some((agent) => agent.id === current.runs_on)
  const options = [
    ...(gone ? [{ value: brainValue(current), label: brainLabel(current, harnesses), description: 'Not available', disabled: true }] : []),
    ...agents.flatMap((agent) => {
      const own = rows(agent, (model) => ({ runs_on: agent.id, ...(model === undefined ? {} : { model }) }), current, agent.name, (model) => `${agent.name} · ${model}`)
      // Not ready while a model of it is chosen: that choice keeps its row, so the closed picker still names it.
      return !agent.available && isOutside(current) && current.runs_on === agent.id && current.model != null
        ? [{ ...own[0]!, value: brainValue(current), label: brainLabel(current, harnesses) }]
        : own
    }),
  ]
  return options.length === 0 ? [] : [{ type: 'section', title: 'Your agents', options }]
}

/** The sections after Agentry's own models: one per coding tool with "Tool default" and the models it offers, then your agents. */
export function brainSections(harnesses: readonly Harness[], current: Brain | null): Section[] {
  return [
    ...harnesses.filter((harness) => harness.kind === 'coding').map((harness): Section => {
      const tool = harness.id.replace(/^coding:/u, '')
      return { type: 'section', title: harness.name, options: rows(harness, (model) => ({ tool, ...(model === undefined ? {} : { model }) }), current, `${harness.name} default`, (model) => model) }
    }),
    ...outsideSections(harnesses, current),
  ]
}
