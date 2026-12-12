# Plugins page, expanded: MCP servers and built-in tools (2026-12-06)

User: "expanded plugins page first, with listing tools in sandbox that we have". Follows the smaller-prompts design
(`2026-12-06-smaller-prompts-design.md`) and the API-flexibility rule (server → agent → chat; discovery endpoints).
Operate mode: one technical owner who wants to see every tool their agents can get, what it costs, and add MCP
servers once.

## Tabs

Plugins (`/plugins`, and the same page in Bot mode) keeps its frame and gains two tabs; order by how often they are used:

1. **Connectors** (Composio apps, as today)
2. **MCP servers** (new)
3. **App tools** (saved app tools, as today)
4. **Built-in tools** (new)
5. **Skills** (as today)
6. **Connect agents** (as today)

`?tab=mcp-servers` and `?tab=built-in` (added to `src/ui/plugins/tab.ts`).

## MCP servers tab

### API (owner-level registry; per-agent servers keep working)

- `GET /v1/agents/mcp_servers` → `{ object:'list', data:[McpServerEntry] }`
- `POST /v1/agents/mcp_servers` `{ server_label, transport, allowed_tools?, required?, description? }` → entry
  (same validation as `validateMcpTool`; `{{vault.NAME}}` references as today; label unique per owner).
- `POST /v1/agents/mcp_servers/{id}` (update; same fields), `DELETE /v1/agents/mcp_servers/{id}` (removes it from
  every agent that uses it; answer lists them).
- `POST /v1/agents/mcp_servers/{id}/test` → the existing test result, plus it stores `last_test: { ok, tools_count,
  error?, at }` and the tool list (names + descriptions + token estimates) on the entry.
- `McpServerEntry`: `{ id: 'mcps_…', object:'agent.mcp_server', server_label, description|null, transport (values
  masked as today, references shown), allowed_tools|null, required, used_by:[{ id, name, kind:'agent'|'bot' }],
  tools:[{ name, description|null, tokens|null }]|null (from the last test or mount), last_test|null, created_at,
  updated_at }`.
- Agents and bots gain `mcp_servers: string[]` (registry ids) on create/update/read; at chat start each id resolves
  to its tool exactly like an inline `type:'mcp'` tool (Vault references resolved from the agent's grants, mounted in
  the per-agent block so the shared cached prefix is untouched). Inline `type:'mcp'` tools on `tools` stay supported.
  A chat may add or remove registry servers for itself (`mcp_servers` on session create), following the flexibility
  rule. `GET /agents/{id}/tools` lists their tools under group `mcp:<label>`.
- `POST /v1/agents/{agent_id}/mcp_servers` (the per-agent add from the earlier design) now creates a registry entry
  and attaches it, so pasted servers show up on the Plugins page. Existing inline servers stay inline; the page lists
  them read-only under "On one agent" with a **Move to shared** action (creates the entry, swaps the agent's inline
  tool for the id).

### Web

- Header row: one line of what MCP servers are; primary **Add MCP server** (the existing paste dialog, reused, with
  the agent step replaced by "Use it in" — a multi-select of agents and bots, may be empty).
- List (rows, not cards: dense data): label, where it connects (host or command, "runs on the Agentry server" for a
  command), tool count and token cost, "Used by" (names, +N), status from the last test (Connected · 12 tools ·
  2 min ago / sign-in refused / not tested). Row actions: Test, Edit (labels, Use it in, allowed tools), Remove
  (confirm names the agents that lose it).
- Row opens a detail drawer: the tools with descriptions and token cost, allowed-tools picker (choose which tools
  agents see: fewer tools, smaller prompt), Vault secrets it uses, Used by.
- Empty state: what an MCP server is in one line, three example pastes (fake values), the Add button.
- The agent editor's MCP servers section becomes a picker over the registry (attach / detach) plus **Add MCP server**.

## Built-in tools tab

Everything Agentry itself gives agents, grouped as the API groups them, so the owner sees what each preset turns on.

### API

- `GET /v1/agents/tool_groups` (exists) gains groups from sandboxes, `source: 'sandbox'`:
  - `browser`: the web browser (Playwright MCP inside the sandbox), in sandbox chats whose image has it.
  - `desktop`: the desktop tools (`desktop-mcp` inside Desktop sandboxes).
  Their tool lists come from a cache the API fills the first time each server is mounted (`tools/list` result,
  names + descriptions + estimates; memory plus a small file under the API data dir, refreshed on each mount). Before
  any sandbox chat has run, `tools: []` and `note: "Shown after the first chat on a sandbox with a browser"`.
  Each sandbox group also carries `images: string[]` (sandbox templates that provide it, from the template list).
- These two groups are listing-only in this step (their on/off stays with the existing Browser setting and the
  desktop sandbox); making them modes like the others is a later step.

### Web

- One section per group in the API's order, each a collapsible row: title, one line, mode per preset is NOT shown
  here (that is the agent editor's job); token cost; tool count. Expanded: the tools (name in mono, description,
  tokens), and for sandbox groups "Comes from the sandbox: <template names>".
- A small summary line at the top: "Agents get these tools depending on their preset. Standard: about N tokens."
  with a link to Presets (the Presets dialog moves here from the Agents page button; the Agents page keeps a link).

## States and copy

Loading (skeleton rows), API error (inline notice with Retry), empty lists, a server whose test failed (warning line,
Test again), a Vault secret it needs that is missing (warning: "Vault secret GITHUB_TOKEN is missing", Open Vault).

## Build

1. API: registry (store table + migration, routes, OpenAPI), `mcp_servers` ids on agents/bots/chats and mounting,
   per-agent add creating entries, sandbox tool cache + groups. Tests: registry CRUD + used_by, mount by id with a
   Vault reference, sandbox cache fills from a fake mount.
2. Web: the two tabs, the drawer, the agent editor picker; allow-list. Tests: one component test per tab.
3. `/impeccable` critique of the new tabs; fix; screenshots.
