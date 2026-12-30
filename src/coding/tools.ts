/**
 * Coding tools (Claude Code, Codex, ...): the owner's list with sign-in state, plan usage and default model, plus the
 * calls that sign in, set the preferred tool, send work straight to a tool and stop a run. Every call goes through the
 * web app's proxy; no sign-in token ever reaches the browser (the Codex device code is meant to be shown).
 */
import { ApiError, request } from '@/api/client'
import type { ChangedFile, OAISubagent, PlanWindow } from '@/api/types'
import type { Brain } from './brain'

const BASE = '/api/agentry/agents/coding-tools'
const SESSIONS = '/api/agentry/agents/sessions'

/** `code`: the person pastes a code back (Claude Code). `device`: the person types a code on the tool's page (Codex). `terminal`: sign in inside a sandbox. `key`: the person gives an API key instead. */
export type SignInKind = 'code' | 'device' | 'terminal' | 'key'

export interface CodingTool {
  id: string
  name: string
  signed_in: boolean
  /** Signed in with the person's own login on this computer (desktop app), for chats that run there. */
  signed_in_here?: boolean
  /** Claude Code on this computer: whether its commands are fenced; `needs` is what to install first on Linux. */
  fence?: { on: boolean; needs?: string[]; blocked?: boolean }
  /** As a chat's brain it needs no sandbox: it works in a locked room of the chat's own. */
  without_sandbox?: boolean
  /** As a chat's or bot's brain it answers in the chat itself, with the tools, apps and skills of that agent or bot. */
  in_chat?: boolean
  sign_in: SignInKind
  /** Whose API keys it takes (with `sign_in: 'key'` the only way in, else instead of the sign-in), and whether a model has to be named with the key. */
  keys?: { env: string; label: string }[]
  needs_model?: boolean
  /** What is saved is an API key, not a sign-in. */
  has_key?: boolean
  /** Its program on the server, where it can be put there; `error` is why the last download failed. */
  server_program?: ServerProgram
  updated_at: number | null
  /** The default model; null is the tool's own. */
  model: string | null
  plan?: PlanWindow[]
  /** Unix seconds when the windows were last seen; null before any run reported. */
  plan_seen_at?: number | null
  /** `acp`: a tool run through the Agent Client Protocol on This computer. It has no sign-in of its own: `signed_in` means installed. Absent for Claude Code and Codex. */
  protocol?: 'acp'
  /** ACP tools: the program was found on the computer's PATH. */
  installed?: boolean
  /** ACP tools: the command that installs it, when the API gives one. */
  install_command?: string
  /** ACP tools: the program to run in a terminal to sign in. */
  command?: string
  /** `custom`: the person's own agent (Add agent), id `custom:<id>`; listed beside the others for `@` and delegation. Absent for the built-in tools. */
  source?: 'custom'
}

/** Runs through ACP on This computer; not in a sandbox and not for a Kanban card. */
export const isAcp = (tool: Pick<CodingTool, 'protocol'>): boolean => tool.protocol === 'acp'

/** An ACP tool that is not installed here: listed on Connect agents, never offered to run. */
export const isMissingAcp = (tool: Pick<CodingTool, 'protocol' | 'installed'>): boolean => tool.protocol === 'acp' && tool.installed !== true

/** `latest` only when it is newer than `version`; `updating` while that one is downloaded. */
export interface ServerProgram { state: 'absent' | 'installing' | 'installed'; error?: string; can_install: boolean; version?: string; latest?: string; updating?: boolean }

export interface CodingToolList {
  object: 'list'
  data: CodingTool[]
  /** The tool coding work goes to ("Use for coding"); null when none is signed in. */
  preferred: string | null
  secrets_enabled: boolean
  /** The name and email runs commit as; null when not set. A missing field (older API) counts as null. */
  git?: GitIdentity | null
  /** Where a new chat or a bot with no brain of its own thinks; null (or absent on an older API) is Agentry's own loop. */
  default_brain?: Brain | null
  /** Whether a run may start in a sandbox that holds Vault secrets (it can read them). Absent on an older API. */
  with_secrets?: boolean
}

export interface GitIdentity {
  name: string
  email: string
}

export interface SignInStart {
  id: string
  url: string
  /** Device flows: the code to type on the page. */
  user_code?: string
}

export type SignInResult = { tool: CodingTool } | { pending: true }

/** A command of an agent's own program: typed as the start of a message, the program does it. `user`: the person's own, on this computer. */
export interface BrainCommand { name: string; description: string; input_hint?: string; source: 'builtin' | 'user' }

const enc = encodeURIComponent

export const codingTools = {
  list: () => request<CodingToolList>('GET', BASE),
  setPreferred: (preferred: string | null) => request<CodingToolList>('POST', BASE, { preferred }),
  setDefaultBrain: (brain: Brain | null) => request<CodingToolList>('POST', BASE, { default_brain: brain }),
  setWithSecrets: (allowed: boolean) => request<CodingToolList>('POST', BASE, { with_secrets: allowed }),
  setGit: (git: GitIdentity | null) => request<CodingToolList>('POST', BASE, { git }),
  setModel: (tool: string, model: string | null) => request<CodingTool>('POST', `${BASE}/${enc(tool)}`, { model }),
  /** The models an agent offers (found by starting it once, without a prompt; kept by the API, `refresh` looks again). Never throws for a tool that fails: `ok` is false with `error`. */
  models: (tool: string, refresh = false) => request<AgentCheck>('POST', `${BASE}/${enc(tool)}/models${refresh ? '?refresh=1' : ''}`),
  /** The commands of the agent's own program (`BrainCommand`); empty when it tells none. */
  commands: (tool: string) => request<{ data: BrainCommand[] }>('GET', `${BASE}/${enc(tool)}/commands`),
  setKey: (tool: string, input: { name: string; key: string; model?: string }) => request<CodingTool>('POST', `${BASE}/${enc(tool)}/key`, input),
  /** Downloads its program to the server; answers at once, the list says when it is there. */
  install: (tool: string) => request<CodingTool>('POST', `${BASE}/${enc(tool)}/install`),
  uninstall: (tool: string) => request<CodingTool>('DELETE', `${BASE}/${enc(tool)}/install`),
  startSignIn: (tool: string) => request<SignInStart>('POST', `${BASE}/${enc(tool)}/sign-in`),
  async completeSignIn(tool: string, flow: { id: string; code?: string }): Promise<SignInResult> {
    const answer = await request<CodingTool | { pending: true }>('POST', `${BASE}/${enc(tool)}/sign-in/complete`, flow)
    return 'pending' in answer ? { pending: true } : { tool: answer }
  },
  cancelSignIn: (tool: string, flowId: string) => request<unknown>('DELETE', `${BASE}/${enc(tool)}/sign-in/${enc(flowId)}`),
  signOut: (tool: string) => request<CodingTool>('DELETE', `${BASE}/${enc(tool)}`),
  /** Starts a run in the chat's sandbox without a model turn. Refusals: 409 `sandbox_busy`, `folder_busy`, `needs_sandbox`, `not_installed`, `not_signed_in`, 404 `run_not_found` (the run to continue is gone). */
  run: (sessionId: string, input: { to: string; task: string; newSession?: boolean; continueRun?: string; /** The tool is the chat's brain: the run is the chat's own reply. */ brain?: boolean }) =>
    request<OAISubagent>('POST', `${SESSIONS}/${enc(sessionId)}/delegations`, { to: input.to, task: input.task, ...(input.newSession ? { new_session: true } : {}), ...(input.brain ? { brain: true } : {}), ...(input.continueRun !== undefined ? { continue: input.continueRun } : {}) }),
  stop: (sessionId: string, subagentId: string) => request<OAISubagent>('POST', `${SESSIONS}/${enc(sessionId)}/subagents/${enc(subagentId)}/stop`),
}

/** A model a harness offers; `blocked` models stay listed with the `reason`. */
export interface HarnessModel {
  id: string
  label: string
  blocked?: boolean
  reason?: string
}

/** How far a model list can be trusted. */
export type ModelsState = 'confirmed' | 'signedOut' | 'timedOut' | 'failed'

/** What can drive a chat: Agentry's own loop (`api`), a coding tool (`coding:<tool>`) or an external agent, outside Agentry (`agent`; its id is the `runs_on` value). */
export interface Harness {
  id: string
  name: string
  kind: 'api' | 'coding' | 'agent'
  description?: string
  /** What an external agent is written with (`langgraph`, `crewai`), when known. */
  framework?: string
  available: boolean
  reason?: string
  where: Array<'desktop' | 'sandbox'>
  models?: HarnessModel[]
  models_state?: ModelsState
  /** The model used when none is chosen, in words, when it is known. */
  default_model?: string
  efforts?: string[]
  install?: { command: string }
  source?: 'preset' | 'custom'
}

/** What a Check of an ACP agent answered. */
export interface AgentCheck {
  ok: boolean
  name?: string
  version?: string
  models?: HarnessModel[]
  models_state?: ModelsState
  /** The model used when none is chosen, in words, when it is known. */
  default_model?: string
  needs_sign_in?: boolean
  error?: string
}

/** The owner's own ACP agent; the API never returns an environment value, only its names. */
export interface CustomAgent {
  id: string
  name: string
  command: string
  args: string[]
  env_names: string[]
  created_at: number
  updated_at: number
  check: (AgentCheck & { at: number }) | null
}

export interface CustomAgentInput {
  name: string
  command: string
  args: string[]
  /** A `null` value keeps the stored value of that name. */
  env: Record<string, string | null>
}

const AGENTS = '/api/agentry/agents/coding-agents'

export const customAgents = {
  list: () => request<{ object: 'list'; data: CustomAgent[]; secrets_enabled: boolean }>('GET', AGENTS),
  create: (input: CustomAgentInput) => request<CustomAgent>('POST', AGENTS, input),
  update: (id: string, input: CustomAgentInput) => request<CustomAgent>('POST', `${AGENTS}/${enc(id)}`, input),
  remove: (id: string) => request<{ id: string; deleted: true }>('DELETE', `${AGENTS}/${enc(id)}`),
  /** Try a saved agent. */
  check: (id: string) => request<AgentCheck>('POST', `${AGENTS}/${enc(id)}/check`),
  /** Try an agent that is not saved yet; `id` lets a `null` env value take the stored one. */
  checkDraft: (input: CustomAgentInput & { id?: string }) => request<AgentCheck>('POST', `${AGENTS}/check`, input),
}

/** The harness list: Agentry and every coding tool, with where each runs and its models. */
export const harnesses = {
  list: (refresh = false) => request<{ object: 'list'; data: Harness[] }>('GET', `/api/agentry/agents/harnesses${refresh ? '?refresh=1' : ''}`),
}

/** The arguments a person types one per line, as a list (empty lines dropped). */
export const argsFromText = (text: string): string[] => text.split('\n').map((line) => line.trim()).filter((line) => line !== '')

/** What a Check says in words: ok with its models, needs a sign-in, or its error. */
export function checkLine(check: AgentCheck): string {
  if (check.ok) {
    const who = [check.name, check.version].filter((part) => part !== undefined && part !== '').join(' ')
    const count = check.models?.length ?? 0
    return `Works${who === '' ? '' : `: ${who}`}${count === 0 ? '' : ` · ${String(count)} model${count === 1 ? '' : 's'}`}`
  }
  if (check.needs_sign_in === true) return check.error ?? 'It needs you to sign in first.'
  return check.error ?? 'It did not work.'
}

/** The logo slug AppLogo knows for a tool; tools without a logo get a letter avatar. */
export function codingLogo(id: string): string {
  return ({ 'claude-code': 'claude', codex: 'codex', gemini: 'gemini' } as Record<string, string>)[id] ?? id
}

/** The reason an API answer gives, or the fallback. */
export function codingProblem(error: unknown, fallback = 'Could not do that. Try again.'): string {
  if (!(error instanceof ApiError)) return fallback
  if (error.code === 'sign_in_in_terminal') return 'Sign in from the Terminal of a sandbox.'
  return error.message || fallback
}

/** Why a direct run was refused, in words. */
export function directRunProblem(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'sandbox_busy') return 'A coding run is still going in this sandbox.'
    if (error.code === 'needs_sandbox') return error.message || 'Agents need a sandbox. Start a chat in one.'
    if (error.code === 'not_signed_in') return 'Sign in to that tool first.'
    if (error.code === 'not_installed') return 'That tool is not installed.'
    if (error.code === 'folder_busy') return 'A coding run is still going in this folder.'
    if (error.code === 'run_not_found') return 'That run can no longer be continued.'
    return error.message
  }
  return 'Could not start the run. Try again.'
}

/** The windows worth showing: those with a share used. A window without one shows nothing. */
export function usedWindows(plan: readonly PlanWindow[] | undefined): PlanWindow[] {
  return (plan ?? []).filter((w) => w.used !== null)
}

/** The window nearest its limit, with `used` known; `undefined` when no window reports one. */
export function fullestWindow(plan: readonly PlanWindow[] | undefined): PlanWindow | undefined {
  return usedWindows(plan).sort((a, b) => (b.used ?? 0) - (a.used ?? 0))[0]
}

/** `62%`, rounded down so 99.6% never reads as 100%. */
export function percent(share: number): string {
  return `${String(Math.floor(Math.min(1, Math.max(0, share)) * 100))}%`
}

/** `15:40` today, with the day when it is not today. */
export function clockOf(seconds: number, now: Date = new Date()): string {
  const at = new Date(seconds * 1000)
  const time = at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })
  return at.toDateString() === now.toDateString() ? time : `${at.toLocaleDateString([], { month: 'short', day: 'numeric' })} ${time}`
}

/** `5-hour 86% used`. */
export function windowUsedText(window: PlanWindow): string {
  return `${window.label} ${percent(window.used ?? 0)} used`
}

/** `5-hour 62% · resets 15:40 · as of 14:05` for a tool's row; `null` when nothing reports a share. */
export function planLine(plan: readonly PlanWindow[] | undefined, seenAt: number | null | undefined, now: Date = new Date()): string | null {
  const windows = usedWindows(plan)
  if (windows.length === 0) return null
  const parts = windows.map((w) => `${w.label} ${percent(w.used ?? 0)}${w.resets_at === null ? '' : ` · resets ${clockOf(w.resets_at, now)}`}`)
  return `${parts.join(' · ')}${seenAt == null ? '' : ` · as of ${clockOf(seenAt, now)}`}`
}

/** From this share used the card warns. */
export const WARN_FROM = 0.8

export function nearLimit(plan: readonly PlanWindow[] | undefined): PlanWindow | undefined {
  const fullest = fullestWindow(plan)
  return fullest !== undefined && (fullest.used ?? 0) >= WARN_FROM ? fullest : undefined
}

/** `3 files +42 −8`; `null` when nothing changed. */
export function changesLine(changes: readonly ChangedFile[] | undefined): string | null {
  if (changes === undefined || changes.length === 0) return null
  const added = changes.reduce((sum, c) => sum + c.added, 0)
  const removed = changes.reduce((sum, c) => sum + c.removed, 0)
  return `${String(changes.length)} file${changes.length === 1 ? '' : 's'} +${String(added)} −${String(removed)}`
}

/** The tools "Hand over all coding" removes from an agent (the API's list): they write files or run commands. */
export const HANDED_OVER_TOOLS: readonly string[] = ['write', 'edit', 'bash', 'workflow', 'sandbox_exec', 'sandbox_push', 'load_workspace_dependencies', 'apply_patch']
