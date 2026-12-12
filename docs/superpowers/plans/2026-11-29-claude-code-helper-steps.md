# Claude Code helper steps in the subagent card — implementation plan

Date: 2026-11-29
Status: Ready for review; not executed
Spec: `docs/superpowers/specs/2026-11-29-claude-code-helper-steps-design.md` (approved)

## Scope

Implement the approved design in two repos:

- API: `/home/mffaiz/code/dsh-agents-api`
- Web: `/home/mffaiz/code/agentry-web`

This plan does **not** restart the shared dev API on `:3080`, merge, push, change credentials or `.env`, edit DSH, add proxy routes, add schema migrations, or change dependencies. Work in the current branches. The web working tree already contains unrelated modified files; edit only the files named below and stage only the relevant hunks. Commit, if done, as `fakhrulfaiz <fakhrulfaiz2003@gmail.com>` with no `Co-Authored-By` or AI attribution.

Use focused API tests, not the full API suite: unrelated Phase 3 self-learning/store tests currently fail in that repo and are outside this change.

## Architecture to build

```
Claude CLI stdout (NDJSON)
  → ClaudeCodeStdoutParser (bounded steps)
  → ExternalRun.steps + transcript_id in external_runs.body (JSONB, no migration)
  → runItems() projects steps to OAISessionItem shapes
  → ExternalRunRecorder emits only new item.done frames
  → existing /subagents/{id}/items route and live subagent item events
  → existing SubagentCard activity renderer

API-generated --session-id
  → OAISubagent.transcript_id
  → web SubagentView.transcriptId
  → "Resume in terminal" button
  → PanelState terminal tab with one initialCommand
  → Terminal writes `claude --resume <uuid>\r` once to the PTY
```

## Exact API additions

In `dsh-agents-api/src/claude-code/runs.ts`:

```ts
export type ClaudeCodeStep =
  | { id: string; kind: 'tool_call'; call_id: string; name: string; arguments: string; at: number }
  | { id: string; kind: 'tool_output'; call_id: string; output: string; failed?: boolean; at: number }
  | { id: string; kind: 'message'; text: string; at: number }
```

`ExternalRun` gains `steps?: ClaudeCodeStep[]` and `transcript_id?: string`. `id` is the deterministic item id `item_<run_id>_step_<n>`; `call_id` is the SDK tool-use id, mapped to the generated step id when possible. `runResource()` copies `transcript_id` to `OAISubagent`.

In `dsh-agents-api/src/types.ts`, `OAISubagent` gains `transcript_id?: string` beside `provider?: string`.

In `dsh-agents-api/src/claude-code/stdout-steps.ts` (new):

```ts
export const MAX_CLAUDE_STEPS = 200
export const MAX_CLAUDE_TEXT = 8 * 1024
export const MAX_CLAUDE_TOTAL = 256 * 1024

export class ClaudeCodeStdoutParser {
  constructor(runId: string, onSteps?: (steps: ClaudeCodeStep[]) => void)
  write(chunk: string | Uint8Array): ClaudeCodeStep[]
  end(): ClaudeCodeStep[]
  get steps(): readonly ClaudeCodeStep[]
}
```

`write()` returns newly appended steps and also passes them to `onSteps`. It buffers partial lines, parses one NDJSON line at a time, ignores malformed/non-message lines and `thinking` blocks, and never throws to its caller. Text is truncated with `… (truncated)` at 8 KiB; step count stops at 200; accumulated emitted text stops at 256 KiB.

`finalizeClaudeRun(run, answer, installNote?)` also lives in `runs.ts`. If the raw final answer equals the last `message` step text, it clears `run.answer` so `runItems()` does not add a duplicate answer item; when `installNote` is present, it appends the note as one bounded message step (`id: item_<run_id>_install_note`). Otherwise it preserves the existing answer, with the note prefixed as today.

## Commands

Prefix every shell with:

```sh
export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH
```

API focused tests (from `/home/mffaiz/code/dsh-agents-api`):

```sh
export DSH_ROOT=/home/mffaiz/code/dsh-pinned
pnpm test tests/claude-code-steps.spec.ts tests/claude-code-runs.spec.ts tests/claude-code.spec.ts
pnpm typecheck
```

Do not use `pnpm test -- <file>`: that form runs the whole API suite here. Use `pnpm test <file...>`.

Web focused tests (from `/home/mffaiz/code/agentry-web`):

```sh
pnpm test tests/unit/preview-store.spec.ts tests/component/subagent.spec.tsx tests/component/terminal.spec.tsx
pnpm typecheck
```

## Task 1 — Step model and item projection (API)

**Files**

- `dsh-agents-api/src/claude-code/runs.ts`
- `dsh-agents-api/src/types.ts`
- `dsh-agents-api/tests/claude-code-runs.spec.ts` (new)

**Test first**

Create `tests/claude-code-runs.spec.ts`. Cover:

1. A completed run with a tool call, matching tool output, intermediate message and an answer that repeats the message produces items: user task, `function_call`, `function_call_output`, `assistant` message — and no second answer message.
2. A completed run whose answer is not a live message still produces the existing `item_<run_id>_answer`.
3. An install note on a duplicate final answer appears once as its own assistant message item, not prefixed to a duplicate answer.
4. `runItems()` ids are stable across two calls with the same run.
5. `runResource()` includes `transcript_id` when present and omits it when absent.

Use the existing `run()` fixture style from `tests/claude-code.spec.ts`, but keep this file focused on pure functions.

**Implement**

- Add the types, constants and `finalizeClaudeRun()` described above.
- Extend `runItems()`:
  - keep `item_<run_id>_user` first;
  - emit steps in order between the task and final answer;
  - `tool_call` → `function_call` with `arguments` as a JSON string, `call_id: step.call_id`, `status: 'in_progress'` unless a matching output step exists;
  - `tool_output` → `function_call_output` with the matching `call_id`, `step.output`, and `status: 'failed'` when `step.failed`;
  - `message` → completed `assistant` message with `output_text`;
  - apply the duplicate-answer rule from `finalizeClaudeRun()`.
- Extend `runResource()` with `...(run.transcript_id === undefined ? {} : { transcript_id: run.transcript_id })`.
- Add `transcript_id?: string` to `OAISubagent` in `src/types.ts`.

**Verify**

```sh
pnpm test tests/claude-code-runs.spec.ts
```

## Task 2 — Stdout step parser (API)

**Files**

- `dsh-agents-api/src/claude-code/stdout-steps.ts` (new)
- `dsh-agents-api/tests/claude-code-steps.spec.ts` (new)

**Test first**

Create fixture lines resembling the SDK's stream-json output:

```json
{"type":"assistant","message":{"content":[{"type":"text","text":"I will check files"},{"type":"tool_use","id":"toolu_1","name":"Bash","input":{"command":"ls"}}]}}
{"type":"user","message":{"content":[{"type":"tool_result","tool_use_id":"toolu_1","content":"a.txt\nb.txt","is_error":false}]}}
```

Cover:

1. Full lines produce one message, one tool call, then one tool output in order; the output's `call_id` matches the call.
2. A chunk split inside a JSON line is buffered until the next chunk; `end()` flushes a final unterminated line.
3. Malformed JSON, non-message `system` and `result` lines, and `thinking` blocks produce no steps.
4. Tool output over 8 KiB is truncated and contains `… (truncated)`.
5. More than 200 emitted steps stops at 200; accumulated text over 256 KiB stops growing.
6. `onSteps` receives each newly emitted batch exactly once.

**Implement**

- Parse `assistant.message.content` `text` and `tool_use` blocks; parse `user.message.content` `tool_result` blocks (string or array content).
- Ignore `thinking`, `system`, `result`, unknown types, malformed JSON and missing ids/text.
- Generate ids with `item_${runId}_step_${stepNumber}`; remember `tool_use.id → generated id` so a `tool_result.tool_use_id` maps to the call's `call_id`.
- Bound text before emitting, then count it toward the total cap.
- Catch parse errors per line and continue.

**Verify**

```sh
pnpm test tests/claude-code-steps.spec.ts
```

## Task 3 — Recorder emits each item once (API)

**Files**

- `dsh-agents-api/src/claude-code/service.ts`
- `dsh-agents-api/tests/claude-code.spec.ts` (extend the existing synthetic-subagent describe block)

**Test first**

Add a test that records the same run three times:

1. running with no steps;
2. running with two steps;
3. completed with a third step.

Assert:

- the item events' ids contain the three step ids plus the original user item and final answer, each exactly once;
- `GET /sessions/sess_a/subagents/run-1/items` returns those items in order;
- `created` fires once and terminal `updated`/`closed` behavior is unchanged.

Keep the existing two-write test passing unchanged.

**Implement**

In `ExternalRunRecorder.record()`:

- find the previous row from `store.externalRuns.list(owner, run.session_id)` before writing, as today;
- store the new run;
- compute `knownIds` from `previous ? runItems(previous).map(item => item.id) : []`;
- emit `agent.session.subagent.item.done` only for `runItems(run)` items whose id is not in `knownIds`;
- keep `created`, terminal `updated`, and `closed` exactly as they are.

**Verify**

```sh
pnpm test tests/claude-code.spec.ts
```

## Task 4 — Stdout tap and resume session id (API)

**Files**

- `dsh-agents-api/src/sandbox/claude-code.ts`
- `dsh-agents-api/tests/claude-code.spec.ts` (extend the existing sandbox-wrapper describe block)

**Test first**

Extend the `wrapper()` helper so the fake DSH provider:

- spawns with `argv: ['/host/claude', '--no-session-persistence', '--print']`;
- returns a readable `stdout` containing two complete NDJSON step lines;
- returns a final `result` whose answer repeats the last live message text.

In the fake `subprocess.spawn`, return a handle whose `stdout` is a `Readable`. In the test, read the handle returned by the shim to prove the original bytes are forwarded.

Add tests for:

1. The forwarded CLI argv has `--no-session-persistence` removed and exactly one `--session-id=<uuid>`; the recorded run has the same `transcript_id`, the parsed steps, and no duplicate final answer item.
2. Bytes read from the returned stdout equal the fake CLI's bytes; the owner token appears only on the CLI process env and nowhere in recorded JSON.
3. A malformed stdout line is logged, does not reject `handle.result`, and the run still completes.
4. A preflight failure (CLI check fails and install fails) records nothing and has no `transcript_id`.

**Implement**

- Import `randomUUID()` from `node:crypto` and `PassThrough` from `node:stream`.
- Extend the `runs` map value to `{ cwd, token, command, transcriptId, steps }`.
- After `preflight()` succeeds and before calling the wrapped provider's `start()`, generate `transcriptId = randomUUID()` and create the map entry. Preflight failures therefore never have a transcript id or a recorded run.
- In `shim.subprocess.spawn`, when `runs.get(spec.cwd)` exists:
  - strip `--no-session-persistence`;
  - if the SDK supplied `--session-id=<id>` or `--session-id <id>`, adopt that id into the run map entry; otherwise append `--session-id=<generated>`;
  - wrap `child.stdout` in a `PassThrough`: write/forward each original chunk, feed it to a `ClaudeCodeStdoutParser`;
  - on each parsed step batch, append to `runInfo.steps` and queue a `host.record()` call.
- Serialize all `host.record()` calls for a run through one promise chain so persisted step order is stable.
- Build the initial `ExternalRun` after `start()` returns, with `transcript_id` and `steps` from the run map entry. Use a mutable `latestRun` for subsequent records so a step write never overwrites a later state with a stale object.
- On `handle.result`, call `finalizeClaudeRun()` before recording the terminal status. Keep timeout/cancellation/failure wording unchanged.
- Catch parser errors, log via `ctx.logger.warn`, and continue the run.

**Verify**

```sh
pnpm test tests/claude-code-steps.spec.ts tests/claude-code-runs.spec.ts tests/claude-code.spec.ts
pnpm typecheck
```

## Task 5 — Web types and reducer carry resume data

**Files**

- `agentry-web/src/api/types.ts`
- `agentry-web/src/chat/reducer.ts`
- `agentry-web/tests/component/subagent.spec.tsx`

**Test first**

In `tests/component/subagent.spec.tsx`, add a test that builds a card from an `OAISubagent` with `provider: 'claude-code'` and `transcript_id: '11111111-2222-3333-4444-555555555555'`, then asserts the resulting view carries `provider` and `transcriptId`. This can be asserted through the resume button added in Task 6, or directly on the view returned by the existing `card()` helper.

**Implement**

- Add `transcript_id?: string` to `OAISubagent` in `src/api/types.ts` after `provider?: string`.
- Extend the `subagent` member of `MessageView` in `src/chat/reducer.ts` with `provider?: string` and `transcriptId?: string`.
- In `applySubagents()`, pass `provider: subagent.provider` and `transcriptId: subagent.transcript_id` to `placeSubagentView()`.
- Extend `placeSubagentView()`'s update type and preserve both fields (using `update`, then `previous`, then the spawn tool's `provider` argument as fallback).

**Verify**

```sh
pnpm test tests/component/subagent.spec.tsx
```

## Task 6 — Resume button, terminal command, and panel state (web)

**Files**

- `agentry-web/src/ui/chat/SubagentCard.tsx`
- `agentry-web/src/preview/store.ts`
- `agentry-web/src/ui/preview/PreviewPanel.tsx`
- `agentry-web/src/ui/terminal/Terminal.tsx`
- `agentry-web/tests/unit/preview-store.spec.ts` (new)
- `agentry-web/tests/component/subagent.spec.tsx`
- `agentry-web/tests/component/terminal.spec.tsx`

**Test first**

1. `tests/unit/preview-store.spec.ts`: `openTerminal(initialState(), 'claude --resume <uuid>')` creates terminal `t1` with that `initialCommand` and activates it; `openTerminal(initialState())` leaves `initialCommand` undefined.
2. `tests/component/subagent.spec.tsx`: mock `usePreviewPanel()` with an `openTerminal` spy. Assert:
   - a closed Claude Code card with a valid UUID shows `Resume in terminal`; clicking calls `openTerminal('claude --resume <uuid>')`;
   - an active card, a card without `transcript_id`, a non-Claude card, and a card with a non-UUID transcript show no button.
3. `tests/component/terminal.spec.tsx`: with `initialCommand="claude --resume <uuid>"`, opening the shell and emitting the first SSE `open` calls `api.terminalInput('env_1', 'term_1', 'claude --resume <uuid>\r')`; a second `open` (reconnect reset) does not send it again. Existing tests without `initialCommand` must remain unchanged.

**Implement**

- In `SubagentCard.tsx`, import `CommandLineIcon` from `@heroicons/react/24/outline`. Add an `IconButton` labelled/tooltipped `Resume in terminal` beside Save as agent / Open in panel. Tooltip must mention the sandbox user may be asked to sign in. Show it only when:
  - `view.provider === 'claude-code'`;
  - `view.transcriptId` matches `/^[0-9a-f-]{36}$/i`;
  - the run is not `in_progress` or `queued`.
  On click call `panel.openTerminal(\`claude --resume ${view.transcriptId}\`)`. Include no token, path or `CLAUDE_CONFIG_DIR`.
- In `preview/store.ts`, change terminal entries to `{ key: string; title: string; initialCommand?: string }`; change `openTerminal(s, initialCommand?)`; change `PanelActions.openTerminal(command?: string)`. In `PreviewPanelProvider`, wire `openTerminal: (command) => setState(s => openTerminal(s, command))`. Update the no-op default for consistency.
- Audit every `actions.openTerminal` caller: `StartPage`'s `onOpen` and the `New terminal` `IconButton` must wrap as `() => actions.openTerminal()` so the click event is never passed as the command.
- In `PreviewPanel.tsx`, pass `initialCommand={t.initialCommand}` to `<Terminal />`.
- In `Terminal.tsx`, add `initialCommand?: string` prop. Send one `api.terminalInput(environmentId, terminalId, initialCommand + '\r')` on the first SSE `open` event for a terminal run; keep the existing reset-on-reconnect behavior and do not resend on later `open` events. Define the input sender before the `open` listener or move the listener after `flush()` so the send is ordered with typed keystrokes. Clear the "sent" flag on `start()`/`stop()` for a new shell.

**Verify**

```sh
pnpm test tests/unit/preview-store.spec.ts tests/component/subagent.spec.tsx tests/component/terminal.spec.tsx
pnpm typecheck
```

## Task 7 — Changelogs, verification and review

**Files**

- `dsh-agents-api/CHANGELOG.md`
- `agentry-web/CHANGELOG.md`

**Implement**

- Add a dated `2026-11-29` bullet to each changelog: Claude Code helper cards show bounded live tool steps and messages; completed/failed/cancelled runs with a transcript offer a best-effort `claude --resume` terminal shortcut. No schema change, no credential change.
- Stage only files from this plan. Check `git diff --check` in both repos. Commit in logical chunks if desired; do not merge or push.

**Verification gates**

- API focused tests and typecheck from the commands above pass.
- Web focused tests and typecheck from the commands above pass.
- No full API suite run is required; its unrelated failures are out of scope.
- No `:3080` restart, no `.env` or credential edits, no DSH edits.

**Review**

Dispatch a review subagent/Claude Code review over the two diffs with the approved spec in context. Ask specifically about:

- token leakage into steps, items, resources, logs, terminal command or terminal environment;
- duplicate/lost stream items and recorder ordering;
- unbounded growth or malformed stdout handling;
- terminal command injection and click-event leakage;
- ownership/caching regressions in `/subagents` routes;
- scope creep into dirty unrelated web files.

Address real findings, re-run the focused commands, then report. Do not merge or push.

## Manual check left for later

After a separate deployment/restart of the API and a sandbox chat where the agent delegates to Claude Code: confirm the card fills with tool steps during the run, survives reload, and the resume button opens a Terminal where `claude --resume <id>` finds the transcript (signing in as the sandbox user if prompted). This is not part of implementation and does not restart the shared dev API.

## Self-review of this plan

- Covers the whole approved spec: stdout tap, bounded steps, persistence shim, recorder dedupe, final-answer suppression, `transcript_id`, resume button, one-shot terminal command, tests, changelogs and review.
- Adds no new route, renderer, schema migration, dependency or credential path.
- Uses existing `OAISessionItem` shapes and existing subagent stream events.
- Uses the existing `tests/claude-code.spec.ts`, `tests/component/subagent.spec.tsx` and `tests/component/terminal.spec.tsx` where their fixtures already exist; new files are limited to pure units.
- Preserves the user's constraints: focused tests, Claude Code review, no dev API restart, no merge/push, no credential changes, no AI attribution.
