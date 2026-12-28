/**
 * The composer's `@` menu for coding tools, and the rule for a direct send. A message that starts with `@codex` and then a
 * task goes straight to that tool, unchanged, with no model turn; `@codex` in the middle of a sentence, alone, or with a
 * handle that belongs to a bot is an ordinary message. Generic: nothing here knows about bots (a bot chat passes its bots'
 * handles in, and its own trigger to merge, bots first).
 */
import type { ChatComposerTrigger } from '@astryxdesign/core/Chat'
import type { SearchableItem } from '@astryxdesign/core/Typeahead'
import type { ToolNotice } from '@/ui/shared/ToolStatusBanner'
import type { ServerProgram } from '@/coding/tools'

/** Why an ACP agent cannot be used in a sandbox or a browser. */
export const ONLY_THIS_COMPUTER = 'This computer only'

/** One coding tool as the menu needs it. */
export interface CodingMentionTool {
  id: string
  name: string
  /** Why the tool cannot be used now ("Sign in first", "Needs a sandbox", "Busy"); absent when it can. */
  reason?: string
  /** Why the tool is not ready, for the banner above the composer (not installed; needs a sign-in). */
  notice?: ToolNotice
  /** Ready, but only in a sandbox made for the chat. */
  needsSandbox?: boolean
  /** As the chat's brain it is ready without a sandbox; `reason` and `needsSandbox` then count only for `@`. */
  withoutSandbox?: boolean
  /** The chat already has a run of this tool, so "Continue last session" is offered. */
  hasSession: boolean
  /** The tool's default model, shown in the composer while the tool leads the message; null is the tool's own. */
  model: string | null
  /** The program on the server that answers this chat (a newer version may be out). */
  program?: ServerProgram
  /** It runs on the person's own computer in this chat. */
  isHere?: boolean
}

/** Why the tool cannot be the chat's brain now; absent when it can. */
export const brainReason = (tool: CodingMentionTool): string | undefined => (tool.withoutSandbox === true ? undefined : tool.reason)

type Aux = { kind: 'bot' | 'coding'; text: string; tool?: CodingMentionTool; newSession?: boolean; plain: string }
type Item = SearchableItem<Aux>

const norm = (text: string): string => text.toLowerCase().replace(/[^a-z0-9]/gu, '')

/** The handle inserted for a tool: its id (`claude-code`, `codex`); for the person's own agent (`custom:<id>`, a colon no handle holds) its name without spaces. */
export const mentionHandle = (tool: CodingMentionTool): string => {
  if (!tool.id.startsWith('custom:')) return tool.id
  return tool.name.replace(/[^\p{L}\p{N}_-]+/gu, '') || tool.id.replace(/[^\p{L}\p{N}_-]+/gu, '')
}

/**
 * The tool and task of a message that starts with a tool, else `undefined`. `tools` are the tools listed (usable or not,
 * so a refusal can say why); a bot handle equal to the typed one wins.
 */
export function leadingCodingMention(text: string, tools: readonly CodingMentionTool[], botHandles: readonly string[] = []): { tool: CodingMentionTool; task: string } | undefined {
  const match = /^\s*@([\p{L}\p{N}_-]+)[,:]?(?:\s+([\s\S]*\S))?\s*$/u.exec(text)
  if (match === null || match[2] === undefined) return undefined
  const handle = match[1]!
  if (botHandles.some((bot) => bot.toLowerCase().replace(/^@/u, '') === handle.toLowerCase())) return undefined
  const tool = tools.find((candidate) => norm(candidate.id) === norm(handle) || norm(candidate.name) === norm(handle))
  return tool === undefined ? undefined : { tool, task: match[2].trim() }
}

/** The tool a message starts to name (`@codex ` typed, task not yet), for the model button. */
export function leadingTool(text: string, tools: readonly CodingMentionTool[], botHandles: readonly string[] = []): CodingMentionTool | undefined {
  const match = /^\s*@([\p{L}\p{N}_-]+)(?=\s|$)/u.exec(text)
  if (match === null) return undefined
  const handle = match[1]!
  if (botHandles.some((bot) => bot.toLowerCase().replace(/^@/u, '') === handle.toLowerCase())) return undefined
  return tools.find((candidate) => norm(candidate.id) === norm(handle) || norm(candidate.name) === norm(handle))
}

/** The menu rows for the tools: per tool "Continue last session" (only when there is one) and "New session" (when allowed). */
export function codingItems(tools: readonly CodingMentionTool[], opts: { plain?: boolean } = {}): Item[] {
  return tools.flatMap((tool): Item[] => {
    const row = (text: string, newSession: boolean): Item => ({
      id: `coding:${tool.id}:${newSession ? 'new' : 'last'}`,
      label: mentionHandle(tool),
      auxiliaryData: { kind: 'coding', text, tool, newSession, plain: `${tool.name} ${text}` },
    })
    if (opts.plain === true) return [row(tool.name, false)]
    return [...(tool.hasSession ? [row(`${tool.name} · Continue last session`, false)] : []), row(`${tool.name} · New session`, true)]
  })
}


/**
 * The `@` trigger: `lead` rows (a bot chat's bots) first, then the coding tools. A tool that cannot be used is listed but
 * its row is disabled with the reason. `onPick` hears which tool and whether "New session" was chosen.
 */
export function codingTrigger(input: {
  tools: readonly CodingMentionTool[]
  lead?: ChatComposerTrigger | null
  plain?: boolean
  onPick(tool: CodingMentionTool, newSession: boolean): void
}): ChatComposerTrigger | null {
  const coding = codingItems(input.tools, input.plain === undefined ? {} : { plain: input.plain })
  const lead = input.lead as unknown as { searchSource: { search(q: string): unknown[]; bootstrap?(): unknown[] }; renderItem(item: unknown): unknown; onSelect(item: unknown): string; menuLabel?: string; emptySearchText?: string } | null | undefined
  if (coding.length === 0 && !lead) return null
  const leadItems = (q: string): Item[] => (lead ? (lead.searchSource.search(q) as Item[]) : [])
  const codingMatches = (raw: string): Item[] => {
    const q = raw.trim().toLowerCase().replace(/^@/u, '')
    return q === '' ? coding : coding.filter((item) => `${item.label} ${item.auxiliaryData?.plain ?? ''}`.toLowerCase().includes(q))
  }
  const search = (raw: string): Item[] => [...leadItems(raw), ...codingMatches(raw)]
  const isCoding = (item: Item): boolean => item.auxiliaryData?.kind === 'coding'
  return {
    character: '@',
    searchSource: { search, bootstrap: () => search('') },
    menuLabel: lead ? 'Ask a bot or an agent' : 'Agents',
    emptySearchText: 'No match',
    renderItem: (item: Item) => {
      if (!isCoding(item)) return lead ? lead.renderItem(item) : ''
      const tool = item.auxiliaryData!.tool!
      return `@${mentionHandle(tool)} — ${item.auxiliaryData!.text}${tool.reason === undefined ? '' : ` (${tool.reason})`}`
    },
    onSelect: (item: Item) => {
      if (!isCoding(item)) return lead ? lead.onSelect(item) : ''
      const { tool, newSession } = item.auxiliaryData!
      // A tool that cannot be used is listed, not insertable: its reason is in the row.
      if (tool!.reason !== undefined) return ''
      input.onPick(tool!, newSession === true)
      return `@${mentionHandle(tool!)} `
    },
  } as unknown as ChatComposerTrigger
}

