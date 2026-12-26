/**
 * Coding cards: a card given straight to a coding tool, run in a sandbox. Pure helpers for the board, the drawer and the
 * dialogs: the assignee choice (an agent or a tool), the card's face, the last result and what "Done" suggests. Generic:
 * imports nothing from the bots.
 */
import type { KanbanCard, KanbanCoding, KanbanRun, OAIAgent } from '@/api/types'
import { plainText as chatPlainText } from '@/chat/plain-text'
import { changesLine, isAcp, type CodingTool } from '@/coding/tools'
import type { SandboxEnvironment } from '@/api/types'
import { environmentName } from '@/ui/sandboxes/format'

/** The Assignee choice that means "no one". */
export const UNASSIGNED = ''
const TOOL = 'coding:'

/** The Assignee value of a card or draft: an agent id, `coding:<tool>`, or empty. */
export function assigneeValue(value: { assignee: string | null; coding?: KanbanCoding | null | undefined }): string {
  if (value.coding != null) return `${TOOL}${value.coding.tool}`
  return value.assignee ?? UNASSIGNED
}

/** The tool id inside an Assignee value, or `null` for an agent or nobody. */
export function toolOfValue(value: string): string | null {
  return value.startsWith(TOOL) ? value.slice(TOOL.length) : null
}

/** What the Selector offers: Unassigned, "Agents" (one that runs outside Agentry cannot take a card, so only a saved choice stays), then "Connected agents" (signed-in ones; a saved signed-out tool stays, marked). */
export function assigneeOptions(agents: readonly OAIAgent[], tools: readonly CodingTool[], current: string) {
  const picked = toolOfValue(current)
  const able = agents.filter(a => a.runs_on == null || a.id === current)
  // A card runs in a sandbox; an ACP tool runs only on This computer, so it is not offered.
  const offered = tools.filter(t => !isAcp(t) && (t.signed_in || t.id === picked))
  return [
    { value: UNASSIGNED, label: 'Unassigned' },
    ...(able.length === 0 ? [] : [{ type: 'section' as const, title: 'Agents', options: able.map(a => ({ value: a.id, label: a.name ?? a.id })) }]),
    ...(offered.length === 0 && picked === null ? [] : [{
      type: 'section' as const,
      title: 'Connected agents',
      options: offered.length === 0 && picked !== null
        ? [{ value: current, label: picked }]
        : offered.map(t => ({ value: `${TOOL}${t.id}`, label: t.name, ...(t.signed_in ? {} : { description: 'Sign in first' }) })),
    }]),
  ]
}

/** The tool's display name; its id when the list does not have it. */
export function toolName(tools: readonly CodingTool[], id: string): string {
  return tools.find(t => t.id === id)?.name ?? id
}

/** The sandbox's display name; "Removed sandbox" when the list does not have it. */
export function sandboxName(sandboxes: readonly SandboxEnvironment[], id: string): string {
  const env = sandboxes.find(e => e.id === id)
  return env === undefined ? 'Removed sandbox' : environmentName(env)
}

/** The newest run, or `undefined`. */
export function lastRun(card: Pick<KanbanCard, 'runs'>): KanbanRun | undefined {
  return card.runs[card.runs.length - 1]
}

/** `6m`, `1h 5m`, `40s` for a run's length. */
export function runLength(seconds: number): string {
  const s = Math.max(0, Math.round(seconds))
  if (s < 60) return `${String(s)}s`
  const m = Math.floor(s / 60)
  return m < 60 ? `${String(m)}m` : `${String(Math.floor(m / 60))}h ${String(m % 60)}m`
}

/** Line 2 of a coding card: the time while it runs, files and time when it ended. `null` when there is nothing to say. */
export function codingFace(card: KanbanCard, now = Date.now() / 1000): string | null {
  const run = lastRun(card)
  if (run === undefined) return null
  if (run.ended_at === null) return card.status === 'running' ? runLength(now - run.started_at) : null
  return [changesLine(run.changes), runLength(run.ended_at - run.started_at)].filter(Boolean).join(' · ')
}

/** The first paragraph of a text; "Done" suggests it as the summary. */
export function firstParagraph(text: string): string {
  return plainText(text.trim().split(/\n\s*\n/u)[0] ?? '')
}

/** Markdown marks removed: only paired marks at word edges, so `get_user_by_id` and `2 * 3` stay as written. */
export function plainText(markdown: string): string {
  return chatPlainText(markdown)
}

/** What "Done" starts with for a coding card: the last answer's first paragraph; empty for other cards. */
export function suggestedSummary(card: KanbanCard): string {
  if (card.coding == null) return ''
  const summary = lastRun(card)?.summary
  return summary == null ? '' : firstParagraph(summary)
}
