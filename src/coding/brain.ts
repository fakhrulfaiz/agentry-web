/**
 * A brain: Agentry's own loop with a model, a coding tool (Claude Code, Codex, Gemini CLI, OpenCode, your own ACP agent)
 * with one of its models, or an external agent, which runs outside Agentry (`runs_on`), with one of its own. Two pickers
 * choose it (`BrainPickers`): who answers, then which of its models. Generic: no bot imports.
 */
import { ownModelName } from '@/api/model-options'
import type { AgentCheck, Harness } from './tools'

/** A coding tool as the brain; a null model is the tool's own. */
export interface ToolBrain {
  tool: string
  model?: string | null
}

/** An external agent (it runs outside Agentry); a null model is that agent's own. */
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
 * The update that makes `next` a record's brain and clears what it had, in one request (the API refuses a tool beside an
 * external agent). `stored` is the record as read (`{}` for a new one), `standard` the owner's default, which counts when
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

/** The Brain picker's value of a brain; its model is the other picker's. */
export const brainValue = (brain: Brain): string => (isOutside(brain) ? `${OUTSIDE}${brain.runs_on}` : `${TOOL}${brain.tool}`)

/** The brain a picker value names, on its default model, or `undefined` for a value that names none. */
export function parseBrainValue(value: string): Brain | undefined {
  if (value.startsWith(OUTSIDE)) return { runs_on: value.slice(OUTSIDE.length) }
  return value.startsWith(TOOL) ? { tool: value.slice(TOOL.length) } : undefined
}

/** A brain's entry in the list. */
export const entryOf = (brain: Brain, harnesses: readonly Harness[]): Harness | undefined => harnesses.find((entry) => entry.id === (isOutside(brain) ? brain.runs_on : `coding:${brain.tool}`))

/** Who a brain is, in words; an agent the list no longer has keeps a readable name. */
export function brainName(brain: Brain, harnesses: readonly Harness[]): string {
  return entryOf(brain, harnesses)?.name ?? (isOutside(brain) ? brain.runs_on.slice(brain.runs_on.indexOf('/') + 1) : brain.tool)
}

/** Who a brain is and with which of its models: "Echo · fast". */
export function brainLabel(brain: Brain, harnesses: readonly Harness[]): string {
  if (brain.model == null) return brainName(brain, harnesses)
  return `${brainName(brain, harnesses)} · ${entryOf(brain, harnesses)?.models?.find((model) => model.id === brain.model)?.label ?? brain.model}`
}

/** A model id as usage and traces keep it, in words: an external agent is stored there as `<its id>` or `<its id>@<model>`. */
export function modelName(id: string, harnesses: readonly Harness[]): string {
  const entry = harnesses.find((candidate) => candidate.kind === 'agent' && (id === candidate.id || id.startsWith(`${candidate.id}@`)))
  if (entry === undefined) return ownModelName(id)
  return brainLabel({ runs_on: entry.id, model: id === entry.id ? null : id.slice(entry.id.length + 1) }, harnesses)
}

export interface PickerOption { value: string; label: string; description?: string; disabled?: boolean }

/** The Brain picker's rows after Agentry: the agents, then the external agents, one row each. One that is not ready is greyed with the reason; the chosen one stays when it is gone. */
export function brainRows(harnesses: readonly Harness[], current: Brain | null): { agents: PickerOption[]; external: PickerOption[] } {
  const row = (harness: Harness): PickerOption => ({
    value: brainValue(harness.kind === 'agent' ? { runs_on: harness.id } : { tool: harness.id.replace(/^coding:/u, '') }),
    label: harness.name,
    ...(harness.available ? {} : { description: harness.reason ?? 'Not available', disabled: true }),
  })
  const agents = harnesses.filter((harness) => harness.kind === 'coding').map(row)
  const external = harnesses.filter((harness) => harness.kind === 'agent').map(row)
  if (current !== null && entryOf(current, harnesses) === undefined) {
    // Before the list is read (or when it cannot be) nothing says the brain is gone.
    const kept = { value: brainValue(current), label: brainName(current, harnesses), ...(harnesses.length === 0 ? {} : { description: 'Not available', disabled: true }) }
    ;(isOutside(current) ? external : agents).unshift(kept)
  }
  return { agents, external }
}

/** The value of the Model picker's first row, the brain's own default. */
export const DEFAULT_MODEL = ''

/**
 * The Model picker's rows for a brain: its default first, by name when the brain says it, then what it offers. A saved model
 * it no longer lists keeps its row.
 * @param look - what the brain answered when it was asked (`useBrainModels`); the list may already carry the models.
 * @returns `null` when there is nothing to choose, so no picker shows.
 */
export function modelRows(brain: Brain, entry: Harness | undefined, look: AgentCheck | null): PickerOption[] | null {
  const models = look?.models ?? entry?.models ?? []
  const saved = brain.model ?? null
  if (models.length === 0 && saved === null && (look === null || look.ok)) return null
  const used = entry?.default_model ?? look?.default_model
  const name = models.find((model) => model.id === used)?.label ?? used
  return [
    { value: DEFAULT_MODEL, label: name === undefined ? 'Default' : `Default (${name})` },
    ...(saved !== null && !models.some((model) => model.id === saved) ? [{ value: saved, label: saved }] : []),
    ...models.map((model) => ({ value: model.id, label: model.label, ...(model.blocked === true ? { disabled: true, description: model.reason ?? 'Not available' } : {}) })),
  ]
}
