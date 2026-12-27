/**
 * The model's delegation tools, old and new, in one place. `delegate` is the tool now; chats from before it used
 * `subagent`, `subagent_fork`, `delegate_to_agent`, `delegate_to_bot` and `subagent_claude_code`, and those must still read
 * the same. Pure helpers only, no bot or UI imports.
 */

/** Every tool name that hands work to someone else. */
const DELEGATION_TOOLS: ReadonlySet<string> = new Set(['delegate', 'subagent', 'subagent_fork', 'delegate_to_agent', 'delegate_to_bot', 'subagent_claude_code'])

export function isDelegation(name: string): boolean {
  return DELEGATION_TOOLS.has(name)
}

/** Claude Code's own tool that starts a helper, by its new and its old name. */
const OWN_HELPERS: ReadonlySet<string> = new Set(['Agent', 'Task'])

/** As `isDelegation`, inside a run of an agent too: Agentry's tool under its server's name, and the agent's own helpers. */
export function startsHelper(name: string): boolean {
  return isDelegation(name.replace(/^mcp__agentry__/u, '')) || OWN_HELPERS.has(name)
}

export function isOwnHelper(name: string): boolean {
  return OWN_HELPERS.has(name)
}

/** What Claude Code's own helper reported, without the frame Claude Code puts around it for its model. */
export function helperReport(output: unknown): string {
  const whole = typeof output === 'string' ? output : ''
  // Notes of Claude Code can stand above the frame.
  const frame = whole.indexOf('[Subagent hand-back]')
  if (frame === -1) return whole.trim()
  const from = whole.indexOf('The report follows:\n', frame)
  const lines = (from === -1 ? whole : whole.slice(from + 'The report follows:\n'.length)).split('\n')
  const end = lines.findIndex((line) => line.startsWith('agentId: ') || line.startsWith('<usage>'))
  return (end === -1 ? lines : lines.slice(0, end)).map((line) => line.replace(/^ {2}/u, '')).join('\n').trim()
}

/** The coding tools Agentry knows, by id, as shown to people. */
const CODING_NAMES: Readonly<Record<string, string>> = { 'claude-code': 'Claude Code', codex: 'Codex', opencode: 'OpenCode', gemini: 'Gemini CLI', hermes: 'Hermes', pi: 'Pi' }

export function codingToolName(id: string): string {
  return CODING_NAMES[id] ?? id
}

export function isCodingToolId(id: string): boolean {
  return Object.hasOwn(CODING_NAMES, id)
}

const text = (value: unknown): string | undefined => (typeof value === 'string' && value !== '' ? value : undefined)
const record = (value: unknown): Record<string, unknown> | undefined => (value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : undefined)

/** What a delegation call asked for: who (a display name when the call gives one) and the task. */
export interface DelegationAsk {
  name?: string
  task?: string
  /** `to` named a coding tool. */
  coding?: string
  model?: string
}

/** `Reviewer (Yours)` becomes `Reviewer`. */
const stripOrigin = (label: string): string => label.replace(/\s*\((?:Yours|Built in|Library[^)]*)\)\s*$/u, '')

/** Reads the arguments of any delegation call; `description` and `prompt` are the old `subagent` names. */
export function delegationAsk(args: unknown): DelegationAsk {
  const a = record(args)
  if (a === undefined) return {}
  const to = text(a['to'])
  const task = text(a['task']) ?? text(a['prompt'])
  const model = text(a['model'])
  const base = { ...(task === undefined ? {} : { task }), ...(model === undefined ? {} : { model }) }
  if (to !== undefined) {
    const lower = to.toLowerCase()
    if (isCodingToolId(lower)) return { ...base, name: codingToolName(lower), coding: lower }
    if (lower === 'helper' || lower === 'fork') return { ...base, name: lower === 'fork' ? 'Fork' : 'Helper' }
    if (to.startsWith('@')) return { ...base, name: to }
    return { ...base, name: stripOrigin(to) }
  }
  const agent = text(a['agent'])
  const name = text(a['description']) ?? (agent === undefined ? undefined : stripOrigin(agent))
  return { ...base, ...(name === undefined ? {} : { name }) }
}

/** The bot a call hands work to (`delegate_to_bot` with `bot`, `delegate` with `to: "@wren"`), without the `@`. */
export function relayedBot(toolName: string, args: unknown): string | null {
  const a = record(args)
  if (toolName === 'delegate_to_bot') return text(a?.['bot'])?.replace(/^@/u, '') ?? null
  if (toolName === 'delegate') {
    const to = text(a?.['to'])
    return to !== undefined && to.startsWith('@') ? to.slice(1) : null
  }
  return null
}

/** The first line of a task, for a card's title (one line; the caller cuts it with an ellipsis). */
export function taskTitle(task: string | undefined): string | undefined {
  const line = task?.split(/\r?\n/u).find((l) => l.trim() !== '')?.trim()
  return line === undefined || line === '' ? undefined : line
}

/** A coding tool's step in plain words: "Editing src/login.ts". */
export function stepWords(name: string, args: unknown): string {
  const a = record(args) ?? record(typeof args === 'string' ? safeJson(args) : undefined)
  const path = text(a?.['file_path']) ?? text(a?.['path']) ?? text(a?.['notebook_path'])
  switch (name.toLowerCase()) {
    case 'read': return path === undefined ? 'Reading' : `Reading ${path}`
    case 'edit': case 'multiedit': case 'write': case 'notebookedit': case 'apply_patch': return path === undefined ? 'Editing' : `Editing ${path}`
    case 'bash': case 'shell': case 'command': return 'Running a command'
    case 'grep': case 'glob': case 'ls': return 'Searching'
    case 'webfetch': case 'websearch': return 'Looking something up'
    case 'task': return 'Starting a helper'
    default: return 'Working'
  }
}

function safeJson(value: string): unknown {
  try {
    return JSON.parse(value)
  } catch {
    return undefined
  }
}
