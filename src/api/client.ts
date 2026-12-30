/**
 * Browser API client. Every call goes to the web app's own BFF (`/api/agentry/*`,
 * `/api/models`, `/api/auth/logout`); no Agentry credential is ever in the
 * browser. Each request carries the session's CSRF token, read from
 * `<meta name="agentry-csrf">`, in `x-agentry-csrf`.
 */
import type { ToolBrain } from '@/coding/brain'
import { ALL_FEATURES_ON, parseFeatures, type Features } from '@/features/parse'
import { sessionEnvironment } from '@/ui/sandboxes/format'
import type { LibraryItem } from '@/agents/library/library'
import { isImageType, type UserFile } from '@/chat/attachments'
import type {
  ScreenApps, ScreenState,
  ScreenControl,
  ScreenInput,
  OwnDisplay,
  ScreenSystemInput,
  VaultSecret,
  VaultSource,
  BitwardenConnectInput,
  BitwardenItem,
  McpServerInput,
  McpServerCreateInput,
  McpServerList,
  McpServer,
  McpHttpTransport,
  McpStdioTransport,
  McpTestResult,
  McpCallResult,
  VaultLoginAnswer,
  VaultSecretInput,
  VaultSecretList,
  Problem,
  UsageGroup,
  UsageLimits,
  UsagePrice,
  UsagePriceInput,
  UsageReport,
  AgentLearning,
  LearningUsage,
  LearningActivity,
  SkillVersion,
  AgentNote,
  LearnedSkill,
  AgentSchedule,
  CreateKanbanCardParams,
  KanbanCard,
  Workflow,
  WorkflowDetail,
  WorkflowGraph,
  WorkflowListEntry,
  WorkflowRun,
  WorkflowRunDetail,
  WorkflowAppAction,
  WorkflowFile,
  Addon,
  SandboxServiceList, OwnComputerList,
  VoiceState, VoiceWord, Snooze, ComputerCode, ElsewhereSandbox,
  SandboxServiceTest,
  WorkflowStep,
  WorkflowVersion,
  MoveKanbanCardParams,
  SendBackKanbanResult,
  UpdateKanbanCardParams,
  OAIJob,
  ComputerSkill, InstalledSkill,
  EnvironmentSkill,
  SkillManifest,
  SkillView,
  OAIFileObject,
  AgentCommandList,
  AgentSkillList,
  CommandRunResponse,
  SessionArtifactList,
  CreatedSessionApp, SessionApp, SessionAppList, SessionDeliverableList,
  TurnChangeDiff,
  TurnChanges,
  RewindChoice,
  RewindPreview,
  TurnChangesListEntry,
  CreateScheduleParams,
  CreateTemplateParams,
  EnvironmentFile,
  EnvironmentFolderList,
  EnvironmentPortList,
  SandboxEnvironment,
  EnvironmentSnapshot,
  NetworkLogList,
  SnapshotLevel,
  SandboxPage,
  SandboxProvider,
  Me,
  StorageReport,
  StorageClearResult,
  AutoDelete,
  AutoDeleteDays,
  HealthReport,
  LogLevel,
  LogPage,
  LogSettings,
  TracingSettings,
  TracingInput,
  TracingTest,
  MetricsSettings,
  Machine,
  MachineInput,
  MachineTest,
  MachineUpdate,
  SandboxLimits,
  DesktopBrowserId, DesktopOptions, DesktopSettings, LimitValues,
  SandboxRuntimes,
  SandboxTemplate,
  CreateSessionParams,
  OAIProject,
  AppToolList,
  AppActionList,
  AppToolEntry,
  CreateProjectParams,
  UpdateProjectParams,
  ProjectFile,
  ApprovalMode,
  OAIAgentSession,
  OAIInputEvent,
  AgentImportResult,
  LibraryCandidate,
  LibrarySource,
  CreateAgentParams,
  HostToolInfo,
  OAIAgent,
  AgentPreset,
  AgentToolsReport,
  PresetParams,
  ToolGroupInfo,
  OAIListResponse,
  OAISubagent,
  OAITurn,
  ReasoningEffort,
  ScheduleRunList,
  ScheduleStatus,
  StoredSessionItem,
  UpdateAgentParams,
  UpdateScheduleParams,
  Bot,
  BotList,
  FoundChat,
  BotComputerList,
  BotReplayList,
  ReplayStepList,
  NotificationSettings,
  NotificationSettingsPatch,
  PublishDestinationList,
  PublishedDomain,
  PublishedSiteList,
  PublishDestination,
  PublishSiteResult,
  CreateBotParams,
  UpdateBotParams,
  Room,
  RoomList,
  RoomMessageList,
  RoomMessageResult,
  RoomPage, RoomScreen, SideModel,
  RoomStopResult,
  CreateRoomParams,
  BotDepartment,
  BotDepartmentList,
  ChannelCatalog,
  ChannelConfigList,
  ChannelBindingList,
  ChannelPairCode,
  ModelKind,
  ModelOption,
  ModelCheck, ModelProviderInput, ModelProviderList
} from './types'
import type { BrowserControlGrant, BrowserInputEvent } from '@/chat/browser-input'

export const CSRF_HEADER = 'x-agentry-csrf'
/** How long a message may wait for an answer: over the API's own limit for starting a chat (200 s), so its reason is shown. */
export const SEND_LIMIT_MS = 240_000
/** How long Stop and a project's deletion may take before the person is told. */
const ACTION_LIMIT_MS = 30_000
const AGENTRY = '/api/agentry'
const workflowPath = (id: string): string => `${AGENTRY}/agents/workflows/${encodeURIComponent(id)}`
const TITLE_MAX = 80
const ITEMS_PAGE = 100

/** Model and reasoning effort changed for the next message; absent fields keep the session's. */
export interface SettingsChange {
  model?: string
  /** `null` clears the stored effort back to the agent's default (Auto). */
  effort?: ReasoningEffort | null
}

/** Agentry's answer when a model or effort change cannot reach the running agent. */
export const SETTING_NOT_LIVE = 'session_setting_not_live'

/** A non-2xx answer from the BFF or Agentry. `status === 401` means signed out: send the user to `/login`. */
/** The last part of a folder path, for the environment's name (either separator). */
const folderName = (path: string): string => path.replace(/[\\/]+$/u, '').split(/[\\/]/u).pop() ?? path

export class ApiError extends Error {
  readonly status: number
  readonly code: string
  /** The files a `files_changed` refusal is about. */
  readonly files: string[]
  /** On a `files_changed` Undo: how many answers one Undo would cover, when only later ones changed them again. */
  readonly answers: number

  constructor(status: number, code: string, message: string, files: string[] = [], answers = 0) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.files = files
    this.answers = answers
  }
}

/** The person took a message back before it was sent: nothing to report. */
export function isCancelledSend(error: unknown): boolean {
  return error instanceof ApiError && (error.code === 'aborted' || error.code === 'message_cancelled')
}

/** The API refused a turn because a spending limit is reached (429 `usage_limit_reached`). */
export function isUsageLimit(error: unknown): boolean {
  return error instanceof ApiError && error.status === 429 && error.code === 'usage_limit_reached'
}

export function isSignedOut(error: unknown): boolean {
  return error instanceof ApiError && error.status === 401
}

/** The CSRF token the guarded layout renders; empty when absent (the BFF then answers 403). */
export function csrfToken(): string {
  if (typeof document === 'undefined') return ''
  return document.querySelector('meta[name="agentry-csrf"]')?.getAttribute('content') ?? ''
}

/** `?session_id=<id>`, or nothing without an id. */
function sessionQuery(sessionId: string | undefined): string {
  return sessionId ? `?session_id=${encodeURIComponent(sessionId)}` : ''
}

function seg(id: string): string {
  return encodeURIComponent(id)
}

async function toError(res: Response): Promise<ApiError> {
  let code = `http_${res.status}`
  let message = res.statusText || `Request failed (${res.status})`
  let files: string[] = []
  let answers = 0
  try {
    const body = (await res.json()) as { error?: unknown }
    if (typeof body.error === 'string') {
      code = body.error
      message = body.error
    } else if (body.error && typeof body.error === 'object') {
      const err = body.error as { code?: unknown; type?: unknown; message?: unknown; files?: unknown; answers?: unknown }
      if (Array.isArray(err.files)) files = err.files.filter((f): f is string => typeof f === 'string')
      if (typeof err.answers === 'number') answers = err.answers
      if (typeof err.code === 'string') code = err.code
      else if (typeof err.type === 'string') code = err.type
      if (typeof err.message === 'string') message = err.message
    }
  } catch {
    // Not JSON: keep the status-based code.
  }
  return new ApiError(res.status, code, message, files, answers)
}

const READ_MS = 60_000

/** Sends a request to the BFF and parses the JSON answer (`undefined` for an empty body). */
export async function request<T>(method: string, url: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const headers: Record<string, string> = { accept: 'application/json', [CSRF_HEADER]: csrfToken() }
  if (body !== undefined) headers['content-type'] = 'application/json'
  let res: Response
  // A read that lost its connection must not hang on: polls would pile up behind it until the page is loaded again.
  const isRead = method === 'GET' && typeof AbortSignal.any === 'function'
  const until = isRead ? AbortSignal.any([AbortSignal.timeout(READ_MS), ...(signal ? [signal] : [])]) : signal
  try {
    res = await fetch(url, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'same-origin',
      cache: 'no-store',
      ...(until ? { signal: until } : {}),
    })
  } catch (error) {
    if (signal?.aborted) throw new ApiError(0, 'aborted', 'Request cancelled')
    throw new ApiError(0, 'network_error', error instanceof Error ? error.message : 'Network error')
  }
  if (!res.ok) throw await toError(res)
  const text = await res.text()
  return (text ? JSON.parse(text) : undefined) as T
}

/**
 * `call` with a time limit, for a request the page waits on: without one, a request that never gets a connection or an
 * answer locks what waits for it. Ends as `timeout` after `ms`, or as `aborted` when `signal` cancels it.
 */
async function limited<T>(ms: number, call: (signal: AbortSignal) => Promise<T>, signal?: AbortSignal): Promise<T> {
  const control = new AbortController()
  const cancel = () => control.abort()
  let late = false
  const timer = setTimeout(() => {
    late = true
    control.abort()
  }, ms)
  if (signal?.aborted) cancel()
  signal?.addEventListener('abort', cancel, { once: true })
  try {
    return await call(control.signal)
  } catch (error) {
    if (late) throw new ApiError(0, 'timeout', 'Agentry did not answer in time. Try again.')
    throw error
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', cancel)
  }
}

/** Message content: the text (when there is any), then one part per staged file. */
function contentParts(text: string, files: UserFile[] = []): Array<{ type: string; text?: string; file_id?: string }> {
  return [
    ...(text ? [{ type: 'input_text', text }] : []),
    ...files.flatMap((file) => (file.id ? [{ type: isImageType(file.mediaType) ? 'input_image' : 'input_file', file_id: file.id }] : [])),
  ]
}

/** Uploads one file (multipart) and reports progress in `0..1`; aborting `signal` cancels it. */
function uploadFile(file: File, onProgress: (fraction: number) => void, signal?: AbortSignal): Promise<OAIFileObject> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', `${AGENTRY}/agents/files`)
    xhr.setRequestHeader('accept', 'application/json')
    xhr.setRequestHeader(CSRF_HEADER, csrfToken())
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(event.loaded / event.total)
    }
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) return resolve(JSON.parse(xhr.responseText) as OAIFileObject)
      toError(new Response(xhr.responseText, { status: xhr.status })).then(reject, reject)
    }
    xhr.onerror = () => reject(new ApiError(0, 'network_error', 'Network error'))
    xhr.onabort = () => reject(new ApiError(0, 'aborted', 'Upload cancelled'))
    signal?.addEventListener('abort', () => xhr.abort(), { once: true })
    const form = new FormData()
    form.append('purpose', 'user_data')
    form.append('file', file, file.name)
    xhr.send(form)
  })
}

function postEvents(id: string, events: OAIInputEvent[], signal?: AbortSignal): Promise<void> {
  return request<unknown>('POST', `${AGENTRY}/agents/sessions/${seg(id)}/events`, { events }, signal).then(() => undefined)
}

/** Session metadata key that marks a starred chat (value `"true"`). */
export const STARRED_KEY = 'starred'

/** `current` with `patch` applied: a string sets a key, `null` removes it. Never mutates `current`. */
export function mergeMetadata(
  current: Record<string, string> | null | undefined,
  patch: Record<string, string | null>,
): Record<string, string> {
  const next: Record<string, string> = { ...current }
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) delete next[key]
    else next[key] = value
  }
  return next
}

export function titleFrom(text: string): string {
  const line = text.trim().split(/\s+/).join(' ')
  return line.length > TITLE_MAX ? `${line.slice(0, TITLE_MAX - 1)}…` : line
}

/** Every row of a cursor-paged list, oldest first (follows `has_more`), or only the rows after `from`. */
async function listAll<T extends { id: string }>(url: string, from?: string): Promise<T[]> {
  const all: T[] = []
  let after: string | null = from ?? null
  for (;;) {
    const params = new URLSearchParams({ limit: String(ITEMS_PAGE) })
    if (after) params.set('after', after)
    const page: OAIListResponse<T> = await request('GET', `${url}?${params}`)
    all.push(...page.data)
    if (!page.has_more || !page.last_id || page.last_id === after) return all
    after = page.last_id
  }
}

export const api = {
  /** Which optional parts the API has on; never throws, all on when it cannot say. */
  async getFeatures(): Promise<Features> {
    try {
      return parseFeatures(await request('GET', `${AGENTRY}/agents/features`))
    } catch {
      return ALL_FEATURES_ON
    }
  },

  listSessions(q: { after?: string; limit?: number; metadata?: Record<string, string>; projectId?: string } = {}): Promise<OAIListResponse<OAIAgentSession>> {
    const params = new URLSearchParams()
    if (q.after) params.set('after', q.after)
    if (q.limit !== undefined) params.set('limit', String(q.limit))
    if (q.projectId) params.set('project_id', q.projectId)
    for (const [key, value] of Object.entries(q.metadata ?? {})) params.set(`metadata[${key}]`, value)
    const query = params.size > 0 ? `?${params}` : ''
    return request('GET', `${AGENTRY}/agents/sessions${query}`)
  },

  /** Chats with these words in their title or in a message, bots' chats too; `steps` also looks in what the agents did. */
  searchChats(q: string, steps = false): Promise<{ data: FoundChat[] }> {
    return request('GET', `${AGENTRY}/agents/search?${new URLSearchParams({ q: q.slice(0, 200), ...(steps ? { steps: 'true' } : {}) })}`)
  },

  getSession(id: string): Promise<OAIAgentSession> {
    return request('GET', `${AGENTRY}/agents/sessions/${seg(id)}`)
  },

  /** Starts a session with the first message (and `agent.reasoning.effort` when given); the title (session metadata) comes from that message. */
  createSession(input: { text: string; /** Names the chat when there is no text (a direct coding run starts without a model turn). */ title?: string; /** Absent with `runsOn` absent: where the saved agent runs, else the owner's default. */ model?: string | null; /** The agent outside Agentry that answers; null is Agentry's own loop, for a saved agent that runs outside. */ runsOn?: string | null; /** An agent that Agentry runs (Claude Code) answers this chat, or null for Agentry's own loop; absent follows the default. */ brain?: ToolBrain | null; effort?: ReasoningEffort; files?: UserFile[]; agentId?: string; environmentId?: string; directory?: string; projectId?: string }, signal?: AbortSignal): Promise<OAIAgentSession> {
    const body: CreateSessionParams = {
      ...(input.projectId ? { project_id: input.projectId } : {}),
      ...(input.agentId ? { agent_id: input.agentId } : {}),
      agent: { ...(input.model === undefined ? {} : { model: input.model }), ...(input.runsOn === undefined ? {} : { runs_on: input.runsOn }), ...(input.brain === undefined ? {} : { brain: input.brain }), ...(input.effort ? { reasoning: { effort: input.effort } } : {}),
        // A chat without an agent of its own may use the person's computers; Agentry asks before the first use in each chat.
        ...(input.agentId || input.runsOn ? {} : { computers: 'use' as const }) },
      // An environment id, or `new:` / `new:<template id>` for a fresh sandbox that belongs to this chat.
      // `directory` is a starting folder inside an existing environment's workspace (from a Project).
      ...(sessionEnvironment(input.environmentId ?? '') ? { environment: { ...sessionEnvironment(input.environmentId ?? ''), ...(input.directory ? { directory: input.directory } : {}) } } : {}),
      // No text and no files: the chat starts idle, without a model turn.
      ...(input.text === '' && !input.files?.length ? {} : { input: input.files?.length ? [{ role: 'user', content: contentParts(input.text, input.files) }] : input.text }),
      metadata: { title: titleFrom(input.text || input.title || input.files?.[0]?.name || '') },
    }
    return limited(SEND_LIMIT_MS, (limit) => request('POST', `${AGENTRY}/agents/sessions`, body, limit), signal)
  },

  /**
   * Sends a follow-up message. `change` carries only the settings the user
   * changed; Agentry applies them before queueing the message, and answers 409
   * `session_setting_not_live` (queueing nothing) when it cannot.
   */
  sendMessage(id: string, text: string, change: SettingsChange = {}, files?: UserFile[], signal?: AbortSignal, rewind?: RewindChoice & { item_id: string }): Promise<void> {
    return limited(SEND_LIMIT_MS, (limit) => postEvents(id, [
      {
        type: 'agent.session.input.message',
        input: [{ role: 'user', content: contentParts(text, files) }],
        ...(change.model ? { model: change.model } : {}),
        ...(change.effort !== undefined ? { reasoning: { effort: change.effort } } : {}),
        ...(rewind === undefined ? {} : { rewind }),
      },
    ], limit), signal)
  },

  uploadFile,

  /** Your installed skills, optionally only the library or one agent's. */
  listInstalledSkills(scope?: 'library' | 'agent' | { scope: 'project'; projectId: string }, agentId?: string): Promise<InstalledSkill[]> {
    const params = new URLSearchParams(
      typeof scope === 'object' ? { scope: scope.scope, project_id: scope.projectId } : { ...(scope ? { scope } : {}), ...(agentId ? { agent_id: agentId } : {}) },
    )
    return request<{ data: InstalledSkill[] }>('GET', `${AGENTRY}/agents/skills/installed${params.size > 0 ? `?${params}` : ''}`).then((r) => r.data)
  },

  /** A skill's files and SKILL.md by name (your installed skills and Agentry built-ins). */
  viewSkill(name: string): Promise<SkillView> {
    return request('GET', `${AGENTRY}/agents/skills/view/${seg(name)}`)
  },

  /** One skill file as text. */
  readSkillFile(name: string, path: string): Promise<{ path: string; bytes: number; content: string }> {
    return request('GET', `${AGENTRY}/agents/skills/view/${seg(name)}/files/${path.split('/').map(encodeURIComponent).join('/')}`)
  },

  /** The skills in a sandbox's `.agents/skills`; `unavailable` when the sandbox cannot be read. */
  listEnvironmentSkills(environmentId: string): Promise<{ data: EnvironmentSkill[]; unavailable?: boolean }> {
    return request('GET', `${AGENTRY}/agents/environments/${seg(environmentId)}/skills`)
  },

  /** One sandbox skill's files and SKILL.md. */
  viewEnvironmentSkill(environmentId: string, name: string): Promise<SkillView> {
    return request('GET', `${AGENTRY}/agents/environments/${seg(environmentId)}/skills/${seg(name)}`)
  },

  /** One sandbox skill file as text. */
  readEnvironmentSkillFile(environmentId: string, name: string, path: string): Promise<{ path: string; bytes: number; content: string }> {
    return request('GET', `${AGENTRY}/agents/environments/${seg(environmentId)}/skills/${seg(name)}/files/${path.split('/').map(encodeURIComponent).join('/')}`)
  },

  getSkill(id: string): Promise<SkillManifest> {
    return request('GET', `${AGENTRY}/agents/skills/${seg(id)}`)
  },

  /** Uploads a skill .zip for review. */
  async uploadSkill(file: File, scope: 'library' | 'agent' | 'project', agentId?: string, projectId?: string): Promise<InstalledSkill> {
    const form = new FormData()
    form.append('scope', scope)
    if (agentId) form.append('agent_id', agentId)
    if (projectId) form.append('project_id', projectId)
    form.append('file', file, file.name)
    const res = await fetch(`${AGENTRY}/agents/skills`, { method: 'POST', body: form, headers: { accept: 'application/json', [CSRF_HEADER]: csrfToken() }, credentials: 'same-origin' })
    if (!res.ok) throw await toError(res)
    return (await res.json()) as InstalledSkill
  },

  /** Writes a one-file skill; it is active at once. */
  createSkill(input: { name: string; description: string; body: string; scope: 'library' | 'agent' | 'project'; agentId?: string; projectId?: string }): Promise<InstalledSkill> {
    const { agentId, projectId, ...rest } = input
    return request('POST', `${AGENTRY}/agents/skills`, { ...rest, ...(agentId ? { agent_id: agentId } : {}), ...(projectId ? { project_id: projectId } : {}) })
  },

  /** Imports a public GitHub folder for review. */
  importSkill(input: { repo: string; path: string; ref?: string; scope: 'library' | 'agent' | 'project'; agentId?: string; projectId?: string }): Promise<InstalledSkill> {
    const { agentId, projectId, ref, ...rest } = input
    return request('POST', `${AGENTRY}/agents/skills/import`, { ...rest, ...(ref ? { ref } : {}), ...(agentId ? { agent_id: agentId } : {}), ...(projectId ? { project_id: projectId } : {}) })
  },

  /** The person's own skills where Agentry runs on their computer; empty anywhere else. */
  computerSkills(): Promise<ComputerSkill[]> {
    return request<{ data: ComputerSkill[] }>('GET', `${AGENTRY}/agents/skills/computer`).then((r) => r.data)
  },

  addComputerSkill(name: string): Promise<InstalledSkill> {
    return request('POST', `${AGENTRY}/agents/skills/computer/${seg(name)}`, {})
  },

  activateSkill(id: string): Promise<InstalledSkill> {
    return request('POST', `${AGENTRY}/agents/skills/${seg(id)}/activate`, {})
  },

  /** Re-imports a GitHub skill; changed content returns it to review. */
  updateSkill(id: string): Promise<InstalledSkill> {
    return request('POST', `${AGENTRY}/agents/skills/${seg(id)}/update`, {})
  },

  editSkill(id: string, input: { description?: string; body?: string }): Promise<InstalledSkill> {
    return request('POST', `${AGENTRY}/agents/skills/${seg(id)}`, input)
  },

  deleteSkill(id: string): Promise<void> {
    return request<unknown>('DELETE', `${AGENTRY}/agents/skills/${seg(id)}`).then(() => undefined)
  },

  /** Removes a staged file (a removed attachment card). */
  deleteFile(id: string): Promise<void> {
    return request<unknown>('DELETE', `${AGENTRY}/agents/files/${seg(id)}`).then(() => undefined)
  },

  cancel(id: string): Promise<void> {
    return limited(ACTION_LIMIT_MS, (limit) => postEvents(id, [{ type: 'agent.session.input.cancel' }], limit))
  },

  answerAction(
    id: string,
    actionId: string,
    answer: { decision: 'approve' | 'deny' | 'answer'; payload?: unknown; remember?: boolean },
  ): Promise<void> {
    return postEvents(id, [
      {
        type: 'agent.session.input.approval_response',
        id: actionId,
        decision: answer.decision,
        ...(answer.payload === undefined ? {} : { payload: answer.payload }),
        ...(answer.remember === true ? { remember: true } : {}),
      },
    ])
  },

  /** Changes this chat's approval level; `null` goes back to the agent's or bot's. Returns the session. */
  setSessionApprovalMode(id: string, approvalMode: ApprovalMode | null): Promise<OAIAgentSession> {
    return request('POST', `${AGENTRY}/agents/sessions/${seg(id)}/approval_mode`, { approval_mode: approvalMode })
  },

  /**
   * Changes some session metadata keys (a string sets one, `null` removes it)
   * with `metadata_merge`, which Agentry applies atomically, so concurrent
   * writers of other keys are not lost. Returns the map saved.
   */
  async updateMetadata(id: string, patch: Record<string, string | null>): Promise<Record<string, string>> {
    const saved = await request<OAIAgentSession>('POST', `${AGENTRY}/agents/sessions/${seg(id)}`, { metadata_merge: patch })
    return { ...saved.metadata }
  },

  /** Sets the chat's title; returns the whole metadata map saved. */
  renameSession(id: string, title: string): Promise<Record<string, string>> {
    return api.updateMetadata(id, { title })
  },

  /** Stars (`metadata.starred = "true"`) or unstars (key removed) a chat; returns the map saved. */
  setStarred(id: string, starred: boolean): Promise<Record<string, string>> {
    return api.updateMetadata(id, { [STARRED_KEY]: starred ? 'true' : null })
  },

  async deleteSession(id: string): Promise<void> {
    // Its running work is stopped first, which can take a while.
    await limited(2 * ACTION_LIMIT_MS, (limit) => request('DELETE', `${AGENTRY}/agents/sessions/${seg(id)}`, undefined, limit))
  },

  /** Moves a chat into a Project, or to Unfiled with `null`. */
  setSessionProject(id: string, projectId: string | null): Promise<OAIAgentSession> {
    return request('POST', `${AGENTRY}/agents/sessions/${seg(id)}`, { project_id: projectId })
  },
  /** Another brain for a chat, from its next message; refused (`model_switch_unsupported`) where that agent cannot answer in the chat itself. */
  setChatBrain(id: string, brain: ToolBrain | null): Promise<OAIAgentSession> {
    return request('POST', `${AGENTRY}/agents/sessions/${seg(id)}`, { agent: { brain } })
  },

  /**
   * Every saved item, oldest first (follows `has_more`). With `after` (an item
   * id), only the items saved after it: the log is append-only.
   */
  items(id: string, after?: string): Promise<StoredSessionItem[]> {
    return listAll(`${AGENTRY}/agents/sessions/${seg(id)}/items`, after)
  },

  /** The `limit` newest turns of the session, oldest first (one request). */
  async recentTurns(id: string, limit: number): Promise<OAITurn[]> {
    const params = new URLSearchParams({ order: 'desc', limit: String(limit) })
    const page = await request<OAIListResponse<OAITurn>>('GET', `${AGENTRY}/agents/sessions/${seg(id)}/turns?${params}`)
    return page.data.slice().reverse()
  },

  /** Every turn of the session, oldest first (follows `has_more`). */
  turns(id: string): Promise<OAITurn[]> {
    return listAll(`${AGENTRY}/agents/sessions/${seg(id)}/turns`)
  },

  /** The subagents this session's turns delegated to. */
  async subagents(id: string): Promise<OAISubagent[]> {
    const page = await request<OAIListResponse<OAISubagent>>('GET', `${AGENTRY}/agents/sessions/${seg(id)}/subagents`)
    return page.data
  },

  /** The session's background jobs, oldest first, each with the newest 16 KiB of output. */
  async jobs(id: string): Promise<OAIJob[]> {
    const page = await request<OAIListResponse<OAIJob>>('GET', `${AGENTRY}/agents/sessions/${seg(id)}/jobs`)
    return page.data
  },

  /** One background job with the newest 64 KiB of output. */
  job(id: string, jobId: string, signal?: AbortSignal): Promise<OAIJob> {
    return request<OAIJob>('GET', `${AGENTRY}/agents/sessions/${seg(id)}/jobs/${seg(jobId)}`, undefined, signal)
  },

  /** Stops a background job; a finished one answers `already_finished`. */
  killJob(id: string, jobId: string): Promise<{ outcome: 'cancellation_requested' | 'already_finished'; job: OAIJob }> {
    return request('POST', `${AGENTRY}/agents/sessions/${seg(id)}/jobs/${seg(jobId)}/kill`, {})
  },

  /** One subagent's turns (its status and timing). */
  async subagentTurns(id: string, subagentId: string): Promise<OAITurn[]> {
    const page = await request<OAIListResponse<OAITurn>>('GET', `${AGENTRY}/agents/sessions/${seg(id)}/subagents/${seg(subagentId)}/turns`)
    return page.data
  },

  /** Every item a subagent saved, oldest first (each carries `subagent_id`). */
  subagentItems(id: string, subagentId: string): Promise<StoredSessionItem[]> {
    return listAll(`${AGENTRY}/agents/sessions/${seg(id)}/subagents/${seg(subagentId)}/items`)
  },

  /** Computers paired with this one (the desktop app's "Let my other computers connect"). */
  async listDevices(): Promise<Array<{ id: string; name: string; createdAt: string; lastSeenAt: string | null }>> {
    return (await request<{ data: Array<{ id: string; name: string; createdAt: string; lastSeenAt: string | null }> }>('GET', `${AGENTRY}/agents/devices`)).data
  },

  /** A one-time code for another computer to pair with. */
  createPairingCode(): Promise<{ code: string; expiresAt: string }> {
    return request('POST', `${AGENTRY}/agents/devices/pairing`, {})
  },

  /** Signs a paired computer out. */
  deleteDevice(id: string): Promise<void> {
    return request('DELETE', `${AGENTRY}/agents/devices/${seg(id)}`)
  },

  /** Model providers this server has, and the ones that can be added. */
  listModelProviders(): Promise<ModelProviderList> {
    return request('GET', `${AGENTRY}/agents/model-providers`)
  },

  saveModelProvider(id: string, input: ModelProviderInput & { models: string[]; kinds?: Record<string, ModelKind>; images?: string[]; no_images?: string[] }): Promise<void> {
    return request('POST', `${AGENTRY}/agents/model-providers/${seg(id)}`, input)
  },

  deleteModelProvider(id: string): Promise<void> {
    return request('DELETE', `${AGENTRY}/agents/model-providers/${seg(id)}`)
  },

  /** Tries a saved model with text, an image and a tool call; one that sees images is saved as such. */
  checkProviderModel(id: string, model: string): Promise<ModelCheck> {
    return request('POST', `${AGENTRY}/agents/model-providers/${seg(id)}/check`, { model })
  },

  /** The model for chat titles and learning. */
  sideModel(): Promise<SideModel> {
    return request('GET', `${AGENTRY}/agents/side-model`)
  },

  /** Choose it (admin); null: each chat's own model. */
  setSideModel(model: string | null): Promise<SideModel> {
    return request('POST', `${AGENTRY}/agents/side-model`, { model })
  },

  /** Model ids a provider offers. */
  async discoverProviderModels(id: string, input: ModelProviderInput): Promise<string[]> {
    const body = await request<{ data: Array<{ id: string }> }>('POST', `${AGENTRY}/agents/model-providers/${seg(id)}/discover`, input)
    return body.data.map((model) => model.id)
  },

  /** Offered models: the configured list, the providers' chosen models, then those of the user's saved agents. */
  async models(kinds?: ModelKind[]): Promise<ModelOption[]> {
    const body = await request<{ models: ModelOption[] }>('GET', kinds === undefined ? '/api/models' : `/api/models?kinds=${kinds.join(',')}`)
    return body.models
  },

  /** The skills Agentry can use (the composer's `/` menu); with `sessionId`, that chat's. */
  listSkills(sessionId?: string): Promise<AgentSkillList> {
    return request('GET', `${AGENTRY}/agents/skills${sessionQuery(sessionId)}`)
  },

  /** The Host slash commands of a chat (the composer's `/` menu); empty without `sessionId`. */
  listCommands(sessionId?: string): Promise<AgentCommandList> {
    return request('GET', `${AGENTRY}/agents/commands${sessionQuery(sessionId)}`)
  },

  /** Runs one Host slash command in a chat, outside any turn. 409 `session_busy` while a turn runs. */
  runCommand(sessionId: string, name: string, input?: string): Promise<CommandRunResponse> {
    return request('POST', `${AGENTRY}/agents/sessions/${seg(sessionId)}/commands/${seg(name)}`, input ? { input } : {})
  },

  /** Files the agent delivered with `present` in one chat (`GET /v1/agents/sessions/{id}/deliverables`). */
  listSessionDeliverables(id: string, signal?: AbortSignal): Promise<SessionDeliverableList> {
    return request('GET', `${AGENTRY}/agents/sessions/${seg(id)}/deliverables`, undefined, signal)
  },

  /** The mini apps, slides and web pages made in one chat (`GET /v1/agents/sessions/{id}/apps`). */
  listSessionApps(id: string, signal?: AbortSignal): Promise<SessionAppList> {
    return request('GET', `${AGENTRY}/agents/sessions/${seg(id)}/apps`, undefined, signal)
  },

  /** Makes an app by hand (a blank document or spreadsheet) in a chat, with no model turn (`POST /v1/agents/sessions/{id}/apps`). */
  createSessionApp(id: string, body: { title: string; kind: 'doc' | 'sheet' | 'deck'; html: string }): Promise<CreatedSessionApp> {
    return request('POST', `${AGENTRY}/agents/sessions/${seg(id)}/apps`, body)
  },

  /** Saves a person's edit of an app as its newest version; 409 `app_changed` when `baseUpdatedAt` is no longer current. */
  saveSessionApp(id: string, appId: string, html: string, baseUpdatedAt: number): Promise<SessionApp> {
    return request('PUT', `${AGENTRY}/agents/sessions/${seg(id)}/apps/${seg(appId)}`, { html, base_updated_at: baseUpdatedAt })
  },

  /** The file behind a sheet that shows only its first rows, or null. */
  sheetData(id: string, appId: string, signal?: AbortSignal): Promise<{ data: { name: string; rows: number } | null }> {
    return request('GET', `${AGENTRY}/agents/sessions/${seg(id)}/apps/${seg(appId)}/data`, undefined, signal)
  },

  /** Keeps the whole of a file too large for a sheet beside that sheet, for the agent to compute on. */
  async saveSheetData(id: string, appId: string, file: { name: string; rows: number; csv: string }): Promise<void> {
    const query = new URLSearchParams({ name: file.name, rows: String(file.rows) })
    const res = await fetch(`${AGENTRY}/agents/sessions/${seg(id)}/apps/${seg(appId)}/data?${query.toString()}`, {
      method: 'PUT',
      headers: { accept: 'application/json', 'content-type': 'text/csv', [CSRF_HEADER]: csrfToken() },
      body: file.csv,
      credentials: 'same-origin',
    })
    if (!res.ok) throw await toError(res)
  },

  /** Makes a file at the top of a chat's workspace; a taken name gets a number. Returns the name it got. */
  async createWorkspaceFile(id: string, name: string, bytes: Blob): Promise<string> {
    const dot = name.lastIndexOf('.')
    for (let n = 1; ; n++) {
      const file = n === 1 ? name : dot > 0 ? `${name.slice(0, dot)}-${String(n)}${name.slice(dot)}` : `${name}-${String(n)}`
      const res = await fetch(`${AGENTRY}/agents/sessions/${seg(id)}/artifacts/${encodeURIComponent(file)}?base=new`, {
        method: 'PUT',
        headers: { accept: 'application/json', 'content-type': 'application/octet-stream', [CSRF_HEADER]: csrfToken() },
        body: bytes,
        credentials: 'same-origin',
      })
      if (res.ok) return file
      if (res.status !== 409 || n >= 20) throw await toError(res)
    }
  },

  /** Puts an app online (`html` is the whole page); 409 `no_host` when the destination is not set up. */
  publishSessionApp(id: string, appId: string, body: { destination: PublishDestination; name: string; html: string }): Promise<PublishSiteResult> {
    return request('POST', `${AGENTRY}/agents/sessions/${seg(id)}/apps/${seg(appId)}/publish`, body)
  },

  /** Turns of a chat that changed files, newest first. */
  sessionChanges(id: string, signal?: AbortSignal): Promise<{ object: 'list'; data: TurnChangesListEntry[] }> {
    return request('GET', `${AGENTRY}/agents/sessions/${seg(id)}/changes`, undefined, signal)
  },

  /** The files one turn changed. */
  turnChanges(id: string, turnId: string, signal?: AbortSignal): Promise<TurnChanges> {
    return request('GET', `${AGENTRY}/agents/sessions/${seg(id)}/turns/${seg(turnId)}/changes`, undefined, signal)
  },

  /** What editing the message `itemId` would take back. */
  rewindPreview(id: string, itemId: string): Promise<RewindPreview> {
    return request('GET', `${AGENTRY}/agents/sessions/${seg(id)}/rewind?item_id=${encodeURIComponent(itemId)}`)
  },

  /** Puts a turn's files back (`undo`) or brings the answer's again (`redo`); 409 `files_changed` without `force`. */
  restoreTurnChanges(id: string, turnId: string, direction: 'undo' | 'redo', force = false, later = false): Promise<TurnChanges> {
    return request('POST', `${AGENTRY}/agents/sessions/${seg(id)}/turns/${seg(turnId)}/changes/${direction}`, { force, ...(later ? { later } : {}) })
  },

  /** One changed file's diff. */
  turnChangeDiff(id: string, turnId: string, index: number, signal?: AbortSignal): Promise<TurnChangeDiff> {
    return request('GET', `${AGENTRY}/agents/sessions/${seg(id)}/turns/${seg(turnId)}/changes/${String(index)}`, undefined, signal)
  },

  /** Sandbox providers and what each supports. */
  listSandboxProviders(): Promise<SandboxPage<SandboxProvider>> {
    return request('GET', `${AGENTRY}/agents/environments/providers`)
  },
  voice(): Promise<VoiceState> {
    return request('GET', `${AGENTRY}/agents/voice`)
  },
  chooseVoicePlace(place: VoiceState['place']): Promise<VoiceState> {
    return request('POST', `${AGENTRY}/agents/voice`, { place })
  },
  /** Downloads the speech model; `voice()` says how far it is. */
  setUpVoice(): Promise<VoiceState> {
    return request('POST', `${AGENTRY}/agents/voice/setup`, {})
  },
  cancelVoiceSetup(): Promise<VoiceState> {
    return request('DELETE', `${AGENTRY}/agents/voice/setup`)
  },
  async voiceWords(): Promise<VoiceWord[]> {
    return (await request<{ data: VoiceWord[] }>('GET', `${AGENTRY}/agents/voice/words`)).data
  },
  /** Replaces the whole list. */
  async setVoiceWords(words: readonly VoiceWord[]): Promise<VoiceWord[]> {
    return (await request<{ data: VoiceWord[] }>('POST', `${AGENTRY}/agents/voice/words`, { words })).data
  },
  async snoozed(): Promise<Snooze[]> {
    return (await request<{ data: Snooze[] }>('GET', `${AGENTRY}/agents/snoozed`)).data
  },
  /** `until: null` wakes it. */
  async snooze(id: string, until: string | null, mark: string): Promise<Snooze[]> {
    return (await request<{ data: Snooze[] }>('POST', `${AGENTRY}/agents/snoozed`, { id, until, mark })).data
  },
  /** The words of one WAV recording. */
  async transcribe(recording: Uint8Array<ArrayBuffer>, signal?: AbortSignal): Promise<string> {
    const form = new FormData()
    form.append('language', 'en')
    form.append('file', new Blob([recording], { type: 'audio/wav' }), 'voice.wav')
    const res = await fetch(`${AGENTRY}/audio/transcriptions`, {
      method: 'POST', body: form, credentials: 'same-origin', cache: 'no-store', headers: { accept: 'application/json', [CSRF_HEADER]: csrfToken() }, ...(signal ? { signal } : {}),
    })
    if (!res.ok) throw await toError(res)
    return ((await res.json()) as { text: string }).text
  },

  /** The person's own computers (Agentry Link). */
  listOwnComputers(): Promise<OwnComputerList> {
    return request('GET', `${AGENTRY}/agents/computers`)
  },
  createComputerCode(serviceId?: string): Promise<ComputerCode> {
    return request('POST', `${AGENTRY}/agents/computers/codes`, serviceId === undefined ? {} : { service_id: serviceId })
  },
  /** Ends the sharing of all its windows. */
  stopOwnComputer(id: string): Promise<unknown> {
    return request('POST', `${AGENTRY}/agents/computers/${seg(id)}/stop`, {})
  },
  removeOwnComputer(id: string): Promise<unknown> {
    return request('DELETE', `${AGENTRY}/agents/computers/${seg(id)}`)
  },
  /** Every change answers the list. */
  listSandboxServices(): Promise<SandboxServiceList> {
    return request('GET', `${AGENTRY}/agents/sandbox-services`)
  },
  addSandboxService(input: { name: string; address: string; key: string }): Promise<SandboxServiceList> {
    return request('POST', `${AGENTRY}/agents/sandbox-services`, input)
  },
  testSandboxService(input: { address: string; key: string }): Promise<SandboxServiceTest> {
    return request('POST', `${AGENTRY}/agents/sandbox-services/test`, input)
  },
  updateSandboxService(id: string, input: { name?: string; address?: string; key?: string }): Promise<SandboxServiceList> {
    return request('POST', `${AGENTRY}/agents/sandbox-services/${seg(id)}`, input)
  },
  checkSandboxService(id: string): Promise<SandboxServiceList> {
    return request('POST', `${AGENTRY}/agents/sandbox-services/${seg(id)}/check`, {})
  },
  removeSandboxService(id: string): Promise<SandboxServiceList> {
    return request('DELETE', `${AGENTRY}/agents/sandbox-services/${seg(id)}`)
  },
  /** The person's sandboxes on the services that this Agentry did not make. */
  listElsewhereSandboxes(): Promise<{ data: ElsewhereSandbox[] }> {
    return request('GET', `${AGENTRY}/agents/environments/elsewhere`)
  },
  useElsewhereSandbox(id: string): Promise<SandboxEnvironment> {
    return request('POST', `${AGENTRY}/agents/environments/elsewhere`, { sandbox_id: id })
  },
  /** Where new sandboxes go; null is this machine. */
  setSandboxDefault(id: string | null): Promise<SandboxServiceList> {
    return request('POST', `${AGENTRY}/agents/sandbox-default`, { service_id: id })
  },
  listSandboxRuntimes(): Promise<SandboxRuntimes> {
    return request('GET', `${AGENTRY}/agents/environments/runtimes`)
  },
  listSandboxTemplates(): Promise<SandboxPage<SandboxTemplate>> {
    return request('GET', `${AGENTRY}/agents/environments/templates?limit=100`)
  },
  createSandboxTemplate(params: CreateTemplateParams): Promise<SandboxTemplate> {
    return request('POST', `${AGENTRY}/agents/environments/templates`, params)
  },
  /** Replaces the fields it carries on a custom template and keeps the rest (built-in templates answer 400). */
  updateSandboxTemplate(id: string, params: Partial<CreateTemplateParams>): Promise<SandboxTemplate> {
    return request('POST', `${AGENTRY}/agents/environments/templates/${seg(id)}`, params)
  },
  async deleteSandboxTemplate(id: string): Promise<void> {
    await request('DELETE', `${AGENTRY}/agents/environments/templates/${seg(id)}`)
  },
  listSandboxEnvironments(): Promise<SandboxPage<SandboxEnvironment>> {
    return request('GET', `${AGENTRY}/agents/environments?limit=100`)
  },
  getSandboxEnvironment(id: string): Promise<SandboxEnvironment> {
    return request('GET', `${AGENTRY}/agents/environments/${seg(id)}`)
  },
  /** Provisions an environment; `templateId` and `provider` are optional (the default provider is used without them). */
  createSandboxEnvironment(input: { templateId?: string; provider?: string; serviceId?: string; name?: string; place?: string; snapshotId?: string } = {}): Promise<SandboxEnvironment> {
    return request('POST', `${AGENTRY}/agents/environments`, {
      ...(input.templateId ? { template_id: input.templateId } : {}),
      ...(input.provider ? { provider: input.provider } : {}),
      ...(input.serviceId ? { service_id: input.serviceId } : {}),
      ...(input.name ? { name: input.name } : {}),
      ...(input.place ? { place: input.place } : {}),
      ...(input.snapshotId ? { snapshot_id: input.snapshotId } : {}),
    })
  },
  /** "This computer" on a folder the person chose with the system dialog (the dialog is the approval). Refused folders answer 422 with a reason in the message. */
  createHostEnvironment(path: string): Promise<SandboxEnvironment> {
    return request('POST', `${AGENTRY}/agents/environments`, { provider: 'host', workspace_directory: path, approved: true, name: folderName(path) })
  },
  /** Renames an environment; an empty name clears it. Answers the environment. */
  renameSandboxEnvironment(id: string, name: string): Promise<SandboxEnvironment> {
    return request('POST', `${AGENTRY}/agents/environments/${seg(id)}`, { name })
  },
  /** Starts, stops or rebuilds an Agentry Sandbox environment; answers the environment. */
  startSandboxEnvironment(id: string): Promise<SandboxEnvironment> {
    return request('POST', `${AGENTRY}/agents/environments/${seg(id)}/start`, {})
  },
  stopSandboxEnvironment(id: string): Promise<SandboxEnvironment> {
    return request('POST', `${AGENTRY}/agents/environments/${seg(id)}/stop`, {})
  },
  resetSandboxEnvironment(id: string, keepWorkspace: boolean): Promise<SandboxEnvironment> {
    return request('POST', `${AGENTRY}/agents/environments/${seg(id)}/reset`, { keep_workspace: keepWorkspace })
  },
  /** Deletes an environment. Its snapshots are kept unless `deleteSnapshots`. */
  async deleteSandboxEnvironment(id: string, opts: { deleteSnapshots?: boolean } = {}): Promise<void> {
    await request('DELETE', `${AGENTRY}/agents/environments/${seg(id)}${opts.deleteSnapshots ? '?delete_snapshots=true' : ''}`)
  },
  /** Starts saving a snapshot; answers it as `saving` (poll `listEnvironmentSnapshots` until it settles). */
  saveEnvironmentSnapshot(id: string, input: { name?: string; level?: SnapshotLevel; stopFirst?: boolean } = {}): Promise<EnvironmentSnapshot> {
    return request('POST', `${AGENTRY}/agents/environments/${seg(id)}/snapshots`, {
      ...(input.name ? { name: input.name } : {}),
      ...(input.level ? { level: input.level } : {}),
      ...(input.stopFirst ? { stop_first: true } : {}),
    })
  },
  /** An environment's snapshots, newest first. */
  listEnvironmentSnapshots(id: string): Promise<SandboxPage<EnvironmentSnapshot>> {
    return request('GET', `${AGENTRY}/agents/environments/${seg(id)}/snapshots`)
  },
  /** What a `sites` sandbox reached, grouped by host (blocked and allowed). */
  getEnvironmentNetworkLog(id: string): Promise<NetworkLogList> {
    return request('GET', `${AGENTRY}/agents/environments/${seg(id)}/network-log?group=host&limit=500`)
  },
  /** Changes an environment's network mode / allowed sites. */
  updateSandboxEnvironmentNetwork(id: string, input: { network?: 'open' | 'sites' | 'off'; allowed_sites?: string[] }): Promise<SandboxEnvironment> {
    return request('PUT', `${AGENTRY}/agents/environments/${seg(id)}/network`, input)
  },
  /** Every snapshot of the caller, newest first, including uploaded ones and those whose environment was deleted (`environment_id: null`). */
  listAllEnvironmentSnapshots(): Promise<SandboxPage<EnvironmentSnapshot>> {
    return request('GET', `${AGENTRY}/agents/environments/snapshots`)
  },
  /** Where a browser downloads a files-only snapshot's tar.gz (a plain link; the route streams it). */
  snapshotDownloadUrl(snapshotId: string): string {
    return `${AGENTRY}/agents/environments/snapshots/${seg(snapshotId)}/content`
  },
  /** Uploads a tar archive as a new files-only snapshot; reports progress in `0..1`; aborting `signal` cancels it. */
  importEnvironmentSnapshot(file: File, opts: { name?: string; serviceId?: string; onProgress?: (fraction: number) => void; signal?: AbortSignal } = {}): Promise<EnvironmentSnapshot> {
    const query = [...(opts.name ? [`name=${encodeURIComponent(opts.name)}`] : []), ...(opts.serviceId ? [`service_id=${encodeURIComponent(opts.serviceId)}`] : [])].join('&')
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest()
      xhr.open('POST', `${AGENTRY}/agents/environments/snapshots/import${query === '' ? '' : `?${query}`}`)
      xhr.setRequestHeader('accept', 'application/json')
      xhr.setRequestHeader('content-type', 'application/gzip')
      xhr.setRequestHeader(CSRF_HEADER, csrfToken())
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) opts.onProgress?.(event.loaded / event.total)
      }
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) return resolve(JSON.parse(xhr.responseText) as EnvironmentSnapshot)
        toError(new Response(xhr.responseText, { status: xhr.status })).then(reject, reject)
      }
      xhr.onerror = () => reject(new ApiError(0, 'network_error', 'Network error'))
      xhr.onabort = () => reject(new ApiError(0, 'aborted', 'Upload cancelled'))
      opts.signal?.addEventListener('abort', () => xhr.abort(), { once: true })
      xhr.send(file)
    })
  },
  async deleteEnvironmentSnapshot(snapshotId: string): Promise<void> {
    await request('DELETE', `${AGENTRY}/agents/environments/snapshots/${seg(snapshotId)}`)
  },
  /** Puts a snapshot back into the environment; answers the environment. */
  restoreEnvironmentSnapshot(id: string, snapshotId: string): Promise<SandboxEnvironment> {
    return request('POST', `${AGENTRY}/agents/environments/${seg(id)}/restore`, { snapshot_id: snapshotId })
  },
  /** Opens an interactive shell in a sandbox environment; read its output from `terminalStreamUrl`. */
  openTerminal(id: string, cols: number, rows: number): Promise<{ id: string }> {
    return request('POST', `${AGENTRY}/agents/environments/${seg(id)}/terminals`, { cols, rows })
  },
  async terminalInput(id: string, terminalId: string, data: string): Promise<void> {
    await request('POST', `${AGENTRY}/agents/environments/${seg(id)}/terminals/${seg(terminalId)}/input`, { data })
  },
  async terminalResize(id: string, terminalId: string, cols: number, rows: number): Promise<void> {
    await request('POST', `${AGENTRY}/agents/environments/${seg(id)}/terminals/${seg(terminalId)}/resize`, { cols, rows })
  },
  async closeTerminal(id: string, terminalId: string): Promise<void> {
    await request('DELETE', `${AGENTRY}/agents/environments/${seg(id)}/terminals/${seg(terminalId)}`)
  },
  /** Takes control of a chat's browser from the agent (`force` takes it from another tab). */
  takeBrowserControl(sessionId: string, force = false): Promise<BrowserControlGrant> {
    return request('POST', `${AGENTRY}/agents/sessions/${seg(sessionId)}/browser/control`, { action: 'take', ...(force ? { force: true } : {}) })
  },
  /** Hands the browser back to the agent; `keepalive` so it still goes out while the page unloads. */
  async releaseBrowserControl(sessionId: string, controlId: string): Promise<void> {
    await fetch(`${AGENTRY}/agents/sessions/${seg(sessionId)}/browser/control`, {
      method: 'POST',
      headers: { accept: 'application/json', 'content-type': 'application/json', [CSRF_HEADER]: csrfToken() },
      body: JSON.stringify({ action: 'release', control_id: controlId }),
      credentials: 'same-origin',
      keepalive: true,
    }).catch(() => undefined)
  },
  /** The person opens a page in the chat's browser themselves (This computer in the desktop app). */
  async openBrowserPage(sessionId: string, url: string): Promise<void> {
    await request('POST', `${AGENTRY}/agents/sessions/${seg(sessionId)}/browser/open`, { url })
  },
  /** The user's input to the browser while they have control (page CSS pixels, at most 50 events). */
  async browserInput(sessionId: string, controlId: string, events: BrowserInputEvent[]): Promise<void> {
    await request('POST', `${AGENTRY}/agents/sessions/${seg(sessionId)}/browser/input`, { control_id: controlId, events })
  },
  /** One page of an environment's files, A to Z. */
  listEnvironmentFiles(id: string, page?: string): Promise<SandboxPage<EnvironmentFile>> {
    return request('GET', `${AGENTRY}/agents/environments/${seg(id)}/files?limit=100&order=asc${page ? `&page=${encodeURIComponent(page)}` : ''}`)
  },
  /** Ports an app in the sandbox listens on (bound to all addresses). */
  listEnvironmentPorts(id: string, signal?: AbortSignal): Promise<EnvironmentPortList> {
    return request('GET', `${AGENTRY}/agents/environments/${seg(id)}/ports`, undefined, signal)
  },
  /** The base URL (`/preview/<token>/`) a sandbox port's app is served from, and when it stops working (epoch ms). */
  mintPreview(environment: string, port: number): Promise<{ url: string; expires_at: number }> {
    return request('POST', '/api/preview', { environment, port })
  },
  /** The sub-folders of one workspace folder (`path` relative; empty = the workspace root). */
  listEnvironmentFolders(id: string, path = ''): Promise<EnvironmentFolderList> {
    return request('GET', `${AGENTRY}/agents/environments/${seg(id)}/folders${path ? `?path=${encodeURIComponent(path)}` : ''}`)
  },
  /** Writes one file (UTF-8 text or base64 bytes) at an absolute `/workspace/...` path. */
  uploadEnvironmentFile(id: string, path: string, base64: string): Promise<EnvironmentFile> {
    return request('POST', `${AGENTRY}/agents/environments/${seg(id)}/files`, { type: 'inline', path, data: base64 })
  },

  /** The user's saved agents. */
  listAgents(): Promise<OAIListResponse<OAIAgent>> {
    return request('GET', `${AGENTRY}/agents?limit=100`)
  },
  getAgent(id: string): Promise<OAIAgent> {
    return request('GET', `${AGENTRY}/agents/${seg(id)}`)
  },
  /** Reads an agent definition from a link or pasted text into a draft; nothing is saved. */
  importAgent(input: { url: string } | { text: string }): Promise<AgentImportResult> {
    return request('POST', `${AGENTRY}/agents/import`, input)
  },
  /** The built-in Library ("Agentry" source), with each agent's draft. */
  listBuiltinLibrary(): Promise<{ object: 'list'; data: LibraryItem[] }> {
    return request('GET', `${AGENTRY}/agents/library/builtin`)
  },
  /** The user's Library sources (the built-in "Agentry" source is `listBuiltinLibrary`). */
  listLibrarySources(): Promise<{ object: 'list'; data: LibrarySource[] }> {
    return request('GET', `${AGENTRY}/agents/library/sources`)
  },
  addLibrarySource(input: { label: string; url: string }): Promise<LibrarySource> {
    return request('POST', `${AGENTRY}/agents/library/sources`, input)
  },
  async deleteLibrarySource(id: string): Promise<void> {
    await request('DELETE', `${AGENTRY}/agents/library/sources/${seg(id)}`)
  },
  /** A source's agent files; the API caches them for 10 minutes unless `refresh`. */
  listLibrarySourceAgents(id: string, refresh = false): Promise<{ object: 'list'; source_id: string; data: LibraryCandidate[] }> {
    return request('GET', `${AGENTRY}/agents/library/sources/${seg(id)}/agents${refresh ? '?refresh=1' : ''}`)
  },
  createAgent(params: CreateAgentParams): Promise<OAIAgent> {
    return request('POST', `${AGENTRY}/agents`, params)
  },
  updateAgent(id: string, params: UpdateAgentParams): Promise<OAIAgent> {
    return request('POST', `${AGENTRY}/agents/${seg(id)}`, params)
  },
  async deleteAgent(id: string): Promise<void> {
    await request('DELETE', `${AGENTRY}/agents/${seg(id)}`)
  },
  /** Every tool group with its tools, token cost and server defaults (wire `id`/`label`/`summary` read as name/title/description). */
  async listToolGroups(): Promise<{ object: 'list'; data: ToolGroupInfo[] }> {
    const res = await request<{ object: 'list'; data: WireToolGroup[] }>('GET', `${AGENTRY}/agents/tool_groups`)
    return { object: 'list', data: (res.data ?? []).map(toToolGroup) }
  },
  /** The tool list a new chat with this agent (or bot) would get, with token estimates. `loaded`: as if these groups were on; `place`: Agentry behind the Ask Agentry button. */
  async getAgentTools(id: string, options: { loaded?: string[]; place?: 'app' } = {}): Promise<AgentToolsReport> {
    const query = new URLSearchParams()
    if (options.loaded) query.set('session_overrides', JSON.stringify({ tool_groups: Object.fromEntries(options.loaded.map((group) => [group, 'loaded'])) }))
    if (options.place) query.set('place', options.place)
    const res = await request<WireAgentTools>('GET', `${AGENTRY}/agents/${seg(id)}/tools${query.size > 0 ? `?${query.toString()}` : ''}`)
    return {
      object: 'agent.tools',
      groups: res.groups.map((g) => ({ name: g.id, mode: g.mode, source: g.source, tokens: g.tokens })),
      tools: res.tools.map((t) => ({ name: t.name, group: t.group, tokens: t.tokens ?? 0 })),
      total_tokens: res.tokens,
    }
  },
  /** Shipped presets plus the caller's own. */
  async listPresets(): Promise<{ object: 'list'; data: AgentPreset[] }> {
    const res = await request<{ object: 'list'; data: WirePreset[] }>('GET', `${AGENTRY}/agents/presets`)
    return { object: 'list', data: (res.data ?? []).map(toPreset) }
  },
  async createPreset(params: PresetParams): Promise<AgentPreset> {
    return toPreset(await request<WirePreset>('POST', `${AGENTRY}/agents/presets`, params))
  },
  async updatePreset(id: string, params: Partial<PresetParams>): Promise<AgentPreset> {
    return toPreset(await request<WirePreset>('POST', `${AGENTRY}/agents/presets/${seg(id)}`, params))
  },
  async deletePreset(id: string): Promise<void> {
    await request('DELETE', `${AGENTRY}/agents/presets/${seg(id)}`)
  },

  /** Whether the server has self-learning turned on (agents can opt in). */
  async learningAvailable(): Promise<boolean> {
    return (await request<{ available: boolean }>('GET', `${AGENTRY}/agents/learning`)).available
  },
  /** An agent's learning settings, notes and learned skills. */
  getLearning(agentId: string): Promise<AgentLearning> {
    return request('GET', `${AGENTRY}/agents/${seg(agentId)}/learning`)
  },
  addNote(agentId: string, input: { kind: 'user' | 'work'; content: string }): Promise<AgentNote> {
    return request('POST', `${AGENTRY}/agents/${seg(agentId)}/learning/notes`, input)
  },
  /** Approve (`status: 'active'`) and/or edit a note. */
  updateNote(agentId: string, noteId: string, patch: { content?: string; status?: 'active' }): Promise<AgentNote> {
    return request('PATCH', `${AGENTRY}/agents/${seg(agentId)}/learning/notes/${seg(noteId)}`, patch)
  },
  async deleteNote(agentId: string, noteId: string): Promise<void> {
    await request('DELETE', `${AGENTRY}/agents/${seg(agentId)}/learning/notes/${seg(noteId)}`)
  },
  approveLearnedSkill(agentId: string, skillId: string, edit: { body?: string; description?: string } = {}): Promise<LearnedSkill> {
    return request('POST', `${AGENTRY}/agents/${seg(agentId)}/learning/skills/${seg(skillId)}/approve`, edit)
  },
  async deleteLearnedSkill(agentId: string, skillId: string): Promise<void> {
    await request('DELETE', `${AGENTRY}/agents/${seg(agentId)}/learning/skills/${seg(skillId)}`)
  },
  moveLearnedSkillToLibrary(agentId: string, skillId: string): Promise<unknown> {
    return request('POST', `${AGENTRY}/agents/${seg(agentId)}/learning/skills/${seg(skillId)}/move-to-library`, {})
  },
  /** Approve a proposed correction, optionally with an edited body. */
  approveSkillPatch(agentId: string, skillId: string, edit: { body?: string } = {}): Promise<LearnedSkill> {
    return request('POST', `${AGENTRY}/agents/${seg(agentId)}/learning/skills/${seg(skillId)}/patch/approve`, edit)
  },
  async rejectSkillPatch(agentId: string, skillId: string): Promise<void> {
    await request('DELETE', `${AGENTRY}/agents/${seg(agentId)}/learning/skills/${seg(skillId)}/patch`)
  },
  async listSkillVersions(agentId: string, skillId: string): Promise<SkillVersion[]> {
    return (await request<{ data: SkillVersion[] }>('GET', `${AGENTRY}/agents/${seg(agentId)}/learning/skills/${seg(skillId)}/versions`)).data
  },
  rollbackSkill(agentId: string, skillId: string, version: number): Promise<LearnedSkill> {
    return request('POST', `${AGENTRY}/agents/${seg(agentId)}/learning/skills/${seg(skillId)}/rollback`, { version })
  },
  /** Lock (no changes) or pin (never archived) a learned skill. */
  setSkillFlags(agentId: string, skillId: string, flags: { locked?: boolean; pinned?: boolean }): Promise<LearnedSkill> {
    return request('PATCH', `${AGENTRY}/agents/${seg(agentId)}/learning/skills/${seg(skillId)}`, flags)
  },
  restoreLearnedSkill(agentId: string, skillId: string): Promise<LearnedSkill> {
    return request('POST', `${AGENTRY}/agents/${seg(agentId)}/learning/skills/${seg(skillId)}/restore`, {})
  },
  /** Starts a chat that reads the source and saves one skill; answers with the chat's session id. */
  learnFromSource(agentId: string, source: string): Promise<{ object: 'agent.learning.learn'; agent_id: string; session_id: string }> {
    return request('POST', `${AGENTRY}/agents/${seg(agentId)}/learning/learn`, { source })
  },
  learningUsage(): Promise<LearningUsage> {
    return request('GET', `${AGENTRY}/agents/learning/usage`)
  },
  /** The agent's latest background reviews, newest first. */
  learningActivity(agentId: string, limit = 20): Promise<LearningActivity> {
    return request('GET', `${AGENTRY}/agents/${seg(agentId)}/learning/activity?limit=${String(limit)}`)
  },
  /** Forget every note and learned skill; settings and instructions stay. */
  forgetLearning(agentId: string): Promise<{ deleted: { notes: number; skills: number } }> {
    return request('DELETE', `${AGENTRY}/agents/${seg(agentId)}/learning`)
  },

  /** The user's Projects; `status` defaults to `active`, older pages via `after`. */
  listProjects(q: { status?: 'active' | 'archived' | 'all'; after?: string; limit?: number } = {}): Promise<OAIListResponse<OAIProject>> {
    const params = new URLSearchParams()
    if (q.status) params.set('status', q.status)
    if (q.after) params.set('after', q.after)
    if (q.limit !== undefined) params.set('limit', String(q.limit))
    const query = params.size > 0 ? `?${params}` : ''
    return request('GET', `${AGENTRY}/agents/projects${query}`)
  },

  getProject(id: string): Promise<OAIProject> {
    return request('GET', `${AGENTRY}/agents/projects/${seg(id)}`)
  },

  createProject(params: CreateProjectParams): Promise<OAIProject> {
    return request('POST', `${AGENTRY}/agents/projects`, params)
  },

  updateProject(id: string, params: UpdateProjectParams): Promise<OAIProject> {
    return request('POST', `${AGENTRY}/agents/projects/${seg(id)}`, params)
  },

  listProjectFiles(id: string): Promise<ProjectFile[]> {
    return request<{ data: ProjectFile[] }>('GET', `${AGENTRY}/agents/projects/${seg(id)}/files`).then((r) => r.data)
  },

  /** Adds an uploaded file, or a file of a chat. A taken name is refused (`file_exists`) unless `replace` is set. */
  addProjectFile(id: string, from: { file_id: string } | { session_id: string; path: string }, replace = false): Promise<ProjectFile> {
    return request('POST', `${AGENTRY}/agents/projects/${seg(id)}/files`, { ...from, ...(replace ? { replace } : {}) })
  },

  deleteProjectFile(id: string, name: string): Promise<unknown> {
    return request('DELETE', `${AGENTRY}/agents/projects/${seg(id)}/files/${encodeURIComponent(name)}`)
  },

  projectFileUrl: (id: string, name: string): string => `${AGENTRY}/agents/projects/${seg(id)}/files/${encodeURIComponent(name)}`,

  archiveProject(id: string): Promise<OAIProject> {
    return request('POST', `${AGENTRY}/agents/projects/${seg(id)}/archive`, {})
  },

  unarchiveProject(id: string): Promise<OAIProject> {
    return request('POST', `${AGENTRY}/agents/projects/${seg(id)}/unarchive`, {})
  },

  /** The user's saved app tools, newest first. */
  listAppTools(): Promise<AppToolList> {
    return request('GET', `${AGENTRY}/agents/app-tools`)
  },

  listAppActions(app: string): Promise<AppActionList> {
    return request('GET', `${AGENTRY}/agents/app-tools/actions?app=${encodeURIComponent(app)}`)
  },

  createAppTool(app: string, slug: string): Promise<AppToolEntry> {
    return request('POST', `${AGENTRY}/agents/app-tools`, { app, slug })
  },

  runAppTool(id: string, args: Record<string, unknown>): Promise<{ ok: true; result: unknown } | { ok: false; error: { message: string } }> {
    return request('POST', `${AGENTRY}/agents/app-tools/${seg(id)}/run`, { arguments: args })
  },

  deleteAppTool(id: string): Promise<{ id: string; object: 'app_tool.deleted'; deleted: true }> {
    return request('DELETE', `${AGENTRY}/agents/app-tools/${seg(id)}`)
  },

  /** Deletes a Project; its chats stay, in no Project. */
  deleteProject(id: string): Promise<{ id: string; object: 'project.deleted'; deleted: true; unfiled?: number }> {
    return limited(ACTION_LIMIT_MS, (limit) => request('DELETE', `${AGENTRY}/agents/projects/${seg(id)}?chats=unfile`, undefined, limit))
  },

  /** The Host's tool catalog, for an agent's allow list. Tolerates the common list shapes. */
  async listHostTools(): Promise<HostToolInfo[]> {
    const body = await request<unknown>('GET', `${AGENTRY}/agents/tools`)
    const rows = Array.isArray(body) ? body : ((body as { data?: unknown })?.data ?? (body as { tools?: unknown })?.tools)
    if (!Array.isArray(rows)) return []
    return rows.flatMap((row): HostToolInfo[] => {
      if (typeof row === 'string') return [{ name: row }]
      const r = row as { name?: unknown; description?: unknown; function?: { name?: unknown; description?: unknown } }
      const name = r.name ?? r.function?.name
      const description = r.description ?? r.function?.description
      return typeof name === 'string' ? [{ name, ...(typeof description === 'string' ? { description } : {}) }] : []
    })
  },

  /** Files the agent created in one chat, newest first (`GET /v1/agents/sessions/{id}/artifacts`). */
  listSessionArtifacts(id: string): Promise<SessionArtifactList> {
    return request('GET', `${AGENTRY}/agents/sessions/${seg(id)}/artifacts`)
  },

  /** The board's cards, oldest first; archived ones only with `includeArchived`. */
  listWorkflows(): Promise<OAIListResponse<WorkflowListEntry>> {
    return request('GET', `${AGENTRY}/agents/workflows?limit=100`)
  },
  createWorkflow(input: { title: string; graph?: WorkflowGraph; published?: boolean }): Promise<Workflow> {
    return request('POST', `${AGENTRY}/agents/workflows`, input)
  },
  getWorkflow(id: string): Promise<WorkflowDetail> {
    return request('GET', `${workflowPath(id)}`)
  },
  /** `publish: false` changes only the draft; omitted, an edit to a published workflow goes live. */
  saveWorkflow(id: string, input: { title: string; graph: WorkflowGraph; baseRevision: number; publish?: boolean }): Promise<Workflow> {
    return request('PUT', workflowPath(id), input)
  },
  deleteWorkflow(id: string): Promise<unknown> {
    return request('DELETE', workflowPath(id))
  },
  /** Publish the draft as it is (triggers run it) or take the workflow back to a draft. */
  publishWorkflow(id: string, published: boolean): Promise<WorkflowDetail> {
    return request('POST', `${workflowPath(id)}/publish`, { published })
  },
  pauseWorkflow(id: string, paused: boolean): Promise<WorkflowDetail> {
    return request('POST', `${workflowPath(id)}/pause`, { paused })
  },
  resetWorkflowHook(id: string, nodeId: string): Promise<WorkflowDetail> {
    return request('POST', `${AGENTRY}/agents/workflows/${seg(id)}/triggers/${seg(nodeId)}/reset-hook`)
  },
  listWorkflowVersions(id: string): Promise<OAIListResponse<WorkflowVersion>> {
    return request('GET', `${workflowPath(id)}/versions`)
  },
  restoreWorkflowVersion(id: string, versionId: string): Promise<WorkflowDetail> {
    return request('POST', `${workflowPath(id)}/versions/${encodeURIComponent(versionId)}/restore`, {})
  },
  listWorkflowRuns(id: string): Promise<OAIListResponse<WorkflowRun>> {
    return request('GET', `${workflowPath(id)}/runs?limit=20`)
  },
  startWorkflowRun(id: string, requestId: string, input?: string): Promise<WorkflowRun> {
    return request('POST', `${workflowPath(id)}/runs`, { requestId, ...(input === undefined || input === '' ? {} : { input }) })
  },
  getWorkflowRun(id: string, runId: string): Promise<WorkflowRunDetail> {
    return request('GET', `${workflowPath(id)}/runs/${encodeURIComponent(runId)}`)
  },
  cancelWorkflowRun(id: string, runId: string): Promise<WorkflowRun> {
    return request('POST', `${workflowPath(id)}/runs/${encodeURIComponent(runId)}/cancel`, {})
  },
  retryWorkflowStep(id: string, runId: string, stepId: string): Promise<WorkflowRunDetail> {
    return request('POST', `${workflowPath(id)}/runs/${encodeURIComponent(runId)}/steps/${encodeURIComponent(stepId)}/retry`, {})
  },
  decideWorkflowStep(id: string, runId: string, stepId: string, approved: boolean): Promise<WorkflowRunDetail> {
    return request('POST', `${workflowPath(id)}/runs/${encodeURIComponent(runId)}/steps/${encodeURIComponent(stepId)}/decision`, { approved })
  },
  runWorkflowNode(id: string, nodeId: string, requestId: string, input?: string, results?: Record<string, string>): Promise<WorkflowStep> {
    return request('POST', `${workflowPath(id)}/steps/${encodeURIComponent(nodeId)}/run`, { requestId, ...(input === undefined ? {} : { input }), ...(results === undefined ? {} : { results }) })
  },
  searchWorkflowActions(app: string, query: string): Promise<OAIListResponse<WorkflowAppAction>> {
    return request('GET', `${AGENTRY}/agents/workflows/actions?app=${encodeURIComponent(app)}&q=${encodeURIComponent(query)}`)
  },
  /** Brings uploaded files into the workflow, for a run or a test. */
  addWorkflowFiles(id: string, fileIds: string[]): Promise<OAIListResponse<WorkflowFile>> {
    return request('POST', `${workflowPath(id)}/files`, { file_ids: fileIds })
  },
  getWorkflowStep(id: string, stepId: string): Promise<WorkflowStep> {
    return request('GET', `${workflowPath(id)}/steps/${encodeURIComponent(stepId)}`)
  },

  listKanbanCards(includeArchived = false): Promise<OAIListResponse<KanbanCard>> {
    return request('GET', `${AGENTRY}/agents/kanban/cards${includeArchived ? '?include_archived=true' : ''}`)
  },

  createKanbanCard(input: CreateKanbanCardParams): Promise<KanbanCard> {
    return request('POST', `${AGENTRY}/agents/kanban/cards`, input)
  },

  /** Edits a card; a stale `revision` answers 409 `stale_revision`. */
  updateKanbanCard(id: string, patch: UpdateKanbanCardParams): Promise<KanbanCard> {
    return request('POST', `${AGENTRY}/agents/kanban/cards/${seg(id)}`, patch)
  },

  /** Moves a card; `changed` holds it and any children it promoted or demoted. */
  moveKanbanCard(id: string, input: MoveKanbanCardParams): Promise<{ card: KanbanCard; changed: KanbanCard[] }> {
    return request('POST', `${AGENTRY}/agents/kanban/cards/${seg(id)}/move`, input)
  },

  /** Sends a card in Review or Blocked back with a comment; the next run continues. 409 `stale_revision` and `not_waiting`. */
  sendBackKanbanCard(id: string, input: { text: string; revision: number }): Promise<SendBackKanbanResult> {
    return request('POST', `${AGENTRY}/agents/kanban/cards/${seg(id)}/send-back`, input)
  },

  commentKanbanCard(id: string, text: string): Promise<KanbanCard> {
    return request('POST', `${AGENTRY}/agents/kanban/cards/${seg(id)}/comments`, { text })
  },

  /** Only a triage or archived card can be deleted. */
  deleteKanbanCard(id: string): Promise<{ id: string; deleted: true }> {
    return request('DELETE', `${AGENTRY}/agents/kanban/cards/${seg(id)}`)
  },

  /** Runs the dispatcher once; the ids of the cards it started. */
  dispatchKanban(): Promise<{ started: string[] }> {
    return request('POST', `${AGENTRY}/agents/kanban/dispatch`, {})
  },

  /** The user's scheduled tasks, in the backend's order (active by next run, then paused/ended newest first). */
  listSchedules(q: { status?: ScheduleStatus; after?: string; limit?: number } = {}): Promise<OAIListResponse<AgentSchedule>> {
    const params = new URLSearchParams()
    if (q.status) params.set('status', q.status)
    if (q.after) params.set('after', q.after)
    if (q.limit !== undefined) params.set('limit', String(q.limit))
    const query = params.size > 0 ? `?${params}` : ''
    return request('GET', `${AGENTRY}/agents/schedules${query}`)
  },

  getSchedule(id: string): Promise<AgentSchedule> {
    return request('GET', `${AGENTRY}/agents/schedules/${seg(id)}`)
  },

  /** Creates a task; the backend provisions its dedicated chat when `session_id` is absent. */
  createSchedule(input: CreateScheduleParams): Promise<AgentSchedule> {
    return request('POST', `${AGENTRY}/agents/schedules`, input)
  },

  /** Updates a task; `revision` guards against a concurrent edit (409 `schedule_conflict`). */
  updateSchedule(id: string, patch: UpdateScheduleParams): Promise<AgentSchedule> {
    return request('POST', `${AGENTRY}/agents/schedules/${seg(id)}`, patch)
  },

  deleteSchedule(id: string): Promise<{ id: string; object: 'agent.schedule.deleted'; deleted: true }> {
    return request('DELETE', `${AGENTRY}/agents/schedules/${seg(id)}`)
  },

  pauseSchedule(id: string): Promise<AgentSchedule> {
    return request('POST', `${AGENTRY}/agents/schedules/${seg(id)}/pause`)
  },

  resumeSchedule(id: string): Promise<AgentSchedule> {
    return request('POST', `${AGENTRY}/agents/schedules/${seg(id)}/resume`)
  },

  runSchedule(id: string): Promise<AgentSchedule> {
    return request('POST', `${AGENTRY}/agents/schedules/${seg(id)}/run`)
  },

  /** One page of a task's delivery history, newest first, older pages via `before`. */
  listScheduleRuns(id: string, q: { limit?: number; before?: string } = {}): Promise<ScheduleRunList> {
    const params = new URLSearchParams()
    if (q.limit !== undefined) params.set('limit', String(q.limit))
    if (q.before) params.set('before', q.before)
    const query = params.size > 0 ? `?${params}` : ''
    return request('GET', `${AGENTRY}/agents/schedules/${seg(id)}/runs${query}`)
  },

  // Bots and rooms are owner-scoped in the API; the client never sends an owner or credential.

  /** Who is signed in and whether they are an admin; 404 on an API without it. */
  getMe(): Promise<Me> {
    return request('GET', `${AGENTRY}/agents/me`)
  },

  // Storage (each owner).
  getStorage(fresh = false): Promise<StorageReport> {
    return request('GET', `${AGENTRY}/agents/storage${fresh ? '?fresh=1' : ''}`)
  },
  clearLeftovers(): Promise<StorageClearResult> {
    return request('POST', `${AGENTRY}/agents/storage/clear`, { what: 'leftovers' })
  },
  /** The saved days with their preview; with `days`, the preview for those instead (nothing is saved). */
  getAutoDelete(days?: Partial<AutoDeleteDays>): Promise<AutoDelete> {
    const params = new URLSearchParams()
    if (days?.chat_days != null) params.set('chat_days', String(days.chat_days))
    if (days?.run_days != null) params.set('run_days', String(days.run_days))
    const query = params.size > 0 ? `?${params}` : ''
    return request('GET', `${AGENTRY}/agents/storage/auto-delete${query}`)
  },
  /** A field left out stays as it is. */
  saveAutoDelete(days: Partial<AutoDeleteDays>): Promise<AutoDelete> {
    return request('PUT', `${AGENTRY}/agents/storage/auto-delete`, days)
  },

  // Monitoring (admins; others get 403).
  getHealth(): Promise<HealthReport> {
    return request('GET', `${AGENTRY}/agents/monitoring/health`)
  },
  listLogs(q: { level?: LogLevel; q?: string; before?: string; limit?: number } = {}): Promise<LogPage> {
    const params = new URLSearchParams()
    if (q.level) params.set('level', q.level)
    if (q.q) params.set('q', q.q)
    if (q.before) params.set('before', q.before)
    if (q.limit !== undefined) params.set('limit', String(q.limit))
    const query = params.size > 0 ? `?${params}` : ''
    return request('GET', `${AGENTRY}/agents/monitoring/logs${query}`)
  },
  /** A same-origin link: the browser downloads the `.jsonl` through the BFF. */
  logsDownloadUrl: `${AGENTRY}/agents/monitoring/logs/download`,
  clearLogs(): Promise<{ freed_bytes: number }> {
    return request('DELETE', `${AGENTRY}/agents/monitoring/logs`)
  },
  getLogSettings(): Promise<LogSettings> {
    return request('GET', `${AGENTRY}/agents/monitoring/logs/settings`)
  },
  saveLogSettings(input: Omit<LogSettings, 'bytes'>): Promise<LogSettings> {
    return request('PUT', `${AGENTRY}/agents/monitoring/logs/settings`, input)
  },
  getTracing(): Promise<TracingSettings> {
    return request('GET', `${AGENTRY}/agents/monitoring/tracing`)
  },
  saveTracing(input: TracingInput): Promise<TracingSettings> {
    return request('PUT', `${AGENTRY}/agents/monitoring/tracing`, input)
  },
  testTracing(input: TracingInput): Promise<TracingTest> {
    return request('POST', `${AGENTRY}/agents/monitoring/tracing/test`, input)
  },
  getMetrics(): Promise<MetricsSettings> {
    return request('GET', `${AGENTRY}/agents/monitoring/metrics`)
  },
  setMetrics(enabled: boolean): Promise<MetricsSettings> {
    return request('POST', `${AGENTRY}/agents/monitoring/metrics`, { enabled })
  },

  // Machines (admin). A private key or API key travels only in the body of a test or create.
  listMachines(): Promise<SandboxPage<Machine>> {
    return request('GET', `${AGENTRY}/agents/admin/machines`)
  },
  testMachine(input: MachineInput): Promise<MachineTest> {
    return request('POST', `${AGENTRY}/agents/admin/machines/test`, input)
  },
  createMachine(input: MachineInput): Promise<Machine> {
    return request('POST', `${AGENTRY}/agents/admin/machines`, input)
  },
  updateMachine(id: string, input: MachineUpdate): Promise<Machine> {
    return request('PUT', `${AGENTRY}/agents/admin/machines/${seg(id)}`, input)
  },
  async removeMachine(id: string): Promise<void> {
    await request('DELETE', `${AGENTRY}/agents/admin/machines/${seg(id)}`)
  },
  getSandboxLimits(): Promise<SandboxLimits> {
    return request('GET', `${AGENTRY}/agents/admin/sandbox-limits`)
  },
  saveSandboxLimits(overrides: Partial<LimitValues>): Promise<SandboxLimits> {
    return request('PUT', `${AGENTRY}/agents/admin/sandbox-limits`, { overrides })
  },
  resetSandboxLimits(): Promise<SandboxLimits> {
    return request('DELETE', `${AGENTRY}/agents/admin/sandbox-limits`)
  },
  getDesktopSettings(): Promise<DesktopSettings> {
    return request('GET', `${AGENTRY}/agents/admin/desktop-settings`)
  },
  saveDesktopSettings(settings: DesktopSettings): Promise<DesktopSettings> {
    return request('PUT', `${AGENTRY}/agents/admin/desktop-settings`, settings)
  },
  /** The browsers the admin allows on desktops; readable by every owner. */
  getDesktopOptions(): Promise<DesktopOptions> {
    return request('GET', `${AGENTRY}/agents/desktop-options`)
  },
  /** Sets a desktop's browser and/or its Firefox extra; applies at its next start. */
  setDesktopChoice(id: string, choice: { browser?: DesktopBrowserId; firefox?: boolean }): Promise<SandboxEnvironment> {
    return request('POST', `${AGENTRY}/agents/environments/${seg(id)}`, { ...(choice.browser !== undefined ? { desktop_browser: choice.browser } : {}), ...(choice.firefox !== undefined ? { desktop_firefox: choice.firefox } : {}) })
  },
  getSandboxOverview(): Promise<Record<string, unknown>> {
    return request('GET', `${AGENTRY}/agents/admin/sandbox-overview`)
  },

  // Usage and spending limits.
  getUsage(q: { from?: string; to?: string; group: UsageGroup; tz?: string }): Promise<UsageReport> {
    const query = new URLSearchParams({ group: q.group })
    if (q.from) query.set('from', q.from)
    if (q.to) query.set('to', q.to)
    // Days are the browser's local days unless the caller asks for another zone (the limits use UTC).
    const tz = q.tz ?? Intl.DateTimeFormat().resolvedOptions().timeZone
    if (tz) query.set('tz', tz)
    return request('GET', `${AGENTRY}/agents/usage?${query}`)
  },
  listUsagePrices(): Promise<{ data: UsagePrice[] }> {
    return request('GET', `${AGENTRY}/agents/usage/prices`)
  },
  saveUsagePrice(input: UsagePriceInput): Promise<{ data: UsagePrice[] }> {
    return request('PUT', `${AGENTRY}/agents/usage/prices`, input)
  },
  getUsageLimits(): Promise<UsageLimits> {
    return request('GET', `${AGENTRY}/agents/usage/limits`)
  },
  saveUsageLimits(limits: UsageLimits): Promise<UsageLimits> {
    return request('PUT', `${AGENTRY}/agents/usage/limits`, limits)
  },

  // Problems: what went wrong (failed turns, stalls, refused runs) and the actions on each.
  listProblems(state: 'open' | 'all' = 'open'): Promise<{ object: 'list'; data: Problem[] }> {
    return request('GET', `${AGENTRY}/agents/problems?state=${state}`)
  },
  async dismissProblem(id: string): Promise<void> {
    await request('POST', `${AGENTRY}/agents/problems/${seg(id)}/dismiss`)
  },
  async retryProblem(id: string): Promise<void> {
    await request('POST', `${AGENTRY}/agents/problems/${seg(id)}/retry`)
  },

  // Vault: values go up on save only and are never read back.
  listVaultSecrets(): Promise<VaultSecretList> {
    return request('GET', `${AGENTRY}/agents/vault/secrets`)
  },

  saveVaultSecret(name: string, input: VaultSecretInput): Promise<VaultSecret> {
    return request('PUT', `${AGENTRY}/agents/vault/secrets/${seg(name)}`, input)
  },

  /** Send a login card's values to the API (the approval answer carries none). */
  async answerVaultRequest(actionId: string, answer: VaultLoginAnswer): Promise<void> {
    await request('POST', `${AGENTRY}/agents/vault/requests/${seg(actionId)}`, answer)
  },

  listVaultSources(): Promise<{ data: VaultSource[] }> {
    return request('GET', `${AGENTRY}/agents/vault/sources`)
  },
  connectBitwarden(input: BitwardenConnectInput): Promise<VaultSource> {
    return request('PUT', `${AGENTRY}/agents/vault/sources/bitwarden`, input)
  },
  refreshBitwarden(): Promise<VaultSource> {
    return request('POST', `${AGENTRY}/agents/vault/sources/bitwarden/refresh`)
  },
  async disconnectBitwarden(): Promise<void> {
    await request('DELETE', `${AGENTRY}/agents/vault/sources/bitwarden`)
  },
  listBitwardenItems(q = ''): Promise<{ data: BitwardenItem[] }> {
    return request('GET', `${AGENTRY}/agents/vault/sources/bitwarden/items${q === '' ? '' : `?q=${encodeURIComponent(q)}`}`)
  },

  // MCP servers on a saved agent; values may be `{{vault.NAME}}` references.
  addMcpServer(agentId: string, input: McpServerInput): Promise<OAIAgent> {
    return request('POST', `${AGENTRY}/agents/${seg(agentId)}/mcp_servers`, input)
  },
  removeMcpServer(agentId: string, label: string): Promise<OAIAgent> {
    return request('DELETE', `${AGENTRY}/agents/${seg(agentId)}/mcp_servers/${seg(label)}`)
  },
  testMcpServer(transport: McpHttpTransport | McpStdioTransport, agentId?: string): Promise<McpTestResult> {
    return request('POST', `${AGENTRY}/agents/mcp_servers/test`, { transport, ...(agentId ? { agent_id: agentId } : {}) })
  },
  // Registry MCP servers (owner-level). Add to an agent by id via agent.mcp_servers.
  listAddons(): Promise<OAIListResponse<Addon>> {
    return request('GET', `${AGENTRY}/agents/addons`)
  },
  addAddon(input: { address: string; key: string }): Promise<Addon> {
    return request('POST', `${AGENTRY}/agents/addons`, input)
  },
  updateAddon(id: string, input: { enabled?: boolean; address?: string; key?: string }): Promise<Addon> {
    return request('POST', `${AGENTRY}/agents/addons/${seg(id)}`, input)
  },
  checkAddon(id: string): Promise<Addon> {
    return request('POST', `${AGENTRY}/agents/addons/${seg(id)}/check`, {})
  },
  removeAddon(id: string): Promise<unknown> {
    return request('DELETE', `${AGENTRY}/agents/addons/${seg(id)}`)
  },
  listMcpServers(): Promise<McpServerList> {
    return request('GET', `${AGENTRY}/agents/mcp_servers`)
  },
  createMcpServer(input: McpServerCreateInput): Promise<McpServer> {
    return request('POST', `${AGENTRY}/agents/mcp_servers`, input)
  },
  getMcpServer(id: string): Promise<McpServer> {
    return request('GET', `${AGENTRY}/agents/mcp_servers/${seg(id)}`)
  },
  updateMcpServer(id: string, patch: Partial<McpServerCreateInput>): Promise<McpServer> {
    return request('POST', `${AGENTRY}/agents/mcp_servers/${seg(id)}`, patch)
  },
  deleteMcpServer(id: string): Promise<{ id: string; deleted: boolean }> {
    return request('DELETE', `${AGENTRY}/agents/mcp_servers/${seg(id)}`)
  },
  testMcpServerById(id: string, agentId?: string): Promise<McpTestResult & { server: McpServer }> {
    return request('POST', `${AGENTRY}/agents/mcp_servers/${seg(id)}/test`, agentId ? { agent_id: agentId } : {})
  },
  callMcpServerTool(id: string, input: { tool: string; arguments?: Record<string, unknown>; agent_id?: string }): Promise<McpCallResult> {
    return request('POST', `${AGENTRY}/agents/mcp_servers/${seg(id)}/call`, input)
  },
  async deleteVaultSecret(name: string): Promise<void> {
    await request('DELETE', `${AGENTRY}/agents/vault/secrets/${seg(name)}`)
  },

  listBots(): Promise<BotList> {
    return request('GET', `${AGENTRY}/bots`)
  },

  getBot(id: string): Promise<Bot> {
    return request('GET', `${AGENTRY}/bots/${seg(id)}`)
  },

  /** Evolves a saved agent into a separate bot; the source is not changed. */
  createBot(input: CreateBotParams): Promise<Bot> {
    return request('POST', `${AGENTRY}/bots`, input)
  },

  /** Contact-card and social edits; harness instructions are not writable here. */
  updateBot(id: string, patch: UpdateBotParams): Promise<Bot> {
    return request('POST', `${AGENTRY}/bots/${seg(id)}/update`, patch)
  },

  deleteBot(id: string): Promise<{ id: string; object: 'bot.deleted'; deleted: true }> {
    return request('DELETE', `${AGENTRY}/bots/${seg(id)}`)
  },

  listRooms(): Promise<RoomList> {
    return request('GET', `${AGENTRY}/rooms`)
  },

  // Notifier, Publish and Replay.
  getNotifications(): Promise<NotificationSettings> {
    return request('GET', `${AGENTRY}/agents/notifications`)
  },

  saveNotifications(patch: NotificationSettingsPatch): Promise<NotificationSettings> {
    return request('PUT', `${AGENTRY}/agents/notifications`, patch)
  },

  /** Show notifications in the browser of this push subscription. */
  addNotificationDevice(device: { endpoint: string; keys: { p256dh: string; auth: string }; name: string }): Promise<NotificationSettings> {
    return request('POST', `${AGENTRY}/agents/notifications/devices`, device)
  },

  removeNotificationDevice(id: string): Promise<NotificationSettings> {
    return request('DELETE', `${AGENTRY}/agents/notifications/devices/${seg(id)}`)
  },

  /** Sends a test message to every enabled destination; `sent` is how many got it. */
  sendTestNotification(): Promise<{ sent: number }> {
    return request('POST', `${AGENTRY}/agents/notifications/test`)
  },

  listPublished(): Promise<PublishedSiteList> {
    return request('GET', `${AGENTRY}/agents/published`)
  },

  /** The destinations the canvas Publish route accepts for this owner now. */
  publishDestinations(): Promise<PublishDestinationList> {
    return request('GET', `${AGENTRY}/agents/published/destinations`)
  },

  /** Looks at the DNS and asks the host again. */
  publishedDomain(id: string): Promise<PublishedDomain> {
    return request('GET', `${AGENTRY}/agents/published/${seg(id)}/domain`)
  },

  /** `null` takes the domain away. */
  setPublishedDomain(id: string, domain: string | null): Promise<PublishedDomain> {
    return request('PUT', `${AGENTRY}/agents/published/${seg(id)}/domain`, { domain })
  },

  async unpublish(id: string): Promise<void> {
    await request('DELETE', `${AGENTRY}/agents/published/${seg(id)}`)
  },

  listBotReplays(botId: string): Promise<BotReplayList> {
    return request('GET', `${AGENTRY}/agents/bots/${seg(botId)}/replays`)
  },

  getReplaySteps(botId: string, replayId: string): Promise<ReplayStepList> {
    return request('GET', `${AGENTRY}/agents/bots/${seg(botId)}/replays/${seg(replayId)}/steps`)
  },

  async deleteReplay(botId: string, replayId: string): Promise<void> {
    await request('DELETE', `${AGENTRY}/agents/bots/${seg(botId)}/replays/${seg(replayId)}`)
  },

  /** The mp4 for a `<video>`; the BFF route passes Range through so seeking works. */
  replayVideoUrl(botId: string, replayId: string): string {
    return `${AGENTRY}/agents/bots/${seg(botId)}/replays/${seg(replayId)}/video`
  },

  listBotDepartments(): Promise<BotDepartmentList> {
    return request('GET', `${AGENTRY}/bot-departments`)
  },

  createBotDepartment(name: string): Promise<BotDepartment> {
    return request('POST', `${AGENTRY}/bot-departments`, { name })
  },

  renameBotDepartment(id: string, name: string): Promise<BotDepartment> {
    return request('POST', `${AGENTRY}/bot-departments/${seg(id)}`, { name })
  },

  deleteBotDepartment(id: string): Promise<{ id: string; object: 'bot_department.deleted'; deleted: true; moved: number }> {
    return request('DELETE', `${AGENTRY}/bot-departments/${seg(id)}`)
  },

  channelCatalog(): Promise<ChannelCatalog> {
    return request('GET', `${AGENTRY}/agents/channels/catalog`)
  },

  channelConfig(): Promise<ChannelConfigList> {
    return request('GET', `${AGENTRY}/agents/channels/config`)
  },

  saveChannelConfig(provider: string, options: Record<string, unknown>): Promise<{ object: 'channel.config'; provider: string; configured: true; enabled: true }> {
    return request('POST', `${AGENTRY}/agents/channels/adapters/${seg(provider)}`, { options })
  },

  deleteChannelConfig(provider: string): Promise<{ object: 'channel.config.deleted'; provider: string; deleted: true }> {
    return request('DELETE', `${AGENTRY}/agents/channels/adapters/${seg(provider)}`)
  },

  listChannels(): Promise<ChannelBindingList> {
    return request('GET', `${AGENTRY}/agents/channels`)
  },

  createChannelPairCode(provider: string, agentId?: string): Promise<ChannelPairCode> {
    return request('POST', `${AGENTRY}/agents/channels/pair-codes`, { provider, ...(agentId ? { agent_id: agentId } : {}) })
  },

  unlinkChannel(id: string): Promise<{ id: string; object: 'channel.deleted'; deleted: true }> {
    return request('DELETE', `${AGENTRY}/agents/channels/${seg(id)}`)
  },

  getRoom(id: string): Promise<Room> {
    return request('GET', `${AGENTRY}/rooms/${seg(id)}`)
  },

  /** Where every bot (and any chat with its own computer) works, and how it is now. One call for the roster. */
  listBotComputers(): Promise<BotComputerList> {
    return request('GET', `${AGENTRY}/agents/bots/computers`)
  },

  /** Gives one chat its own computer, or `null` to go back to the bot's. */
  /** What this computer's screen is doing (the desktop app's API). */
  getScreenState(): Promise<ScreenState> {
    return request('GET', `${AGENTRY}/agents/screen`)
  },

  /** The apps this computer's screen was allowed or refused for. */
  listScreenApps(): Promise<ScreenApps> {
    return request('GET', `${AGENTRY}/agents/screen/apps`)
  },

  /** Forgets a decision about an app: it is asked about again. */
  async revokeScreenApp(id: string): Promise<void> {
    await request('DELETE', `${AGENTRY}/agents/screen/apps/${seg(id)}`)
  },

  getScreenSystemInput(): Promise<ScreenSystemInput> {
    return request('GET', `${AGENTRY}/agents/screen/system-input`)
  },

  setScreenSystemInput(allowed: boolean): Promise<ScreenSystemInput> {
    return request('POST', `${AGENTRY}/agents/screen/system-input`, { allowed })
  },
  /** Whether windows that bots open go to a display of their own (Linux with GNOME). */
  getOwnDisplay(): Promise<OwnDisplay> {
    return request('GET', `${AGENTRY}/agents/screen/own-display`)
  },
  setOwnDisplay(on: boolean): Promise<OwnDisplay> {
    return request('POST', `${AGENTRY}/agents/screen/own-display`, { on })
  },

  /** One input on a desktop sandbox's screen (a person taking control). */
  sendScreenInput(environmentId: string, input: ScreenInput): Promise<void> {
    return request('POST', `${AGENTRY}/agents/environments/${seg(environmentId)}/ports/6081/input`, input)
  },

  /** Who holds a desktop's screen now. */
  getScreenControl(environmentId: string): Promise<ScreenControl> {
    return request('GET', `${AGENTRY}/agents/environments/${seg(environmentId)}/ports/6081/control`)
  },

  /** Takes (or renews) or releases a person's control of a desktop's screen. */
  setScreenControl(environmentId: string, action: 'take' | 'release'): Promise<ScreenControl> {
    return request('POST', `${AGENTRY}/agents/environments/${seg(environmentId)}/ports/6081/control`, { action })
  },

  setRoomComputer(id: string, computer: { kind: 'shared' | 'sandbox' | 'server'; environment_id?: string | null; service_id?: string } | null): Promise<Room> {
    return request('POST', `${AGENTRY}/rooms/${seg(id)}`, { computer })
  },

  renameRoom(id: string, name: string): Promise<Room> {
    return request('POST', `${AGENTRY}/rooms/${seg(id)}`, { name })
  },

  async deleteRoom(id: string): Promise<void> {
    await request('DELETE', `${AGENTRY}/rooms/${seg(id)}`)
  },

  createRoom(input: CreateRoomParams): Promise<Room> {
    return request('POST', `${AGENTRY}/rooms`, input)
  },

  listRoomMessages(id: string): Promise<RoomMessageList> {
    return request('GET', `${AGENTRY}/rooms/${seg(id)}/messages`)
  },

  /** Posts one line; the answer says who will respond and whether the line was queued. */
  /** What editing the line `messageId` of a bot's chat would take back. */
  roomRewindPreview(id: string, messageId: string): Promise<RewindPreview> {
    return request('GET', `${AGENTRY}/rooms/${seg(id)}/rewind?message_id=${encodeURIComponent(messageId)}`)
  },

  sendRoomMessage(id: string, text: string, extra: { files?: UserFile[] | undefined; page?: RoomPage | undefined; screen?: RoomScreen | undefined; rewind?: (RewindChoice & { message_id: string }) | undefined } = {}): Promise<RoomMessageResult> {
    const files = (extra.files ?? []).flatMap((file) => file.id ?? [])
    return request('POST', `${AGENTRY}/rooms/${seg(id)}/messages`, { text, ...(files.length === 0 ? {} : { files }), ...(extra.page === undefined ? {} : { page: extra.page }), ...(extra.screen === undefined ? {} : { screen: extra.screen }), ...(extra.rewind === undefined ? {} : { rewind: extra.rewind }) })
  },

  /** Gives a queued line to the running turn; `sent: false` means it waits as before. */
  sendRoomMessageNow(id: string, messageId: string): Promise<{ id: string; object: 'room.message.sent'; sent: boolean }> {
    return request('POST', `${AGENTRY}/rooms/${seg(id)}/messages/${seg(messageId)}/send_now`)
  },

  /** Cancels only the in-flight turn; queued lines are kept and replayed. */
  stopRoom(id: string): Promise<RoomStopResult> {
    return request('POST', `${AGENTRY}/rooms/${seg(id)}/stop`)
  },

  /**
   * Signs out and returns where to go next (Keycloak's end-session URL or `/login`).
   * A 401/403 means the session is already gone, so that also lands on `/login`.
   */
  async logout(): Promise<string> {
    try {
      const body = await request<{ redirectTo?: string }>('POST', '/api/auth/logout')
      return body?.redirectTo ?? '/login'
    } catch (error) {
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) return '/login'
      throw error
    }
  },
}

/** `GET /agents/tool_groups` entry as the API sends it. */
interface WireToolGroup {
  id: string
  source?: 'agentry' | 'sandbox'
  label: string
  summary: string
  tools: Array<{ name: string; tokens: number | null; description?: string | null; parameters?: Record<string, unknown> | null }>
  tokens: number
  defaults: ToolGroupInfo['defaults']
  locked?: boolean
}
interface WireAgentTools {
  groups: Array<{ id: string; mode: AgentToolsReport['groups'][number]['mode']; source: AgentToolsReport['groups'][number]['source']; tokens: number }>
  tools: Array<{ name: string; group: string; tokens: number | null }>
  tokens: number
}
interface WirePreset {
  id: string
  name: string
  description?: string | null
  built_in: boolean
  tool_groups: AgentPreset['tool_groups'] | null
  tool_tokens?: { agent: number; bot: number }
}

function toToolGroup(g: WireToolGroup): ToolGroupInfo {
  return { ...(g.source === 'sandbox' ? { fromSandbox: true } : {}), name: g.id, title: g.label, description: g.summary, tools: g.tools.map((t) => ({ name: t.name, tokens: t.tokens ?? 0, description: t.description ?? null, parameters: t.parameters ?? null })), tokens: g.tokens, defaults: g.defaults, ...(g.locked ? { locked: true } : {}) }
}

function toPreset(p: WirePreset): AgentPreset {
  return { id: p.id, name: p.name, description: p.description ?? '', shipped: p.built_in, tool_groups: p.tool_groups ?? {}, estimated_tokens: p.tool_tokens?.agent ?? 0 }
}
