# Unified Delegation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One `delegate` tool for helpers, saved agents, bots and coding tools (Claude Code, Codex, then OpenCode and Gemini CLI), with follow-ups, direct `@` use and an optional "Hand over all coding" switch.

**Architecture:** In the API a generic `delegate` tool resolves a name against target sources and starts work through DSH's `subagents.startActivation()`. Coding tools run through one provider we own, mounted in each sandbox preset; each tool is an adapter that builds the command and parses its output. The web app renders every delegation as the existing subagent card.

**Tech Stack:** TypeScript, Vitest, Cordis/DSH plugins, Postgres (API); Next.js, astryx, StyleX, Vitest (web).

**Spec:** `docs/superpowers/specs/2026-12-12-unified-delegation-design.md`

**Repos:** `API` = `~/code/dsh-agents-api`, `WEB` = `~/code/agentry-web`. Work on branch `feat/unified-delegation` from `develop` in each.

## Global Constraints

- Never add `Co-Authored-By` or any AI attribution. Commit as `fakhrulfaiz <fakhrulfaiz2003@gmail.com>`.
- Never edit `~/code/dsh-pinned` or `~/code/deepseek-harness`.
- No credential in responses, items, logs, argv or the browser.
- The generic delegation code has no bot names and no imports from bot modules.
- Coding tools run only in sandbox chats, one run per sandbox at a time.
- Result to the parent: at most 4,000 characters of answer, plus changed files with line counts. Default time limit 60 minutes.
- At most 20 targets are spelled out in the tool description.
- API: change a route or wire type and `openapi/agentry.yaml` in the same commit; every behaviour change updates `CHANGELOG.md`. WEB: the same for `CHANGELOG.md`, astryx components only, no explanatory copy.
- Prefix shells with `export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH`. Tests: `pnpm vitest run <file>`; types: `pnpm typecheck`.
- Tests protect real behaviour only; no large suites. E2E runs once, just before merging to `main`.

## Decisions made while planning

- **We run the CLIs ourselves** instead of wrapping DSH's one-shot Claude provider. `claude -p --output-format stream-json` prints the format our step parser already reads, and takes `--resume` and `--model`. The current argument-rewriting shim goes away. (The spec said "existing runner"; behaviour is the same.)
- **Helpers get `delegate` from the sandbox preset.** A plain helper never passes through `buildAgentSetup`, so a tool on the parent's own scope cannot reach it. The preset registers a coding-only `delegate`; a chat's own `delegate` shadows it.
- **A delegated child waits** for its coding run (`delivery: 'caller'`); a chat does not.
- **Bot turns and Kanban cards stay open while a delegation runs.** Today both settle at the first idle, so a late answer is lost. Messages sent meanwhile queue, as they already do for a busy bot.
- **`multi_agent.enabled: false` is an explicit Off.** The web editor has always written it, so agents made there stay off until switched on. Unset (blank bots) becomes on.

## Review Focus

1. A saved agent whose tool list names only old tools must still start its chat, with the same abilities (Task 1).
2. Two sandboxes running Codex with one account: an older refreshed sign-in must never replace a newer one (Task 5).
3. Stopping the chat or the run must end the CLI inside the sandbox and free the sandbox for the next run (Task 2).
4. A task containing quotes, newlines, `$()` or a leading `-` must reach the CLI unchanged and never run as shell (Task 2).
5. `@codex` in the middle of a sentence, or a bot whose handle is `codex`, must not be taken as a direct run by accident (Task 6).

## Order

1, 2, 3, 4, 6, 10, 11, 5, 7, 12, 8, 9.

## File Structure (API)

| File | Responsibility |
|---|---|
| `src/delegation/targets.ts` | target types, name resolution, description text, search |
| `src/delegation/compat.ts` | old tool names to target kinds |
| `src/delegation/tool.ts` | the `delegate` and `delegations` tools |
| `src/delegation/open.ts` | which sessions have work still running |
| `src/coding/adapter.ts` | adapter contract, registry |
| `src/coding/claude-code.ts`, `codex.ts`, `acp.ts` | one adapter each |
| `src/coding/run.ts` | one run: lock, spawn, steps, timeout, result |
| `src/coding/host.ts`, `service.ts`, `routes.ts` | gateway side: credentials, settings, recording, HTTP |
| `src/sandbox/coding.ts` | preset plugin: provider plus the child-only tool |

`src/claude-code/` keeps only `signin.ts`; its run, host and step files move to `src/coding/`. `src/mount-delegate-tools.ts` and `src/mount-bot-relay.ts` keep their start functions and lose their tools.

---

### Task 1: The `delegate` tool for helpers, saved agents and bots (API)

**Files:**
- Create: `src/delegation/targets.ts`, `compat.ts`, `tool.ts`; tests `tests/delegation.spec.ts`
- Modify: `src/agent-setup.ts`, `src/gateway/session-setup.ts`, `src/mount-delegate-tools.ts`, `src/delegate-catalog.ts`, `src/mount-bot-relay.ts`, `src/tool-groups.ts`, `src/builtin-agents.ts`, `src/agentry-bot.ts`, `src/bot-contacts.ts`, `src/room-turns.ts`, `CHANGELOG.md`
- Update: `tests/mount-delegate-tools.spec.ts`, `tests/delegate-catalog.spec.ts`, `tests/builtin-agents-delegation.spec.ts`, `tests/tool-groups.spec.ts`

**Interfaces (produces):**

```ts
// targets.ts
export type TargetKind = 'helper' | 'fork' | 'agent' | 'bot' | 'coding'
export interface StartRequest { task: string; continueId?: string; model?: string; exec: DelegateExec }
export interface StartedDelegation { id: string; answer?: string; stopReason?: string }  // answer only when it waited
export interface Target {
  kind: TargetKind
  id: string                 // 'helper', 'fork', agent id, bot id, 'claude-code', 'codex'
  label: string              // what the model types
  aliases: readonly string[] // plain name, id, handle
  description: string
  acceptsModel: boolean
  start(request: StartRequest): Promise<StartedDelegation>
}
export type TargetSource = () => Promise<readonly Target[]>
export function resolveTarget(targets: readonly Target[], raw: string): Target | { error: string }
export function describeTargets(targets: readonly Target[], preferredCoding?: string): string
export function findTargets(targets: readonly Target[], query: string): Target[]   // at most 10

// compat.ts
export const OLD_DELEGATION_TOOLS: readonly string[]
export function allowedKinds(mask: OAIHostToolsConfig | null | undefined, options: { builtIn: boolean; hiddenGroups: ReadonlySet<string> }): ReadonlySet<TargetKind>
export function withoutDelegationNames(mask: OAIHostToolsConfig | null | undefined): OAIHostToolsConfig | null | undefined

// tool.ts
export const DELEGATION_TOOL_NAMES = ['delegate', 'delegations'] as const
export interface DelegationRow { id: string; label: string; state: 'running' | 'done' | 'failed' | 'stopped' }
export interface DelegationToolDeps {
  targets: readonly Target[]
  preferredCoding?: string
  list(): Promise<DelegationRow[]>
  continueRun(id: string, request: StartRequest): Promise<StartedDelegation | undefined>  // undefined: unknown id
  stop(id: string): Promise<boolean>
}
export function mountDelegation(ctx: Context, deps: DelegationToolDeps): void
```

Rules:
- Old name to kind: `subagent` helper, `subagent_fork` fork, `delegate_to_agent` agent, `delegate_to_bot` bot, `subagent_claude_code` coding.
- `deny` containing an old name removes its kind; `deny` containing `delegate` removes all.
- `allow` narrows `helper` and `fork` only (those were DSH tools it masked). For built-in agents it narrows every kind. `delegate` in `allow` allows every kind.
- Group `helpers` off removes helper, fork, agent and coding; group `bots` off removes bot. Neither group lists `delegate` by name.
- `OLD_DELEGATION_TOOLS`, `send_message` and `interrupt_agent` are always hidden through the lenient `groupDeny` list. `list_subagent_models` and `workflow` stay.
- An empty target list registers neither tool. The name `delegate` must then be masked in sandbox presets too (Task 3 adds one there).
- `fork` refuses `model` with `error: "A fork keeps this chat's model."`.

- [ ] **Step 1: Write the failing tests** in `tests/delegation.spec.ts`

```ts
it('resolves label, plain name, id and @handle, case-insensitively', () => {
  expect(resolveTarget(all, 'Reviewer')).toBe(reviewer)       // label 'Reviewer (Yours)'
  expect(resolveTarget(all, '@Wren')).toBe(wren)
  expect(resolveTarget(all, 'CODEX')).toBe(codex)
})
it('refuses an ambiguous or unknown name and lists the valid labels', () => {
  expect(resolveTarget([reviewerA, reviewerB], 'Reviewer')).toEqual({ error: expect.stringContaining('Reviewer (Yours') })
})
it('a bot called codex is reached by @codex, the coding tool by codex', () => {
  expect(resolveTarget([codexBot, codex], '@codex')).toBe(codexBot)
  expect(resolveTarget([codexBot, codex], 'codex')).toBe(codex)
})
it('keeps what an old tool list allowed', () => {
  expect([...allowedKinds({ allow: ['read', 'subagent'] }, user)].sort()).toEqual(['agent', 'bot', 'coding', 'helper'])
  expect([...allowedKinds({ allow: ['read', 'delegate_to_agent'] }, builtIn)]).toEqual(['agent'])
  expect(allowedKinds({ deny: ['subagent_claude_code'] }, user).has('coding')).toBe(false)
})
it('removes every delegation name before DSH sees the mask', () => {
  expect(withoutDelegationNames({ allow: ['read', 'subagent_fork', 'delegate'], deny: ['delegate_to_bot'] })).toEqual({ allow: ['read'], deny: [] })
})
it('continues by id without a target, and reports an unknown id', async () => {
  expect(await call('delegate', { continue: 'run_1', task: 'now fix the test' })).toMatchObject({ started: true, id: 'run_1' })
  expect(await call('delegate', { continue: 'nope', task: 'x' })).toMatchObject({ error: expect.stringContaining('delegations') })
})
it('lists 20 targets, and above that asks for a search', () => {
  expect(describeTargets(many(21))).toContain('delegations')
})
```

- [ ] **Step 2:** Run `pnpm vitest run tests/delegation.spec.ts`. Expected: FAIL, modules not found.
- [ ] **Step 3: Implement the three files.** `delegate` parameters: `to`, `task` (required), `continue`, `model`; `delegations`: `stop`, `find`. A target that waited returns `{ id, answer, stop_reason? }`, otherwise `{ started: true, id }`.
- [ ] **Step 4: Wire the sources.**
  - Helper and fork: `startActivation` with provider `spawn` or `fork`, `delivery: 'parent'`, `maxDepth: 1`; helper passes `model` as `agentOptions`.
  - Saved agents: today's `delegateActivation` with its preset lease.
  - Bots: registered by the bot branch in `session-setup.ts`, `delivery: 'caller'`, label `@handle`.
  - `continueRun` for helpers: `subagents.sendMessage(parent, id, ...)`. `stop`: `subagents.interrupt(id, { kind: 'ancestor', agent })`.
  - `resolveDelegateTargets` treats `multi_agent` unset as enabled; `enabled: false` stays off.
- [ ] **Step 5: Change the prompts** that name old tools in `builtin-agents.ts` (allow list gets `delegate`, `delegations`), `agentry-bot.ts` (and `AGENTRY_BOT_REVISION = 2`), `bot-contacts.ts`, `room-turns.ts`. Check: `grep -rnE "delegate_to_(agent|bot)|find_(agent|bot)|subagent_fork" src skills` shows only `src/delegation/compat.ts`.
- [ ] **Step 6:** Run `pnpm vitest run tests/delegation.spec.ts tests/mount-delegate-tools.spec.ts tests/delegate-catalog.spec.ts tests/builtin-agents-delegation.spec.ts tests/tool-groups.spec.ts tests/host-tools-restrict.spec.ts && pnpm typecheck`. Expected: PASS.
- [ ] **Step 7:** Commit `feat: one delegate tool for helpers, saved agents and bots`.

### Task 2: The coding runner, with Claude Code on it (API)

**Files:**
- Create: `src/coding/adapter.ts`, `run.ts`, `claude-code.ts`, `host.ts`, `service.ts`, `src/sandbox/coding.ts`; tests `tests/coding-run.spec.ts`
- Move: `src/claude-code/runs.ts` to `src/coding/runs.ts`, `stdout-steps.ts` to `src/coding/claude-steps.ts` (rename `ClaudeCodeStep` to `CodingStep`)
- Delete: `src/sandbox/claude-code.ts`, `src/claude-code/host.ts`, `src/claude-code/service.ts`
- Modify: `src/sandbox/presets.ts`, `src/index.ts`, `src/gateway.ts`, `src/gateway/subagents.ts`, `src/store/store.ts`, `src/store/postgres-external-runs.ts`, `package.json` and `tsdown.config.ts` (export `./coding-sandbox` replaces `./claude-code-sandbox`), existing Claude tests

**Interfaces (produces):**

```ts
// adapter.ts
export type CodingToolId = 'claude-code' | 'codex' | 'opencode' | 'gemini'
export interface RunInput { task: string; cwd: string; model?: string; resume?: string; sessionId: string }
export interface RunIo {
  write(text: string): void; endInput(): void
  lines: AsyncIterable<string>                 // stdout, bounded per line
  step(step: CodingStep): void
  session(id: string): void                    // the tool's own session id, once known
}
export interface RunOutcome { ok: boolean; answer: string; failure?: 'limit' | 'signed_out' | 'lost_session' | 'other'; detail?: string }
export interface CodingAdapter {
  id: CodingToolId; name: string; command: string
  npmPackage: string; version: string
  argv(input: RunInput): string[]              // without the command
  env(credential: string | undefined): Record<string, string>
  /** Files to place before a run and read back after it; undefined when the sign-in is an env value. */
  files?: { path: string; newer(a: string, b: string): string }
  drive(io: RunIo, input: RunInput): Promise<RunOutcome>
}
export const ADAPTERS: ReadonlyMap<CodingToolId, CodingAdapter>

// run.ts
export interface CodingRunOptions { tool: CodingToolId; model?: string; continueRun?: ExternalRun }
export class SandboxBusyError extends Error { readonly running: string }
export function reserve(sandboxId: string, options: CodingRunOptions): void    // throws SandboxBusyError
export function release(sandboxId: string): void
export function codingProvider(deps: ProviderDeps): SubagentProvider            // provider name `coding-<sandboxId>`
export function resultText(outcome: RunOutcome, changes: ChangedFile[], runId: string): string

// host.ts (shared through globalThis, as ClaudeCodeHost is)
export interface CodingHost {
  timeoutMs: number
  credential(owner: string, tool: CodingToolId): Promise<string | undefined>
  saveCredential(owner: string, tool: CodingToolId, value: string): Promise<void>
  record(owner: string, run: ExternalRun): Promise<void>
  /** The chat a child belongs to; runs are stored on it. */
  rootSession(sessionId: string): string
}
```

`ExternalRun` gains `provider: CodingToolId`, `model?`, `continues?: string` (the run it follows), `parent_subagent_id?`, `changes?: ChangedFile[]`, `unreported?: boolean`, and status `'interrupted'`. `ChangedFile = { path: string; added: number; removed: number }`. `ExternalRunCollection` gains `interruptRunning(): Promise<number>`.

Claude arguments: `-p --output-format stream-json --verbose --permission-mode bypassPermissions`, then `--session-id <id>` or `--resume <id>`, and `--model <m>` when given. The task goes through stdin. The credential is `CLAUDE_CODE_OAUTH_TOKEN`, as now.

- [ ] **Step 1: Write the failing tests**, with a fake subprocess whose "CLI" is a Node script

```ts
it('sends the task on stdin, unchanged, never in argv', async () => {
  const task = `-x "quoted" $(touch /tmp/pwned)\nline two`
  const run = await start({ tool: 'claude-code', task })
  expect(run.stdin).toBe(task)
  expect(run.argv.join(' ')).not.toContain('pwned')
})
it('continues the earlier session', async () => {
  expect((await start({ continueRun: previous })).argv).toContain(`--resume`)
})
it('starts fresh and says so when the session is gone', async () => {
  expect(await resultOf({ continueRun: lost })).toContain('started a new session')
})
it('refuses a second run in the same sandbox, and allows one after it is stopped', async () => {
  expect(() => reserve('sbx_1', { tool: 'codex' })).toThrow(SandboxBusyError)
  await stop(first); expect(() => reserve('sbx_1', { tool: 'codex' })).not.toThrow()
})
it('caps the answer at 4000 characters and lists changed files', () => {
  const text = resultText({ ok: true, answer: 'x'.repeat(9000) }, [{ path: 'src/a.ts', added: 3, removed: 1 }], 'run_1')
  expect(text.length).toBeLessThan(4400); expect(text).toContain('src/a.ts +3 -1'); expect(text).toContain('run_1')
})
it('a plan limit tells the parent not to code it itself', async () => {
  expect(await resultOf({ outcome: { ok: false, answer: '', failure: 'limit' } })).toMatch(/usage limit.*Do not write the code yourself/su)
})
it('marks runs left running by a restart as interrupted', async () => {
  await store.externalRuns.interruptRunning()
  expect((await store.externalRuns.list(owner, session))[0]!.status).toBe('interrupted')
})
```

- [ ] **Step 2:** Run `pnpm vitest run tests/coding-run.spec.ts`. Expected: FAIL, modules not found.
- [ ] **Step 3: Implement the runner.** Order in `start`: take the reservation, check or install the CLI (keep `preflight`), place credential files, snapshot changes, spawn `bash -lc 'exec <command> "$@"'`, drive, read credentials back, diff, record, release in `finally`. Abort kills the process group and waits for it to exit before releasing.
  - Changed files: `git status --porcelain` and `git diff --numstat HEAD` before and after, per repository under `/workspace` (depth 2); report only files whose state differs. No repository: omit the list.
  - Runs started by a helper are stored under the root chat with `parent_subagent_id`, because `external_runs.session_id` references `sessions`.
- [ ] **Step 4: Replace the preset rows.** `codingRows({ owner, sandboxId })` mounts `@agentry/api/coding-sandbox`. Remove the `subagent_claude_code` row. The template "Coding agents" also installs each adapter's `npmPackage@version`.
- [ ] **Step 5: Settings.** `AGENTRY_CODING_TOOLS` is a comma list, default `claude-code` when `AGENTRY_CLAUDE_CODE=1`, else empty. `AGENTRY_CODING_TIMEOUT_MINUTES` defaults to 60 and falls back to `AGENTRY_CLAUDE_CODE_TIMEOUT_MINUTES`. Call `interruptRunning()` in startup recovery.
- [ ] **Step 6:** Run `pnpm vitest run tests/coding-run.spec.ts tests/claude-code.spec.ts tests/claude-code-runs.spec.ts tests/claude-code-steps.spec.ts tests/sandbox-presets.spec.ts && pnpm typecheck && pnpm build`. Expected: PASS.
- [ ] **Step 7:** Commit `feat: run coding tools through one provider, with follow-ups`.

### Task 3: Coding tools as targets everywhere, and turns that wait for them (API)

**Files:**
- Create: `src/delegation/open.ts`, `src/coding/targets.ts`; tests `tests/delegation-coding.spec.ts`
- Modify: `src/sandbox/coding.ts`, `src/agent-setup.ts`, `src/gateway/session-setup.ts`, `src/room-turns.ts`, `src/kanban/dispatcher.ts`, `src/index.ts`

**Interfaces:**
- Consumes: Task 1 `Target`, `mountDelegation`; Task 2 `reserve`, `CodingHost`.
- Produces:

```ts
// coding/targets.ts
export function codingTargets(input: { owner: OwnerId; sandboxId: string; delegation: AgentDelegation | undefined; signedIn: readonly CodingToolId[]; wait: boolean }): Target[]
// delegation/open.ts
export class OpenDelegations {
  opened(rootSessionId: string, id: string): void
  closed(rootSessionId: string, id: string): void
  isOpen(rootSessionId: string): boolean
  onIdle(rootSessionId: string, done: () => void): () => void   // fires when the last one closed
}
```

- [ ] **Step 1: Write the failing tests**

```ts
it('lists only signed-in tools the agent may use, and none without a sandbox')
// any + signedIn ['codex'] -> ['codex']; choose ['claude-code'] + both signed in -> ['claude-code']; off -> []; no sandbox -> []
it('gives a delegated child coding tools only, and waits for the answer')
// child tool: targets' kinds === ['coding']; result has `answer`, not `started`
it('gives a child nothing when the chat has delegation off')
it('a bot turn stays open until its delegation ends, and stores the last reply')
// frames: text 'On it' -> idle (open) -> closed -> text 'Fixed' -> idle; stored message text === 'Fixed'
it('a kanban card moves to review only after the delegation ends')
it('an agent with delegation off does not see the preset\'s delegate')
```

- [ ] **Step 2:** Run `pnpm vitest run tests/delegation-coding.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** The preset plugin registers the child-only `delegate`; it refuses a caller at depth 0 and reads the root chat's delegation setting through the host. `OpenDelegations` is fed by DSH's subagent lifecycle and by `CodingHost.record`. In `room-turns.ts` and the dispatcher an idle frame settles only when `isOpen` is false; the turn cap becomes the coding time limit plus 30 minutes.
- [ ] **Step 4:** Run `pnpm vitest run tests/delegation-coding.spec.ts $(grep -lE "RoomTurn|kanban" tests/*.ts) && pnpm typecheck`. Expected: PASS.
- [ ] **Step 5: Live check** in a new chat: ask for a small file with Claude Code, then a follow-up that depends on it. Expected: one continued session and a changed-files list. Repeat in a new bot chat.
- [ ] **Step 6:** Commit `feat: coding tools as delegation targets for chats, bots and helpers`.

### Task 4: Sign-in, settings and direct runs over HTTP (API)

**Files:**
- Create: `src/coding/routes.ts`, `src/coding/direct.ts`; tests `tests/coding-routes.spec.ts`
- Modify: `src/claude-code/signin.ts`, `src/gateway.ts`, `src/gateway/session-events.ts`, `src/history/projector.ts`, `openapi/agentry.yaml`

**Interfaces (produces):**

| Route | Body and answer |
|---|---|
| `GET /agents/coding-tools` | `{ object: 'list', data: CodingTool[], preferred: string \| null, secrets_enabled }` |
| `POST /agents/coding-tools` | `{ preferred: string \| null }` |
| `POST /agents/coding-tools/{tool}` | `{ model: string \| null }` |
| `POST /agents/coding-tools/{tool}/sign-in` | `{ id, url, user_code? }` |
| `POST /agents/coding-tools/{tool}/sign-in/complete` | `{ id, code? }` gives the `CodingTool`; 202 `{ pending: true }` while a device sign-in waits |
| `DELETE /agents/coding-tools/{tool}/sign-in/{id}`, `DELETE /agents/coding-tools/{tool}` | cancel, sign out |
| `POST /agents/sessions/{id}/delegations` | `{ to, task, new_session? }` gives the subagent resource |
| `POST /agents/sessions/{id}/subagents/{sid}/stop` | the subagent resource |

```ts
interface CodingTool { id: CodingToolId; name: string; signed_in: boolean; sign_in: 'code' | 'device' | 'terminal'; updated_at: number | null; model: string | null }
export function startDirect(deps: DirectDeps, input: { owner: OwnerId; sessionId: string; to: CodingToolId; task: string; newSession: boolean }): Promise<ExternalRun>
```

Old `/agents/connectors/claude-code` routes stay as aliases until the web app has moved (removed in Task 7). Default model and preferred tool live in the `meta` of the owner secret row and in owner settings; for a terminal tool the model row has no secret. Preferred defaults to the first tool signed in.

- [ ] **Step 1: Write the failing tests**

```ts
it('never returns a credential')                       // body of every route lacks the stored token
it('a direct run does not start a model turn')         // no turn created; subagent.created emitted
it('continues the last run of that tool unless new_session is true')
it('409 sandbox_busy while a run is active; 409 needs_sandbox in a local chat; 409 not_signed_in')
it('gives the model the result with the next message, once, and hides the note from the item list')
// next input contains '<agentry-note>'; GET items shows only the user's text; a second message has no note
```

- [ ] **Step 2:** Run `pnpm vitest run tests/coding-routes.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** A direct run uses `delivery: 'caller'` and is stored with `unreported: true`; the next user input is prefixed with `<agentry-note>…</agentry-note>` and the flag cleared. The projector strips that prefix only when it was recorded by us, so a user who types the tag still sees it.
- [ ] **Step 4:** Run `pnpm vitest run tests/coding-routes.spec.ts tests/claude-code.spec.ts tests/openapi-drift.spec.ts tests/openapi-contract.spec.ts && pnpm typecheck`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: coding tool sign-in, settings and direct runs`.

### Task 5: Codex (API)

**Files:**
- Create: `src/coding/codex.ts`, `src/coding/codex-steps.ts`, `src/coding/codex-signin.ts`; tests `tests/codex.spec.ts`, fixture `tests/fixtures/codex-exec.jsonl`

**Interfaces:** Consumes `CodingAdapter`. Produces the `codex` adapter and `CodexSignIn` with the same `start`, `complete`, `cancel` as `ClaudeSignIn`, where `start` also returns `user_code`.

- [ ] **Step 1: Spike (30 minutes at most), in a sandbox with the user's sign-in.** The user approves the device code. Run a one-line task with `codex exec --json --skip-git-repo-check --dangerously-bypass-approvals-and-sandbox -`, then `codex exec resume <id> --json … -`. Save the output, with ids and account data removed, as the fixture. Confirm: event names, the session id event, that resume remembers, and what a plan-limit error looks like. **If resume or device sign-in does not work, stop and report before going on.**
- [ ] **Step 2: Write the failing tests** from the fixture

```ts
it('turns the recorded output into steps and a final answer')
it('builds resume arguments and passes the task on stdin')
it('keeps the newer sign-in when two sandboxes refreshed it', () => {
  expect(codex.files!.newer(auth('2026-12-12T10:00:00Z'), auth('2026-12-12T11:00:00Z'))).toBe(auth('2026-12-12T11:00:00Z'))  // by last_refresh
})
it('removes the sign-in file after a run that failed')
it('reads the link and the one-time code from the device sign-in output')
```

- [ ] **Step 3:** Run `pnpm vitest run tests/codex.spec.ts`. Expected: FAIL.
- [ ] **Step 4: Implement.** `CODEX_HOME` is `$HOME/.agentry/codex` (mode 700) in the sandbox. It stays, because sessions live there and follow-ups need them; only `auth.json` (mode 600, written through stdin) is removed after each run. Compare with the stored credential at save time, not the one read at start. Sign-in runs `codex login --device-auth -c cli_auth_credentials_store="file"` with a throwaway `CODEX_HOME` on the API host. Only links on `auth.openai.com` and `chatgpt.com` are returned. Add `codex` to the default tools.
- [ ] **Step 5:** Run `pnpm vitest run tests/codex.spec.ts tests/coding-run.spec.ts && pnpm typecheck`. Expected: PASS. Live: the Task 3 check with Codex.
- [ ] **Step 6:** Commit `feat: Codex as a coding tool`.

### Task 6: "Hand over all coding" and direct runs in bot chats (API)

**Files:**
- Modify: `src/types.ts`, `src/agent-records.ts`, `src/agent-service.ts`, `src/bot-records.ts`, `src/agent-setup.ts`, `src/room-turns.ts`, `openapi/agentry.yaml`; tests `tests/hand-over-coding.spec.ts`

**Interfaces (produces):** agent and bot field `hand_over_coding?: boolean`; `export const CODE_WRITING_TOOLS = ['write', 'edit', 'bash', 'workflow', 'sandbox_exec', 'sandbox_push', 'load_workspace_dependencies']`; `export function leadingCodingMention(text: string, tools: readonly CodingToolId[], botHandles: readonly string[]): { tool: CodingToolId; task: string } | undefined`.

- [ ] **Step 1: Write the failing tests**

```ts
it('hides the tools that write code, and the helper and fork targets')     // a DeepSeek helper would code instead
it('keeps read, glob and grep')
it('tells the model what is missing without a sandbox or a signed-in tool')
it('takes only a leading mention', () => {
  expect(leadingCodingMention('@codex fix login', ['codex'], [])).toEqual({ tool: 'codex', task: 'fix login' })
  expect(leadingCodingMention('ask @codex about it', ['codex'], [])).toBeUndefined()
  expect(leadingCodingMention('@codex', ['codex'], [])).toBeUndefined()
  expect(leadingCodingMention('@codex fix login', ['codex'], ['codex'])).toBeUndefined()   // the bot wins
})
it('a direct run in a bot chat stores the answer without a bot turn')
```

- [ ] **Step 2:** Run `pnpm vitest run tests/hand-over-coding.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** The bot room calls `startDirect` and stores the result as the bot line for that message. When the switch is on, the prompt section says: "You do not write code. Give coding work to <preferred tool> with delegate, then check the result by reading the changed files."
- [ ] **Step 4:** Run the same file, the room tests and `pnpm typecheck`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: hand over all coding, and coding mentions in bot chats`.

### Task 7: Web: cards, settings, composer (WEB)

**Files:**
- Create: `src/coding/tools.ts` (client calls and types), `src/ui/settings/CodingTools.tsx`, `src/ui/chat/coding-mention.ts`
- Delete: `src/ui/settings/ClaudeCodeSignIn.tsx`
- Modify: `src/server/allowlist.ts`, `src/api/types.ts`, `src/chat/reducer.ts`, `src/ui/chat/SubagentCard.tsx`, `src/ui/chat/Composer.tsx` and the chat page that owns it, `src/ui/trajectory/build-trajectory.ts`, `src/ui/trajectory/Inspector.tsx`, `src/ui/bots/room-reducer.ts`, `src/ui/bots/BotRoom.tsx`, `src/ui/plugins/PluginsView.tsx`, `src/ui/settings/LaterAgents.tsx`, `src/agents/form.ts`, `src/agents/delegation.ts`, `src/ui/agents/DelegationSection.tsx`, `src/ui/bots/BotDetails.tsx`, `AGENTS.md`, `CHANGELOG.md`
- Test: `tests/unit/delegation-views.spec.ts`, `tests/component/coding-tools.spec.tsx`, `tests/component/subagent.spec.tsx`

**Interfaces:** Consumes the Task 4 routes and `hand_over_coding`. Produces `isDelegation(name: string): boolean` in `src/chat/delegation.ts`, true for `delegate` and every old name.

- [ ] **Step 1: Write the failing tests**

```ts
it('names the card from delegate arguments', …)                 // { to: 'Reviewer (Yours)', task } -> name 'Reviewer', prompt task
it('still renders a chat that used subagent and delegate_to_agent', …)
it('shows a bot relay note for delegate to @wren and for delegate_to_bot', …)
it('a failed or interrupted run shows its reason and Stop is gone', …)
it('Codex sign-in shows the code to type and finishes by itself', …)   // device: polls complete until not pending
it('sends a leading @codex to the delegations route, not as a message', …)
it('new agents start with subagents on; a saved Off stays off', …)
```

- [ ] **Step 2:** Run `pnpm vitest run tests/unit/delegation-views.spec.ts tests/component/coding-tools.spec.tsx tests/component/subagent.spec.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement the "UI" section of the spec**, which is approved and binding for layout, states and words. The file notes below say where.
  - `CodingTools` uses `SettingList` rows and a Selector for "Use for coding". Read props first with `pnpm exec astryx component <Name>`.
  - `SubagentCard`: tool logo through `AppLogo`, Stop while running, changed files, Resume in terminal only for Claude Code and Codex.
  - Composer: pass a `@` trigger built by `coding-mention.ts` through `extraTriggers`; each tool has a second entry "New session". The bot composer merges it with the bot trigger, bots first.
  - Switch label: "Hand over all coding". Disabled with "Sign in to a coding tool first" when none is signed in.
  - Remove Codex from `LaterAgents`. Move the allow-list entries to the new routes, then delete the old API aliases and their tests in API.
- [ ] **Step 4:** Run `pnpm test && pnpm typecheck`. Expected: PASS.
- [ ] **Step 5: Look at it** in the running dev app, light and dark, wide and narrow: Plugins, the agent editor, a running and a failed card, the `@` menu.
- [ ] **Step 6:** Commit `feat: coding tools in settings, chat cards and the composer`.

### Task 8: OpenCode and Gemini CLI (API and WEB; may move to the next release)

**Files:** Create `src/coding/acp.ts`, `tests/coding-acp.spec.ts` (API); modify `LaterAgents.tsx` (WEB).

- [ ] **Step 1: Write the failing tests** against a fake ACP server script: a prompt gives steps and an answer; a permission request is allowed; `session/load` is used only when the server advertises `loadSession`, otherwise the run starts fresh and says so; not signed in gives `signed_out` with "Sign in once in this sandbox's Terminal".
- [ ] **Step 2:** Run `pnpm vitest run tests/coding-acp.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement `acpAdapter(options: { id; name; command; args; npmPackage; version }): CodingAdapter`**: newline-delimited JSON-RPC over `RunIo` (`initialize`, `session/new` or `session/load`, `session/prompt`, `session/update`, `session/request_permission`). OpenCode runs `opencode acp`. Check Gemini's ACP flag with `gemini --help` in the sandbox and use what it prints. `signed_in` for terminal tools is checked in the chat's sandbox when the chat starts.
- [ ] **Step 4:** Run the file and `pnpm typecheck`; live check with one of the two. Expected: PASS.
- [ ] **Step 5:** Commit `feat: OpenCode and Gemini CLI as coding tools`.

### Task 10: Usage and plan windows (API; before Task 7)

**Files:** Modify `src/coding/adapter.ts`, `claude-code.ts`, `claude-steps.ts`, `run.ts`, `runs.ts`, `routes.ts`, `openapi/agentry.yaml`; test `tests/coding-usage.spec.ts`.

**Interfaces (produces):**

```ts
export interface RunUsage { input_tokens: number; output_tokens: number; cached_tokens: number; cost_estimate_usd: number | null }
export interface PlanWindow { window: 'five_hour' | 'weekly' | 'other'; label: string; used: number | null; resets_at: number | null; status: 'ok' | 'warning' | 'reached' }
// RunIo: usage(u: RunUsage): void; plan(w: PlanWindow): void
// ExternalRun: usage?, plan?; CodingTool: plan: PlanWindow[], plan_seen_at: number | null
```

`used` is 0 to 1. Source for Claude Code: `rate_limit_event.rate_limit_info` (`status`, `resetsAt`, `rateLimitType`, `utilization`) and the `result` line's `modelUsage` and `total_cost_usd`. Check the unit of `utilization` and `resetsAt` against `sdk.d.ts` in `~/code/dsh-pinned/node_modules/.pnpm/@anthropic-ai+claude-agent-sdk*`, and accept both 0-1 and 0-100 if it does not say.

- [ ] **Step 1: Write the failing tests:** a recorded stream gives usage and windows; a run adds no row to the usage ledger; a newer window replaces an older one of the same kind and leaves the others; a window past `resets_at` is returned with `used: null`; at 0.8 the parent's text says "5-hour limit 80% used"; a `rejected` status gives `failure: 'limit'` with the reset time in the reason; a stream without either line gives `plan: []`.
- [ ] **Step 2:** Run the file. Expected: FAIL.
- [ ] **Step 3: Implement.** Windows are stored per owner and tool beside the tool's settings from Task 4.
- [ ] **Step 4:** Run the file, the OpenAPI tests and `pnpm typecheck`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: usage and plan windows of coding tools`.

### Task 11: Agentry skills for coding tools (API; before Task 5)

**Files:** Create `src/coding/skills.ts`; modify `src/coding/run.ts`, `adapter.ts`, `claude-code.ts`, `host.ts`; test `tests/coding-skills.spec.ts`.

**Interfaces (produces):** `CodingHost.skills(owner: string, rootSessionId: string): Promise<SkillFolder[]>`, the skills the session's agent has enabled, from the same source the chat uses; `CodingAdapter.skills?: { dir: string; argv(dir: string): string[] }`, where `dir` is under `$HOME/.agentry/coding/<tool>/`.

- [ ] **Step 1: Write the failing tests:** enabled skills are in the folder with their files before the CLI starts; a skill turned off is gone on the next run; nothing is written to the workspace or `~/.claude`; a path that leaves the skill folder (`../x`, a symlink) is refused; a skill that cannot be copied is skipped with a logged warning and the run goes on.
- [ ] **Step 2:** Run the file. Expected: FAIL.
- [ ] **Step 3: Implement.** Claude Code: a plugin folder passed with `--plugin-dir` (check the layout with the installed CLI: `claude plugin --help`). Codex gets its folder in Task 5.
- [ ] **Step 4:** Run the file and `pnpm typecheck`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: give coding tools the agent's skills`.

### Task 12: Screen control on Desktop computers (API; after Task 7)

**Files:** Create `src/coding/screen.ts`; modify `src/coding/run.ts`, the adapters, `src/gateway/session-setup.ts`; test `tests/coding-screen.spec.ts`.

**Interfaces (produces):** `CodingAdapter.screen?: (server: { command: string; args: string[]; env: Record<string, string> }, hiddenTools: readonly string[]) => string[]`; `activeRun(sandboxId: string): { tool: CodingToolId; name: string } | undefined`.

- [ ] **Step 1: Write the failing tests:** a Desktop run gets `node /usr/local/lib/agentry/desktop-mcp.mjs` with `DISPLAY`, no `DSH_SECRETS_DIR`, and `type_secret` hidden; a plain sandbox run gets none; while a run is active the bot's `click`, `type`, `key`, `drag` and `type_secret` are refused naming the tool, and `screenshot` is allowed; after the run ends or is stopped they work again.
- [ ] **Step 2:** Run the file. Expected: FAIL.
- [ ] **Step 3: Implement.** Claude Code: `--mcp-config <json>` and `--disallowedTools mcp__desktop__type_secret`. Codex: `-c mcp_servers.desktop.*` overrides. Do not pass `--strict-mcp-config`: the repo's own servers keep working.
- [ ] **Step 4:** Run the file and `pnpm typecheck`. Expected: PASS. Live: on a Desktop bot, ask Claude Code to open a page it built and describe it; press Take control during the run and see it wait.
- [ ] **Step 5:** Commit `feat: coding tools can use a Desktop computer's screen`.

### Task 9: Release (last)

- [ ] **Step 1:** One review of both branches (`/code-review high`), fix what is real, no second review.
- [ ] **Step 2:** Live checks from the spec, in new chats, including an old chat that used the old tools.
- [ ] **Step 3:** Docs: API `docs/changes/2026-12-12-unified-delegation.md` with its `docs/README.md` row, and `AGENTS.md` in both repos. In `docs/backlog.md` delete the finished Claude Code and Codex items.
- [ ] **Step 4:** New version and `## <version>` CHANGELOG section in WEB; matching version in API. Run e2e once. Open the `develop` to `main` PR only when the user says so.
