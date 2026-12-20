/**
 * Coding tools (Claude Code, Codex, ...): the owner's list with sign-in state, plan usage and default model, plus the
 * calls that sign in, set the preferred tool, send work straight to a tool and stop a run. Every call goes through the
 * web app's proxy; no sign-in token ever reaches the browser (the Codex device code is meant to be shown).
 */
import { ApiError, request } from '@/api/client'
import type { ChangedFile, OAISubagent, PlanWindow } from '@/api/types'

const BASE = '/api/agentry/agents/coding-tools'
const SESSIONS = '/api/agentry/agents/sessions'

/** `code`: the person pastes a code back (Claude Code). `device`: the person types a code on the tool's page (Codex). `terminal`: sign in inside a sandbox. */
export type SignInKind = 'code' | 'device' | 'terminal'

export interface CodingTool {
  id: string
  name: string
  signed_in: boolean
  sign_in: SignInKind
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
}

/** Runs through ACP on This computer; not in a sandbox and not for a Kanban card. */
export const isAcp = (tool: Pick<CodingTool, 'protocol'>): boolean => tool.protocol === 'acp'

/** An ACP tool that is not installed here: listed on Connect agents, never offered to run. */
export const isMissingAcp = (tool: Pick<CodingTool, 'protocol' | 'installed'>): boolean => tool.protocol === 'acp' && tool.installed !== true

export interface CodingToolList {
  object: 'list'
  data: CodingTool[]
  /** The tool coding work goes to ("Use for coding"); null when none is signed in. */
  preferred: string | null
  secrets_enabled: boolean
  /** The name and email runs commit as; null when not set. A missing field (older API) counts as null. */
  git?: GitIdentity | null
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

const enc = encodeURIComponent

export const codingTools = {
  list: () => request<CodingToolList>('GET', BASE),
  setPreferred: (preferred: string | null) => request<CodingToolList>('POST', BASE, { preferred }),
  setGit: (git: GitIdentity | null) => request<CodingToolList>('POST', BASE, { git }),
  setModel: (tool: string, model: string | null) => request<CodingTool>('POST', `${BASE}/${enc(tool)}`, { model }),
  startSignIn: (tool: string) => request<SignInStart>('POST', `${BASE}/${enc(tool)}/sign-in`),
  async completeSignIn(tool: string, flow: { id: string; code?: string }): Promise<SignInResult> {
    const answer = await request<CodingTool | { pending: true }>('POST', `${BASE}/${enc(tool)}/sign-in/complete`, flow)
    return 'pending' in answer ? { pending: true } : { tool: answer }
  },
  cancelSignIn: (tool: string, flowId: string) => request<unknown>('DELETE', `${BASE}/${enc(tool)}/sign-in/${enc(flowId)}`),
  signOut: (tool: string) => request<CodingTool>('DELETE', `${BASE}/${enc(tool)}`),
  /** Starts a run in the chat's sandbox without a model turn. Refusals: 409 `sandbox_busy`, `folder_busy`, `needs_sandbox`, `not_installed`, `not_signed_in`, 404 `run_not_found` (the run to continue is gone). */
  run: (sessionId: string, input: { to: string; task: string; newSession?: boolean; continueRun?: string }) =>
    request<OAISubagent>('POST', `${SESSIONS}/${enc(sessionId)}/delegations`, { to: input.to, task: input.task, ...(input.newSession ? { new_session: true } : {}), ...(input.continueRun !== undefined ? { continue: input.continueRun } : {}) }),
  stop: (sessionId: string, subagentId: string) => request<OAISubagent>('POST', `${SESSIONS}/${enc(sessionId)}/subagents/${enc(subagentId)}/stop`),
}

/** The logo slug AppLogo knows for a tool; tools without a logo get a letter avatar. */
export function codingLogo(id: string): string {
  return ({ 'claude-code': 'claude', codex: 'openai', gemini: 'gemini' } as Record<string, string>)[id] ?? id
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
    if (error.code === 'needs_sandbox') return error.message || 'Coding tools need a sandbox or a folder on This computer. Start a chat in one.'
    if (error.code === 'not_signed_in') return 'Sign in to that tool first.'
    if (error.code === 'not_installed') return 'That tool is not installed on this computer.'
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
