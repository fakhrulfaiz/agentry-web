/**
 * A brain: Agentry's own loop with a model, or a coding tool (Claude Code, Codex, Gemini CLI, OpenCode, your own ACP
 * agent) with one of its models. One picker lists both, grouped by who runs the loop. Generic: no bot imports.
 */
import type { Harness } from './tools'

/** What an agent or bot stores when a coding tool is its brain; a null model is the tool's own. */
export interface Brain {
  tool: string
  model?: string | null
}

const PREFIX = 'brain:'

/** The picker value of a coding brain. */
export const brainValue = (brain: Brain): string => `${PREFIX}${brain.tool}${brain.model == null ? '' : `|${brain.model}`}`

/** The brain a picker value names, or `undefined` for a model of Agentry's own loop. */
export function parseBrainValue(value: string): Brain | undefined {
  if (!value.startsWith(PREFIX)) return undefined
  const rest = value.slice(PREFIX.length)
  const cut = rest.indexOf('|')
  return cut < 0 ? { tool: rest } : { tool: rest.slice(0, cut), model: rest.slice(cut + 1) }
}

type Option = { value: string; label: string; description?: string; isDisabled?: boolean }
type Section = { type: 'section'; title: string; options: Option[] }

/**
 * The sections after Agentry's own models: one per coding tool with "Tool default" and the models it offers. A tool that
 * is not ready stays listed, greyed with the reason.
 */
export function brainSections(harnesses: readonly Harness[], current: Brain | null): Section[] {
  return harnesses.filter((harness) => harness.kind === 'coding').map((harness): Section => {
    const tool = harness.id.replace(/^coding:/u, '')
    if (!harness.available) return { type: 'section', title: harness.name, options: [{ value: brainValue({ tool }), label: `${harness.name} default`, description: harness.reason ?? 'Not available', isDisabled: true }] }
    const known = (harness.models ?? []).filter((model) => model.blocked !== true)
    const saved = current?.tool === tool && current.model != null && !known.some((model) => model.id === current.model) ? [{ value: brainValue({ tool, model: current.model }), label: current.model }] : []
    return { type: 'section', title: harness.name, options: [{ value: brainValue({ tool }), label: `${harness.name} default` }, ...saved, ...known.map((model) => ({ value: brainValue({ tool, model: model.id }), label: model.label }))] }
  })
}
