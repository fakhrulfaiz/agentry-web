# Claude Code helper steps in the subagent card — design

Date: 2026-11-29
Status: Draft (approach and follow-up decisions chosen; awaiting design approval)

## Intent

When a chat delegates work to Claude Code, the helper card should show what Claude Code actually did — its tool calls, their outputs, and its intermediate messages — while the run is happening and after it ends. It should also offer a way to continue the same run locally with `claude --resume` in the chat's Terminal tab.

This closes the P1 gap recorded in `AGENTS.md`. It is not a new helper or a new chat surface: the existing card, item reducers, tool cards and terminal are reused.

## What exists today

- `dsh-agents-api/src/claude-code/runs.ts` models an external run as one synthetic subagent with one turn. `runItems()` returns exactly two items: the handed-off task (`user`) and, once finished, the final answer (`assistant`).
- `dsh-agents-api/src/claude-code/service.ts` writes the run twice, at start and completion, and emits `agent.session.subagent.created/updated/item.done/closed` events. The two writes are the reason there are no intermediate steps.
- `agentry-web/src/ui/chat/SubagentCard.tsx` already renders a subagent's items through the same message/reasoning/tool views as the main chat; `applyItems()` in `agentry-web/src/chat/reducer.ts` understands `function_call`, `function_call_output`, reasoning and messages. No new renderer is needed if steps arrive as those item types.
- The note's stated transcript source is currently wrong: DSH's Claude Code provider starts the SDK with `persistSession: false` (`/home/mffaiz/code/dsh-pinned/packages/subagent/subagent-claude-code/src/run.ts:330`). The SDK docs say that disables writes to `~/.claude/projects/` and makes the session non-resumable. The wrapper in `dsh-agents-api/src/sandbox/claude-code.ts` also cannot use DSH's `handle.id` as the transcript filename: DSH mints its own UUID and the CLI mints another.

## Goals

- Tool calls and tool outputs from the Claude Code run appear in the helper card as normal tool items, live while the run is active.
- Intermediate Claude Code assistant text appears as normal assistant items, bounded in size.
- The same items are available after a reload through the existing `/sessions/{id}/subagents/{id}/items` route.
- A finished, failed or cancelled run whose CLI actually started has a button that opens a sandbox Terminal with `claude --resume <claude-session-id>` ready to run. Resume is best-effort: if the sandbox user is not signed in, Claude Code asks them to sign in; the one-shot OAuth token is not put in the terminal.
- No changes to DSH source, no new BFF proxy routes, no credential changes.

## Non-goals

- Claude Code's `thinking` blocks are not shown in this slice. They are large, noisy, and not needed for "what did it do".
- Image/base64 tool results are not reconstructed as images. Outputs are text and bounded.
- No live view of a currently running `claude --resume` session; the Terminal button is a shortcut, not takeover.
- No scraping of `~/.claude/projects/**/*.jsonl` for step data. CLI persistence is re-enabled only for the resume shortcut.
- No changes to the shared dev API on port 3080 as part of this work.

## Anti-goals

- Re-emitting the task, final answer or already-seen steps on every recorder write.
- Letting a step write grow the `external_runs` row without bound.
- Exposing the OAuth token, `CLAUDE_CONFIG_DIR`, or an absolute sandbox path to the browser. A session id is enough for the resume command.

## Constraints

- All browser-visible data continues to come from the BFF over the existing session routes. The browser never sees a credential.
- Existing Agentry ownership checks stay authoritative: `external_runs` rows are already keyed by `(owner_id, session_id)`; the subagent routes already call `requireSession` first.
- Use the existing `OAISessionItem` shapes and the existing stream event names. Do not introduce a new event type.
- Keep dependencies and versions unchanged; follow the repo StyleX/astryx conventions in the small web change.
- Update `CHANGELOG.md` in both repos with a dated bullet when the behavior lands. Commit as `fakhrulfaiz <fakhrulfaiz2003@gmail.com>` with no AI attribution.

## Approaches considered

1. **Transcript after completion.** Strip `--no-session-persistence`, inject a known `--session-id`, then after the run read the sandbox JSONL and turn its records into items. Closest to the original note and durable, but gives no live steps without a polling reader. Claude transcripts contain multi-line and base64-heavy records, so parsing is fragile; the resume requirement still needs the same argv shim.
2. **Tap the SDK stdout stream (chosen).** In the existing `shim.subprocess.spawn` wrapper, tee the CLI's stdout, parse its newline-delimited SDK messages as they arrive, and hand bounded steps to the run recorder. Steps appear live, the item shapes are already understood by the web app, and no filesystem walk is needed. The same shim strips `--no-session-persistence` and injects a known session id so `claude --resume` works. Cost: coupling to the SDK's stdout JSON envelope; mitigated by a small parser with fixtures and by leaving DSH untouched.
3. **Both stream tap and transcript parsing.** Most complete, but duplicates work: the stream already contains every step needed for the card, and the transcript is then only used for resume. Rejected as unnecessary scope.

The user chose approach 2, including the small persistence change for the resume shortcut.

## Decisions after builder check

- **Resume auth.** Best-effort, as the user chose: show the shortcut when a transcript exists, and let Claude Code ask the sandbox user to sign in if needed. Do not inject the one-shot token into the terminal environment or command. The CLI's documented `--resume <id>` search covers the current project, its worktrees and then every other project on the machine, so the terminal's cwd does not need to match the helper run's cwd.
- **Final text.** Assistant text is emitted as a live `message` step. When the `result` arrives and the raw final answer is already present as the last message step, do **not** emit a second `item_<run_id>_answer` item; if the run had an install note, add that note as its own bounded message step instead. If the answer is not a duplicate, keep the existing answer item. This avoids a duplicate in both the live stream and the persisted projection.
- **Resume eligibility.** `transcript_id` is set only when the CLI was actually spawned. Preflight failures (missing CLI, install failure, no sign-in) happen before the spawn and have no button. Timed-out and cancelled runs have a transcript id and show the button: the transcript may be partial, which is still useful to resume. The button is hidden while the run is active.

## Design (decided parts)

### API — `dsh-agents-api`

1. **Step model.** Add a bounded `ClaudeCodeStep[]` to `ExternalRun`, with a discriminated shape in `src/claude-code/runs.ts`:
   - `tool_call`: `{ id, kind: 'tool_call', name, arguments, at }`
   - `tool_output`: `{ id, kind: 'tool_output', call_id, output, failed?, at }`
   - `message`: `{ id, kind: 'message', text, at }`
   - Add `transcript_id?: string` for the CLI session id used by `--resume`; set it only once the CLI spawn happens, so preflight failures never advertise a resume shortcut.
   IDs are deterministic (`item_<run_id>_step_<n>`) so streamed `item.done` frames and a later items read produce the same keys.
2. **Step parser.** Add a small module (e.g. `src/claude-code/stdout-steps.ts`) that consumes stdout text incrementally:
   - Buffer partial lines; JSON.parse one complete line at a time; ignore unparseable/non-message lines.
   - From `assistant` messages: emit `tool_use` blocks as `tool_call` steps and `text` blocks as `message` steps.
   - From `user` messages: emit `tool_result` blocks as `tool_output` steps keyed by `tool_use_id`.
   - Ignore `system` and `result` messages as steps: DSH already records the final answer, and the `result` is used only to suppress a duplicate answer item (see above).
   - Cap at 200 steps, 8 KiB per output/text, and 256 KiB total. Truncate with a visible `… (truncated)` marker; drop steps beyond the cap.
3. **Stdout tap and persistence shim.** In `src/sandbox/claude-code.ts`:
   - In `shim.subprocess.spawn`, wrap the returned `stdout` in a `PassThrough` so DSH's SDK receives the original bytes while the parser observes the same stream. The wrapper is used only for the Claude CLI spawn, not for the preflight shell calls.
   - Generate one `randomUUID()` per run, remove `--no-session-persistence` from `argv`, and add `--session-id=<uuid>` unless the SDK already supplied one. Store the id in the per-run `runs` map, set `ExternalRun.transcript_id` there, and keep that id on every recorded version of the run. This is the point where a transcript becomes possible, so it is also the only source of resume eligibility.
   - On each parsed step, append it to the in-memory run and call `host.record(owner, nextRun)`. On completion/failure, record the final run with its steps. If parsing throws, log and continue; never fail the Claude run because of telemetry.
4. **Recorder dedupe.** In `src/claude-code/service.ts`, change `ExternalRunRecorder.record()` to compute the ids of items already present in the stored run and emit only new `agent.session.subagent.item.done` frames. Keep the existing `created`/terminal `updated`/`closed` behavior. This prevents the task and answer being re-emitted when a step arrives.
5. **Item projection.** Extend `runItems()` to interleave the bounded steps between the task and the final answer:
   - `tool_call` → `function_call` with `arguments` as a JSON string, `call_id: step.id`, `status: completed` when the matching output exists, else `in_progress`.
   - `tool_output` → `function_call_output` with the matching `call_id`, `output`, and `status: failed` when `failed` is set.
   - `message` → `assistant` item with `output_text`.
   - On completion, if the raw final answer is already the last `message` step's text, skip the separate `item_<run_id>_answer` item. If an install note was prepended, add it as its own bounded message step instead. Otherwise keep the existing answer item. This prevents duplication in both the live stream and the stored projection.
6. **Subagent resource.** Add optional `transcript_id?: string` to `OAISubagent` (`src/types.ts`) and set it in `runResource()` for runs that have one. This is the only new wire field; the web builds the command from it.

### Web — `agentry-web`

1. **Items need no new UI.** `SubagentCard`'s `Activity` continues to render the items from `SubagentItems`/the items route. Tool items use the existing `ToolCard`; assistant text uses the existing `Message`. The companion panel's subagent tab uses the same `SubagentTranscript`.
2. **Resume button.** In `SubagentCard`, show a small icon button (`Resume in terminal`) for Claude Code helpers with `transcript_id` once the run is not active. Its tooltip says that the sandbox user may be asked to sign in. Clicking calls `openTerminal(`claude --resume ${transcriptId}`)` from `usePreviewPanel()`; no token is included.
3. **Terminal command.** Extend `src/preview/store.ts` so a terminal tab can carry one optional `initialCommand`; `openTerminal(command?)` stores it on the new tab. In `src/ui/preview/PreviewPanel.tsx`, pass it to `<Terminal initialCommand={t.initialCommand} />`. In `src/ui/terminal/Terminal.tsx`, after the PTY reaches `open`, write the command plus a carriage return exactly once per terminal run. The user can edit the line before pressing Enter if the command prop is written but not submitted; the design chooses to submit it automatically because that is the shortcut being asked for.
4. **Types.** Add `transcript_id?: string` to `OAIAgentSubagent` in `src/api/types.ts` to match the API.

### Storage and ownership

No schema change: `external_runs.body` is a JSONB column and the new fields live inside it. Read/write stay behind `ExternalRunCollection.put/list`, which are owner-scoped. A step write is a normal `put` of the same row id; there is no separate steps table and no global/null-owner row.

### Security

- The injected `--session-id` is a UUID generated by the API, not model-supplied. The web builds `claude --resume <id>` from that value; quote it or validate `/^[0-9a-f-]{36}$/i` before writing to the terminal.
- The token is still passed only as `CLAUDE_CODE_OAUTH_TOKEN` on the one CLI process. It is never added to a step, item, subagent resource, log line, terminal command or terminal environment. Per the user's choice, resume is best-effort: the sandbox user signs in interactively if Claude Code asks.
- Step outputs are bounded before storage and before streaming. Tool results can contain whatever the Claude Code job read; treat them exactly like the existing final answer, which is already owner-scoped.

## Tests

API:
- `tests/claude-code-steps.spec.ts`: the parser turns a fixture of SDK stdout lines into ordered bounded steps; tolerates partial lines, non-message lines and malformed JSON; caps output and step count.
- `tests/claude-code-runs.spec.ts`: `runItems()` interleaves steps, pairs `function_call`/`function_call_output`, avoids duplicating the final answer (including when an install note was prepended), and keeps stable ids across projections.
- `tests/claude-code-service.spec.ts`: successive `record()` calls emit each item once; terminal `updated`/`closed` behavior is unchanged.
- `tests/sandbox-claude-code.spec.ts`: the spawn shim strips `--no-session-persistence`, injects a UUID session id and sets `transcript_id`, still forwards stdout bytes to DSH, and hands parsed steps to the recorder; a parse failure does not reject the run. Preflight failures leave `transcript_id` absent.

Web:
- `tests/component/subagent-card.spec.tsx`: a Claude Code card with step items renders tool calls; the resume button appears only for non-active runs with `transcript_id` and calls `openTerminal` with the expected command; preflight failures and active runs have no button.
- `tests/component/terminal.spec.tsx` (or extend an existing terminal test): `initialCommand` is written once after the shell opens.
- `pnpm typecheck` and the full Vitest suite; `pnpm test:e2e` is unchanged unless a new mock fixture is added.

Manual check (not part of implementation): one sandbox chat where the agent delegates to Claude Code; the card fills with tool steps during the run, survives reload, and the resume button opens a Terminal whose `claude --resume <id>` finds the transcript.

## Builder latitude

The builder check left no consequential unanswered questions. The implementer may still choose:

- Exact function names and file layout for the parser within `src/claude-code/`; the design prefers a separate module for testability.
- Icon and tooltip wording for the resume button, following the existing `SubagentCard` icon buttons, provided the tooltip mentions that sign-in may be needed.

The wrapper handles both cases for `--session-id`: if the SDK already supplied one, keep it; otherwise inject the generated UUID.

## Size

M: API parser/shim/recorder/run projection plus a small web change to the terminal command path and tests. No dependency changes and no new route.
