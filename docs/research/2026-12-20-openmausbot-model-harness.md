# How OpenMausBot and OpenBot choose model and harness, and a proposal for Agentry (research, 2026-12-20)

Read-only research. Sources: `~/code/OpenMausBot` ("OMB") and `~/code/openbot` ("OB", nightly-labs/openbot, Electron/Bun, a different project) plus Agentry (`~/code/agentry-web`). I read contracts, architecture docs and headers, not every driver; claims below cite the file read. Where I did not read code, I say so. OB's architecture notes are long (`docs/architecture/providers.md`, 2,200+ lines) and I read the sections named, not all of it.

Terms: "harness" is the program that runs the agent loop (Agentry's API loop, Claude Code, Codex, an ACP agent). Neither OMB nor OB has a separate "harness" field. In both, the harness is the **provider** (OB) or **instance/driver** (OMB) that a model belongs to.

## 1. Three-way comparison

### 1.1 Where the choice lives

| Level | OMB | OB | Agentry today |
|---|---|---|---|
| Value | `ModelSelection { instanceId, model, effort?, variant? }` (`packages/phone-protocol/src/wire.ts:56`). `instanceId` names a configured provider instance, so it carries the harness | provider id + model id (+ reasoning effort) on the agent; for custom ACP agents the model id is `<agentId>/<model>` or `<agentId>/default` so the stored `agent_json` shape does not change (`docs/architecture/providers.md` "Custom agents") | `model` string + `effort` on the agent; harness is always the API loop |
| Default | server ranks available instances (`server/default-model-selection.ts`, `shared/ai-ranking.ts`); OpenCode free models only as last backup | per-provider `defaultModel` in the descriptor table (`packages/contracts/src/agent-providers.ts`, e.g. Codex `defaultModel`); a "user default" is used when the caller's provider no longer lists its model (`agents.md` ~1405-1451) | first model of the list (`AgentForm.tsx:262` `modelIds[0]`) |
| Agent / bot | `bot.modelSelection`, required | the agent's runtime (provider, model, effort) in `agent_json`; "Per-agent model, reasoning, profile..." (README); a new agent made by an agent starts on the creator's provider/model/effort | `agent.model`, `agent.effort` (`AgentForm.tsx:395-398`) |
| Chat | optional `task.modelSelection`; absent = follows the bot (`shared/thread-model.ts`, `server/store.ts:103-107`); picker has "Follow bot's model" and "Switch threads too" | **no per-chat choice**: a chat/thread belongs to one agent and runs on its runtime; "Channel settings have no provider or model controls because each member retains its own runtime" (`channels-and-messaging.md:826`). To change, change the agent | `ComposerSettings.model` per chat via `ModelMenus` (`Composer.tsx:183-219`), API models only |
| Routine / schedule | `routine.modelSelection` optional, refused if the bot's permissions changed so the engine may no longer run it (`server/routine-input.ts`); also `runOn: maus|cloud` | a routine runs the agent's own runtime (routine flows, `agents.md` "Routine flows"; I found no routine-level model) | scheduled tasks use the agent's model |
| Message | none | none | none (`@tool task` is a one-off delegation) |
| Backup | per bot backup engine at a usage limit/sign-out (`server/quota-switch.ts`) | **ordered backup models list**, up to 8, with per-backup effort; automatic failover on usage limit or provider error before the turn did work, return when proof of recovery (`providers.md` "Backup models and failover", `ModelRecovery`) | none |
| Admin restriction | team admins limit which instances bots may use (`docs/team-cloud.md`, `policyModelRefusal`) | local provider on/off switches (`ProviderUseSettingsStore`), refused while an agent uses it | model allow-lists in the API (not re-read here) |

Takeaway: OMB has the most flexible inheritance (server, bot, chat, routine). OB is simplest: harness and model belong to the agent only. Agentry's model-per-chat already matches OMB's chat level for API models.

### 1.2 UI

- OMB: one picker (`src/components/ModelPicker.tsx`, `ModelPickerFull.tsx`): left rail of engine icons grouped subscription / api / custom (`splitEngineRail`), model list, effort and variant rows, usage bars, search, "Follow bot", simple and advanced modes. Settings: `EnginesSettings.tsx`, `EngineLibrary.tsx`, `EngineSetup.tsx`, `OpenAiCompatServers.tsx`.
- OB: setup provider picker (`SetupProviderPicker.tsx`), Settings, Providers (`ProviderSettingsSection.tsx`) with Connected header and "Update all"; a model picker per agent in agent settings; Backup models page; "Local detection" scan of Ollama, LM Studio and installed agents; custom provider and custom ACP agent forms ("Usage command" field). Provider settings can include per-provider select/boolean settings reported by the ACP agent (config options); permissions stay under OB's own control (`providers.md` "Provider settings and the ACP registry").
- Agentry: composer `Selector` for model and effort; Agent form Model + Effort; Settings, Plugins, Connect agents for coding tools.

### 1.3 How models of each engine are listed and refreshed

- OMB: fixed list in the driver, or live `refreshModels`, plus a bundled models.dev snapshot (`server/model-catalog/`) and manifest (`server/model-manifest/`). ACP: temporary promptless session, read the advertised model option; failed refresh keeps the last good catalog; "Refresh models" button; "Agent default" row (`docs/custom-engines.md`, `server/drivers/acp/custom-model-catalog.ts`).
- OB: `ModelCatalog.refresh` calls `model/list` on each running CLI with **no provider branch**; a driver sets `catalog` for exceptions (Codex pages and adds a Fast tier, Claude names its models itself, OpenCode drops models the key cannot use and keeps its free tier if discovery fails, a custom ACP agent gets the full timeout) (`providers.md` "Model catalog"). Custom ACP model discovery uses its own process in a private temp folder with `session/new` and no MCP servers, so the probe never touches a thread's process.
- Agentry: API lists models; unavailable models stay visible with a reason (commit e9e1905). Coding tools carry one default model each (`CodingTool.model`, null = tool's own).

### 1.4 Free, API-key, login

- OMB: `access: subscription | custom | api` per driver; subscription uses the CLI's own login; API keys write-only, injected into that child only; OpenCode includes free anonymous models (`docs/opencode-go.md`). Sign-in hooks on the instance: browser PKCE, browser, callback-url paste. ACP custom agents: sign in in a terminal yourself.
- OB: descriptor `authKind`, `signIn: browser | cli-command | external | terminal | muse-device | acp-authenticate`, optional `codeSignIn: device | paste | link` for a joined server; credentials stay with each CLI ("not read, copied or stored", `docs/provider-terms.md`); API-key-only providers listed in `KEY_ONLY_PROVIDERS`; multiple accounts per provider with an account pool and a pick rule ("How many accounts a provider keeps", "How the account pool picks an account"); OpenBot credits as a provider-agnostic fallback. OpenCode: free tier kept.
- Agentry: Claude Code token or Codex device sign-in under Connect agents; ACP tools use the machine's login; models via the API's providers and keys.

### 1.5 Switching mid-conversation

- OMB: per-thread `resumeCursors[instanceId]`, `lastInstanceId`, `handedMessages[instanceId]` (`server/resume-plan.ts`, `turn-context.ts`). A new engine with no cursor gets a deterministic transcript replay with a preamble ("You are joining this conversation mid-thread...", `buildRecoveryText`, tool lines capped, `context-rebuild.ts`). Returning to an engine resumes its native session and sends only unseen messages. Rewind, folder change, compaction or external update forces replay. `modelSwitchNeedsAsk` drops the approval level to Ask when it cannot carry across.
- OB: switch is by changing the **agent's** provider; the same agent, workspace and local thread stay (`providers.md:1067`). A **history handoff** carries user and assistant messages after the last context-reset marker (attachment names only); tool steps are not stored by OB, so at the switch `ThreadLifecycle.readWorkSteps` reads each old session's provider history (10 s limit) and stores rendered steps for the 60 newest turns in `provider-work-steps/v2/...` (mode 0600), redacted and size limited, added to the handoff (`agents.md:1549-1570`). Reasoning, diffs and images stay with the provider that made them. Provider session ids live in `projection_provider_sessions`; a provider change waits until the agent is idle. Codex sessions are also replaced the same way when the tool fingerprint changes.
- Agentry: no harness switch; a chat model change inside the API loop is plain DSH.

### 1.6 Adding agents / ACP and the driver interface

- OMB: no registry. `customAcp` instance in `config.json` with `config.cli` (the full command), `environment`, optional `steer`; or Settings, Providers, "Set CLI...". `acpHandshake` (`server/engine-handshake.ts`) checks `initialize` only. Built-in ACP agents (Gemini, Kimi, Cursor, OpenCode, Qwen, Hermes, Cline, Copilot, Kiro, Devin, Mistral Vibe, DeepSeek...) are **config objects** passed to `createAcpDriver(support)` in `server/drivers/acp/core.ts` (1,611 lines); `custom.ts` is 55 lines. Interface: `ProviderDriver { driverKind, metadata, install?, decodeConfig, defaultConfig, models, create }` -> `ProviderInstance { snapshot, models, refreshModels, auth..., generateText, adapter, dispose }` -> `ProviderAdapter { capabilities, sendTurn, interruptTurn, respondToRequest, steer?, hasSession, stopAll, onEvent, compactSession?, prestart? ... }` (`server/contracts.ts:253-345, 561-650`). Capability flags (`sessionModelSwitch`, `strictResume`, `nativeCompaction`, `queueing`, `effortLevels`, `*Mcp`) let the UI and server read what a driver can do.
- OB: three ways: (1) built-in provider = a descriptor row (`AGENT_PROVIDER_DESCRIPTOR_TABLE`, typed `satisfies Record<AgentProviderId,...>`) + a driver row (`BUILT_IN_PROVIDER_DRIVERS`, `src/backend/provider-drivers.ts`) + a nine-step checklist in `docs/architecture/integrations.md#add-a-provider` (managed runtime lock, preload decoders, renderer pickers, logo, i18n); (2) **custom ACP agent** saved in the UI (`custom-agents.json`, env values in one `safeStorage` ciphertext, `customAgents.check` runs `initialize` + one `session/new` in a temp folder to read model names; a failed `session/new` for sign-in does not fail the check); (3) **ACP registry** (`https://cdn.agentclientprotocol.com/registry/v1/latest/registry.json`): install from the registry with staged install and integrity data (native, npm, `uvx`), an `initialize` check before activation, previous command kept on failure, removal keeps agent ids and conversations (`acp-registry-install.ts`); plus a scan of the login-shell PATH for preset agent names that "never starts a file" (`acp-agent-scan.ts`). Interface: `AgentClient` (`src/backend/agent-client.ts:32`), one per provider, with `provider`, `start/stop`, `readHistory`, `contextCompaction: events|request|native|handoff|unsupported`, `contextWindow`, `releaseThread`, MCP relay hooks, background work hooks; `src/backend/acp-client.ts` + `acp-connection.ts` + `acp-configuration.ts` split ACP transport, config/model discovery and session handling. Custom ACP agents are routed by one client per agent and working folder (an agent serves one folder per process), session ids prefixed `<agentId>:<folderTag>:`.
- Agentry: ACP agents are one table entry per agent in the API's coding adapters (research doc section 3); no registry, no custom-command UI yet.

### 1.7 Unavailable engines and models

- OMB: `ProviderSnapshot.state: "unavailable"` + reason; "Setup required" / "Sign in required" / version in the picker rail (`ModelPickerFull.tsx:14-18`); the selected instance stays listed (`configuredModelInstances`); model rows greyed with `orgBlocked` / `needsCliUpdate` reasons; `modelsUnconfirmed` + `modelsUnreadable: signedOut|timedOut|failed` note; failed turn fix card.
- OB: a peer or client that does not know a provider shows it **disabled with "Update OpenBot to use {name}"** in provider and model pickers (`providers.md:1687`); Download/Retry for a provider that is not installed (`providers.md:484`); providers can be turned off locally; Workspace-only agents skip backups whose provider cannot be confined, with the reason on the Backup models page ("Does not work with Workspace only - skipped").
- Agentry: unavailable models visible with reason; missing ACP tools listed on Connect agents but never offered to run (`isMissingAcp`).

### 1.8 Approvals, tool bridge, permissions

- OMB: five levels `ask | edits | auto | full | custom`, each the engine's own permission mode passed through, reasserted every turn (`SendTurnInput.approvalMode`, `approvalModeNow()` for live changes); per bot and per thread; default Full access, Ask on shared company workspaces; a thread opened by a bot takes the chat's level capped by the target engine (`docs/approval-levels.md`). ACP `session/request_permission` becomes an approval card (`server/drivers/acp/core.ts:585,630`). Tools reach every engine as MCP servers the driver mounts, gated by capability flags, authorised by a per-turn bearer on `/api/internal/`; optional `find_tool`/`use_tool` indirection to shrink the catalog (`docs/agents-tool-bridge.md`).
- OB: two published levels for agents, "Ask first" and "Full access" (`agents.md:1451`; only the user moves an agent between them), plus **Workspace only** access and Computer Use limits; the default is `danger-full-access` and `approvalPolicy: never` after a first-launch consent (`SECURITY.md:34`). For ACP, "permission, access and approval settings remain under OpenBot controls: the agent's Permissions level decides them, not an ACP setting"; profile clients deny tool permissions. Tools: `agent/tool-catalog.ts` gives every adapter eleven direct tools and three discovery tools (`tool_call` etc.); OB starts each stdio MCP server itself and hands OpenCode a loopback Streamable HTTP URL with a bearer token, shared per directory (`mcp-stdio-relay.ts`, `providers.md` "OpenCode and ACP"); it also strips the target CLI's own prompt/tools it does not use (OpenCode config deny rules, Grok env switches) to save tokens.
- Agentry: approval levels Ask / Auto-accept edits / Full access for API agents (`ApprovalsSetting`); coding runs in sandboxes bypass permissions, on Desktop use the tool's restricted mode; no live approval bridge for coding tools (research doc section 1).

### 1.9 Cloud vs local

- OMB: same code, two homes. Desktop runs CLIs with the person's logins; MausBot Cloud home is a per-person VM running the same server image with every engine inside a bubblewrap box (`docs/bot-box.md`), logins in the box's HOME; routines carry `runOn: maus|cloud`; Team Cloud binds the team's sign-in files per audience.
- OB: local-first Electron app; **hosted servers** are OB's own server build running in a boat sandbox or VPS per account that wakes on use (`docs/hosted-servers.md`), joined by desktop/web/mobile clients over a Team API; a client picks which server's agents it talks to; the host lists models/status/sign-in, with **code sign-in relays** so a headless host can sign in Claude (`claude auth login --claudeai`, the code pasted from the client) or Codex (device code); `docs/provider-terms.md` states plainly that team members' messages use the host owner's sign-in and quotes Anthropic's restriction on routing subscription credentials for others. Self-hosting uses the same scripts (`self-hosted-server.md`). Hosting does not change the model field; it changes which server's runtime the agent lives on.
- Agentry: server edition (API loop, sandboxes), desktop edition (This computer); see `docs/server-and-local.md`.

### 1.10 What each does best

- OMB: layered inheritance and per-thread engine memory (cursors + watermark), capability flags, approval passthrough.
- OB: registry-based ACP install, custom ACP form with a **check** step, history handoff that includes the old provider's tool steps, backup model failover with recovery proof, provider/account pool, per-agent runtime only (simple), clear provider terms page.
- Neither lets a message pick the model; both treat the harness as part of the provider choice, not a separate axis.

## 2. Agentry now (read for this report)

- `src/ui/chat/Composer.tsx:183-219` `ModelMenus`: two `Selector`s (model, reasoning effort) fed by `ComposerSettings`; disabled with a `hint` when the chat cannot change it.
- `src/ui/agents/AgentForm.tsx:395-398`: model and effort per saved agent; "Choose a model." required at save.
- `src/coding/tools.ts`: `CodingTool { id, name, signed_in, sign_in, model, plan, protocol?: 'acp', installed?, install_command?, command? }`, `isAcp`, `isMissingAcp`; `src/ui/settings/CodingTools.tsx` Connect agents.
- Coding tools are delegated to (`delegate`, `@tool`, Kanban, "Hand over all coding"), never the loop of a chat. `docs/research/2026-12-20-acp-coding-agents.md` sizes the ACP spike at 4-6 days and "coding tool as brain" at about 4 weeks more, Desktop first; `docs/server-and-local.md` rules 1-2: API brain default and only brain for multi-user server use; coding agents where the person's own login and repos are.

## 3. What to copy, what not to

Copy:
1. **Harness belongs to the model choice, not a second dial** (both projects). In the UI one picker, grouped by harness.
2. **Inheritance by absence** (OMB): chat has no selection means follows agent; agent null means follows owner default.
3. **Per-harness session cursors plus a "seen through" watermark** on the chat (OMB) and **handoff with the old harness's tool steps captured at switch time** (OB), redacted and capped.
4. **Capabilities from data** (OMB `ProviderAdapter.capabilities`, OB `AgentClient` flags and descriptor table): the web reads a capabilities list, never harness names.
5. **ACP agent = config + check**: OB's custom-agent form with an `initialize` + promptless `session/new` check (read model names, a sign-in failure is not a check failure); OMB's "Agent default" row and "keep last good catalog".
6. **Registry install** (OB): the public ACP registry feed, staged install, integrity, `initialize` check before activation, removal keeps conversations. Later step, after custom command works.
7. **Approval passthrough** (OMB): our levels map to the engine's own mode; drop to Ask when a level cannot carry.
8. **Backup models and failover with recovery proof** (OB) for usage limits: relevant for coding harnesses on plan windows.

Not to copy: OB's default `danger-full-access` with approvals never (our sandbox rule is different); OMB's per-person VM and storing subscription logins in a box; JSON-file-only config; OB's long per-provider code checklist (nine steps) as our model, we want a table entry.

## 4. Proposal for Agentry

### 4.1 Concept: `brain`

A brain is `{ harness, model, effort }`.

```ts
type Harness = 'api' | `coding:${string}`   // 'coding:claude-code' | 'coding:codex' | 'coding:acp:<id>'
interface Brain { harness: Harness; model: string | null; effort?: EffortChoice }   // model null = harness default
```

Rules:
- Resolve: chat override > agent/bot > owner default > `api` with the server's default model. Absent chat value means "follows the agent" (return `follows: true`).
- `harness: 'api'` keeps using today's `model`/`effort` columns. The `brain` object is stored only when non-API, so nothing migrates and old clients keep working (OB's trick of keeping `agent_json` unchanged).
- Where a coding harness may run is decided by the API and answered as a refusal with a reason: This computer (Desktop) for all; the owner's own sandbox for Claude Code and Codex for the owner only; never another user's chat on a stored login (backlog rule, `docs/server-and-local.md` rule 2).
- Routines and the Kanban dispatcher use the resolved brain; a routine can carry its own override later (OMB). Card assignees stay as they are.
- No per-message harness: `@tool task` already is the one-off (both projects have none either).

### 4.2 Data model (API, `~/code/dsh-agents-api`)

- `agents.brain jsonb null`, `bots.brain jsonb null`, `sessions.brain jsonb null` (null follows). `routines.brain` later.
- `session_brain_state(session_id, harness, cursor jsonb, handed_through_item_id, steps_capture jsonb null, updated_at)`: one row per harness used in a chat. `cursor` = ACP `sessionId` or Claude resume id (OMB `resumeCursors`); `handed_through_item_id` = watermark (OMB `handedMessages`); `steps_capture` = redacted tool steps of the last 60 turns captured when leaving a harness (OB `provider-work-steps`).
- `GET /agents/harnesses` -> `[{ id, name, kind, available, reason?, where: ['desktop','sandbox'], models?: [{id,label,blocked?,reason?}], models_state?: 'confirmed'|'signedOut'|'timedOut'|'failed', efforts?, approvals: [...], resume: 'native'|'replay', switch_in_session: bool, install?: {command}, usage_prompt? }]`. The web reads only this. It extends the current `coding-tools` list (keep the old route).
- Custom ACP agents: `coding_agents(id, name, command, args, env_sealed, source: 'preset'|'custom'|'registry', usage_prompt?)`; `check` endpoint = `initialize` + promptless `session/new` in a temp folder, result `{ok, models?, needs_sign_in?}`. Env values sealed like the Vault.

### 4.3 Switching a chat's brain

1. Fresh harness (no `session_brain_state` row): new native session; first prompt carries a replay: user/assistant text since the last compaction or reset marker, the last 20 tool lines at 120 chars (OMB), plus the captured steps of the harness being left if any (OB), behind a plain preamble. No model-written summary.
2. Return to a harness with a row: resume its cursor and send only items after the watermark; if the chat was rewound, edited, compacted or other agents added items, replay instead (OMB `resumePlan`).
3. To `api`: nothing to rebuild; our items are the source of truth and the coding replies are stored as items (this makes the API direction free).
4. Approval level maps through; a level the target lacks drops to Ask and the UI says so (`modelSwitchNeedsAsk`).
5. Picker is locked while a turn runs except "Stop and switch"; a harness change on an agent waits until the agent is idle (OB).

### 4.4 UI placement

- **Composer** (`ModelMenus`): replace the model `Selector` with one grouped picker. First group "Agentry" (today's models); then a group per available harness (Claude Code, Codex, ACP agents) with its models and "Tool default" (OMB's "Agent default"). Row "Follow agent" clears the override. Effort filtered by `efforts`. Unavailable harnesses and models stay listed greyed with reason and an action (Connect, Install, Sign in, Update), including a note when the model list is unconfirmed. A small harness chip when not `api`.
- **Agent form and bot settings**: field "Brain" above Model: Agentry or Coding agent (shown only if one is available), same grouped picker; API-only sections (capability presets, delegate-to-agents, spend limits) show "not used by this brain".
- **Settings, Plugins, Connect agents**: keep install, sign-in, plan usage; add "Add agent": pick from presets, from the ACP registry (later) or custom command with a Check button, a "Default brain" owner row beside "Use for coding", model refresh per tool.
- **Backups** (later): ordered backup brains per agent for a usage limit, like OB's Backup models page.

### 4.5 Approvals and tools

Reuse Ask / Auto-accept edits / Full access. ACP `session/request_permission` becomes the existing approval item. Sandboxed Claude/Codex stay on bypass with a visible "runs inside the sandbox" chip. Tools for a coding brain come later through one Agentry MCP facade (loopback HTTP, per-run bearer, one relay per directory, as OB does) exposing only the granted tools of that chat.

### 4.6 Where each runs

| Brain | Server (Postgres, multi-user) | Desktop |
|---|---|---|
| `api` | yes | yes |
| `coding:claude-code`, `coding:codex` | owner's own sandbox, owner's Terminal sign-in | yes, own login |
| `coding:acp:*` | not yet (no sandbox runs) | yes |

Our answer to "does the cloud run Claude Code too": only as the owner's own sandbox; no per-person hosted VM with subscription logins (OMB) and no hosted-server-with-shared-login (OB `provider-terms.md` itself says team members' turns use the host owner's sign-in).

### 4.7 What to build first and sizes

Sizes assume the ACP spike (4-6 days, research doc section 4) is done first.
1. **Capabilities endpoint + `Brain` types, no behaviour change** (API 1-2 days, web 1 day). Connect agents shows "available as brain, where".
2. **Custom ACP agent form with Check, model discovery, unconfirmed/unavailable states** (API 2-3 days, web 2 days). This is the cheapest visible win and does not need chat changes.
3. **Per-chat brain on Desktop, single-harness chats** (about 1.5-2 weeks): `sessions.brain`, gateway driving a coding session for turns whose brain is coding (translation of `session/update` to existing items is the main cost), grouped composer picker, Follow-agent row, approvals via ACP. No MCP facade yet.
4. **Switching with replay, cursors, watermark, step capture** (about 1 week), tests for A to B to A, rewind, compaction.
5. **Per-agent and per-bot brain** (3-5 days): columns, form field, hide API-only sections, owner default.
6. **Agentry MCP facade** (1-1.5 weeks).
7. Later: ACP registry install (3-4 days), backup brains with failover (1 week), per-routine brain (2-3 days), sandbox-hosted ACP (about 1 week).

First cut (steps 1-5): about 4-5 weeks on top of the spike; step 2 alone is a 1-week shippable piece; step 3 is the smallest thing to show a user a coding agent as the chat's brain.

### 4.8 Risks and open questions

1. Gateway cost: everything keys off DSH sessions and items. Assume a coding-brain chat remains a DSH session whose turns are passed through (items stay the source of truth, making the switch back to `api` free); verify against the API before committing to step 3.
2. Usage and spend limits do not cover a coding brain; the picker must say so.
3. Terms: Claude subscription as a brain only on the owner's own machine or sandbox for their own use (see Anthropic text quoted in OB `docs/provider-terms.md`, read 2026-10-06; re-read the live page before shipping); check Codex, Gemini, Grok terms.
4. Keep `agents.model` as the source for `api` (no migration), as OB did with `<agentId>/<model>`.
5. ACP agents serve one folder per process (OB hit this with Command Code): key processes by agent + folder, as OB does.
6. Not read: OMB's Claude/Codex driver internals (`server/drivers/claude*.ts`, `codex.ts`), OB's `provider-runtime.ts`, `agent-service.ts` and renderer pickers. Read them before copying resume details.
