/** Id segments Agentry issues; anything else (dots, `%`, `/`) is rejected. */
export const ID_SEGMENT = /^[A-Za-z0-9_-]+$/

/** Names under `/agents/` that are routes, never an agent id. */
const RESERVED_AGENT_IDS = new Set(['side-model', 'sessions', 'tools', 'environments', 'schedules', 'skills', 'artifacts', 'commands', 'files', 'projects', 'app-tools', 'import', 'connectors', 'coding-tools', 'coding-agents', 'harnesses', 'external', 'library', 'learning', 'channels', 'vault', 'me', 'admin', 'bots', 'desktop-options', 'usage', 'problems', 'notifications', 'published', 'mcp_servers', 'kanban', 'workflows', 'tool_groups', 'presets', 'model-providers', 'features', 'devices', 'screen', 'addons', 'sandbox-services', 'computers', 'sandbox-default', 'storage', 'monitoring', 'search', 'snoozed', 'voice'])

type Segment = string | { id: 'agent' | 'session' | 'app' | 'subagent' | 'schedule' | 'artifact' | 'command' | 'file' | 'template' | 'environment' | 'skill' | 'terminal' | 'turn' | 'index' | 'device' | 'job' | 'project' | 'snapshot' | 'source' | 'channel' | 'channel_provider' | 'department' | 'app_tool' | 'mcp_server' | 'sign_in' | 'note' | 'bot' | 'room' | 'vault_secret' | 'vault_request' | 'machine' | 'problem' | 'published' | 'replay' | 'mcp_label' | 'preset' | 'kanban_card' | 'coding_tool' | 'coding_agent' | 'workflow' | 'workflow_part' | 'screen_app' | 'external_provider' | 'external_agent' | 'addon' | 'sandbox_service' | 'own_computer' | 'browser' }
interface Rule {
  methods: readonly string[]
  segments: readonly Segment[]
}

const AGENT = { id: 'agent' } as const
const SESSION = { id: 'session' } as const
const SUBAGENT = { id: 'subagent' } as const
const APP = { id: 'app' } as const
const SCHEDULE = { id: 'schedule' } as const
const FILE = { id: 'file' } as const
const TEMPLATE = { id: 'template' } as const
const ENVIRONMENT = { id: 'environment' } as const
const SKILL = { id: 'skill' } as const
const SNAPSHOT = { id: 'snapshot' } as const
const APP_TOOL = { id: 'app_tool' } as const
const PROJECT = { id: 'project' } as const
const SIGN_IN = { id: 'sign_in' } as const
const CODING_TOOL = { id: 'coding_tool' } as const
const CODING_AGENT = { id: 'coding_agent' } as const
const NOTE = { id: 'note' } as const
const SOURCE = { id: 'source' } as const
const CHANNEL = { id: 'channel' } as const
const DEPARTMENT = { id: 'department' } as const
const CHANNEL_PROVIDER = { id: 'channel_provider' } as const
const DEVICE = { id: 'device' } as const
const TERMINAL = { id: 'terminal' } as const
const VAULT_SECRET = { id: 'vault_secret' } as const
const VAULT_REQUEST = { id: 'vault_request' } as const
const MACHINE = { id: 'machine' } as const
const TURN = { id: 'turn' } as const
const JOB = { id: 'job' } as const
const BOT = { id: 'bot' } as const
const SCREEN_APP = { id: 'screen_app' } as const
const ROOM = { id: 'room' } as const
const REPLAY = { id: 'replay' } as const
const PRESET = { id: 'preset' } as const
const KANBAN_CARD = { id: 'kanban_card' } as const
const WORKFLOW = { id: 'workflow' } as const
/** A run, step, version or node of one workflow (node ids are the editor's own). */
const PART = { id: 'workflow_part' } as const
/** A file's position in a turn's changes. */
const INDEX = { id: 'index' } as const
const INDEX_SEGMENT = /^[0-9]{1,5}$/
/** Installed skill ids Agentry issues. */
const SKILL_ID = /^skill_[a-f0-9]{32}$/
/** Agent library source ids. */
const SOURCE_ID = /^lsrc_[a-f0-9]{32}$/
const DEPARTMENT_ID = /^dept_[a-f0-9]{32}$/
const CHANNEL_ID = /^chb_[a-f0-9]{32}$/
const CHANNEL_PROVIDER_ID = /^[a-z][a-z0-9-]{0,39}$/
/** Browsers that show notifications. */
const BROWSER_ID = /^[0-9a-f]{24}$/
const DEVICE_ID = /^[0-9a-f-]{36}$/
/** Sandbox snapshot ids. */
const SNAPSHOT_ID = /^snap_[a-f0-9]{32}$/
/** Learned note ids. */
const NOTE_ID = /^note_[a-f0-9]{32}$/
/** Workflow ids. */
const WORKFLOW_ID = /^wf_[a-f0-9]{32}$/
/** Registry MCP server ids. */
const MCP_SERVER_ID = /^mcps_[a-f0-9]{32}$/
/** Add-on ids. */
const ADDON_ID = /^addon_[a-f0-9]{32}$/
/** Sandbox service ids; `default` is the one set on the server. */
const OWN_COMPUTER_ID = /^cmp_[a-f0-9]{1,64}$/
const SANDBOX_SERVICE_ID = /^(?:default|sbs_[a-f0-9]{32})$/
/** Kanban card ids. */
const KANBAN_CARD_ID = /^kb_[a-f0-9]{32}$/

/**
 * F1's allow-list, relative to the upstream `/v1` prefix (spec §5), plus the
 * read-only subagent routes of F1.1. The SSE stream has its own route.
 */
const RULES: readonly Rule[] = [
  { methods: ['GET'], segments: ['agents', 'tools'] },
  // Which optional parts of Agentry (bots) the API has on.
  { methods: ['GET'], segments: ['agents', 'features'] },
  // Computer use settings (desktop app): apps the person allowed or refused, and the real mouse and keyboard.
  { methods: ['GET'], segments: ['agents', 'screen'] },
  { methods: ['GET'], segments: ['agents', 'screen', 'apps'] },
  { methods: ['DELETE'], segments: ['agents', 'screen', 'apps', SCREEN_APP] },
  { methods: ['GET', 'POST'], segments: ['agents', 'screen', 'system-input'] },
  { methods: ['GET', 'POST'], segments: ['agents', 'screen', 'own-display'] },
  // Agent import: a draft from a GitHub/gist link or pasted text; nothing is saved.
  { methods: ['POST'], segments: ['agents', 'import'] },
  // Agent Library sources (label + GitHub folder or gist) and their agent files; adding one goes through import.
  { methods: ['GET', 'POST'], segments: ['agents', 'library', 'sources'] },
  // The built-in Library (served by the API).
  { methods: ['GET'], segments: ['agents', 'library', 'builtin'] },
  { methods: ['DELETE'], segments: ['agents', 'library', 'sources', SOURCE] },
  { methods: ['GET'], segments: ['agents', 'library', 'sources', SOURCE, 'agents'] },
  { methods: ['GET'], segments: ['agents', 'skills'] },
  { methods: ['GET'], segments: ['agents', 'commands'] },
  // Artifacts listing; the bytes live under session workspace paths and their
  // dedicated route validates those segments itself (see artifact-bytes).
  { methods: ['GET'], segments: ['agents', 'sessions', SESSION, 'artifacts'] },
  // Files the agent delivered with `present`; the cards list only these.
  { methods: ['GET'], segments: ['agents', 'sessions', SESSION, 'deliverables'] },
  // The latest version of each `show_app` app in a chat.
  { methods: ['GET'], segments: ['agents', 'sessions', SESSION, 'apps'] },
  // A document made by hand (the Docs tile on Artifacts).
  { methods: ['POST'], segments: ['agents', 'sessions', SESSION, 'apps'] },
  // A person's text edit of one app (a new version, saved with the `updated_at` they saw).
  { methods: ['PUT'], segments: ['agents', 'sessions', SESSION, 'apps', APP] },
  // The whole file behind a sheet that shows only its first rows.
  { methods: ['GET', 'PUT'], segments: ['agents', 'sessions', SESSION, 'apps', APP, 'data'] },
  // Puts one app online after the person confirmed (the Publish dialog).
  { methods: ['POST'], segments: ['agents', 'sessions', SESSION, 'apps', APP, 'publish'] },
  // Files each turn changed, and one file's diff.
  { methods: ['GET'], segments: ['agents', 'sessions', SESSION, 'changes'] },
  { methods: ['GET'], segments: ['agents', 'sessions', SESSION, 'turns', TURN, 'changes'] },
  { methods: ['GET'], segments: ['agents', 'sessions', SESSION, 'turns', TURN, 'changes', INDEX] },
  // Undo and Redo of a turn's changed files.
  { methods: ['POST'], segments: ['agents', 'sessions', SESSION, 'turns', TURN, 'changes', 'undo'] },
  { methods: ['POST'], segments: ['agents', 'sessions', SESSION, 'turns', TURN, 'changes', 'redo'] },
  // What going back to before a message would take (Edit and Retry).
  { methods: ['GET'], segments: ['agents', 'sessions', SESSION, 'rewind'] },
  // Attachments: the upload has its own streaming route; content and delete go through the proxy.
  { methods: ['POST'], segments: ['agents', 'files'] },
  { methods: ['GET'], segments: ['agents', 'files', FILE, 'content'] },
  { methods: ['DELETE'], segments: ['agents', 'files', FILE] },
  // Sandboxes: providers, templates, environments and their files. File bytes have their own route.
  { methods: ['GET'], segments: ['agents', 'environments', 'providers'] },
  { methods: ['GET', 'POST'], segments: ['agents', 'environments', 'elsewhere'] },
  { methods: ['GET'], segments: ['agents', 'environments', 'runtimes'] },
  { methods: ['GET', 'POST'], segments: ['agents', 'environments', 'templates'] },
  { methods: ['GET', 'POST', 'DELETE'], segments: ['agents', 'environments', 'templates', TEMPLATE] },
  { methods: ['GET', 'POST'], segments: ['agents', 'environments'] },
  { methods: ['GET', 'POST', 'DELETE'], segments: ['agents', 'environments', ENVIRONMENT] },
  { methods: ['POST'], segments: ['agents', 'environments', ENVIRONMENT, 'start'] },
  { methods: ['POST'], segments: ['agents', 'environments', ENVIRONMENT, 'stop'] },
  { methods: ['POST'], segments: ['agents', 'environments', ENVIRONMENT, 'reset'] },
  { methods: ['GET', 'POST'], segments: ['agents', 'environments', ENVIRONMENT, 'files'] },
  { methods: ['GET'], segments: ['agents', 'environments', ENVIRONMENT, 'folders'] },
  // A sandbox's own skills (.agents/skills): the list and one skill; its files have their own route.
  { methods: ['GET'], segments: ['agents', 'environments', ENVIRONMENT, 'skills'] },
  { methods: ['GET'], segments: ['agents', 'environments', ENVIRONMENT, 'skills', { id: 'agent' }] },
  // Ports an app in the sandbox listens on. The preview itself (`ports/{port}/...`) is served by `/preview/<token>/`, never through this proxy.
  { methods: ['GET'], segments: ['agents', 'environments', ENVIRONMENT, 'ports'] },
  // A desktop sandbox's screen as one PNG, or live as MJPEG (Watch); the only dotted segments the proxy lets through.
  { methods: ['GET'], segments: ['agents', 'environments', ENVIRONMENT, 'ports', '6081', 'screen.png'] },
  { methods: ['GET'], segments: ['agents', 'environments', ENVIRONMENT, 'ports', '6081', 'stream.mjpg'] },
  // Who controls that screen: read it, take it, renew it, release it.
  { methods: ['GET', 'POST'], segments: ['agents', 'environments', ENVIRONMENT, 'ports', '6081', 'control'] },
  // A person taking control of that desktop: one click, scroll, text or key per request.
  { methods: ['POST'], segments: ['agents', 'environments', ENVIRONMENT, 'ports', '6081', 'input'] },
  // Snapshots of a sandbox: save, list, restore; a snapshot has its own id (`snap_…`) and outlives its environment.
  { methods: ['GET', 'POST'], segments: ['agents', 'environments', ENVIRONMENT, 'snapshots'] },
  { methods: ['POST'], segments: ['agents', 'environments', ENVIRONMENT, 'restore'] },
  // What a sites-mode sandbox reached (read only), and this sandbox's own network mode and site list.
  { methods: ['GET'], segments: ['agents', 'environments', ENVIRONMENT, 'network-log'] },
  { methods: ['PUT'], segments: ['agents', 'environments', ENVIRONMENT, 'network'] },
  { methods: ['GET'], segments: ['agents', 'environments', 'snapshots'] },
  { methods: ['DELETE'], segments: ['agents', 'environments', 'snapshots', SNAPSHOT] },
  // A files-only snapshot's tar.gz: the download and the upload have their own routes (streamed, not buffered), which check these entries.
  { methods: ['GET'], segments: ['agents', 'environments', 'snapshots', SNAPSHOT, 'content'] },
  { methods: ['POST'], segments: ['agents', 'environments', 'snapshots', 'import'] },
  // Interactive shell in a sandbox: open, type, resize, close. The output stream has its own route (SSE).
  { methods: ['POST'], segments: ['agents', 'environments', ENVIRONMENT, 'terminals'] },
  { methods: ['DELETE'], segments: ['agents', 'environments', ENVIRONMENT, 'terminals', TERMINAL] },
  { methods: ['POST'], segments: ['agents', 'environments', ENVIRONMENT, 'terminals', TERMINAL, 'input'] },
  { methods: ['POST'], segments: ['agents', 'environments', ENVIRONMENT, 'terminals', TERMINAL, 'resize'] },
  // Tool groups and presets (smaller prompts); `{id}/tools` is the tool list a new chat with that agent would get.
  { methods: ['GET'], segments: ['agents', 'tool_groups'] },
  { methods: ['GET', 'POST'], segments: ['agents', 'presets'] },
  { methods: ['POST', 'DELETE'], segments: ['agents', 'presets', PRESET] },
  { methods: ['GET'], segments: ['agents', AGENT, 'tools'] },
  { methods: ['GET', 'POST'], segments: ['agents'] },
  { methods: ['GET', 'POST', 'DELETE'], segments: ['agents', AGENT] },
  // MCP servers on an agent: add, remove by label, and a connection test (`mcp_servers` is a route, never an agent id).
  { methods: ['POST'], segments: ['agents', AGENT, 'mcp_servers'] },
  { methods: ['DELETE'], segments: ['agents', AGENT, 'mcp_servers', { id: 'mcp_label' }] },
  { methods: ['POST'], segments: ['agents', 'mcp_servers', 'test'] },
  // MCP server registry (owner-level): list/create, get/update/delete, test and call a tool.
  { methods: ['GET', 'POST'], segments: ['agents', 'mcp_servers'] },
  { methods: ['GET', 'POST', 'DELETE'], segments: ['agents', 'mcp_servers', { id: 'mcp_server' }] },
  { methods: ['POST'], segments: ['agents', 'mcp_servers', { id: 'mcp_server' }, 'test'] },
  { methods: ['POST'], segments: ['agents', 'mcp_servers', { id: 'mcp_server' }, 'call'] },
  // Add-ons: programs that bring chat tools and workflow steps (the POST carries their key to the API, which never gives it back).
  { methods: ['GET', 'POST'], segments: ['agents', 'addons'] },
  { methods: ['GET', 'POST'], segments: ['agents', 'sandbox-services'] },
  { methods: ['POST'], segments: ['agents', 'sandbox-services', 'test'] },
  { methods: ['POST', 'DELETE'], segments: ['agents', 'sandbox-services', { id: 'sandbox_service' }] },
  { methods: ['POST'], segments: ['agents', 'sandbox-services', { id: 'sandbox_service' }, 'check'] },
  { methods: ['POST'], segments: ['agents', 'sandbox-default'] },
  // Voice: its state, where speech becomes text, the model's download, and one recording to text.
  { methods: ['GET', 'POST'], segments: ['agents', 'voice'] },
  { methods: ['POST', 'DELETE'], segments: ['agents', 'voice', 'setup'] },
  { methods: ['GET', 'POST'], segments: ['agents', 'voice', 'words'] },
  // What sleeps in the Inbox until a time.
  { methods: ['GET', 'POST'], segments: ['agents', 'snoozed'] },
  { methods: ['POST'], segments: ['audio', 'transcriptions'] },
  // The person's own computers: list, a code to connect one, stop sharing, remove.
  { methods: ['GET'], segments: ['agents', 'computers'] },
  { methods: ['POST'], segments: ['agents', 'computers', 'codes'] },
  { methods: ['POST'], segments: ['agents', 'computers', { id: 'own_computer' }, 'stop'] },
  { methods: ['DELETE'], segments: ['agents', 'computers', { id: 'own_computer' }] },
  { methods: ['POST', 'DELETE'], segments: ['agents', 'addons', { id: 'addon' }] },
  { methods: ['POST'], segments: ['agents', 'addons', { id: 'addon' }, 'check'] },
  // Self-learning: availability, an agent's notes and learned skills (review, edit, forget).
  { methods: ['GET'], segments: ['agents', 'learning'] },
  { methods: ['GET'], segments: ['agents', 'learning', 'usage'] },
  // External chat platforms: credential writes proxy to the API, which encrypts them; reads return status only.
  // Vault: list without values; save (the only request carrying a value) and delete by name.
  { methods: ['GET'], segments: ['agents', 'vault', 'secrets'] },
  { methods: ['PUT', 'DELETE'], segments: ['agents', 'vault', 'secrets', VAULT_SECRET] },
  // A secret_request login card sends its username and password here (never through the approval answer).
  { methods: ['POST'], segments: ['agents', 'vault', 'requests', VAULT_REQUEST] },
  // Vault sources: the Bitwarden connection (the PUT carries its credentials to the API, which seals them), refresh, item names.
  { methods: ['GET'], segments: ['agents', 'vault', 'sources'] },
  { methods: ['PUT', 'DELETE'], segments: ['agents', 'vault', 'sources', 'bitwarden'] },
  { methods: ['POST'], segments: ['agents', 'vault', 'sources', 'bitwarden', 'refresh'] },
  { methods: ['GET'], segments: ['agents', 'vault', 'sources', 'bitwarden', 'items'] },
  // Storage (each owner): used space, clearing leftovers of deleted chats, auto-delete.
  { methods: ['GET'], segments: ['agents', 'storage'] },
  { methods: ['POST'], segments: ['agents', 'storage', 'clear'] },
  { methods: ['GET', 'PUT'], segments: ['agents', 'storage', 'auto-delete'] },
  // Monitoring (admins; the API answers 403 to anyone else). `/metrics` itself is never proxied.
  { methods: ['GET'], segments: ['agents', 'monitoring', 'health'] },
  { methods: ['GET', 'DELETE'], segments: ['agents', 'monitoring', 'logs'] },
  { methods: ['GET'], segments: ['agents', 'monitoring', 'logs', 'download'] },
  { methods: ['GET', 'PUT'], segments: ['agents', 'monitoring', 'logs', 'settings'] },
  { methods: ['GET', 'PUT'], segments: ['agents', 'monitoring', 'tracing'] },
  { methods: ['POST'], segments: ['agents', 'monitoring', 'tracing', 'test'] },
  { methods: ['GET', 'POST'], segments: ['agents', 'monitoring', 'metrics'] },
  // Who is signed in, and the admin-only machine routes (the API answers 403 to anyone else).
  { methods: ['GET'], segments: ['agents', 'me'] },
  { methods: ['GET'], segments: ['agents', 'desktop-options'] },
  { methods: ['GET', 'POST'], segments: ['agents', 'admin', 'machines'] },
  { methods: ['POST'], segments: ['agents', 'admin', 'machines', 'test'] },
  { methods: ['PUT', 'DELETE'], segments: ['agents', 'admin', 'machines', MACHINE] },
  { methods: ['GET', 'PUT', 'DELETE'], segments: ['agents', 'admin', 'sandbox-limits'] },
  { methods: ['GET', 'PUT'], segments: ['agents', 'admin', 'desktop-settings'] },
  { methods: ['GET'], segments: ['agents', 'admin', 'sandbox-overview'] },
  { methods: ['GET'], segments: ['agents', 'channels', 'catalog'] },
  { methods: ['GET'], segments: ['agents', 'channels', 'config'] },
  { methods: ['GET'], segments: ['agents', 'channels'] },
  { methods: ['POST'], segments: ['agents', 'channels', 'pair-codes'] },
  { methods: ['POST', 'DELETE'], segments: ['agents', 'channels', 'adapters', CHANNEL_PROVIDER] },
  { methods: ['DELETE'], segments: ['agents', 'channels', CHANNEL] },
  { methods: ['GET'], segments: ['agents', AGENT, 'learning', 'activity'] },
  { methods: ['GET', 'DELETE'], segments: ['agents', AGENT, 'learning'] },
  { methods: ['POST'], segments: ['agents', AGENT, 'learning', 'notes'] },
  { methods: ['PATCH', 'DELETE'], segments: ['agents', AGENT, 'learning', 'notes', NOTE] },
  { methods: ['POST'], segments: ['agents', AGENT, 'learning', 'skills', SKILL, 'approve'] },
  { methods: ['PATCH', 'DELETE'], segments: ['agents', AGENT, 'learning', 'skills', SKILL] },
  { methods: ['POST'], segments: ['agents', AGENT, 'learning', 'skills', SKILL, 'patch', 'approve'] },
  { methods: ['DELETE'], segments: ['agents', AGENT, 'learning', 'skills', SKILL, 'patch'] },
  { methods: ['GET'], segments: ['agents', AGENT, 'learning', 'skills', SKILL, 'versions'] },
  { methods: ['POST'], segments: ['agents', AGENT, 'learning', 'skills', SKILL, 'rollback'] },
  { methods: ['POST'], segments: ['agents', AGENT, 'learning', 'skills', SKILL, 'restore'] },
  { methods: ['POST'], segments: ['agents', AGENT, 'learning', 'learn'] },
  { methods: ['POST'], segments: ['agents', AGENT, 'learning', 'skills', SKILL, 'move-to-library'] },
  // Notifier: what to message the owner about, where, and a test message.
  { methods: ['GET', 'PUT'], segments: ['agents', 'notifications'] },
  { methods: ['POST'], segments: ['agents', 'notifications', 'press'] },
  { methods: ['POST'], segments: ['agents', 'notifications', 'test'] },
  { methods: ['POST'], segments: ['agents', 'notifications', 'devices'] },
  { methods: ['DELETE'], segments: ['agents', 'notifications', 'devices', { id: 'browser' }] },
  // Sites agents and bots published.
  { methods: ['GET'], segments: ['agents', 'published'] },
  { methods: ['GET'], segments: ['agents', 'published', 'destinations'] },
  { methods: ['DELETE'], segments: ['agents', 'published', { id: 'published' }] },
  { methods: ['GET', 'PUT'], segments: ['agents', 'published', { id: 'published' }, 'domain'] },
  // Usage (ledger report, prices, limits) and Problems (list, dismiss, retry).
  { methods: ['GET'], segments: ['agents', 'usage'] },
  { methods: ['GET', 'PUT'], segments: ['agents', 'usage', 'prices'] },
  { methods: ['GET', 'PUT'], segments: ['agents', 'usage', 'limits'] },
  { methods: ['GET'], segments: ['agents', 'problems'] },
  { methods: ['POST'], segments: ['agents', 'problems', { id: 'problem' }, 'dismiss'] },
  { methods: ['POST'], segments: ['agents', 'problems', { id: 'problem' }, 'retry'] },
  // Saved app tools: list, make from a connector's action (and list those actions), delete.
  { methods: ['GET', 'POST'], segments: ['agents', 'app-tools'] },
  { methods: ['GET'], segments: ['agents', 'app-tools', 'actions'] },
  { methods: ['DELETE'], segments: ['agents', 'app-tools', APP_TOOL] },
  { methods: ['POST'], segments: ['agents', 'app-tools', APP_TOOL, 'run'] },
  // Model providers (Settings → Models); keys go up and are never returned.
  { methods: ['GET'], segments: ['agents', 'model-providers'] },
  { methods: ['GET', 'POST'], segments: ['agents', 'side-model'] },
  { methods: ['POST', 'DELETE'], segments: ['agents', 'model-providers', CHANNEL_PROVIDER] },
  { methods: ['POST'], segments: ['agents', 'model-providers', CHANNEL_PROVIDER, 'discover'] },
  { methods: ['POST'], segments: ['agents', 'model-providers', CHANNEL_PROVIDER, 'check'] },
  // Coding tools (Claude Code, Codex, ...): list, preferred tool, default model, sign-in (the token stays in the API), sign out.
  { methods: ['GET', 'POST'], segments: ['agents', 'coding-tools'] },
  { methods: ['POST', 'DELETE'], segments: ['agents', 'coding-tools', CODING_TOOL] },
  { methods: ['POST'], segments: ['agents', 'coding-tools', CODING_TOOL, 'models'] },
  { methods: ['GET'], segments: ['agents', 'coding-tools', CODING_TOOL, 'commands'] },
  { methods: ['POST'], segments: ['agents', 'coding-tools', CODING_TOOL, 'key'] },
  { methods: ['POST', 'DELETE'], segments: ['agents', 'coding-tools', CODING_TOOL, 'install'] },
  { methods: ['POST'], segments: ['agents', 'coding-tools', CODING_TOOL, 'sign-in'] },
  { methods: ['POST'], segments: ['agents', 'coding-tools', CODING_TOOL, 'sign-in', 'complete'] },
  { methods: ['DELETE'], segments: ['agents', 'coding-tools', CODING_TOOL, 'sign-in', SIGN_IN] },
  // What can drive a chat, and the owner's own ACP agents (add, change, remove, check). Environment values go up and are never returned.
  { methods: ['GET'], segments: ['agents', 'harnesses'] },
  // What an external agent is made of; its `runs_on` value is the two segments.
  { methods: ['GET'], segments: ['agents', 'external', { id: 'external_provider' }, { id: 'external_agent' }, 'inside'] },
  { methods: ['GET'], segments: ['agents', 'devices'] },
  { methods: ['POST'], segments: ['agents', 'devices', 'pairing'] },
  { methods: ['DELETE'], segments: ['agents', 'devices', DEVICE] },
  { methods: ['GET', 'POST'], segments: ['agents', 'coding-agents'] },
  { methods: ['POST'], segments: ['agents', 'coding-agents', 'check'] },
  { methods: ['POST', 'DELETE'], segments: ['agents', 'coding-agents', CODING_AGENT] },
  { methods: ['POST'], segments: ['agents', 'coding-agents', CODING_AGENT, 'check'] },
  { methods: ['GET', 'POST'], segments: ['agents', 'projects'] },
  { methods: ['GET', 'POST', 'DELETE'], segments: ['agents', 'projects', PROJECT] },
  { methods: ['GET', 'POST'], segments: ['agents', 'projects', PROJECT, 'files'] },
  // One file by its name has its own route (app/api/agentry/agents/projects/[id]/files/[name]).
  { methods: ['POST'], segments: ['agents', 'projects', PROJECT, 'archive'] },
  { methods: ['POST'], segments: ['agents', 'projects', PROJECT, 'unarchive'] },
  { methods: ['GET'], segments: ['agents', 'search'] },
  { methods: ['GET', 'POST'], segments: ['agents', 'sessions'] },
  { methods: ['GET', 'POST', 'DELETE'], segments: ['agents', 'sessions', SESSION] },
  { methods: ['POST'], segments: ['agents', 'sessions', SESSION, 'events'] },
  { methods: ['POST'], segments: ['agents', 'sessions', SESSION, 'approval_mode'] },
  { methods: ['POST'], segments: ['agents', 'sessions', SESSION, 'commands', { id: 'command' }] },
  { methods: ['GET'], segments: ['agents', 'sessions', SESSION, 'items'] },
  // The live browser view (`sessions/{id}/browser/live`, SSE) has its own route, like the event stream.
  // Browser take-over: take or hand back control, and the user's input while they have it.
  { methods: ['POST'], segments: ['agents', 'sessions', SESSION, 'browser', 'control'] },
  { methods: ['POST'], segments: ['agents', 'sessions', SESSION, 'browser', 'input'] },
  { methods: ['POST'], segments: ['agents', 'sessions', SESSION, 'browser', 'open'] },
  { methods: ['GET'], segments: ['agents', 'sessions', SESSION, 'turns'] },
  { methods: ['GET'], segments: ['agents', 'sessions', SESSION, 'subagents'] },
  // Work sent straight to a coding tool (no model turn), and stopping a helper or coding run.
  { methods: ['POST'], segments: ['agents', 'sessions', SESSION, 'delegations'] },
  { methods: ['POST'], segments: ['agents', 'sessions', SESSION, 'subagents', SUBAGENT, 'stop'] },
  { methods: ['GET'], segments: ['agents', 'sessions', SESSION, 'subagents', SUBAGENT] },
  { methods: ['GET'], segments: ['agents', 'sessions', SESSION, 'subagents', SUBAGENT, 'items'] },
  { methods: ['GET'], segments: ['agents', 'sessions', SESSION, 'subagents', SUBAGENT, 'turns'] },
  // Background jobs: list, one job's output, and Stop (POST, so the proxy's same-origin + CSRF check applies).
  { methods: ['GET'], segments: ['agents', 'sessions', SESSION, 'jobs'] },
  { methods: ['GET'], segments: ['agents', 'sessions', SESSION, 'jobs', JOB] },
  { methods: ['POST'], segments: ['agents', 'sessions', SESSION, 'jobs', JOB, 'kill'] },
  // Kanban board: cards, moves, comments and one dispatcher pass (`kanban` is a route, never an agent id).
  { methods: ['GET', 'POST'], segments: ['agents', 'kanban', 'cards'] },
  { methods: ['GET', 'POST', 'DELETE'], segments: ['agents', 'kanban', 'cards', KANBAN_CARD] },
  { methods: ['POST'], segments: ['agents', 'kanban', 'cards', KANBAN_CARD, 'move'] },
  { methods: ['POST'], segments: ['agents', 'kanban', 'cards', KANBAN_CARD, 'comments'] },
  { methods: ['POST'], segments: ['agents', 'kanban', 'cards', KANBAN_CARD, 'send-back'] },
  { methods: ['POST'], segments: ['agents', 'kanban', 'dispatch'] },
  // Workflows: the saved graph, its versions, runs and steps (`workflows` is a route, never an agent id).
  { methods: ['GET'], segments: ['agents', 'workflows', 'features'] },
  { methods: ['GET'], segments: ['agents', 'workflows', 'actions'] },
  { methods: ['GET', 'POST'], segments: ['agents', 'workflows'] },
  { methods: ['GET', 'PUT', 'DELETE'], segments: ['agents', 'workflows', WORKFLOW] },
  { methods: ['POST'], segments: ['agents', 'workflows', WORKFLOW, 'pause'] },
  { methods: ['POST'], segments: ['agents', 'workflows', WORKFLOW, 'triggers', PART, 'reset-hook'] },
  { methods: ['POST'], segments: ['agents', 'workflows', WORKFLOW, 'files'] },
  { methods: ['GET'], segments: ['agents', 'workflows', WORKFLOW, 'versions'] },
  { methods: ['POST'], segments: ['agents', 'workflows', WORKFLOW, 'versions', PART, 'restore'] },
  { methods: ['GET', 'POST'], segments: ['agents', 'workflows', WORKFLOW, 'runs'] },
  { methods: ['GET'], segments: ['agents', 'workflows', WORKFLOW, 'runs', PART] },
  { methods: ['POST'], segments: ['agents', 'workflows', WORKFLOW, 'runs', PART, 'cancel'] },
  { methods: ['POST'], segments: ['agents', 'workflows', WORKFLOW, 'runs', PART, 'steps', PART, 'retry'] },
  { methods: ['POST'], segments: ['agents', 'workflows', WORKFLOW, 'runs', PART, 'steps', PART, 'decision'] },
  { methods: ['GET'], segments: ['agents', 'workflows', WORKFLOW, 'steps', PART] },
  { methods: ['POST'], segments: ['agents', 'workflows', WORKFLOW, 'steps', PART, 'run'] },
  { methods: ['GET', 'POST'], segments: ['agents', 'schedules'] },
  { methods: ['GET', 'POST', 'DELETE'], segments: ['agents', 'schedules', SCHEDULE] },
  { methods: ['POST'], segments: ['agents', 'schedules', SCHEDULE, 'pause'] },
  { methods: ['POST'], segments: ['agents', 'schedules', SCHEDULE, 'resume'] },
  { methods: ['POST'], segments: ['agents', 'schedules', SCHEDULE, 'run'] },
  { methods: ['GET'], segments: ['agents', 'schedules', SCHEDULE, 'runs'] },
  { methods: ['GET'], segments: ['agents', 'skills', 'installed'] },
  // The person's own skills on this computer (desktop app), and copying one into the library.
  { methods: ['GET'], segments: ['agents', 'skills', 'computer'] },
  { methods: ['POST'], segments: ['agents', 'skills', 'computer', { id: 'agent' }] },
  { methods: ['GET'], segments: ['agents', 'skills', 'view', { id: 'agent' }] },
  { methods: ['POST'], segments: ['agents', 'skills'] },
  { methods: ['POST'], segments: ['agents', 'skills', 'import'] },
  { methods: ['GET', 'POST', 'DELETE'], segments: ['agents', 'skills', SKILL] },
  { methods: ['POST'], segments: ['agents', 'skills', SKILL, 'activate'] },
  { methods: ['POST'], segments: ['agents', 'skills', SKILL, 'update'] },
  // Bots (separate agent rows) and rooms. Paths are relative to `/v1`, as every rule above.
  // `update` is a POST on the gateway, not a PUT on the bot resource.
  { methods: ['GET'], segments: ['agents', 'bots', 'computers'] },
  // Replays of a bot's turns on its computer; the video has its own route (Range), the allow-list covers the rest.
  { methods: ['GET'], segments: ['agents', 'bots', BOT, 'replays'] },
  { methods: ['GET', 'DELETE'], segments: ['agents', 'bots', BOT, 'replays', REPLAY] },
  { methods: ['GET'], segments: ['agents', 'bots', BOT, 'replays', REPLAY, 'steps'] },
  { methods: ['GET'], segments: ['agents', 'bots', BOT, 'replays', REPLAY, 'video'] },
  { methods: ['GET', 'POST'], segments: ['bots'] },
  { methods: ['GET', 'DELETE'], segments: ['bots', BOT] },
  { methods: ['POST'], segments: ['bots', BOT, 'update'] },
  { methods: ['GET', 'POST'], segments: ['bot-departments'] },
  { methods: ['POST', 'DELETE'], segments: ['bot-departments', DEPARTMENT] },
  { methods: ['GET', 'POST'], segments: ['rooms'] },
  { methods: ['GET', 'POST', 'DELETE'], segments: ['rooms', ROOM] },
  { methods: ['GET', 'POST'], segments: ['rooms', ROOM, 'messages'] },
  { methods: ['GET'], segments: ['rooms', ROOM, 'rewind'] },
  { methods: ['POST'], segments: ['rooms', ROOM, 'messages', ROOM, 'send_now'] },
  { methods: ['POST'], segments: ['rooms', ROOM, 'stop'] },
]

function matches(rule: Segment, part: string): boolean {
  if (typeof rule === 'string') return rule === part
  if (!ID_SEGMENT.test(part)) return false
  if (rule.id === 'skill') return SKILL_ID.test(part)
  if (rule.id === 'note') return NOTE_ID.test(part)
  if (rule.id === 'mcp_server') return MCP_SERVER_ID.test(part)
  if (rule.id === 'kanban_card') return KANBAN_CARD_ID.test(part)
  if (rule.id === 'addon') return ADDON_ID.test(part)
  if (rule.id === 'own_computer') return OWN_COMPUTER_ID.test(part)
  if (rule.id === 'sandbox_service') return SANDBOX_SERVICE_ID.test(part)
  if (rule.id === 'workflow') return WORKFLOW_ID.test(part)
  if (rule.id === 'browser') return BROWSER_ID.test(part)
  if (rule.id === 'snapshot') return SNAPSHOT_ID.test(part)
  if (rule.id === 'source') return SOURCE_ID.test(part)
  if (rule.id === 'department') return DEPARTMENT_ID.test(part)
  if (rule.id === 'channel') return CHANNEL_ID.test(part)
  if (rule.id === 'channel_provider') return CHANNEL_PROVIDER_ID.test(part)
  if (rule.id === 'device') return DEVICE_ID.test(part)
  // `test` is a route, never a machine id.
  if (rule.id === 'machine') return part !== 'test'
  if (rule.id === 'index') return INDEX_SEGMENT.test(part)
  // Environment ids are `env_…`, so `providers`, `runtimes` and `templates` never pass as one.
  if (rule.id === 'environment') return part.startsWith('env_')
  return rule.id !== 'agent' || !RESERVED_AGENT_IDS.has(part)
}

const SCREEN_FILES = new Set(['screen.png', 'stream.mjpg'])

/**
 * The normalized path (one trailing slash dropped) when `method path` is on the
 * allow-list, else `null`. `path` is the raw, still-encoded path after
 * `/api/agentry`; any `%`, dot segment, empty segment or query rejects it.
 */
export function allowedPath(method: string, path: string): string | null {
  if (!path.startsWith('/')) return null
  const normalized = path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path
  const parts = normalized.slice(1).split('/')
  // The two dotted names are only allowed as the last segment of `agents/environments/{id}/ports/6081/<name>`.
  const screenFile = parts.length === 6 && parts[0] === 'agents' && parts[1] === 'environments' && parts[3] === 'ports' && parts[4] === '6081'
  if (!parts.every((part, i) => ID_SEGMENT.test(part) || (screenFile && i === 5 && SCREEN_FILES.has(part)))) return null
  const verb = method.toUpperCase()
  const ok = RULES.some(
    (rule) =>
      rule.methods.includes(verb) &&
      rule.segments.length === parts.length &&
      rule.segments.every((segment, i) => matches(segment, parts[i])),
  )
  return ok ? normalized : null
}

/** True when `method path` (path after `/api/agentry`) is on the allow-list. */
export function isAllowed(method: string, path: string): boolean {
  return allowedPath(method, path) !== null
}
