# Smaller prompts: tools by what an agent does (2026-12-06)

Backlog P2 "Prompt size per session" and OpenMausBot item 10 (tool selection). The user asked how to cut the tools
every chat carries and how production systems handle many tools. Design first; build after the user agrees.

## What we measured (2026-12-06)

Four new chats, first message "Reply with the single word ok.", model requests recorded by a local capture proxy
(bodies only), tokens from the turn's real `usage` (≈ 4 characters per token):

| Chat | Input tokens | Instructions | Tools |
|---|---|---|---|
| Agentry assistant | 11.7k | 3.4k | 42 tools, 8.0k |
| Coder (saved agent, no apps) | 15.4k | 2.5k | 68 tools, 12.6k |
| Web agent (apps on) | 27.3k | 2.6k | 96 tools, 24.1k |
| Wren (bot, apps on) | 29.9k | 3.1k | 104 tools, 26.2k |

The first user message also carries ~0.8k of context (runtime context 170, skills list 520, time 73). Tools are
80–85% of every prompt. Wren's biggest families:

- Composio's own 12 tools **7.9k**: SEARCH_TOOLS 1.9k, REMOTE_WORKBENCH 1.3k, MULTI_EXECUTE 1.2k,
  MANAGE_CONNECTIONS 0.8k, MANAGE_SKILL 0.6k, PROXY_EXECUTE 0.5k, SUBMIT_FEEDBACK 0.5k, GET_TOOL_SCHEMAS 0.3k,
  REMOTE_BASH 0.3k, WAIT_FOR_CONNECTIONS 0.2k, SEARCH_SKILLS, USE_SKILL.
- Agentry management **~5k** on every saved agent: `agent_*` 1.4k, `bot_*` 0.7k (4 of them bot departments),
  `project_*` 0.65k, `library_*` 0.26k, `app_tool_*` 0.64k, `environment_list`, `chat_move_to_project`.
- Schedules 1.2k (`schedule_create` alone 0.66k); sandbox management 1.4k (9 tools); Gmail + Calendar 1.9k (11).
- Helpers: `workflow` 0.88k, `subagent` 0.41k, `subagent_fork` 0.33k, goals 0.45k, `send_message`,
  `interrupt_agent`, `list_subagent_models`.
- Rarely used DSH tools: MCP resources (3 tools, 0.27k), `load_workspace_dependencies` 0.16k.

Coder carries all of the management and bot-department tools though it never manages anything.

**Cache check (2026-12-06, live):** a new Wren chat, two messages: 29,916 input tokens with 29,696 cached, then
29,903 with 29,056 cached (~97–99%). DeepSeek's cache already holds the tools and instructions, even across chats
of the same bot (the first message hit a prefix cached by earlier chats). So today's money cost is mostly cache-hit
price; the size still matters when the cache misses (a new tool set, a changed instruction, a cold cache after hours),
for the context window, and for how well the model picks tools. Keeping the prefix stable is part of every step.

## How production systems handle many tools

1. **Prompt caching.** Tools and instructions are the request's prefix; providers cache an unchanged prefix (DeepSeek
   automatically, Anthropic at about a tenth of the input price). A big prompt then costs full price once per chat,
   not every message. Requires a stable prefix: same tools, same order, nothing that changes per turn (we already
   put time and runtime context in the user message).
2. **Load on demand** (Anthropic's Tool Search with `defer_loading`, Claude Code's deferred tools): the model sees
   names only and loads a schema when it needs it. Big savings with many rarely-used tools; one extra step on first use.
3. **Scope per agent** (GitHub MCP toolsets, Composio per app): each agent gets only its job's tools. Simple and keeps
   the cache stable.
4. **Search-and-run / helpers**: one search + one run tool over a big catalogue (Composio itself), or a helper agent
   that carries a specialised tool set.
5. **Tools as code** (code execution with MCP, programmatic tool calling): the agent reads only the APIs it needs and
   big results stay out of the prompt. Biggest change; DSH has the pieces (`ptc-runtime`), our gateway rejects it.

Agentry uses 1 + 3 now, 2 next, 4 where it already exists; 5 is not in scope.

## Where the tools come from (all filterable without changing DSH)

- DSH built-ins (`read`, `bash`, `workflow`, `subagent`, MCP resources, …): the agent's `host_tools` mask, which DSH
  applies itself (a hidden tool is not sent).
- Our tools (`agent_*`, `bot_*`, `project_*`, `schedule_*`, sandbox, Gmail/Calendar, saved app tools, …): our API
  mounts them; it already skips `host_tools.deny` names (`agent-setup.ts`, `withToolFilter`).
- Composio: our relay answers `tools/list`, so it can leave tools out.

## Design

### 1. Tool groups decided once per chat

When a chat starts, the API picks the groups from the agent's settings. The list does not change mid-chat (except
tools loaded on demand, appended at the end, phase 3), and tools are emitted in a fixed order (group order, then name)
so the cached prefix holds.

| Group | Tools | Who gets it |
|---|---|---|
| Core | read, write, edit, bash, glob, grep, read_image, ask_user_question, todo_write, skill, web_search, web_fetch, present, job_list/job_output/job_kill, working_directory, show_app, secret_request, publish_site | everyone (as today) |
| Apps | apps_list, apps_connect; Composio SEARCH_TOOLS, MULTI_EXECUTE_TOOL, GET_TOOL_SCHEMAS; Gmail/Calendar tools and saved app tools for granted apps | agents with any app grant (Gmail/Calendar/saved tools only for their granted apps, as today) |
| Manage Agentry | agent_*, bot_list, bot_new, bot_move, bot_set_presence, project_*, library_*, environment_list, chat_move_to_project, apps_tools_search, app_tool_* , skill_create, skill_install | the Agentry assistant, the Agentry bot, the bot maker; saved agents and bots only when **Manage Agentry** is on |
| Bot departments | bot_department_* | the Agentry bot only |
| Routines | schedule_* | bots and the assistant; saved agents when **Routines** is on |
| Sandboxes | sandbox_* (create, start, stop, delete, exec, push, pull, list, templates) | the assistant; others when **Sandboxes** is on (a chat inside a sandbox still has bash and files there) |
| Helpers | subagent, subagent_fork, workflow, list_subagent_models, interrupt_agent, send_message, delegate_to_agent / delegate_to_bot, create_goal / get_goal / update_goal | when the existing **Subagents** setting is on (check today's behaviour: Echo helper has it off; confirm these are hidden) |
| Learning | remember, learn_skill, session_search | when learning is on (remember already is) |
| MCP resources | list_mcp_resources, list_mcp_resource_templates, read_mcp_resource | only when the agent has an MCP server of its own |
| Workspace deps | load_workspace_dependencies | coding agents (Sandboxes or a sandbox chat) |

Defaults:
- **New saved agents**: Manage Agentry off, Routines off, Sandboxes off. Templates can turn them on (a "Coder"
  template: Sandboxes on).
- **New bots**: Routines on, Manage Agentry off.
- **Existing agents and bots keep what they have today** (all on, migration writes it) except bot departments
  (Agentry bot only) and the Composio trim, which apply to everyone. The Tools tab shows each switch with its cost
  ("about 1.4k tokens a message") so the user can turn things off.

### 1b. Flexible in the API (user, 2026-12-06: "I want this agents API to be very flexible")

The groups above are defaults, not rules. The API is the product (other services call it without the web app), so
every choice is open to a caller, at three levels, each overriding the one before:

1. **Server defaults** (config, not code): `tools.defaults.<kind>` for `agent`, `bot`, `builtin`, mapping each group to a loading mode (`loaded` | `listed` | `searchable` | `off`, section 5). The table above is
   the shipped default.
2. **Per agent or bot**: `tool_groups: { "<group>": "<mode>" }` on create, update and read; only
   the groups given are changed, the rest follow the server default. Plus the existing `host_tools.allow` /
   `host_tools.deny`, which now apply to **every** tool by name, ours and Composio's (`mcp__composio__*`) included,
   not only DSH's.
3. **Per chat**: `tool_groups` and `host_tools` on session create (and on a schedule's run), narrowing or widening
   for that chat only; checked against the owner's rights as today (a chat cannot grant apps the agent lacks).

Discovery:
- `GET /v1/agents/tool_groups` → every group with its tools, each tool's description and estimated tokens, and the
  server default per kind. A caller can build its own picker or budget from it.
- `GET /v1/agents/{id}/tools?session_overrides=…` → the exact tool list a new chat with this agent would get, with
  per-tool and total token estimates (what the web shows as the cost).
- Session reads include `tool_groups` (effective) and `tool_tokens` (estimated size of the chat's tool list).

Rules that stay fixed whatever the caller sends: a group's tools still need their rights (apps need grants, Manage
needs the owner, sandbox tools need sandboxes enabled), the approval rules apply, and the always-ask tools stay
always-ask. Unknown group names → 400, so typos are caught.

Groups are data in one table in the API (`src/tool-groups.ts`: group name → tool names, plus a predicate for tools
added at run time such as saved app tools), so adding a group or moving a tool is a one-line change.

Web: the Tools tab gets a **Capabilities** block (a switch per group with plain-words help and the token cost from
the tools endpoint) above the existing tool picker; the tool picker itself covers every tool by name.

### 2. Composio trimmed in the relay

The relay's `tools/list` keeps SEARCH_TOOLS, MULTI_EXECUTE_TOOL and GET_TOOL_SCHEMAS. Dropped: MANAGE_CONNECTIONS and
WAIT_FOR_CONNECTIONS (`apps_connect` replaces them), REMOTE_WORKBENCH, REMOTE_BASH, PROXY_EXECUTE, MANAGE_SKILL,
SEARCH_SKILLS, USE_SKILL, SUBMIT_FEEDBACK. REMOTE_WORKBENCH comes back in phase 3 as an on-demand tool. The relay also
shortens SEARCH_TOOLS' and MULTI_EXECUTE's descriptions (kept meaning, about half the words); the guidance text stops
naming the workbench. A direct (non-relay) Composio connection gets the same list through the MCP tool's
`allowed_tools`. Saves ~4.5k per app chat.

### 3. Shorter descriptions

Rewrite our longest tool descriptions to about two thirds: schedule_create, agent_create, agent_update,
app_tool_create, sandbox_create, remember, secret_request, show_app, learn_skill, publish_site. DSH's own
(`workflow`, `bash`, `subagent`) stay as they are (no DSH edits). Target ~1.5k saved where they are loaded.

### 4. Measuring, kept in the product

- `AGENTRY_DEBUG_PROMPT_SIZE=1`: on each chat's first model step the API logs one line per tool group with its
  estimated tokens (characters / 4) and the total. Labels and numbers only.
- A unit test builds the tool list for three fixture agents (plain saved agent, app agent, bot) and fails if the
  total schema size grows past a budget (plain ≤ 6k tokens, app agent ≤ 12k, bot ≤ 15k), so new tools have to fit.
- Cache check: one live run with two messages in a chat, reading `input_tokens_details.cached_tokens` of turn 2.
  If the cache does not hit, find what changes in the prefix before phase 3.

### 5. How tools load: all at once, listed, or found on demand (user, 2026-12-06: "so much flexibility")

Every group, and every single tool by name, has one of four loading modes. They replace `on | off | deferred` above:

| Mode | In the prompt | How the model uses it |
|---|---|---|
| `loaded` | full schema | calls it directly (today's behaviour) |
| `listed` | name + one short line in a "More tools" list | `tool_load(names)` first, then calls it |
| `searchable` | nothing | `tool_find(query)` → names + short lines, then `tool_load`, then calls it |
| `off` | nothing | cannot use it |

A whole chat can also pick a strategy, so a caller does not have to set every group:

- `tool_loading: "all"`: everything the agent may use is `loaded` (simplest, best when the cache hits).
- `tool_loading: "on_demand"`: only Core is `loaded`; every other allowed group is `listed`, big sets (Composio
  extras, saved app tools beyond 10 per app) `searchable`.
- `tool_loading: "auto"` (default): each group's own mode from server default → agent → chat, as in 1b.

Where it is set: server config (`tools.loading` and per-kind group modes), the agent or bot (`tool_loading`,
`tool_groups`, per-tool modes in `host_tools` as `{ "<tool>": "<mode>" }`), and the chat (same fields on session create
and schedule runs). Discovery endpoints report each tool's mode and which tokens are paid up front.

Mechanics:
- `tool_find` and `tool_load` are Core tools, present only when the chat has something `listed` or `searchable`.
- A loaded tool stays loaded for the rest of the chat. It is added through DSH's own tool history
  (`developer/message` `tool-addition` blocks, `core/session/src/tool-history.ts`), which appends it after the cached
  prefix, so the cache before it still holds. The builder checks first that DeepSeek accepts the result; if a model
  provider does not, the fallback is **call-through**: `tool_find` returns the schema in its result and
  `tool_call(name, arguments)` runs the tool as a nested call through the normal pipeline (approvals, grants and guards
  apply, as for saved app tools), so the tool list never changes.
- Provider-native tool search (Anthropic `defer_loading` + tool-search tool) is used when the chat's model provider
  supports it (a capability flag per provider); otherwise ours. DSH already passes `defer_loading` through.
- Events: `tool_load` shows in the chat as a quiet line ("Loaded schedule tools"), so a person can see why.

Trade-off told to the user in the Tools tab: `loaded` costs tokens on every first message but never an extra step;
`listed` / `searchable` cost a step the first time a tool is needed.

## Expected result

| Chat | Today | After phases 1–2 |
|---|---|---|
| Plain saved agent (Coder-like, all off) | 15.4k | ~8k |
| App agent | 27.3k | ~16k |
| Bot (Routines on) | 29.9k | ~18k |
| Agentry assistant | 11.7k | ~11k |

Saved on every first message of a chat and every routine run; later messages save it too when the cache misses.

## Reuse from DSH (user: build on what DeepSeek Harness has, do not duplicate)

- **Hiding tools**: DSH's host-tool mask (`host_tools`, applied by DSH itself; `maskHostCatalog`, and for tools our
  API mounts, `withToolFilter` in `agent-setup.ts`). Tool groups compile down to this mask; no second filter.
- **DSH agent presets** (`@deepseek-ai/dsh-agent-preset`, `ctx.agentPresets`: which plugins an agent mounts,
  selected per session; the API already mounts `AGENTRY_PRESET_ID`, `delegatePresets`, `sandboxPresets`). Agentry
  presets are a different layer (settings bundles over one DSH composition) and must not be confused with them: in
  code call ours `agent profiles` or `agentry presets` and say so in OpenAPI. Where a group means "this plugin is not
  needed at all" (e.g. no sandbox), prefer choosing/mounting less over masking after mount, if the preset registry
  makes that cheap.
- **Token estimates**: `@deepseek-ai/dsh-token-meter` (`estimate.ts`) instead of characters / 4, if it can price a
  tool schema; otherwise characters / 4 is fine and the doc says so.
- **Config**: server defaults and shipped presets in the API plugin's existing config schema (Cordis YAML), not a
  new config file.
- **Loading on demand (wave 2)**: DSH's tool history (`developer/message` `tool-addition` / `tool-removal`,
  `core/session/src/tool-history.ts`) and `deferLoading` passthrough (`llm-deepseek/src/serialize.ts`).

## Build order (wave 1 = steps 1–3 by Sonnet agents, API and web in parallel; wave 2 = steps 4–5, loading modes designed in detail first)

1. Composio trim + bot departments to the Agentry bot + debug size log + budget test + cache check (API only). S.
2. Tool groups as data, server defaults in config, `tool_groups` on agents, bots and chats, `host_tools` over every
   tool, the two discovery endpoints (API, OpenAPI); migration keeping existing agents as today; then the
   Capabilities block in the Tools tab (web). M.
3. Presets (shipped in config, owner presets API, `preset` on agents/bots/chats; web preset cards, from-preset marks,
   Save as preset). M.
4. Loading modes (`loaded` / `listed` / `searchable` / `off`), `tool_loading` strategies, `tool_find` / `tool_load`
   on DSH's tool history with the call-through fallback, provider-native search where supported. M.
5. Shorter descriptions. S.

## Not in scope

Tools as code; per-turn tool routing (breaks the cache); changes inside DSH.

### 6. Presets (user, 2026-12-06)

A preset is a named bundle of settings an agent starts from: group modes, `tool_loading`, and the other agent
settings it wants to fix (learning, subagents, approval level, model roles later). Layers, each overriding the one
before: **server default → preset → agent → chat**. An agent stores `preset` plus only what it changes; a preset
change reaches every agent that follows it, except what that agent changed itself.

**Default (user, 2026-12-06): a shipped preset `standard` equal to today's tool set is the default for every new
agent and bot**, and agents with no preset follow it; there is not enough going on yet to need leaner defaults. The
presets below are opt-in. Prompt-cache stability comes first: a chat's tool list is built in a fixed order and never
changes mid-chat; a test pins that the same agent gives byte-identical tool schemas.
Standard is per kind: plain agents leave out the bot-only tools (`bot_*`, `delegate_to_bot`); bots get today's set.
Tool order shares the cache across agents and bots: tools every agent and bot has come first (Core, fixed order), then
groups that differ by kind, then per-agent tools last (apps, saved app tools, the agent's own MCP servers and
function tools).

Opt-in shipped presets (server config, read-only; an operator can change or add them in config):

| Preset | Loaded | Listed | Off | Other |
|---|---|---|---|---|
| **General** | Core | Apps (if granted), Routines, Helpers | Manage, Sandboxes, MCP resources | learning off |
| **Coding** | Core, Sandboxes, Helpers (subagent, workflow), Workspace deps | Routines | Apps, Manage | learning off |
| **Assistant** | Core, Apps, Routines | Helpers | Sandboxes, Manage | learning (memory) on |
| **Research** | Core, Helpers (workflow) | Apps, Routines | Sandboxes, Manage | learning off |
| **Lean** | Core only | everything else allowed, `searchable` for big sets | — | `tool_loading: on_demand`, for cheap high-volume API use |
| **Manager** | Core, Manage, Sandboxes, Routines | Apps, Helpers | — | the Agentry assistant's set |

Owners make their own: `GET /v1/agents/presets` (shipped + own, each with its estimated first-message tokens),
`POST /v1/agents/presets`, `POST /v1/agents/presets/{id}` (update), `DELETE /v1/agents/presets/{id}` (shipped ones
cannot be changed or deleted; agents following a deleted preset fall back to General with their own changes kept).
`preset` on agent and bot create/update/read; session create may name a preset for that chat only.

Web: New agent starts with preset cards (name, one line, token cost), then the Tools tab shows each group's mode with
"from preset" / "changed" so the person sees what they overrode, and **Reset to preset**. "Save as preset" on an
agent turns its settings into an owner preset.

 for side jobs (user, 2026-12-06)

Model roles, set like everything else (server → agent → chat): `main` (the chat), and cheaper models for side jobs:
`tool_finder` (ranks `tool_find` results, or picks which listed tools to load before the main step), `title`
(chat titles; today a separate call on the main model), `summary` (compaction, Notifier summaries), `reviewer`
(self-learning review) and `helper` (default model for helpers and routines). Unset roles use `main`. Each role
reports its own usage so the Usage page can show what the side jobs cost.
