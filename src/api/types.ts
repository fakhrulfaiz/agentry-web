/**
 * Agentry wire types used by F1 (OpenAI Agents API shape, `OpenAI-Beta: agents=v1`).
 *
 * Copied from the backend `~/code/dsh-agents-api/src/types.ts` at commit 4307e21
 * (`src/history/projector.ts` for `StoredSessionItem`), trimmed to what the web
 * app reads or sends. Replace with types generated from `openapi/agentry.yaml`
 * once the backend publishes it.
 *
 * PROVISIONAL: the `approval` required action and the
 * `agent.session.input.approval_response` input event follow the backend
 * Task 6 mini-plan (`docs/superpowers/plans/2026-11-08-task-6-miniplan.md`) and
 * are not merged upstream yet. Status frames that carry them are ephemeral
 * (no SSE `id`).
 */

/** Session lifecycle reported on `agent.session` resources. */
export type SessionStatus = 'idle' | 'in_progress' | 'requires_action' | 'failed'
/** Turn lifecycle reported on `agent.session.turn` resources. */
export type TurnStatus = 'queued' | 'in_progress' | 'waiting' | 'completed' | 'failed' | 'cancelled'
/** Item completion reported on saved session items. */
export type ItemStatus = 'in_progress' | 'completed' | 'incomplete'
/** Tool-call completion reported on function, MCP, and command items. */
export type ToolCallStatus = 'in_progress' | 'completed' | 'failed' | 'incomplete'
export type ReasoningEffort = 'none' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh' | 'max'
export type ServiceTier = 'auto' | 'default' | 'flex' | 'priority' | 'fast'

/** Best-effort token accounting on session and turn resources. */
export interface OAITokenUsage {
  input_tokens: number
  input_tokens_details: { cached_tokens: number }
  output_tokens: number
  output_tokens_details: { reasoning_tokens: number }
  total_tokens: number
}

/** Cursor page returned by list endpoints. */
/** A skill Agentry can use, as `GET /v1/agents/skills` lists it. */
export interface AgentSkill {
  name: string
  description?: string
  source?: string
  /** `builtin` (Agentry's), `library` (yours), `private` (this agent's), `bundled` (always on). */
  kind?: 'builtin' | 'library' | 'private' | 'bundled'
  /** Installed skill id (library and private). */
  id?: string
  has_scripts?: boolean
  enabled?: boolean
}

/** One of the person's own skills on this computer; `in_library`: the library has one with this name. */
export interface ComputerSkill {
  name: string
  description: string
  folder: string
  in_library: boolean
}

/** A library or agent-private skill, as `GET /v1/agents/skills/installed` lists it. */
export interface InstalledSkill {
  id: string
  object: 'agent.skill'
  scope: 'library' | 'agent' | 'project'
  agent_id: string | null
  /** Set only for a project skill. */
  project_id?: string | null
  name: string
  description: string
  source: 'upload' | 'github' | 'editor' | 'chat'
  origin: { repo: string; path: string; ref: string; commit: string } | null
  content_hash: string
  has_scripts: boolean
  status: 'pending_review' | 'active'
  created_at: number
  updated_at: number
  /** Ids of your agents that use it. */
  used_by: string[]
}

/** `GET /v1/agents/skills/{id}`: what a review shows. */
export interface SkillManifest {
  skill: InstalledSkill
  files: { path: string; bytes: number }[]
  skill_md: string
}

/** `GET /v1/agents/skills/view/{name}`: a skill's files for the viewer. */
export interface SkillView {
  name: string
  description: string
  kind: 'builtin' | 'library' | 'private' | 'project' | 'sandbox'
  id?: string
  files: { path: string; bytes: number }[]
  skill_md: string
}

/** A skill found in a sandbox's `.agents/skills`, as `GET /v1/agents/environments/{id}/skills` lists it. */
export interface EnvironmentSkill {
  name: string
  description: string
  has_scripts: boolean
  files: number
}

/** Which skills a saved agent uses; absent or null uses every built-in. */
export interface AgentSkillSelection {
  builtin: string[]
  library: string[]
}

/** Which saved agents an agent may delegate to. `any` needs no ids; `off` never mounts the tool. */
export type AgentDelegationMode = 'any' | 'choose' | 'off'
export interface AgentDelegation {
  mode: AgentDelegationMode
  agent_ids: string[]
}

/** Composio app grants: app slug to `all` or exact tool slugs. */
export type AgentAppGrants = Record<string, 'all' | string[]>

/** A connected-app sign-in link found in a tool output. */
export interface ConnectRequest {
  toolkit: string | null
  url: string
  status: 'initiated' | 'active' | 'unknown'
}

/** A Host slash command, as `GET /v1/agents/commands` lists it. */
export interface AgentCommand {
  name: string
  description: string
  /** Placeholder for the text after the name; absent when the command takes none. */
  input_hint?: string
  accepts_attachments: boolean
}

/** `GET /v1/agents/commands`: the commands of one session's agent (empty without `session_id`). */
export interface AgentCommandList {
  object: 'list'
  data: AgentCommand[]
}

/** `GET /v1/agents/skills`: the skills Agentry can use (no paging fields). */
export interface AgentSkillList {
  object: 'list'
  data: AgentSkill[]
}

export interface OAIListResponse<T> {
  object: 'list'
  data: T[]
  first_id: string | null
  last_id: string | null
  has_more: boolean
}

/** One tool entry on an agent configuration. F1 only displays it, so it stays loose. */
export interface OAIToolConfig {
  type: string
  name?: string
  [key: string]: unknown
}

/** Saved or session-local agent configuration. */
export interface OAIAgent {
  id: string
  object: 'agent'
  /** Agentry extension: a built-in agent (`agentry`, the setup assistant): read-only, listed first. */
  built_in?: boolean
  created_at: number
  updated_at: number
  name: string | null
  instructions: string | null
  /** One-line summary for menus, cards and the delegation catalog; legacy records fall back to metadata/instructions. */
  description?: string
  /** With `runs_on`, that agent's own model; null is its default. */
  model: string | null
  metadata: Record<string, string>
  tools: OAIToolConfig[]
  /** Host tool mask: `allow` keeps only these names, `deny` hides these. */
  host_tools?: { allow?: string[] | null; deny?: string[] | null } | null
  multi_agent?: { enabled: boolean; max_concurrent_subagents?: number | null } | null
  reasoning?: { effort?: ReasoningEffort | null; summary?: 'auto' | 'none' | null } | null
  service_tier?: ServiceTier | null
  skills?: AgentSkillSelection | null
  apps?: AgentAppGrants | null
  send_policy?: 'ask' | 'auto' | null
  /** The web browser (sandbox chats only); `true` always, `false` never, absent or `null` auto (when the chat's sandbox has the browser). */
  browser?: boolean | null
  /** This computer's screen (desktop app, chats on This computer): asked first in each chat. */
  screen?: boolean | null
  /** The person's own computers, by the windows they share in Agentry Link. */
  computers?: 'off' | 'look' | 'use' | null
  /** Which saved agents this one may delegate to; absent means Any with no ids. */
  delegation?: AgentDelegation | null
  /** Per-agent learning (omitted means all off). */
  learning?: AgentLearningSettings | null
  /** Read-only: learned notes and skills waiting for review. */
  learning_pending?: number
  /** The preset this agent follows (`general`, an owner preset id) and only the tool-group modes it changes itself. */
  preset?: string | null
  tool_groups?: ToolGroupModes | null
  /** Only Agentry: the same behind the Ask Agentry button; absent there too: as `tool_groups`. */
  app_tool_groups?: ToolGroupModes | null
  /** Ids of the owner's registry MCP servers this agent uses. */
  mcp_servers?: string[] | null
  /** When tools ask before running (default `ask`). */
  approval_mode?: ApprovalMode
  /** Keys remembered by Always allow (at most 50). */
  always_allow?: string[]
  /** Coding goes to a signed-in coding tool; this agent's own file-writing and command tools are removed. */
  hand_over_coding?: boolean
  /** The agent that is this agent's or bot's brain: every plain message goes to it. Null: Agentry's own loop on purpose; absent: follows the owner's default brain. */
  /** `in_chat` (a chat's own agent): it answers in the chat itself, so messages go the normal way. */
  brain?: { tool: string; model?: string | null; in_chat?: boolean } | null
  /** The agent outside Agentry that answers (an id from `/agents/harnesses`), never beside `brain`. Null: Agentry's own loop on purpose; absent: not chosen. */
  runs_on?: string | null
}

/** How much a chat, agent or bot asks before acting: `ask`, auto-accept `edits`, or `full` access. */
export type ApprovalMode = 'ask' | 'edits' | 'full'

/** What an agent may learn from its chats (the server's `AGENTRY_SELF_LEARNING_ENABLED` only makes it available). */
export interface AgentLearningSettings {
  enabled: boolean
  memory: boolean
  auto_approve: boolean
}

/** A short fact an agent remembers: about the user, or about their work. */
export interface AgentNote {
  id: string
  kind: 'user' | 'work'
  content: string
  status: 'pending_review' | 'active'
  source_session_id: string | null
  created_at: number
  updated_at: number
}

/** A skill an agent proposed or learned from a chat. */
export interface LearnedSkill {
  id: string
  name: string
  description: string
  body: string
  status: 'pending_review' | 'active'
  source_session_id: string | null
  used_count: number
  /** A reviewed correction waiting beside the applied body. */
  pending_patch?: { body: string; reason: string; created_at: number }
  /** Locked: no patch proposal, approval or rollback. */
  locked?: boolean
  /** Pinned: the curator never archives it. */
  pinned?: boolean
  lifecycle?: 'active' | 'stale' | 'archived'
  last_used_at?: number | null
  created_at: number
  updated_at: number
}

/** One applied version of a learned skill. */
export interface SkillVersion {
  id: string
  version: number
  body: string
  description: string
  source: 'learned' | 'edited' | 'rollback'
  created_at: number
}

/** `GET /v1/agents/learning/usage`. */
export interface LearningUsage {
  object: 'agent.learning.usage'
  month: string
  reviews_today: number
  reviews: number
  tokens: number
  limits?: { reviews_per_day: number; review_tokens_per_month: number }
}

/** One review in `GET /v1/agents/{id}/learning/activity`. */
export interface LearningReview {
  at: string
  session_id: string
  trigger?: 'user' | 'scheduled' | 'delegated'
  outcome: 'decision' | 'failed'
  decision: { kind: string; reason?: string }
  proposals: number
  tools: string[]
  input_tokens: number
  output_tokens: number
  duration_ms: number
}

export interface LearningActivity {
  object: 'agent.learning.activity'
  agent_id: string
  data: LearningReview[]
}

/** `GET /v1/agents/{id}/learning`. */
export interface AgentLearning {
  object: 'agent.learning'
  agent_id: string
  settings: AgentLearningSettings
  notes: AgentNote[]
  /** Characters all active notes of a kind may hold together; an older API does not say. */
  note_limits?: Record<AgentNote['kind'], number>
  /** Learning that fails now; null or absent (an older API): it works, or was never tried. Times are unix seconds. */
  trouble?: { failures: number; since: number; last: number; reason: string } | null
  skills: LearnedSkill[]
  /** Skills the curator archived; restore one to use it again. */
  archived?: LearnedSkill[]
  /** The curator's last pass; `proposals` counts merge proposals made so far. */
  curator?: { last_run_at: number | null; proposals: number }
}

/** Body for `POST /v1/agents` (and, with every field optional, `POST /v1/agents/{id}`). */
export interface CreateAgentParams {
  mcp_servers?: string[] | null
  /** Null only beside `runs_on`: that agent's own default. */
  model: string | null
  name?: string | null
  instructions?: string | null
  metadata?: Record<string, string> | null
  host_tools?: { allow?: string[] | null; deny?: string[] | null } | null
  multi_agent?: { enabled: boolean; max_concurrent_subagents?: number | null } | null
  reasoning?: { effort?: ReasoningEffort | null } | null
  skills?: AgentSkillSelection | null
  apps?: AgentAppGrants | null
  send_policy?: 'ask' | 'auto' | null
  browser?: boolean | null
  /** This computer's screen (desktop app, chats on This computer): asked first in each chat. */
  screen?: boolean | null
  /** The person's own computers, by the windows they share in Agentry Link. */
  computers?: 'off' | 'look' | 'use' | null
  description?: string | null
  delegation?: AgentDelegation | null
  learning?: AgentLearningSettings | null
  approval_mode?: ApprovalMode
  always_allow?: string[]
  preset?: string | null
  tool_groups?: ToolGroupModes | null
  /** Only Agentry: the same behind the Ask Agentry button; absent there too: as `tool_groups`. */
  app_tool_groups?: ToolGroupModes | null
  /** Hand coding to a signed-in coding tool: this agent's own file-writing and command tools are removed. */
  hand_over_coding?: boolean
  /** The agent that is this agent's or bot's brain: every plain message goes to it. Null: Agentry's own loop on purpose; absent: follows the owner's default brain. */
  brain?: { tool: string; model?: string | null } | null
  /** The agent outside Agentry that answers, never beside `brain`. */
  runs_on?: string | null
}
/** On update, `'default'` for `brain` or `runs_on` removes the agent's own choice, so it follows the owner's default brain again. */
export type UpdateAgentParams = Omit<Partial<CreateAgentParams>, 'brain'> & { brain?: { tool: string; model?: string | null } | 'default' | null }

/** A draft agent from `POST /v1/agents/import`: create params whose model may be missing. */
export type AgentDraft = Omit<CreateAgentParams, 'model'> & { model?: string | null }

/** `POST /v1/agents/import` answer: a draft, or a GitHub folder's agent files to pick from. */
export type AgentImportResult =
  | { object: 'agent.import.draft'; draft: AgentDraft; source: { url?: string; format: 'ecc' | 'agentry' }; notes: string[] }
  | { object: 'agent.import.candidates'; data: Array<{ name: string; description: string; url: string }> }

/** An agent Library source of the user (`/v1/agents/library/sources`): a label and a GitHub folder or gist link. */
export interface LibrarySource {
  id: string
  object: 'library.source'
  label: string
  url: string
  created_at: number
}

/** One agent file of a Library source; add it with `importAgent({ url })`. */
export interface LibraryCandidate {
  name: string
  description: string
  url: string
}

/** How a tool group loads. Wave 1 uses `loaded` and `off`; `listed` and `searchable` come later and read as loaded. */
export type ToolGroupMode = 'loaded' | 'off' | 'listed' | 'searchable'
export type ToolGroupModes = Record<string, ToolGroupMode>

/** One group from `GET /v1/agents/tool_groups`: its tools, token cost and the server default per kind. */
export interface ToolGroupInfo {
  name: string
  title: string
  description: string
  tools: Array<{ name: string; tokens: number; description?: string | null; parameters?: Record<string, unknown> | null }>
  tokens: number
  defaults: { agent: ToolGroupMode; bot?: ToolGroupMode; builtin?: ToolGroupMode }
  /** Cannot be turned off (Core). */
  locked?: boolean
  /** Comes with a sandbox (its browser, its desktop): listed only, the API takes no switch for it. */
  fromSandbox?: boolean
}

/** `GET /v1/agents/{id}/tools`: what a new chat with the agent would carry. */
export interface AgentToolsReport {
  object: 'agent.tools'
  groups: Array<{ name: string; mode: ToolGroupMode; source: 'server' | 'preset' | 'agent' | 'chat'; tokens: number }>
  tools: Array<{ name: string; group: string; tokens: number }>
  total_tokens: number
}

/** An Agentry preset (not a DSH agent preset): a named bundle of tool-group modes. Shipped ones are read-only. */
export interface AgentPreset {
  id: string
  name: string
  description: string
  shipped: boolean
  tool_groups: ToolGroupModes
  settings?: Record<string, unknown>
  estimated_tokens: number
}
export interface PresetParams {
  name: string
  description?: string
  tool_groups: ToolGroupModes
  settings?: Record<string, unknown>
}

/** One Host tool from `GET /v1/agents/tools`. */
export interface HostToolInfo {
  name: string
  description?: string
}

/** Environment on a session. F1 never edits it. */
export interface OAIEnvironmentConfig {
  type: string
  /** Sandbox environments: a folder inside the workspace the chat starts in. */
  directory?: string
  [key: string]: unknown
}

/** An owner-scoped grouping of chats (`GET /v1/agents/projects`). */
export interface OAIProject {
  id: string
  object: 'project'
  name: string
  status: 'active' | 'archived'
  pinned: boolean
  agent_id: string | null
  /** `null` means the default workspace. */
  environment: OAIEnvironmentConfig | null
  /** What every chat in the project is told; an older API leaves it out. */
  instructions?: string | null
  archived_at: number | null
  created_at: number
  updated_at: number
}

/** Body for `POST /v1/agents/projects`. */
export interface CreateProjectParams {
  name: string
  agent_id?: string | null
  environment?: OAIEnvironmentConfig | null
  pinned?: boolean
  instructions?: string | null
}

/** A file every chat of a project can read. */
export interface ProjectFile {
  name: string
  bytes: number
  modified_at: number
}

/** Body for `POST /v1/agents/projects/{id}`; omitted fields are left alone. */
export type UpdateProjectParams = Partial<CreateProjectParams>

/** One selectable answer offered to the user (DSH `AskUserQuestionOption`). */
export interface AskUserQuestionOption {
  label: string
  description?: string
}

/** One question in a user-questions request (DSH `AskUserQuestionItem`, presentation intent omitted). */
export interface AskUserQuestionItem {
  id: string
  question: string
  detail?: string
  header?: string
  options?: AskUserQuestionOption[]
  multiSelect?: boolean
  intent?: { kind: string; [key: string]: unknown }
}

/** Approval or question the user must answer (PROVISIONAL, backend Task 6). */
export interface OAIApprovalAction {
  type: 'approval'
  id: string
  kind: 'tool_approval' | 'sandbox_escalation' | 'user_question'
  prompt: string
  options: string[]
  tool_name?: string
  call_id?: string
  questions?: AskUserQuestionItem[]
  /** Set when a subagent of this session asked (its id in `/subagents`); answer it on this session as usual. */
  subagent_id?: string
  /** True when Always allow may be offered for this call. */
  can_remember?: boolean
  /** What Always allow would remember (`cmd:npm test`, `composio:GMAIL_SEND_EMAIL`, `tool:x`). */
  remember_key?: string
}

/** Action the application must complete before work can continue. */
export type OAIRequiredAction =
  | {
    type: 'function_call'
    name: string
    arguments: Record<string, unknown>
    turn_id: string
    call_id: string
  }
  | {
    type: 'environment_connection'
    environment_id: string
  }
  | OAIApprovalAction

/** Durable session resource. */
export interface OAIAgentSession {
  id: string
  object: 'agent.session'
  created_at: number
  last_active_at: number
  status: SessionStatus
  error: string | null
  metadata: Record<string, string>
  vault_ids: string[]
  agent: OAIAgent
  environment: OAIEnvironmentConfig
  /** `null` means Unfiled. */
  project_id: string | null
  required_actions: OAIRequiredAction[]
  usage: OAITokenUsage | null
  /** The level this chat runs at (its own, else the agent's or bot's). */
  approval_mode?: ApprovalMode
}

/** One cycle of work inside a session. */
export interface OAITurn {
  /** A rewind took it back. */
  taken_back?: true
  id: string
  object: 'agent.session.turn'
  session_id: string
  agent_id: string
  status: TurnStatus
  created_at: number
  started_at?: number | null
  completed_at?: number | null
  subagent_id?: string | null
  error?: { code: string; message: string } | null
  usage?: OAITokenUsage | null
}

/**
 * A subagent: a Host child session a turn delegated to (`GET .../subagents`).
 * Its turns and items are on their own routes and never on the parent stream.
 */
export interface OAISubagent {
  id: string
  object: 'agent.session.subagent'
  session_id: string
  parent_session_id: string
  status: 'active' | 'closed'
  created_at: number
  closed_at?: number
  /** Model of the child's latest model request; `null` before its first (absent from older backends). */
  model?: string | null
  /** Display name of an external helper such as `Claude Code` (it runs without a child session). */
  name?: string
  /** The external provider behind the helper (`claude-code`). */
  provider?: string
  /** CLI session id used by `claude --resume`, when an external helper started one. */
  transcript_id?: string
  /** Coding runs only: the user sent the task straight to the tool with `@` (no model call started it). */
  direct?: boolean
  /** Coding runs only: the agent is the chat's brain, so the run is the reply itself and not work handed over. */
  brain?: boolean
  /** Coding runs only: it has used the chat's browser. */
  used_browser?: boolean
  /** Coding runs only: the full task text. */
  task?: string
  /** Coding runs only: the run's own status word (`status` stays `active` or `closed`). */
  run_status?: CodingRunStatus
  /** Coding runs only: why the run did not complete; null when it completed, was stopped or still runs. */
  failure?: CodingFailure | null
  /** Coding runs only: tokens and the tool's own cost estimate; null when it reported none. */
  usage?: RunUsage | null
  /** Coding runs only: plan windows the tool reported during the run. */
  plan?: PlanWindow[]
  /** Coding runs only: files the run changed. */
  changes?: ChangedFile[]
  /** Coding runs only: web pages (HTML files) it wrote and did not hand over itself, relative to the workspace. */
  pages?: string[]
}

export type CodingRunStatus = 'running' | 'completed' | 'failed' | 'cancelled' | 'interrupted'
export type CodingFailure = 'limit' | 'signed_out' | 'lost_session' | 'timeout' | 'other'

/** One plan window a coding tool reported. `used` is 0 to 1, or null when unknown or already reset. */
export interface PlanWindow {
  window: 'five_hour' | 'weekly' | 'other'
  label: string
  used: number | null
  /** Unix seconds. */
  resets_at: number | null
  status: 'ok' | 'warning' | 'reached'
}

export interface RunUsage {
  input_tokens: number
  output_tokens: number
  cached_tokens: number
  cost_estimate_usd: number | null
}

export interface ChangedFile {
  path: string
  added: number
  removed: number
}

/** The newest retained output of a background job (bounded by the route: 16 KiB in the list, 64 KiB for one job). */
export interface OAIJobOutput {
  text: string
  total_bytes: number
  /** Earlier output is not included. */
  truncated: boolean
}

/**
 * A background job of this session (`GET .../jobs`): a command the agent runs
 * in the background (or a foreground one while it runs), or a workflow.
 * Live changes come as ephemeral `agent.session.job.*` events; jobs live in
 * the API's memory only.
 */
export interface OAIJob {
  id: string
  object: 'agent.session.job'
  session_id: string
  /** Producer kind: `bash`, `workflow`, ... */
  kind: string
  /** The command line for shell jobs. */
  command: string
  status: 'running' | 'stopping' | 'completed' | 'killed' | 'failed'
  /** Live progress while running; the terminal reason once settled (`exit code: 0`). */
  detail: string | null
  exit_code: number | null
  /** Epoch seconds. */
  started_at: number
  finished_at: number | null
  /** Absent on stream events and kill answers. */
  output?: OAIJobOutput
}

/** Text part on a message item. */
export interface OAITextContentPart {
  type: 'input_text' | 'output_text'
  text: string
}

/** A file the user attached: `input_image` or `input_file` after the text part. */
export interface OAIFileContentPart {
  type: 'input_image' | 'input_file'
  /** Absent when the file was not uploaded through the API (name and size only). */
  file_id?: string
  filename: string
  bytes?: number
  media_type?: string
  width?: number
  height?: number
}

/** A file staged by `POST /agents/files`. */
export interface OAIFileObject {
  id: string
  object: 'file'
  bytes: number
  filename: string
  media_type: string
  status: 'staged' | 'attached'
}

/** Saved user or assistant message. */
/**
 * When Agentry's Session log recorded an item, epoch milliseconds (an Agentry
 * extension; each field only when recorded: a running call has no end yet).
 */
export interface OAIItemTiming {
  /** An assistant step's start, or when a tool was called. */
  started_at_ms?: number
  /** An assistant step's first streamed token. */
  first_token_at_ms?: number
  /** When it finished: the reply settled, the tool answered, the message was logged. */
  completed_at_ms?: number
}

export interface OAIMessageItem {
  id: string
  type: 'message'
  role: 'user' | 'assistant'
  content: Array<OAITextContentPart | OAIFileContentPart>
  phase?: 'commentary' | 'final_answer' | null
  status: ItemStatus
  turn_id: string
  step?: number
  usage?: OAITokenUsage
  timing?: OAIItemTiming
}

/** Saved function call. */
export interface OAIFunctionCallItem {
  id: string
  type: 'function_call'
  name: string
  call_id: string
  arguments: Record<string, unknown> | string
  status: ToolCallStatus
  turn_id: string
  step?: number
  timing?: OAIItemTiming
}

/** Saved function-call result. */
export interface OAIFunctionCallOutputItem {
  id: string
  type: 'function_call_output'
  call_id: string
  output: string
  error?: string | null
  status: ToolCallStatus
  turn_id: string
  timing?: OAIItemTiming
  /** A sign-in link for a connected app; shown as a Connect button. */
  connect_request?: ConnectRequest
  /** Images the tool returned; bytes via `GET /agents/files/{file_id}/content`. */
  images?: OAIOutputImagePart[]
}

/** One image a tool returned (a screenshot, `read_image`). */
export interface OAIOutputImagePart {
  type: 'output_image'
  file_id?: string
  filename?: string
  media_type: string
  bytes: number
  width?: number
  height?: number
}

/** Saved MCP tool call. */
export interface OAIMcpCallItem {
  id: string
  type: 'mcp_call'
  server_label: string
  name: string
  arguments: Record<string, unknown>
  output?: unknown
  error?: string | null
  status: ToolCallStatus
  turn_id: string
}

/** Saved shell or terminal command. */
export interface OAICommandExecutionItem {
  id: string
  type: 'command_execution'
  command: string
  cwd?: string
  exit_code?: number
  output?: string
  duration_ms?: number
  status: ToolCallStatus
  turn_id: string
  step?: number
  timing?: OAIItemTiming
}

/** Saved reasoning summary. */
export interface OAIReasoningItem {
  id: string
  type: 'reasoning'
  summary?: Array<{ type: 'summary_text'; text: string }>
  status: ItemStatus
  turn_id: string
  step?: number
  timing?: OAIItemTiming
}

/** One saved session item. */
export type OAISessionItem =
  | OAIMessageItem
  | OAIFunctionCallItem
  | OAIFunctionCallOutputItem
  | OAIMcpCallItem
  | OAICommandExecutionItem
  | OAIReasoningItem
  | OAISlashCommandItem

/** Result of a Host slash command; human-only (never reaches the model). `turn_id` is null between turns. */
export interface OAISlashCommandItem {
  id: string
  type: 'slash_command'
  command_id: string
  name: string
  args?: string
  status: 'completed' | 'failed'
  text?: string
  turn_id: string | null
}

/** `POST .../commands/{name}`: the outcome and the item it produced. */
export interface CommandRunResponse {
  command_id: string
  name: string
  status: 'success' | 'error'
  text?: string
  item: OAISlashCommandItem
}

/** One saved item, with the child id when it belongs to a subagent (`GET .../items`). */
export type StoredSessionItem = OAISessionItem & {
  /** A rewind took it back: the agent no longer has it. */
  taken_back?: true
  subagent_id?: string
  /** Runs of coding agents only: the call that started the agent's own helper this item belongs to. */
  parent_call_id?: string
}

/** User, assistant, or system input message. */
export interface OAIInputMessage {
  role: 'user' | 'assistant' | 'system'
  content?: Array<{ type: string; text?: string; file_id?: string }>
}

/** Answer to an approval or question (PROVISIONAL, backend Task 6). */
export interface OAIApprovalResponseInputEvent {
  type: 'agent.session.input.approval_response'
  id: string
  decision: 'approve' | 'deny' | 'answer'
  /** For a one-question `answer`: `{ selected: string[]; custom?: string }`; otherwise `{ answers: [...] }`. */
  payload?: unknown
}

/** Input event accepted by `POST /v1/agents/sessions/{session_id}/events`. */
export type OAIInputEvent =
  | {
      type: 'agent.session.input.message'
      input: OAIInputMessage[]
      /** Switches the session's model before the message is queued. */
      model?: string
      /** Switches the session's reasoning effort before the message is queued; `null` clears it back to the agent's default. */
      reasoning?: { effort: ReasoningEffort | null }
    }
  | { type: 'agent.session.input.cancel' }
  | OAIApprovalResponseInputEvent

/** Body for `POST /v1/agents/sessions`. */
export interface CreateSessionParams {
  /** `runs_on` with that agent's own `model` (null: its default); neither of them follows the owner's default. */
  agent?: { model?: string | null; runs_on?: string | null; [key: string]: unknown }
  agent_id?: string
  metadata?: Record<string, string> | null
  input?: string | OAIInputMessage[]
  stream?: boolean
  /** Attaches the chat to this Project and inherits its agent and environment unless overridden. */
  project_id?: string | null
}

/**
 * A task's timing, DSH's tagged union (`ScheduleTiming` in the backend OpenAPI).
 * Reads echo `at` as a UTC instant and `time` as `HH:mm:ss.SSS`; the client sends
 * an RFC 3339 instant for `at` and an explicit IANA zone for the other kinds.
 */
export type ScheduleTiming =
  | { kind: 'after'; after_seconds: number }
  | { kind: 'at'; at: string }
  | { kind: 'every'; every_seconds: number }
  | { kind: 'daily'; daily: { time: string; time_zone: string } }
  | { kind: 'weekly'; weekly: { time: string; time_zone: string; weekdays: number[] } }
  | { kind: 'cron'; cron: { expression: string; time_zone: string } }
  | { kind: 'rrule'; rrule: string }

export type ScheduleStatus = 'active' | 'paused' | 'ended'

/** One delivery of a scheduled task (receipt, not a completion). */
export interface AgentScheduleRun {
  scheduled_at: string
  delivered_at: string
  message_id: string
  session_id: string
}

/** A scheduled agent task (`/v1/agents/schedules`). */
export interface AgentSchedule {
  id: string
  object: 'agent.schedule'
  title: string
  prompt: string
  timing: ScheduleTiming
  status: ScheduleStatus
  next_run_at: string | null
  created_at: string
  updated_at: string
  revision: string
  session_id: string
  running: boolean
  last_run: AgentScheduleRun | null
  /** Message the owner (in a paired channel) when a run finishes. */
  notify_on_finish?: boolean
}

/** Delivery history page (`GET …/schedules/{id}/runs`). */
export interface ScheduleRunList {
  object: 'list'
  data: AgentScheduleRun[]
  has_more: boolean
  next_before: string | null
}

/** Body for `POST /v1/agents/schedules`. */
export interface CreateScheduleParams {
  title: string
  prompt: string
  timing: ScheduleTiming
  session_id?: string
  agent_id?: string
  agent?: { model?: string | null; /** Null: Agentry's own loop, for a saved agent that runs outside. */ runs_on?: string | null; reasoning?: { effort?: ReasoningEffort }; instructions?: string }
  /** `EnvironmentConfig`; ignored by the server when `session_id` is set. No UI sets it. */
  environment?: OAIEnvironmentConfig
  notify_on_finish?: boolean
}

/** Body for `POST /v1/agents/schedules/{id}`; optional `revision` (the record's `updated_at`) guards against concurrent edits (409). */
export interface UpdateScheduleParams {
  title?: string
  prompt?: string
  timing?: ScheduleTiming
  revision?: string
  notify_on_finish?: boolean
}

// ---------- Bots and rooms (personal v1) ----------

/** A bot's room-facing state. `working` and `needs_you` are set by the turn engine. */
export type BotPresence = 'available' | 'working' | 'needs_you' | 'paused'
export type BotMascotBody = 'pointer' | 'orb' | 'tile' | 'capsule' | 'drop' | 'prism' | 'comet'
  | 'ghost' | 'cat' | 'bunny' | 'bear' | 'cloud' | 'star' | 'flower' | 'cookie' | 'heart' | 'droid' | 'egg' | 'hexagon' | 'sprout' | 'mushroom' | 'gem' | 'pebble'
export type BotMascotTexture = 'glossy' | 'plush' | 'clay' | 'metal' | 'spots' | 'stripes'
export type BotMascotFace = 'friendly' | 'curious' | 'focused' | 'sleepy' | 'playful' | 'calm' | 'wink' | 'surprised' | 'thoughtful'
  | 'happy' | 'laughing' | 'cool' | 'cheeky' | 'smirk' | 'shy' | 'determined' | 'grumpy' | 'dreamy' | 'starry' | 'smitten' | 'pixel' | 'cyclops'

/**
 * A bot is a separate agent row copied from a saved agent; `id === bot_id` is the
 * agent id. Social text lives here as profile data, never in the agent prompt.
 */
export interface BotProfile {
  id: string
  bot_id: string
  object: 'bot'
  source_agent_id: string | null
  name: string
  description: string | null
  handle: string
  greeting: string | null
  social_prompt: string | null
  /** Avatar icon name from the saved-agent allow-list. */
  icon?: string
  /** Avatar colour name from the saved-agent allow-list. */
  color?: string
  mascot_body?: BotMascotBody
  mascot_face?: BotMascotFace
  mascot_texture?: BotMascotTexture
  /** Department folder; `null` or absent means the Bots section. */
  department_id?: string | null
  /** The crowned Agentry bot: its name, look and brief are fixed. */
  crowned?: boolean
  presence: BotPresence
  /** The server this bot was moved to; it is paused here. */
  moved_to?: string
  /** `null` means every bot of this owner; otherwise an explicit allow-list. */
  contact_scope: string[] | null
  /** Sandbox environment the bot works in; `null` runs on this server. */
  environment_id?: string | null
  /** Its computer (older APIs omit it; then `environment_id` says it all). */
  computer?: BotComputerSetting
  /** Record the bot's screen while it works (default on for bots with a computer). */
  record_screen?: boolean
  approval_mode?: ApprovalMode
  always_allow?: string[]
  /** Coding goes to a signed-in coding tool; the bot's own file-writing and command tools are removed. */
  hand_over_coding?: boolean
  created_at: number
  updated_at: number
  /** The agent that is this bot's brain, its own or the owner's default; null: Agentry's own loop. Absent from an older API. */
  brain?: { tool: string; model?: string | null } | null
  /** The agent outside Agentry that answers for this bot, its own or the owner's default, with `model` as that agent's model. */
  runs_on?: string | null
  model?: string | null
}

/** What kind of computer a bot works on. */
export type BotComputerKind = 'shared' | 'own' | 'desktop' | 'sandbox' | 'server'

/** A bot's computer choice; `environment_id` is set once its own computer exists or a sandbox is picked. */
export interface BotComputerSetting {
  kind: BotComputerKind
  environment_id: string | null
  /** The sandbox service it is on. */
  service_id?: string
}

/** How a bot's computer is right now. */
export type BotComputerState = 'ready' | 'asleep' | 'starting' | 'unreachable' | 'none'

/** One row of `GET /v1/agents/bots/computers`: a bot's computer, or a chat whose override differs. */
export interface BotComputer {
  bot_id: string
  service_id?: string
  room_id?: string
  kind: BotComputerKind
  environment_id: string | null
  name: string | null
  place: string | null
  state: BotComputerState
  state_at?: number | null
}

export interface BotComputerList {
  object: 'list'
  now?: number
  data: BotComputer[]
}

/** The wire shape returned by the bot routes; kept short for UI callers. */
export type Bot = BotProfile

/** Body for `POST /v1/bots`. */
export interface CreateBotParams {
  /** Omit for a new bot that sets itself up in its chat. */
  source_agent_id?: string
  name?: string
  handle?: string
  greeting?: string
  social_prompt?: string
}

/** Body for `POST /v1/bots/{id}/update`. Harness instructions and tools are not writable here. */
export interface UpdateBotParams {
  name?: string
  handle?: string
  greeting?: string | null
  social_prompt?: string | null
  icon?: string
  color?: string
  mascot_body?: BotMascotBody
  mascot_face?: BotMascotFace
  mascot_texture?: BotMascotTexture
  department_id?: string | null
  presence?: BotPresence
  contact_scope?: string[] | null
  environment_id?: string | null
  computer?: { kind: BotComputerKind; environment_id?: string | null; service_id?: string }
  record_screen?: boolean
  approval_mode?: ApprovalMode
  always_allow?: string[]
  hand_over_coding?: boolean
}

/** One chat of `GET /agents/search`. */
export interface FoundChat {
  session_id: string
  title: string
  /** `step`: in something the agent did (a tool call). */
  in: 'title' | 'user' | 'assistant' | 'step'
  /** The piece of the message around the words; null when the title has them. */
  snippet: string | null
  at: number
  bot_id: string | null
  room_id: string | null
}

export interface BotList {
  object: 'list'
  data: Bot[]
}

/** A named folder of bots. Folders group bots; they never limit who a bot can ask. */
export interface BotDepartment {
  id: string
  object: 'bot_department'
  name: string
  position: number
  created_at: number
  updated_at: number
}

export interface BotDepartmentList {
  object: 'list'
  data: BotDepartment[]
}

/** A bot's 1:1 chat. */
export interface Room {
  id: string
  object: 'room'
  kind: 'dm'
  name: string | null
  /** Exactly one bot. */
  member_bot_ids: string[]
  /** True while one turn owns the room; new lines queue instead of running in parallel. */
  busy: boolean
  /** This chat's own computer, or `null`/absent to use the bot's. */
  computer?: { kind: 'shared' | 'sandbox' | 'server'; environment_id?: string | null; service_id?: string } | null
  /** `app`: a chat of the Ask Agentry button, where Agentry has its setup tools. Absent: a chat in Bot mode or a channel. */
  place?: 'app'
  created_at: string
  updated_at: string
}

/** Who wrote a room line; the owner is not a member row. */
export type RoomMessageAuthor = { kind: 'you' } | { kind: 'bot'; bot_id: string }
/** `app`: a mini app the bot showed; `text` is JSON `{ app_id, title, html }`. */
export type RoomMessageRole = 'user' | 'assistant' | 'system' | 'activity' | 'approval' | 'app' | 'files' | 'site'

/** A question or permission request kept in a transcript; shared by any kind of chat. */
export interface ActionRecord {
  id: string
  status?: 'approved' | 'denied' | 'answered' | 'skipped' | 'cancelled'
  answer?: string
}

/** A file sent with a room line. */
export interface RoomFile {
  id: string
  name: string
  media_type: string
  bytes: number
}

/** The page of the app a room line was sent from. */
export interface RoomPage {
  path: string
  title?: string
}

/** The screen chosen for the bot to work on: its own desktop, a window shared from the person's own computer, or that computer itself. */
export type RoomScreen = { kind: 'desktop' } | { kind: 'computer'; computer: string } | { kind: 'window'; window: string; title?: string; computer?: string }

export interface RoomMessage {
  /** A rewind took the line back. */
  taken_back?: true
  id: string
  object: 'room.message'
  room_id: string
  author: RoomMessageAuthor
  role: RoomMessageRole
  text: string
  session_id: string | null
  /** Source item in the room session, so a stored reply matches its live stream. */
  item_id?: string
  /** The user line a bot reply answers; the API returns replies in conversation order. */
  reply_to?: string
  /** On an `approval` line: the action asked, and how it ended once it has. */
  action?: ActionRecord
  /** On your line: the files sent with it (`text` may then be empty). */
  files?: RoomFile[]
  /** On your line: the page it was sent from. */
  page?: RoomPage
  /** The API marks a line that is still waiting in the room queue. */
  queued?: boolean
  created_at: string
}

export interface RoomList {
  object: 'list'
  data: Room[]
}

export interface RoomMessageList {
  object: 'list'
  data: RoomMessage[]
}

/** Body for `POST /v1/rooms`: a bot's 1:1 chat. */
export interface CreateRoomParams {
  name?: string | null
  member_bot_ids: string[]
  place?: 'app' | undefined
}

/** Answer to a posted line: who will answer, or why the line was queued/refused. */
export interface RoomMessageResult {
  responders: string[]
  queued: boolean
  ambiguous: boolean
  message: RoomMessage
}

export interface RoomStopResult {
  id: string
  object: 'room.stopped'
  stopped: true
  queued: number
  room: Room
}

/** One Chat SDK adapter and the safe, non-secret status exposed to the dashboard. */
export interface ChannelSetupField {
  key: string
  option: string
  description: string
  secret: boolean
  value_type: 'string' | 'boolean' | 'number' | 'string[]'
}

export interface ChannelSetupSchema {
  required: ChannelSetupField[]
  credential_modes: Array<{ label: string; fields: ChannelSetupField[] }>
  optional: ChannelSetupField[]
  config: string[]
  notes?: string
}

export interface ChannelAdapterStatus {
  id: string
  name: string
  category: 'messaging' | 'source' | 'web'
  configured: boolean
  enabled: boolean
  can_receive_messages: boolean
  can_reply: boolean
  setup_url: string
  setup?: ChannelSetupSchema
  /** The channel runtime for an enabled adapter; an older API sends neither. */
  state?: 'off' | 'starting' | 'running' | 'failed'
  error?: string
}

export interface ChannelCatalog {
  object: 'list'
  data: ChannelAdapterStatus[]
}

export interface ChannelConfigStatus {
  provider: string
  configured: boolean
  last4: string | null
  updated_at: number | null
}

export interface ChannelConfigList {
  object: 'list'
  secrets_enabled: boolean
  data: ChannelConfigStatus[]
}

export interface ChannelBinding {
  id: string
  provider: string
  platform_user_id: string
  agent_id: string | null
  session_id: string | null
  created_at: number
  updated_at: number
}

export interface ChannelBindingList {
  object: 'list'
  data: ChannelBinding[]
}

export interface ChannelPairCode {
  code: string
  provider: string
  expires_at: number
}

/** Output event written on the session SSE stream. */
/** Who allowed a call without asking: the chat's approval level, or an Always-allow entry. */
export type AutoAllowed = 'level' | 'always_allow'

export type OAISessionEvent =
  | { type: 'agent.session.created'; event_id: string; session: OAIAgentSession }
  | { type: 'agent.session.idle'; event_id: string; session: OAIAgentSession }
  | { type: 'agent.session.in_progress'; event_id: string; session: OAIAgentSession }
  | { type: 'agent.session.requires_action'; event_id: string; session: OAIAgentSession }
  | { type: 'agent.session.failed'; event_id: string; session: OAIAgentSession }
  | { type: 'agent.session.turn.created'; event_id: string; session_id: string; turn: OAITurn }
  | { type: 'agent.session.turn.in_progress'; event_id: string; session_id: string; turn: OAITurn }
  | { type: 'agent.session.turn.completed'; event_id: string; session_id: string; turn_id: string; turn: OAITurn; usage?: OAITokenUsage | null }
  | { type: 'agent.session.turn.failed'; event_id: string; session_id: string; turn_id: string; turn: OAITurn; usage?: OAITokenUsage | null }
  | { type: 'agent.session.turn.cancelled'; event_id: string; session_id: string; turn_id: string; turn: OAITurn; usage?: OAITokenUsage | null }
  | { type: 'agent.session.turn.item.added'; event_id: string; session_id: string; turn_id: string; item: OAISessionItem }
  | { type: 'agent.session.turn.item.done'; event_id: string; session_id: string; turn_id: string; item: OAISessionItem }
  | { type: 'agent.session.item.done'; event_id: string; session_id: string; turn_id: string | null; item: OAISlashCommandItem }
  | { type: 'agent.session.turn.output_text.delta'; event_id: string; item_id: string; output_index: number; content_index: number; session_id: string; turn_id: string; delta: string }
  | { type: 'agent.session.turn.output_text.done'; event_id: string; item_id: string; output_index: number; content_index: number; session_id: string; turn_id: string; text: string }
  | { type: 'error'; event_id: string; session_id?: string; error: { message: string; type?: string; code?: string } }
  // Live only: a piece of the raw JSON argument text of a `show_app` call still being written; `offset` is the length sent before it.
  | { type: 'agent.session.tool_call.delta'; event_id: string; session_id: string; call_id: string; name: 'show_app'; offset: number; delta: string }
  // Subagent activity (live only: no SSE id, never replayed; re-read `/subagents` on open and reconnect).
  | { type: 'agent.session.subagent.created'; event_id: string; session_id: string; subagent: OAISubagent }
  | { type: 'agent.session.subagent.updated'; event_id: string; session_id: string; subagent: OAISubagent; turn: OAITurn }
  | { type: 'agent.session.subagent.closed'; event_id: string; session_id: string; subagent: OAISubagent }
  | { type: 'agent.session.subagent.item.added'; event_id: string; session_id: string; subagent_id: string; turn_id: string; item: StoredSessionItem }
  | { type: 'agent.session.subagent.item.done'; event_id: string; session_id: string; subagent_id: string; turn_id: string; item: StoredSessionItem }
  // Live only: what the agent that answers the chat (Claude Code) writes or does now, before that is an item. Whole each time; empty once it is saved.
  | { type: 'agent.session.writing'; event_id: string; session_id: string; text: string; doing?: { kind: 'thinking'; line?: string } | { kind: 'tool'; name: string } }
  | { type: 'agent.session.job.updated'; event_id: string; session_id: string; job: OAIJob }
  | { type: 'agent.session.job.removed'; event_id: string; session_id: string; job_id: string }
  // Live only: an agent with learning on proposed (or saved) a skill or note after a turn.
  // The chat went back to before a message: these items and turns are taken back.
  | { type: 'agent.session.rewound'; event_id: string; session_id: string; item_id: string; item_ids: string[]; turn_ids: string[] }
  | { type: 'agent.session.learning.proposed'; event_id: string; session_id: string; agent_id: string; kind: 'skill' | 'note'; name?: string; preview: string; status: 'pending_review' | 'active' }
  // Live only: a tool call was allowed without asking, by the chat's approval level or an Always-allow entry.
  | { type: 'agent.session.approval.auto'; event_id: string; session_id: string; approval_id: string; tool_name: string; call_id?: string; prompt: string; decided_by: AutoAllowed; subagent_id?: string }

/** Session-status events: each carries the full session resource. */
export type OAISessionStatusEvent = Extract<OAISessionEvent, { session: OAIAgentSession }>

/** Error body Agentry answers with (`{ error: { type, message, code } }`). */
export interface OAIErrorBody {
  error: { type?: string; message?: string; code?: string }
}

/** One file under a session's workspace (or S3 artifact store), as the backend lists it (`GET /v1/agents/sessions/{id}/artifacts`). */
export interface SessionArtifactEntry {
  path: string
  size?: number
  last_modified?: string
  /** The agent's note from `present`, shown as the card subtitle. */
  description?: string
}

/** One file the agent delivered with `present` (`GET /v1/agents/sessions/{id}/deliverables`). */
export interface SessionDeliverableEntry {
  /** Workspace-relative when inside the workspace, otherwise absolute. */
  path: string
  description?: string
  turn_id: string
  /** Epoch seconds. */
  created_at: number
}

export interface SessionDeliverableList {
  object: 'list'
  data: SessionDeliverableEntry[]
}

/** The latest version of one `show_app` app of a chat (`GET /v1/agents/sessions/{id}/apps`). */
export interface SessionApp {
  app_id: string
  title: string
  kind: 'app' | 'slides' | 'page' | 'doc' | 'sheet' | 'deck'
  /** Epoch seconds. */
  updated_at: number
  versions: number
  html: string
  /** The current version is a person's edit, not the agent's last `show_app` call. */
  edited?: boolean
}

/** What `POST /v1/agents/sessions/{id}/apps` answers: the new app without its text. */
export type CreatedSessionApp = Pick<SessionApp, 'app_id' | 'title' | 'kind' | 'updated_at'>

export interface SessionAppList {
  object: 'list'
  data: SessionApp[]
}

/** One file a turn changed (`GET /v1/agents/sessions/{id}/turns/{turn_id}/changes`). */
export interface TurnChangedFile {
  /** Index for the diff route. */
  index: number
  /** Workspace-relative. */
  path: string
  display: string
  added: number
  deleted: number
  binary?: true
  oversized?: true
}

/** The files a turn changed; `available: false` when nothing was recorded or the summary is gone. */
/** What going back to before a message would take (`GET .../rewind`). */
export interface RewindPreview {
  messages: number
  files: Array<{ path: string; display: string; added: number; deleted: number }>
  total: number
  can_restore: boolean
  reason: 'summarised' | 'turn_running' | 'not_supported' | null
}

/** How to go back: whether the files changed since go back too. */
export interface RewindChoice {
  restore_files: boolean
  force?: boolean
}

export interface TurnChanges {
  object: 'agent.session.turn.changes'
  turn_id: string
  available: boolean
  total: number
  added: number
  deleted: number
  /** Changed files outside the workspace: counted, never listed. */
  outside: number
  files: TurnChangedFile[]
  /** `ready`: the files can be put back; `undone`: they were; null or missing: neither. */
  undo?: 'ready' | 'undone' | null
}

export interface TurnChangesListEntry {
  turn_id: string
  total: number
  added: number
  deleted: number
  outside: number
}

export interface TurnChangeHunk {
  old_start: number
  old_lines: number
  new_start: number
  new_lines: number
  /** Each line keeps its `+`, `-` or space prefix. */
  lines: string[]
}

/** One changed file before and after a turn. */
export interface TurnChangeDiff {
  object: 'agent.session.turn.change'
  kind: 'text' | 'binary' | 'oversized'
  path: string
  display: string
  before?: boolean
  after?: boolean
  hunks?: TurnChangeHunk[]
  coarse?: boolean
}

export interface SessionArtifactList {
  object: 'list'
  data: SessionArtifactEntry[]
}

/**
 * An artifact the Artifacts page shows — a `SessionArtifactEntry` enriched by
 * `src/artifacts/artifact.ts` with its session's context. `content_url` holds
 * the `/v1`-prefixed API path of the bytes,
 * `/v1/agents/sessions/{id}/artifacts/{path}`; the BFF streams them and
 * `?download=1` forces an attachment.
 */
export interface Artifact {
  id: string
  name: string
  path: string
  size: number
  mime_type: string
  session_id: string
  session_title?: string
  updated_at: string
  content_url: string
  /** The agent's note from `present`, when it gave one. */
  description?: string
}

/** A sandbox provider and what it supports (`GET /agents/environments/providers`). */
export interface SandboxProvider {
  object: 'sandbox.provider'
  name: string
  default: boolean
  capabilities: { templateFields: string[]; files: boolean; exec: boolean }
  /** Whether the provider can create environments now; `reason` says why not. */
  available?: boolean
  reason?: string
  /** The service version (Agentry Sandbox). */
  version?: string
  /** Agentry Sandbox: the image used when a template names none, and what it ships. */
  default_image?: { name: string; runtimes?: Record<string, string>; python_packages?: string[]; tools?: string[] }
  /** Agentry Sandbox: the places a sandbox can run, default first. */
  places?: SandboxPlace[]
  /** Agentry Sandbox: the snapshot levels any available place can take (empty or absent: snapshots are off). */
  snapshot_levels?: SnapshotLevel[]
}

/** What a snapshot keeps: workspace files, the whole disk (installed software too), or the disk plus running programs. */
export type SnapshotLevel = 'workspace' | 'disk' | 'memory'

/** A saved copy of a sandbox (`GET /agents/environments/{id}/snapshots`). It outlives its environment. */
export interface EnvironmentSnapshot {
  id: string
  service_id?: string
  object: 'snapshot'
  /** The environment it was taken from; null once that environment was deleted, and for an uploaded snapshot. */
  environment_id: string | null
  /** `service` for files kept on the sandbox service, else the place that holds it. */
  place: string
  level: SnapshotLevel
  name: string
  state: 'saving' | 'ready' | 'failed'
  size_bytes: number | null
  error: string | null
  created_at: number
  expires_at: number | null
}

/** One place an Agentry Sandbox can run (a Docker host). */
/** An Agentry Sandbox service this Agentry uses. Its key never leaves the API. */
export interface SandboxService {
  id: string
  object: 'agent.sandbox_service'
  name: string
  /** Set on the server (`AGENTRY_SANDBOX_URL`); it cannot be changed here. */
  managed: boolean
  is_default: boolean
  /** `no_chat_helper`: sandboxes start, but Agentry chats cannot run in them. */
  state: 'ready' | 'down' | 'no_chat_helper'
  code?: string
  message?: string
  /** Admins only, like `sandboxes`. */
  address?: string
  sandboxes?: number
  /** Connected with the person's own key where several people sign in. */
  only_you?: boolean
  /** Whose key Agentry was given; absent when the service is too old to say. */
  key?: SandboxKeyKind
}

export type SandboxKeyKind = { kind: 'service' } | { kind: 'access'; owner: string }

/** A sandbox of the person that this Agentry did not make. */
export interface ElsewhereSandbox { id: string; name: string; state: string; place: string; created_at: number; service_id?: string }

export interface SandboxServiceList {
  object: 'list'
  here: 'computer' | 'server'
  /** Where new sandboxes go; null is this machine. */
  default_id: string | null
  can_manage: boolean
  data: SandboxService[]
}

/** Whether speech can become text here, and where that happens. */
export interface VoiceState {
  object: 'agent.voice'
  /** `setup`: the model is not downloaded; `sign_in`: the cloud has no DeepSeek key. */
  status: 'ready' | 'setup' | 'preparing' | 'failed' | 'sign_in'
  /** `here`: a model on Agentry's own machine; `deepseek`: a paid cloud that gets the recordings. */
  place: 'here' | 'deepseek'
  places: Array<'here' | 'deepseek'>
  progress: { done: number; total: number | null } | null
  problem: string | null
  max_seconds: number
  can_set_up: boolean
}

/** A name or term of the person for voice, and what the speech model writes instead. */
export interface VoiceWord { word: string; heard: string[] }

/** Something out of sight in the Inbox until a time, or until it no longer looks like `mark`. */
export interface Snooze { id: string; until: string; mark: string }

/** One of the person's own computers, connected with Agentry Link. */
export interface OwnComputer {
  id: string
  name: string
  connected: boolean
  windows: SharedWindow[]
  /** Whole screens, for the person alone: no agent finds or reaches one. */
  screens?: { id: string; title: string }[]
  /** May be controlled by hand now (its switch in Agentry Link). Absent: Agentry Link there is too old, or runs on Linux. */
  control?: boolean
  created_at: number
  service_id: string
}

/** A window shared from one of the person's own computers. */
export interface SharedWindow {
  id: string
  title: string
  app: string
  minimized: boolean
  /** It is a dialog of that window. */
  parent?: string
  /** An agent asked for this program, and the person said yes. */
  asked?: string
  /** Not a window but a whole screen (`OwnComputer.screens`): its picture is sealed. */
  isScreen?: boolean
}

export interface OwnComputerList {
  object: 'list'
  /** A sandbox service is there to connect one to. */
  can_connect: boolean
  /** Names of services that did not answer. */
  away: string[]
  data: OwnComputer[]
}

export interface ComputerCode {
  code: string
  /** Unix seconds. */
  expires_at: number
  service_id: string
  address: string
  /** False: the service is older, so agents get no tools for its computers. */
  tools: boolean
}

export interface SandboxServiceTest {
  ok: boolean
  chat_helper?: 'ready' | 'missing' | 'unknown'
  code?: 'invalid-url' | 'insecure' | 'key-empty' | 'refused' | 'timeout' | 'key-rejected' | 'not-sandbox' | 'server-error' | 'one-person'
  message?: string
  key?: SandboxKeyKind | null
}

export interface SandboxPlace {
  id: string
  service_id?: string
  name: string
  kind: string
  default: boolean
  available: boolean
  /** Why it is unavailable. */
  reason?: string
  gpus?: { count: number; models: string[] }
  capabilities: { reset: boolean; keepFilesOnReset?: boolean; isolated: boolean; gpu: boolean }
  /** The snapshot levels a sandbox here can take. */
  snapshot_levels?: SnapshotLevel[]
  /** What a sandbox here can take (absent on older APIs: open and off only, standard isolation). */
  network_modes?: Array<'open' | 'sites' | 'off'>
  isolation?: Array<'standard' | 'strong'>
}

/** What a sandbox reached: one host (`GET /agents/environments/{id}/network-log?group=host`). */
export interface NetworkLogHost {
  host: string
  count: number
  /** Seconds or an ISO time, as the service sends it. */
  last_at: number | string
  allowed: boolean
}

export interface NetworkLogList {
  object?: 'list'
  data: NetworkLogHost[]
}

/** An environment template (`agent.environment.template`). */
export interface SandboxTemplate {
  id: string
  object: 'agent.environment.template'
  /** A desktop template's browser (absent is Chromium) and Firefox extra. */
  desktop_browser?: DesktopBrowserId
  desktop_firefox?: boolean
  name: string | null
  created_at: number
  updated_at: number
  files: Array<{ type: 'inline' | 'file_id'; path: string; size_bytes?: number }>
  network: { access: 'enabled' | 'disabled' | 'restricted'; allowed_domains: string[] }
  /** The internet choice (absent on older APIs: read `network.access`) and the sites for `sites`. */
  network_mode?: 'open' | 'sites' | 'off'
  allowed_sites?: string[]
  /** `strong` runs the sandbox under gVisor (absent on older APIs). */
  isolation?: 'standard' | 'strong'
  packages: { npm: string[]; python: string[]; system: string[] }
  provider: string
  image?: string
  setup_commands?: Array<{ command: string }>
  env?: Record<string, string>
  resources?: { cpus?: number; memory_mb?: number }
  /** Agentry Sandbox: the place it runs, and how many GPUs (or all). */
  place?: string
  gpus?: number | 'all'
  /** Fields the provider cannot apply; provisioning fails while any remain. */
  unsupported_fields: string[]
  /** A template every owner has; it cannot be changed or deleted. */
  built_in?: boolean
}

/** An environment (`agent.environment`). */
export interface SandboxEnvironment {
  id: string
  object: 'agent.environment'
  type: 'openai_hosted' | 'self_hosted'
  status: 'pending' | 'connected' | 'disconnected' | 'expired' | 'failed'
  provider: string
  template_id?: string
  session_id?: string
  error?: string
  created_at: number
  /** Display name given at create. */
  name?: string
  /** Agentry Sandbox environments: the sandbox's live state. */
  sandbox?: SandboxState
  /** Provider data; a desktop's choice shows as `desktop_browser` (chrome, edge or brave; absent is Chromium) and `desktop_firefox` (`1`). */
  provider_metadata?: Record<string, string>
  /** Set in the browser: why its sandbox service cannot be asked now. */
  unreachable?: string
}

/** Where a sandbox's setup is, while its state is `provisioning`. */
export interface SandboxProgress {
  stage: 'pulling_image' | 'starting' | 'preparing' | 'installing_packages' | 'copying_runtime' | 'writing_files' | 'running_setup' | 'finishing'
  /** `running_setup` only: the command being run, of `steps`. */
  step?: number
  steps?: number
  /** `running_setup` only: the command, cut to 120 characters. */
  detail?: string
  updated_at: number
}

export interface SandboxState {
  state: 'provisioning' | 'running' | 'stopped' | 'failed' | 'deleting' | 'gone' | 'unknown'
  image?: string
  place?: string
  gpus?: number | 'all'
  /** This sandbox's own network policy (it may differ from its template). */
  network?: 'open' | 'sites' | 'off'
  allowed_sites?: string[]
  started_at?: number | null
  last_used_at?: number | null
  /** Only while `state` is `provisioning`. */
  progress?: SandboxProgress
}

/** A file in an environment (`agent.environment.file`). */
export interface EnvironmentFile {
  object: 'agent.environment.file'
  environment_id: string
  /** Absolute path, `/workspace/...`. */
  path: string
  size_bytes: number
}

/** A token page as the Agents API returns it for environment files. */
/** One workspace folder's immediate sub-folders (`path` is relative to the workspace root). */
/** Ports an app in a sandbox listens on (all addresses), for the Preview tab. */
export interface EnvironmentPortList {
  object: 'list'
  data: Array<{ port: number }>
}

export interface EnvironmentFolderList {
  object: 'list'
  path: string
  data: Array<{ name: string; path: string }>
  has_more: boolean
}

export interface SandboxPage<T> {
  object: 'list'
  data: T[]
  has_more: boolean
  next?: string
}

export interface CreateTemplateParams {
  name: string
  provider?: string
  /** Starter files copied into every environment made from the template. */
  files?: Array<{ type: 'inline'; path: string; data: string }>
  /** Container image (container providers). */
  image?: string
  packages?: { npm: string[]; python: string[]; system: string[] }
  setup_commands?: Array<{ command: string }>
  env?: Record<string, string>
  /** `open`, `sites` (with `allowed_sites`) or `off`. */
  network?: 'open' | 'sites' | 'off' | { access: 'enabled' | 'disabled' }
  allowed_sites?: string[]
  isolation?: 'standard' | 'strong'
  resources?: { cpus?: number; memory_mb?: number }
  place?: string
  gpus?: number | 'all'
  /** A desktop template's own browser and Firefox extra; the API folds them into the template's variables. */
  desktop_browser?: DesktopBrowserId
  desktop_firefox?: boolean
}

/** The script runtimes the host bundles for every agent (`GET /agents/environments/runtimes`). */
export interface SandboxRuntimes {
  object: 'sandbox.runtimes'
  available: boolean
  node?: string
  python?: string
  pnpm?: string
  platform?: string
  python_packages?: Record<string, string>
}

/** A saved app wrapper tool (made by the Agentry assistant). */
export interface AppToolEntry {
  /** The inputs as JSON Schema. */
  parameters?: Record<string, unknown>
  id: string
  name: string
  app: string
  /** The Composio action it runs. */
  slug: string
  description: string
  /** Input names. */
  inputs: string[]
  /** It writes on the user's behalf, so every run asks first. */
  write: boolean
  created_at: number
}

export interface AppToolList {
  object: 'list'
  data: AppToolEntry[]
}

/** One action a connector offers (`GET /agents/app-tools/actions`); `write` ones ask before they run. */
export interface AppAction {
  slug: string
  title: string
  description: string
  write: boolean
}
export interface AppActionList {
  object: 'list'
  app: string
  data: AppAction[]
}

/** A Vault secret as the API shows it; the value is never returned. */
export interface VaultSecret {
  object: 'vault.secret'
  name: string
  /** `value` is a key or password; `login` has a site, username and password. */
  kind: 'value' | 'login'
  /** A login's host name. */
  site: string | null
  /** A login's username (not secret). */
  username: string | null
  note: string | null
  /** `all`, or the ids of the agents (and bots) that may use it. */
  agents: 'all' | string[]
  /** Empty for a secret linked to a password manager. */
  last4: string
  /** `bitwarden` when the value is read from Bitwarden on use instead of stored. */
  source?: 'bitwarden' | null
  created_at: number
  updated_at: number
}

export interface VaultSecretList {
  object: 'list'
  /** False when the server has no `AGENTRY_SECRETS_KEY`. */
  enabled: boolean
  data: VaultSecret[]
}

/** Body of `PUT /v1/agents/vault/secrets/{name}`; `value` omitted keeps the stored one. */
export interface VaultSecretInput {
  kind?: 'value' | 'login'
  value?: string
  /** Login only. */
  site?: string
  username?: string
  /** Login only; omitted keeps the stored one. */
  password?: string
  note?: string | null
  agents?: 'all' | string[]
  /** Link to a Bitwarden item field instead of sending `value` / `password`. */
  source?: { kind: 'bitwarden'; item_id: string; field: string }
}

/** A connected password manager (`GET /agents/vault/sources`). */
export interface VaultSource {
  kind: 'bitwarden'
  connected: boolean
  server: string | null
  items: number | null
  /** Unix seconds. */
  refreshed_at: number | null
  last_error: string | null
  /** False when the server has no Bitwarden CLI. */
  cli: boolean
}

/** Body of `PUT /agents/vault/sources/bitwarden`; the API seals it and never returns it. */
export interface BitwardenConnectInput {
  server_url: string
  client_id: string
  client_secret: string
  master_password: string
}

/** A Bitwarden item by name only (no values). */
export interface BitwardenItem {
  id: string
  name: string
  type: 'login' | 'note' | 'card' | 'identity'
  site?: string
  username?: string
  /** Names of custom fields. */
  fields: string[]
}

export interface McpHttpTransport { type: 'http'; server_url: string; headers?: Record<string, string> }
export interface McpStdioTransport { type: 'stdio'; command: string; args?: string[]; env?: Record<string, string> }

/** Body of `POST /agents/{id}/mcp_servers` and `POST /agents/mcp_servers/test` (the latter sends `transport` alone). */
export interface McpServerInput {
  server_label: string
  transport: McpHttpTransport | McpStdioTransport
  allowed_tools?: string[]
  required?: boolean
}

export interface McpLastTest { ok: boolean; tools_count: number; error?: { code: string; message: string; header?: string }; at: number }
export interface McpServerTool { name: string; description: string | null; tokens: number | null; parameters?: Record<string, unknown> }
export interface McpServerUser { id: string; name: string; kind: 'agent' | 'bot' }
/** A registry MCP server (owner-level). Transport values are redacted by the API. */
export interface McpServer {
  id: string
  object: 'agent.mcp_server'
  server_label: string
  description: string | null
  transport: McpHttpTransport | McpStdioTransport
  allowed_tools: string[] | null
  required: boolean
  tools: McpServerTool[] | null
  last_test: McpLastTest | null
  created_at: number
  updated_at: number
  used_by: McpServerUser[]
  /** The add-on that brought it: its address and key are the add-on's. */
  addon_id?: string
  /** Its add-on is switched off, so no chat has it. */
  off?: true
}
export interface McpServerList { object: 'list'; data: McpServer[] }
export type McpServerCreateInput = McpServerInput & { description?: string }

// ----- Add-ons (/v1/agents/addons) -----

export interface AddonField {
  name: string
  label: string
  type: 'text' | 'long_text' | 'number' | 'yes_no' | 'choice' | 'file'
  required?: true
  default?: string | number | boolean
  choices?: Array<{ value: string; label: string }>
  placeholder?: string
  help?: string
}

/** A workflow step an add-on brings. */
export interface AddonNode {
  name: string
  title: string
  description: string
  icon?: string
  fields: AddonField[]
  outputs: Array<{ name: string; type: string; description?: string }>
  ways?: Array<{ name: string; title: string }>
}

/** A program that brings chat tools and workflow steps. Its key never leaves the API. */
export interface Addon {
  id: string
  object: 'agent.addon'
  address: string
  enabled: boolean
  manifest: { id: string; name: string; version: string; description: string; open: string | null; servers: Array<{ label: string; title: string; path: string }>; nodes: AddonNode[] }
  /** Registry MCP server ids, by the label the add-on gives them. */
  servers: Record<string, string>
  last_check: { ok: boolean; error: string | null; at: number }
  open_url: string | null
  created_at: number
  updated_at: number
}

export type McpTestErrorCode = 'unauthorized' | 'not_found' | 'unreachable' | 'timeout' | 'command_failed' | 'invalid'

export type McpTestResult =
  | { ok: true; tools: { name: string; description?: string }[] }
  | { ok: false; error: { code: McpTestErrorCode; message: string; header?: string } }

export type McpCallResult =
  | { ok: true; result: unknown }
  | { ok: false; error: { code: McpTestErrorCode; message: string; header?: string } }

/** Body of `POST /v1/agents/vault/requests/{action_id}`: the values of a login card (`chat` = this chat only). */
export interface VaultLoginAnswer {
  scope: 'vault' | 'chat'
  username: string
  password: string
}

/** The signed-in owner (`GET /agents/me`). */
export interface Me {
  object: 'owner'
  id: string
  is_admin: boolean
  /** The API can reach the sandbox service's admin routes (`AGENTRY_SANDBOX_ADMIN_KEY` is set). */
  can_manage_machines: boolean
  /** May see logs, tracing, metrics and health; an older API leaves it out. */
  can_monitor?: boolean
}

export type MachineKind = 'docker' | 'docker-ssh' | 'ssh-machine' | 'e2b'

/** A machine sandboxes can run on, as the admin list returns it. Secrets are never included. */
export interface Machine {
  id: string
  name: string
  kind: MachineKind
  enabled: boolean
  default: boolean
  max_running?: number | null
  config: { url?: string; host_key?: string; [key: string]: unknown }
  has_secrets: boolean
  available: boolean
  reason?: string
  gpus?: { count: number; models: string[] }
  sandboxes?: number
}

/** The body of a machine test or create. `secrets` is only ever sent here, never read back. */
export interface MachineInput {
  name: string
  kind: Exclude<MachineKind, 'docker'>
  config: { url?: string; host_key?: string; [key: string]: unknown }
  secrets?: { private_key: string } | { api_key: string }
  host_key?: string
  enabled?: boolean
  max_running?: number | null
}

/** What a test of a machine found. `host_key` is the fingerprint seen on a first connection. */
export interface MachineTest {
  ok: boolean
  reason?: string
  host_key?: string
  gpus?: { count: number; models: string[] }
}

/** Fields an edit can change; `config`, `secrets` and `host_key` only when the connection changes. */
export type MachineUpdate = Partial<Pick<MachineInput, 'name' | 'config' | 'secrets' | 'host_key' | 'enabled' | 'max_running'>> & { default?: boolean }

/** A browser a desktop can run as its main browser (all Chromium-based, so the bot drives them). */
export type DesktopBrowserId = 'chromium' | 'chrome' | 'edge' | 'brave'
/** What an admin can allow on desktops: vendor browsers, and Firefox as an extra app. */
export type AllowedBrowser = 'chrome' | 'edge' | 'brave' | 'firefox'

/** The sandbox service's desktop settings (`/agents/admin/desktop-settings`): the browsers desktops may choose (Chromium is always allowed). */
export interface DesktopSettings {
  allowed_browsers: AllowedBrowser[]
}

/** `GET /agents/desktop-options`: the same list, readable by every owner. */
export interface DesktopOptions {
  object: 'desktop_options'
  allowed_browsers: AllowedBrowser[]
}

/** The sandbox service's limits (`/agents/admin/sandbox-limits`): the live numbers, the environment defaults and the saved overrides. */
export interface SandboxLimits {
  limits: LimitValues
  defaults: LimitValues
  overrides: Partial<LimitValues>
}
export interface LimitValues {
  maxPerOwner: number
  maxRunningPerOwner: number
  maxTotal: number
  maxRunningTotal: number
  maxCreatesPerHour: number
  maxCpus: number
  maxMemoryMb: number
  owners?: Record<string, Partial<Record<'maxPerOwner' | 'maxRunningPerOwner' | 'maxCreatesPerHour', number>>>
}

/** One input on a desktop screen, in screen pixels (the desktop sandbox's screen server, `POST /input`). */
export type ScreenInput =
  | { type: 'click'; x: number; y: number; button?: 1 | 2 | 3; double?: boolean }
  | { type: 'scroll'; x: number; y: number; dy: number }
  | { type: 'type'; text: string }
  | { type: 'key'; key: string }
  | { type: 'move'; x: number; y: number }
  | { type: 'down' | 'up'; x: number; y: number; button?: 1 | 2 | 3 }

/** Who holds a desktop's screen (`GET/POST /control` on the screen server). */
export interface ScreenControl {
  holder: 'person' | null
  since: number | null
  idle_timeout_seconds: number
}

// Usage, limits and problems (design 2026-12-05).
export type UsageGroup = 'day' | 'model' | 'agent' | 'bot' | 'session'

export interface UsageRow {
  key: string
  label: string
  /** Null when no price is known for what was used. */
  cost_usd: number | null
  input_tokens: number
  output_tokens: number
  cached_tokens: number
  turns: number
  /** Turns that ran while their model had no price. */
  unpriced_turns?: number
}

export interface UsageReport {
  object: 'list'
  from: string
  to: string
  total: { cost_usd: number; input_tokens: number; output_tokens: number; cached_tokens: number; turns: number; unpriced_turns: number }
  data: UsageRow[]
}

export interface UsagePrice {
  model: string
  provider: string
  /** USD per million tokens; null when unknown. */
  input: number | null
  output: number | null
  cached_input: number | null
  source: 'catalog' | 'custom' | 'none'
}

export interface UsagePriceInput { model: string; input: number | null; output: number | null; cached_input: number | null }

export interface UsageLimits {
  daily_usd: number | null
  monthly_usd: number | null
  per_bot: Record<string, { daily_usd: number | null }>
  per_agent: Record<string, { daily_usd: number | null }>
  warn_at: number
}

export type ProblemKind = 'turn_failed' | 'stalled' | 'waiting_long' | 'schedule_failed' | 'limit_reached' | 'limit_warning' | 'learning_failed'
export type ProblemAction = 'retry' | 'open' | 'stop' | 'run_now' | 'change_limit' | 'dismiss'

export interface Problem {
  id: string
  kind: ProblemKind
  /** Unix seconds. */
  created_at: number
  state?: 'open' | 'dismissed' | 'resolved'
  title: string
  detail: string | null
  session_id: string | null
  agent_id: string | null
  bot_id: string | null
  task_id: string | null
  actions: ProblemAction[]
}


// ---------- Notifications, Published sites, Replays ----------

export type NotificationKind = 'needs_you' | 'problems' | 'schedule_done' | 'usage' | 'workflow' | 'finished'

export interface NotificationDestination {
  binding_id: string
  provider: string
  label: string
  enabled: boolean
}

export interface QuietHours {
  /** `HH:MM`. */
  start: string
  end: string
  /** IANA time zone. */
  tz: string
}

/** `GET/PUT /v1/agents/notifications`. */
export interface NotificationSettings {
  /** An older API leaves out the newer kinds, `devices` and `push_key`. */
  kinds: Partial<Record<NotificationKind, boolean>>
  quiet_hours: QuietHours | null
  destinations: NotificationDestination[]
  /** Browsers that show notifications. */
  devices?: Array<{ id: string; name: string; added_at: number }>
  /** What a browser subscribes with. */
  push_key?: string
  /** Whether a browser's notification has buttons. An older API leaves it out. */
  buttons?: boolean
}

/** Body for `PUT /v1/agents/notifications`; every part is optional. */
export interface NotificationSettingsPatch {
  kinds?: Partial<Record<NotificationKind, boolean>>
  quiet_hours?: QuietHours | null
  destinations?: Array<{ binding_id: string; enabled: boolean }>
  buttons?: boolean
}

export type PublishDestination = 'netlify' | 'vercel' | 'agentry'

/** One site an agent or bot published. Times are unix seconds. */
export interface PublishedSite {
  id: string
  name: string
  destination: PublishDestination
  url: string
  files: number
  size_bytes: number
  created_at: number
  updated_at: number
  session_id: string | null
  /** The canvas app it was published from; null for sites an agent built. */
  app_id?: string | null
  agent_id: string | null
  bot_id: string | null
  /** The person's own domain for it. An older API leaves both out. */
  domain?: string | null
  domain_live?: boolean
}

/** `GET/PUT /agents/published/{id}/domain`: where the site's own domain stands. */
export interface PublishedDomain {
  object: 'agent.published.domain'
  site_id: string
  domain: string | null
  state: 'waiting' | 'securing' | 'live' | null
  /** What to add where the domain was bought; `host` is `@` for the domain alone. */
  records: { type: string; host: string; value: string; found: boolean }[]
  /** What the host says is still wrong. */
  reason: string | null
}

export interface PublishedSiteList {
  object: 'list'
  data: PublishedSite[]
}

/** Where the owner can publish now (`GET /agents/published/destinations`). */
export interface PublishDestinationList {
  object: 'list'
  data: { id: PublishDestination; ready: true }[]
}

/** The output of the `publish_site` chat tool. */
export interface PublishSiteResult {
  id: string
  name: string
  url: string
  destination: PublishDestination
  files: number
  size_bytes: number
  skipped: string[]
  republished: boolean
}

/** One recorded bot turn on its computer. Times are unix seconds. */
export interface BotReplay {
  id: string
  session_id: string
  turn_id: string
  started_at: number
  duration_seconds: number
  size_bytes: number
  title: string
  steps_count: number
}

export interface BotReplayList {
  object: 'list'
  data: BotReplay[]
}

export type ReplayStepKind = 'click' | 'type' | 'key' | 'scroll' | 'open' | 'secret' | 'control'

/** One thing the bot did, `t` seconds into the video. */
export interface ReplayStep {
  t: number
  kind: ReplayStepKind
  text: string
  x?: number
  y?: number
}

export interface ReplayStepList {
  data: ReplayStep[]
}

/** One model the pickers list; an unavailable one stays visible, disabled, with the reason. */
export interface ModelOption {
  id: string
  /** Its name when the id says little (a model on the person's own computer). */
  name?: string
  available: boolean
  reason?: string
  /** Saved as taking images (a provider's list says so for each model). */
  images?: boolean
}

/** One capability found by a model check; `null`: could not be told. */
export interface ModelCheckResult {
  ok: boolean | null
  reason?: string
}

/** What a model check found: text, images, tool calls. */
export interface ModelCheck {
  model: string
  text: ModelCheckResult
  images: ModelCheckResult
  tools: ModelCheckResult
}

/** A model provider the server can call (Settings → Models). */
export interface ModelProvider {
  id: string
  name: string
  custom: boolean
  has_key: boolean
  base_url: string | null
  api: string | null
  models: ModelOption[]
  /** The models that are not chat models. */
  model_kinds?: Record<string, ModelKind>
  error: string | null
  /** Not set here: the person's own computers share these. */
  managed?: boolean
}

/** What a model is for: chat unless said otherwise; a decision model only answers a workflow's Decide step. */
export type ModelKind = 'chat' | 'decision' | 'embedding'

export interface ModelProviderList {
  data: ModelProvider[]
  /** Catalog providers that can be added. */
  available: Array<{ id: string; name: string }>
  protocols: string[]
  can_configure: boolean
}

/** The server's model for chat titles and learning; `model` null: each chat's own. */
export interface SideModel {
  model: string | null
  provider: string | null
  can_configure: boolean
}

export interface ModelProviderInput {
  api_key?: string
  base_url?: string
  api?: string
}

/** Kanban statuses, in the order the board shows them (`archived` last, behind a toggle). */
export type KanbanStatus = 'triage' | 'todo' | 'scheduled' | 'ready' | 'running' | 'blocked' | 'review' | 'done' | 'archived'

export interface KanbanComment {
  id: string
  author: 'user' | 'agent'
  text: string
  created_at: number
}

/** One attempt by an agent; `session_id` is the chat it worked in. */
export interface KanbanRun {
  id: string
  session_id: string
  started_at: number
  ended_at: number | null
  outcome: 'running' | 'completed' | 'blocked' | 'review' | 'failed' | 'reclaimed'
  summary: string | null
  /** Coding runs: the coding tool's own run, its sandbox, the files it changed, why it failed, and whether the next run was a send back. */
  external_run_id?: string
  coding?: KanbanCoding
  changes?: ChangedFile[]
  failure?: 'limit' | 'signed_out' | 'lost_session' | 'timeout' | 'other'
  sent_back?: true
}

/** A card given straight to a coding tool, run in a sandbox. Exclusive with `assignee`. */
export interface KanbanCoding {
  tool: string
  environment_id: string
}

/** A kanban card (`/v1/agents/kanban/cards`). Times are Unix seconds. */
export interface KanbanCard {
  id: string
  title: string
  body: string
  priority: number
  /** Absent on an older API, like `due_on`. */
  labels?: string[]
  /** The day it should be done, `YYYY-MM-DD`. */
  due_on?: string | null
  status: KanbanStatus
  /** Saved agent id that runs the card. */
  assignee: string | null
  /** A coding tool and sandbox instead of an agent; absent on an older API. */
  coding?: KanbanCoding | null
  /** The sandbox's name while a Ready coding card waits for it to be free; absent on an older API. */
  waiting_for?: string | null
  /** A running card whose chat waits for an approval or an answer; absent on an older API. */
  needs_you?: boolean
  parents: string[]
  comments: KanbanComment[]
  runs: KanbanRun[]
  blocked_reason: string | null
  scheduled_at: number | null
  failures: number
  revision: number
  created_at: number
  updated_at: number
}

/** Body for `POST /v1/agents/kanban/cards`. */
export interface CreateKanbanCardParams {
  title: string
  body?: string
  priority?: number
  labels?: string[]
  due_on?: string | null
  assignee?: string | null
  coding?: KanbanCoding | null
  parents?: string[]
  status?: 'triage' | 'todo' | 'ready'
}

/** Body for `POST /v1/agents/kanban/cards/{id}`; `revision` is the card's current one. */
export interface UpdateKanbanCardParams {
  title?: string
  body?: string
  priority?: number
  labels?: string[]
  due_on?: string | null
  assignee?: string | null
  coding?: KanbanCoding | null
  parents?: string[]
  revision: number
}

/** Answer of `POST /v1/agents/kanban/cards/{id}/send-back`. */
export interface SendBackKanbanResult {
  card: KanbanCard
  changed: KanbanCard[]
}

/** Body for `POST /v1/agents/kanban/cards/{id}/move`. */
export interface MoveKanbanCardParams {
  status: KanbanStatus
  revision: number
  summary?: string
  reason?: string
  /** Scheduled time, Unix seconds. */
  at?: number
}

// ----- Workflows (/v1/agents/workflows) -----

export type WorkflowNodeKind = 'trigger' | 'prompt' | 'agent' | 'llm' | 'code' | 'http' | 'set' | 'app' | 'addon' | 'tool' | 'condition' | 'switch' | 'wait' | 'approval' | 'output' | 'text' | 'note' | 'shape'
export type WorkflowSchedule =
  | { kind: 'every'; minutes: number }
  | { kind: 'at'; at: number }
  | { kind: 'daily'; hour: number; minute: number; tz?: string }

export interface WorkflowNode {
  id: string
  kind: WorkflowNodeKind
  at: { x: number; y: number }
  size?: { width?: number; height?: number; font?: number }
  locked?: boolean
  fields: Record<string, string | number | boolean>
  schedule?: WorkflowSchedule
}

export interface WorkflowEdge {
  id: string
  from: string
  to: string
  type: 'text'
  branch?: string
}

export interface WorkflowGraph {
  nodes: WorkflowNode[]
  edges: WorkflowEdge[]
}

export interface Workflow {
  id: string
  title: string
  graph: WorkflowGraph
  revision: number
  paused?: true
  /** What the triggers run: `null` for a draft. */
  published?: { revision: number; at: number } | null
  /** The draft differs from what is published. */
  changed?: boolean
  format: number
  created_at: number
  updated_at: number
}

export type WorkflowRunStatus = 'running' | 'approval' | 'stopping' | 'done' | 'failed' | 'stopped'
export type WorkflowStepStatus = 'running' | 'approval' | 'done' | 'failed' | 'stopped' | 'skipped'

export interface WorkflowListEntry {
  id: string
  title: string
  steps: number
  updated_at: number
  last_run: { status: WorkflowRunStatus; at: number } | null
  paused?: true
  published?: { revision: number; at: number } | null
  changed?: boolean
}

export interface WorkflowDetail {
  workflow: Workflow
  triggers: Array<{
    node_id: string
    type: 'manual' | 'schedule' | 'webhook' | 'message' | 'workflow'
    next_due_at: number | null
    /** Webhook triggers: the address that starts the workflow. */
    hook_url?: string
  }>
}

export interface WorkflowRun {
  id: string
  workflow_id: string
  number: number
  source: 'manual' | 'schedule' | 'webhook' | 'message' | 'workflow'
  status: WorkflowRunStatus
  error: string | null
  started_at: number
  ended_at: number | null
}

export interface WorkflowStep {
  id: string
  run_id: string | null
  node_id: string
  attempt: number
  session_id: string | null
  status: WorkflowStepStatus
  output: string | null
  branch: string | null
  /** The branches taken; a decide step can take several. `branch` stays the first. */
  branches?: string[]
  /** The text the steps wired into it gave it. */
  input: string | null
  error: string | null
  started_at: number | null
  ended_at: number | null
}

/** One action of a connected app, for the `app` step. */
export interface WorkflowAppAction {
  slug: string
  description: string
  inputs: Array<{ name: string; type: string; required: boolean; description?: string }>
}

export interface WorkflowRunDetail {
  run: WorkflowRun
  steps: WorkflowStep[]
}

/** A file in a workflow's data. The bytes stay with the API. */
export interface WorkflowFile {
  file: string
  name: string
  media_type: string
  bytes: number
}

export interface WorkflowVersion {
  id: string
  at: number
  kind: 'auto' | 'manual' | 'restore' | 'run'
  revision: number
}
export type { FeatureId, Features } from '@/features/parse'

/** One app the person allowed or refused for this computer's screen (DSH's computer use). */
export interface ScreenApp {
  id: string
  name: string
  state: 'allowed' | 'refused'
  /** PNG data URL, when the computer gave one. */
  icon: string | null
}

/** `GET /agents/screen/apps`; `available` is false when this API has no computer use. */
export interface ScreenApps {
  available: boolean
  persistent: boolean
  data: ScreenApp[]
}

/** The display bots have of their own on this computer; `available` is false where it cannot be made. */
export interface OwnDisplay { on: boolean; available: boolean }

/** Whether requests may use the real mouse and keyboard (one setting for the whole computer). */
export interface ScreenSystemInput {
  allowed: boolean
  writable: boolean
}

/** One step done on this computer's screen; `at` in milliseconds. */
export interface ScreenStep { id: number; label: string; status: 'running' | 'done' | 'failed'; at: number }
/** `GET /agents/screen`; an older API has no `activity`. */
export interface ScreenState { activity?: ScreenStep[] }

// ---- Storage (`/agents/storage`); times are unix seconds ----

export type StoragePartId = 'folders' | 'history' | 'files' | 'projects'

export interface StorageReport {
  object: 'storage'
  measured_at: number | null
  /** Still being measured: these are the last (or empty) values; ask again shortly. */
  measuring: boolean
  parts: Array<{ id: StoragePartId; bytes: number; count: number }>
  largest_chats: Array<{ session_id: string; title: string; bytes: number }>
  leftovers: { bytes: number; count: number; newest_at: number | null }
  /** `null` for a person who is not an admin. */
  server: { disk_free_bytes: number; disk_total_bytes: number; database_bytes: number; log_bytes: number } | null
}

export interface StorageClearResult {
  removed: number
  freed_bytes: number
  failed: number
}

/** Days after which an unused chat or a workflow run is deleted; `null` is never. */
export interface AutoDeleteDays {
  chat_days: number | null
  run_days: number | null
}

export interface AutoDelete extends AutoDeleteDays {
  /** What would go now, for the days asked about (or the saved ones). */
  preview: { chats: number; runs: number }
  last_run: { at: number; chats: number; runs: number } | null
}

// ---- Monitoring (`/agents/monitoring`, admins) ----

export type HealthStatus = 'ok' | 'warning' | 'failed'

export interface HealthReport {
  object: 'health'
  version: string
  started_at: number
  status: HealthStatus
  checks: Array<{ id: string; status: HealthStatus; detail: string }>
  turns: { hour: { total: number; failed: number }; day: { total: number; failed: number } }
  turn_seconds: { p50: number | null; p95: number | null }
  errors_day: number
  running: number
  waiting: number
  memory_bytes: number
}

export type LogLevel = 'error' | 'warn' | 'info' | 'debug'

export interface LogEntry {
  id: string
  at_ms: number
  level: LogLevel
  source: string
  text: string
}

export interface LogPage {
  data: LogEntry[]
  /** Cursor for older lines, or `null`. */
  next: string | null
}

export interface LogSettings {
  level: LogLevel
  keep_days: number
  max_mb: number
  /** Read only: what the kept logs take now. */
  bytes: number
}

export interface TracingSettings {
  enabled: boolean
  url: string
  /** Header values are sealed in the API and never come back. */
  header_names: string[]
  include_text: boolean
  last_sent_at: number | null
  last_error: string | null
}

/** A missing `headers` keeps the saved ones; `{}` removes them. */
export interface TracingInput {
  enabled: boolean
  url: string
  include_text: boolean
  headers?: Record<string, string>
}

export interface TracingTest {
  ok: boolean
  status: number | null
  error: string | null
}

export interface MetricsSettings {
  enabled: boolean
  path: string
  /** Only in the answer that turns metrics on: shown once. */
  token?: string
}
