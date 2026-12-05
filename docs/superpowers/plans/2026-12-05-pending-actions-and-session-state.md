# Pending actions, session state, plan checklist: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One "waiting for you" card with paging, one API read to open a chat, and the to-do list as a checklist in the chat.

**Architecture:** Tasks 1, 2 and 5 are web only and use data the web already holds. Task 3 adds one read route to the API; Task 4 makes the web use it, falling back to today's reads.

**Tech Stack:** Next.js, astryx, StyleX, Vitest (web); the DSH plugin gateway, Vitest (API).

**Spec:** `docs/superpowers/specs/2026-12-05-pending-actions-and-session-state-design.md`

## Global Constraints

- Repos: web `~/code/agentry-web`, API `~/code/dsh-agents-api`. Both on `develop`.
- **No commits.** Both trees hold unrelated uncommitted work, including `CHANGELOG.md` and `openapi/agentry.yaml`. Add to those files, never revert; leave everything uncommitted for the user.
- No existing route, field, event, replay rule or `approval_response` behaviour changes.
- Shared pieces never import from `src/ui/bots` or name bots.
- UI from astryx components (`pnpm exec astryx component <Name>` before use); StyleX only for layout glue.
- Web shell: `export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH`.
- Few tests, only those listed. No e2e run.
- Each task adds a dated CHANGELOG bullet in the repo it changes.

## Review Focus

- Chat open against an older API (`/state` answers 404): history, subagents and approvals still appear (Task 4).
- Answering one of several pauses: the next shows, typed drafts in the others stay (Task 2).
- A turn that ended with a to-do still `in_progress`: no spinner keeps turning (Task 5).
- An approval whose tool call is not in the loaded items: no Details, no crash (Task 1).
- Another owner asking for `/state`: 404, no data (Task 3).

---

### Task 1: One pending-action card

**Files:**
- Create: `src/chat/action-details.ts`, `src/ui/chat/ActionCard.tsx`, `tests/unit/action-details.spec.ts`
- Modify: `src/ui/chat/{ApprovalCard,QuestionCard,SecretRequestCard,Conversation,AskAgentryPanel}.tsx`, `src/ui/bots/BotRoom.tsx` (provider only)

**Interfaces (produces):**
- `actionDetails(action: OAIApprovalAction, items: MessageView[], subagentItems: ReadonlyMap<string, StoredSessionItem[]>): { args?: unknown; subagentName?: string }`
- `ActionDetailsContext`: React context of `(action: OAIApprovalAction) => ReturnType<typeof actionDetails>`, default `() => ({})`, exported from `ActionCard.tsx`.
- `ActionCard({ action, title, code, children }: { action: OAIApprovalAction; title: string; code?: string; children: ReactNode })`

- [ ] **Step 1: Write the failing tests** in `tests/unit/action-details.spec.ts`:
  - root: an action with `call_id: 'c1'` and a `tool` view `{ callId: 'c1', args: { to: 'a@b.com' } }` gives `args` equal to that object, no `subagentName`;
  - subagent: `subagent_id: 'sub1'`, a `subagent` view named `Researcher`, and a `function_call` item with `call_id: 'c2'` in `subagentItems.get('sub1')` gives `subagentName: 'Researcher'` and that call's parsed arguments;
  - no match, or no `call_id`: result `toEqual({})`.
- [ ] **Step 2:** `pnpm test tests/unit/action-details.spec.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement `actionDetails`.** Read subagent items' arguments the way `applyItem` in `src/chat/reducer.ts` reads that item type.
- [ ] **Step 4:** Run again. Expected: PASS.
- [ ] **Step 5: Build `ActionCard`.** `Card` containing a `role="group"` `aria-label={title}` stack: header (`title`; `code ?? action.tool_name` in `Code`; `from <subagentName>` when set), `children`, then a closed `Collapsible` "Details" showing `args` as formatted JSON, omitted when `args` is undefined. Details comes after `children` so first-control focus is unchanged.
- [ ] **Step 6: Move the three cards onto it.** Titles stay `Approval needed`, `Permission needed`, `Question`, `Secret needed` (secret passes the secret name as `code`). Each keeps its `useFocusFirstControl` ref on its own body, its buttons, errors and the skill-install warning.
- [ ] **Step 7: Provide the context** from `state.items` and the subagent items map in `Conversation` (around the whole page, so the side panel's subagent tab gets it), `AskAgentryPanel`, and the per-session component in `BotRoom` (build the map from `state.subagents` as `AskAgentryPanel` does).
- [ ] **Step 8:** `pnpm typecheck && pnpm test`. Expected: PASS. Add the CHANGELOG bullet.

### Task 2: Several pauses as "1 of N"

**Files:**
- Create: `src/ui/chat/PendingActions.tsx`, `tests/component/pending-actions.spec.tsx`
- Modify: `src/ui/chat/{Message,SubagentCard,Conversation,AskAgentryPanel}.tsx`, `src/ui/bots/BotRoom.tsx`, `src/chat/subagent-actions.ts`

**Interfaces:**
- Consumes: `ApprovalCard`, `QuestionCard` (`{ action, answer }`).
- Produces: `PendingActions({ actions, answer }: { actions: OAIApprovalAction[]; answer(actionId: string, a: ActionAnswer): Promise<void> })`; `rootApprovals(items: MessageView[]): OAIApprovalAction[]`.

- [ ] **Step 1: Write the failing tests** (jsdom, `tests/helpers/dom.ts`):
  - one action: no "1 of 1" text and no pager;
  - two actions: shows `1 of 2`; "Next" shows `2 of 2`;
  - type into the first question, Next, Previous: the typed value is still there;
  - rerender without the current action: the remaining one is shown, no pager.
- [ ] **Step 2:** `pnpm test tests/component/pending-actions.spec.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement.** Keep every card mounted (keyed by `action.id`) and hide all but the current one with both the `hidden` attribute and a `display: none` style. Track the current action by id; if it is gone, show the one now at its position, clamped. Pager buttons are labelled `Previous` and `Next`.
- [ ] **Step 4:** Run again. Expected: PASS.
- [ ] **Step 5: Use it.** `Waiting` in `SubagentCard` (keep `data-testid="subagent-actions"`) and `BotRoom` render `PendingActions`. In the main chat and `AskAgentryPanel`: `Message` takes `actions?: OAIApprovalAction[]` and renders `PendingActions` with `actions ?? [action]`; the caller passes `rootApprovals(split.items)` to the first approval row, gives that row the constant key `pending-actions` (so drafts survive the first being answered), and renders nothing for the other approval rows. `function_call` and `environment_connection` rows are unchanged.
- [ ] **Step 6:** `pnpm typecheck && pnpm test`. Expected: PASS. CHANGELOG bullet; add `ActionCard` and `PendingActions` to "Reusable components" in `AGENTS.md`.

### Task 3: `GET /v1/agents/sessions/{id}/state` (API repo)

**Files:**
- Create: `src/session-state.ts`, `tests/gateway-state.spec.ts`
- Modify: `src/gateway.ts` (construct and register beside `jobsApi.routes()`), `src/jobs.ts`, `openapi/agentry.yaml`, `docs/http-api.md`, `CHANGELOG.md`

**Interfaces (produces):** response `200`:
`{ session: OAIAgentSession; items: StoredSessionItem[]; turns: OAITurn[]; subagents: Array<{ subagent: OAISubagent; turns: OAITurn[]; items: StoredSessionItem[] }>; jobs: OAIJob[] }`

- [ ] **Step 1: Write the failing tests**, following the `start()` setup of `tests/gateway-jobs.spec.ts` (it validates responses against the spec):
  - own session with one running job: 200; `session.id` is `sess_a`; `items`, `turns`, `subagents` are arrays; `jobs` equals the `data` of `GET .../jobs`;
  - a session with more than 100 logged items (`FakeSessionQuery`): `items.length` equals the full count;
  - `sess_b` (another owner): 404;
  - a job registry whose `list` throws: 200 with `jobs: []`.
- [ ] **Step 2:** `pnpm test tests/gateway-state.spec.ts`. Expected: FAIL, 404 for the new path.
- [ ] **Step 3: Implement** a `SessionStateApi` with `routes(): Route[]`, shaped like `JobsApi`. Sources, so each part matches its own route:
  - `session`: `sessionRegistry.getOAISession(row.id) ?? sessionFromRow(row)`;
  - `items`, `turns`: one `history.fold(baseOf(row))`, unpaged, oldest first; items through `settleClaudeCodeCalls(await withFileIds(...))`;
  - `subagents`: `subagentRoutes.subagentsOf(row)`, mapping `resource` to `subagent`; `[]` if it throws;
  - `jobs`: move the list-building in `JobsApi.list` into a public `resources(sessionId): OAIJob[]` and call it from both; `[]` if it throws.
- [ ] **Step 4: Document.** OpenAPI path under the same prefix style as `.../jobs`, description starting "Agentry extension."; a row in `docs/http-api.md` marked Extension; CHANGELOG bullet.
- [ ] **Step 5:** `pnpm test tests/gateway-state.spec.ts tests/gateway-jobs.spec.ts tests/openapi-drift.spec.ts tests/openapi-contract.spec.ts`, then the repo's typecheck script. Expected: PASS.

### Task 4: Open a chat with one read (web)

**Files:**
- Modify: `src/api/{client,types}.ts`, `src/server/allowlist.ts`, `src/chat/use-conversation.ts`, `tests/unit/allowlist.spec.ts`, `tests/unit/use-conversation.spec.ts`

**Interfaces:**
- Consumes: Task 3's response.
- Produces: type `OAISessionState` (that shape); `api.sessionState(id: string): Promise<OAISessionState>`.

- [ ] **Step 1: Write the failing tests:**
  - allow-list: `GET agents/sessions/{id}/state` allowed, `POST` not;
  - hook, `/state` answers 200: items and a pending approval appear, and no request goes to `/items`, `/subagents` or `/jobs` on open;
  - hook, `/state` answers 404: `/items` is read and the conversation shows as before;
  - hook, `/state` answers 401: `onSignedOut` is called.
  Make the spec file's default fetch mock answer 404 for `/state`, so the existing tests cover the fallback unchanged.
- [ ] **Step 2:** `pnpm test tests/unit/allowlist.spec.ts tests/unit/use-conversation.spec.ts`. Expected: the new tests FAIL.
- [ ] **Step 3: Add** the allow-list row, type and client method.
- [ ] **Step 4: Use it in the hook, on open only.** One `/state` request replaces the first items, turns, session, subagents and jobs reads: dispatch items, turns, the session snapshot (still through `snapshot()`, so the stale-snapshot rule holds), subagents and jobs, in that order, before the stream is read. Seed `finishedChildren`, `childrenSeen` and the page cache as the separate reads do. On 401 sign out; on 403 do not retry the reads; on any other error, **including 404** (an older API has no such route), run today's path. Stream start and reconnect reads are unchanged. Update the file's header comment.
- [ ] **Step 5:** `pnpm typecheck && pnpm test`. Expected: PASS. CHANGELOG bullet.
- [ ] **Step 6: Measure.** With both dev servers running, open a chat that has subagents with the old and new path; record request count, time to history shown and `/state` response size, and report them to the user.

### Task 5: To-do checklist in the chat

**Files:**
- Modify: `src/chat/todos.ts`, `src/ui/chat/{group-turns.ts,Message.tsx,Conversation.tsx,AskAgentryPanel.tsx}`, `src/ui/shared/StepChecklist.tsx` (key only)
- Create: `tests/unit/todo-checklist.spec.ts`

**Interfaces (produces):**
- `latestTodoCall(items: MessageView[]): { id: string; todos: Todo[] } | null` (`deriveTodos` uses it)
- `todoSteps(todos: Todo[], running: boolean): ChecklistStep[]`
- `groupTurns` option `keepVisible?: ReadonlySet<string>` (view ids never folded)

- [ ] **Step 1: Write the failing tests:**
  - two `todo_write` calls: `latestTodoCall` returns the second's id and list;
  - `todoSteps`: `completed` → `done`, `in_progress` → `active`, `pending` → `todo`; with `running: false`, `in_progress` → `todo`;
  - `groupTurns` with the call's id in `keepVisible` on a finished turn: it comes out as its own `view` entry.
- [ ] **Step 2:** `pnpm test tests/unit/todo-checklist.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the three. Key `StepChecklist` rows by index and label, since two to-dos may share text.
- [ ] **Step 4: Render.** `Message` takes `todos?: ChecklistStep[]` and shows `<StepChecklist label="Plan" steps={todos} />` in place of that tool card. Both chat views pass it to the latest call's row (not when that call failed, and not when the list is empty) and add its id to `keepVisible`. `running` is true while the session is `in_progress` or `requires_action`.
- [ ] **Step 5:** `pnpm typecheck && pnpm test`. Expected: PASS. CHANGELOG bullet.
- [ ] **Step 6: Look at it** in the running app, light and dark: pending-action card, pager, checklist.
