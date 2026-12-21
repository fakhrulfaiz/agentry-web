# Brain Tool Bridge, Stage 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A bot whose brain is Claude Code can use the Tools and Apps set for it, with its Approvals level.

**Architecture:** For each brain run the API builds an MCP server `agentry` over the live chat agent's tool registry and hands it to Claude Code on its control channel, as the screen already is. A `prepend` `tools/pre-execute` listener turns an `ask` on a bridge call into the external approval coding runs use.

**Tech Stack:** `~/code/dsh-agents-api` (TypeScript, DSH `dsh-v0.3.0-rc.4`, Vitest), this web app.

**Spec:** `docs/superpowers/specs/2026-12-21-brain-tool-bridge-design.md` (stages 2 and 3 get their own plans).

## Global Constraints

- Server name `agentry`; Claude sees `mcp__agentry__<tool>`. Bridge call ids are `brain:<runId>:<n>`.
- Only for a run that is the chat's brain (`brain === true`), of `claude-code`, on This computer. An `@claude` mention does not get it.
- Nothing multi-line and no `%` in a `claude.cmd` argument.
- No new dependency; DSH is not modified.
- Run API tests with `export DSH_ROOT=$HOME/code/dsh-pinned PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH`.
- Commits as `fakhrulfaiz <fakhrulfaiz2003@gmail.com>`, no attribution lines; do not stage `..env.swp`; do not push.

## Review Focus

1. An app tool that asks, on a real chat (gates sit on the agent's scope): one card appears, not an error. Task 2, live step.
2. Stop while a card is open: the tool does not run. Task 1.
3. A chat that can reach nobody (`canAsk` false): no bridge is offered and the run goes on. Task 2.
4. A second run in the same chat: no listener left over, so one card, not two. Task 1.
5. A tool that asks the person directly, not through `pre-execute`: Claude gets the error text and the run goes on. Task 1.

---

### Task 1: The toolset (API)

**Files:**
- Create: `src/coding/agentry-tools.ts`
- Test: `tests/agentry-tools.spec.ts`

**Interfaces:**
- Produces:

```ts
export const BRIDGE_NAME = 'agentry'
export const BRIDGE_NOTE: string // one line: the mcp__agentry__ tools are the person's Agentry tools and connected apps; some ask them first
export function isAgentOwnTool(name: string): boolean
export type AgentryCall = ((message: Record<string, unknown>) => Promise<Record<string, unknown> | undefined>) & { close(): void }
export function agentryTools(input: {
  ctx: Context
  agent: unknown
  sessionId: string
  runId: string
  signal: AbortSignal
  ask(sessionId: string, request: ExternalApproval): Promise<ApprovalOutcome>
}): AgentryCall
```

`isAgentOwnTool` is true for: `read write edit bash pwsh glob grep read_image ask_user_question todo_write web_search web_fetch job_list job_output job_kill working_directory skill secret_request delegate workflow list_subagent_models create_goal get_goal update_goal list_agents send_message wait_agent interrupt_agent cua cua_run_code`, and names starting `team_task_`, `mcp__browser__`, `mcp__cua-driver-mcp__`.

The call answers `initialize` (protocol version echoed from the request, `capabilities: { tools: {} }`), `ping`, `tools/list` (`ctx.tools.getAll(agent)` minus `isAgentOwnTool`, as `{ name, description, inputSchema: parameters }`) and `tools/call` (`ctx.tools.execute({ calls: [{ type: 'tool-call', id, name, arguments }], agent, signal, maxParallelToolCalls: 1 })`; text blocks pass through, any other block becomes the text `[<type>]`; `isError` is carried over). A call naming an excluded or unknown tool answers `isError: true` without executing. A notification answers `undefined`.

The listener: `ctx.on('tools/pre-execute', fn, { prepend: true })`, disposed by `close()`. It awaits `next()`; unless the call id starts `brain:<runId>:` and the decision is `ask`, it returns the decision. Otherwise it calls `ask(sessionId, { source: 'tool:<runId>', runId, toolName: exec.name, callId, prompt: decision.reason ?? exec.name, input: exec.arguments, signal })` and returns `{ kind: 'allow' }` only for `allowed-once`, else `{ kind: 'deny', reason }`. The id test is `startsWith`, so nested calls (`<id>:<app tool>`) are covered.

- [ ] **Step 1: Write the failing tests.** Mount real services as below; register `read_thing`, `send_thing`, `bash`, `direct_thing` (its body calls `ctx.approval.request`), and a gate answering `{ kind: 'ask', reason: 'send it' }` for `send_thing`.

```ts
for (const plugin of [MemorySessionDataService, SessionStore, SessionProjectionRegistry, ApprovalService, SystemPrompt, Tools, NativeRegistry]) await ctx.plugin(plugin as never)
// Tools: '@deepseek-ai/dsh-tools'; NativeRegistry: import * from '@deepseek-ai/dsh-tool-registry-native'
const agent = { session: await createLiveSession(ctx, { id: SessionId('s1') }) }
// no 'turn/start' is appended: a brain run has no open turn
```

Tests and assertions:
- `lists the chat's tools without the ones the agent has itself`: names contain `read_thing`, `send_thing`; not `bash`.
- `runs a tool that does not ask`: text `ran read_thing`, `ask` not called.
- `puts an ask on the card and obeys the answer`: `allowed-once` → `ran send_thing`, `ask` called once with `toolName: 'send_thing'`, `runId`; `rejected` → `isError`, body not run.
- `does not run when the run is stopped while asking`: `ask` resolves `cancelled` after `abort()` → body not run.
- `refuses an excluded tool by name`: calling `bash` → `isError`, body not run.
- `leaves calls that are not its own alone, and nothing after close`: after `close()`, a second toolset with another `runId` asks exactly once; a call with id `x` under an `ask` gate never reaches `ask`.
- `answers with the error when a tool asks by itself`: calling `direct_thing` → `isError` containing `outside an open turn`.

- [ ] **Step 2:** `npx vitest run tests/agentry-tools.spec.ts` → FAIL, module not found.
- [ ] **Step 3:** Implement the interface above.
- [ ] **Step 4:** Same command → 7 passed.
- [ ] **Step 5:** Commit `feat: a chat's tools as an MCP server for an agent brain`.

### Task 2: Hand it to Claude Code (API)

**Files:**
- Modify: `src/coding/adapter.ts` (`RunHost`), `src/coding/claude-control.ts`, `src/coding/claude-code.ts`, `src/coding/host-target.ts`, `src/coding/direct.ts`, `src/gateway.ts` (`chatOf`), `CHANGELOG.md`
- Test: `tests/coding-host-target.spec.ts`, `tests/windows-cmd.spec.ts`, and the spec that covers `ClaudeControl`

**Interfaces:**
- Consumes: Task 1.
- Produces:
  - `RunHost.agentry?(message): Promise<Record<string, unknown> | undefined>`
  - `HostCodingTargetsInput.bridge?: (runId: string, signal: AbortSignal) => AgentryCall | undefined`, and the same member on what `DirectDeps.host.chatOf` returns. `startOnHost` passes it on only when `input.brain === true`.
  - `chatOf` builds it with `agentryTools` when `this.ctx.agents.get(SessionId(row.id))` is live and `codingHost().approve` exists.

`sdkServers(host)` adds `BRIDGE_NAME`; `ClaudeControl.answer` routes `mcp_message` for it to `host.agentry`; `decide` allows `mcp__agentry__*` without asking (the bridge asks). `BRIDGE_NOTE` joins the other notes with a space. `runHost.agentry` is set only for `adapter.id === 'claude-code'` when `runHost` exists; `close()` is called where `screenCall.close()` is.

- [ ] **Step 1: Write the failing tests.**
  - ClaudeControl: an `mcp_message` for `agentry` gets the server's reply; `can_use_tool` for `mcp__agentry__send_thing` answers `allow` and `approve` is not called.
  - host target: with `brain: true` and `bridge`, the fake spawn's arguments contain `"agentry":{"type":"sdk","name":"agentry"}`; without `bridge` they do not; `close` was called when the run ended; with `canAsk: false` no `agentry` server is declared.
  - windows-cmd: add `agentry: server` to the host in the existing `claude.cmd` test.
  - direct: a mention (`brain` unset) does not call `chat.bridge`.
- [ ] **Step 2:** `npx vitest run tests/coding-host-target tests/windows-cmd tests/claude-code` → the new tests FAIL.
- [ ] **Step 3:** Implement. With `canAsk: false` there is no `runHost`, so no bridge.
- [ ] **Step 4:** `pnpm typecheck && pnpm test` → all pass.
- [ ] **Step 5: Live check on a real chat** (web in dev mode, a fresh chat, a bot with Claude Code as brain, Approvals "Ask", Gmail connected): ask it to search mail (result, no card), then to draft a mail (one card; Deny leaves no draft, Allow makes it). If a card does not appear or an `outside an open turn` error shows, the agent-scoped gate runs outside our listener: stop and report.
- [ ] **Step 6:** CHANGELOG bullet; commit `feat: Claude Code as a brain uses the bot's tools and apps`.

### Task 3: Open the rows (web)

**Files:**
- Modify: `src/ui/bots/BotDetails.tsx`, `docs/brain.md`, `CHANGELOG.md`
- Test: create `tests/component/bot-details-brain.spec.tsx`

**Interfaces:**
- Consumes: nothing new from the API.

Replace the fixed `AGENTRY_ONLY` test: `tools` and `apps` are open when `brain.tool === 'claude-code'` and the bot works on This computer (`places.here && kindHere(computerOf(bot).kind, places) === 'server'`). Off rows read `Claude Code's own` for `subagents` and `Not with <agent name>` for the others, with the name from `harnessList`.

- [ ] **Step 1: Write the failing test** `opens Tools and Apps for Claude Code on this computer`: those rows are enabled; Skills reads `Not with Claude Code`; Subagents reads `Claude Code's own`. Second test `keeps them off for another agent`: brain `coding:codex` → Tools disabled, `Not with Codex`.
- [ ] **Step 2:** `pnpm vitest run tests/component/bot-details-brain.spec.tsx` → FAIL.
- [ ] **Step 3:** Implement; update the table and the "In the UI" paragraph of `docs/brain.md` (Tools and apps: Claude Code on This computer gets them over the bridge).
- [ ] **Step 4:** `pnpm typecheck && pnpm test` → all pass.
- [ ] **Step 5:** Commit `feat: Tools and Apps open for a bot with Claude Code as its brain`.
