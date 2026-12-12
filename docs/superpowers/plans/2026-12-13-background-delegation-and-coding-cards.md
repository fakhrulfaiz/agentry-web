# Background Delegation and Coding Cards Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A bot's chat stays free while work it handed over runs and the result arrives as a new message; Kanban cards can be given straight to a coding tool and sent back into the same session.

**Architecture:** `RoomTurns` ends a turn at the first idle and follows the session while delegations are open, storing the turn that the result starts as a new bot line under the same room lock. The Kanban dispatcher gains a second kind of work, a coding card, started through the existing `startDirect()`.

**Tech Stack:** TypeScript, Vitest (API `~/code/dsh-agents-api`); Next.js, astryx, Vitest (WEB `~/code/agentry-web`).

**Spec:** `docs/superpowers/specs/2026-12-13-background-delegation-and-coding-cards-design.md`

Branch `feat/unified-delegation` in both repos, after the Codex task.

## Global Constraints

- Never add `Co-Authored-By` or any AI attribution. Commit as `fakhrulfaiz <fakhrulfaiz2003@gmail.com>`.
- Coding and Kanban code imports nothing from bot modules.
- API: routes and wire types change together with `openapi/agentry.yaml`; every behaviour change updates `CHANGELOG.md` in its repo.
- WEB: astryx components, no explanatory copy, every state in words.
- One coding run per sandbox. Coding cards never move to Done by themselves.
- Tests protect real behaviour only; no large suites.

## Review Focus

1. You send a message in the same moment the result wakes the bot: both get answered, nothing is stored twice or lost (Task 1).
2. Stop pressed while the bot writes the late result: no half line appears later (Task 1).
3. The result wakes the bot after the API restarted: no listener exists then; the chat must not stay "working" (Task 1).
4. A card is moved, edited or deleted while its run goes on: the late result must not overwrite the owner's move (Task 2).
5. The sandbox of a card was deleted: the card is Blocked with that reason, not retried (Task 2).

---

### Task 1: Bot chats follow delegated work (API)

**Files:**
- Create: `src/room-followups.ts`; test `tests/room-followups.spec.ts`
- Modify: `src/room-turns.ts`, `src/mount-bot-relay.ts`, `src/bot-contacts.ts`, `src/agentry-bot.ts` (and its revision), `src/gateway.ts`, `CHANGELOG.md`
- Update: `tests/room-turns.spec.ts` (the test "a bot turn stays open until its delegation ends" now expects two lines)

**Interfaces (produces):**

```ts
// room-followups.ts
export interface FollowUpDeps {
  subscribe(sessionId: string, listener: (event: RoomTurnEvent) => void): () => void
  open: Pick<OpenDelegations, 'isOpen' | 'onIdle'>
  /** Take the room's lock and store what this turn says; resolves when stored. */
  capture(chat: FollowedChat, firstEvent: RoomTurnEvent): Promise<void>
  /** Nothing is open any more and the session is idle. */
  finished(chat: FollowedChat): void
}
export interface FollowedChat { owner: OwnerId; roomId: string; botId: string; sessionId: string; replyTo: string; generation: number }
export class RoomFollowUps {
  follow(chat: FollowedChat): void      // idempotent per session; a later replyTo replaces the earlier
  isFollowing(sessionId: string): boolean
  stop(sessionId: string): void
  dispose(): void
}
```

Rules:
- `#waitForTurn` settles at the first idle with no open approval; it no longer looks at open delegations. The turn cap goes back to `maxTurnMs`.
- After storing a turn, `#runNow` calls `follow()` when `open.isOpen(sessionId)`. Room `busy` becomes false; the bot's presence stays `working` while followed.
- A turn starts a follow-up only when the session begins a turn the room did not send (`agent.session.turn.created` or the first item of a new turn, while no `#runNow` holds the session). It is captured with the same collector as a normal turn (text, apps, deliveries, approvals) and stored with `#storeTurn`.
- A user message that arrives during a capture queues and is dispatched after it. A capture that begins while a user turn holds the lock folds into that turn: the session runs them as one or in sequence, and each turn id is stored once.
- `cancel()` ends a capture without storing it and keeps following while work is open.
- Deleting the room or the bot stops following and stops the open runs.
- The result of a direct `@` run is stored by `RoomDirect` and wakes nobody: it never causes a follow-up.
- Bot targets start with `delivery: 'parent'` for a chat and return `{ id }`; a bot asked by a bot (delegation depth 1 or more) keeps waiting. The prompts say: "Say who is on it and end your turn; the result comes back to you by itself. Then tell the user what it found."

- [ ] **Step 1: Write the failing tests**

```ts
it('ends the turn while work runs, answers a message meanwhile, then stores the result', …)
// lines in order: 'On it' , user 'what is next?', 'Two meetings', 'The page is ready'
it('stores a follow-up once, with its files and approvals', …)
it('two results in one turn make one line', …)
it('a message sent as the result arrives is answered, and no turn is stored twice', …)
it('Stop during a follow-up stores nothing and the next result still arrives', …)
it('presence is working while followed, available after, and after a restart', …)
it('a direct @ run makes no follow-up', …)
it('asking another bot does not hold the chat; a bot asked by a bot still waits', …)
it('deleting the chat stops the run', …)
```

- [ ] **Step 2:** Run `pnpm vitest run tests/room-followups.spec.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement.** On startup set the presence of bots left `working` with no live session to `available`, if that is not already done.
- [ ] **Step 4:** Run `pnpm vitest run tests/room-followups.spec.ts tests/room-turns.spec.ts tests/delegation.spec.ts tests/delegation-coding.spec.ts && pnpm typecheck`. Expected: PASS apart from the known typecheck error.
- [ ] **Step 5:** Commit `feat: bot chats stay free while delegated work runs`.

### Task 2: Coding cards (API)

**Files:**
- Create: `src/kanban/coding.ts`; test `tests/kanban-coding.spec.ts`
- Modify: `src/kanban/card.ts`, `dispatcher.ts`, `machine.ts`, `src/gateway/kanban.ts`, `src/gateway.ts`, `openapi/agentry.yaml`, `CHANGELOG.md`

**Interfaces (produces):**

```ts
// card.ts
export interface CardCoding { tool: CodingToolId; environment_id: string }
// KanbanCard gains: coding: CardCoding | null; waiting_for: string | null   (sandbox name while Ready and its sandbox is busy)
// KanbanRun gains:  external_run_id?: string; changes?: ChangedFile[]; failure?: string; sent_back?: boolean
// coding.ts
export interface CodingCardResult { status: 'completed' | 'failed' | 'cancelled' | 'interrupted'; answer: string; failure?: string; reason?: string; changes: ChangedFile[] }
export interface CodingCardDeps {
  busy(owner: OwnerId, environmentId: string): Promise<{ busy: boolean; name: string } | undefined>   // undefined: the sandbox is gone
  start(owner: OwnerId, card: KanbanCard, task: string, continueRunId: string | undefined): Promise<{ sessionId: string; runId: string; result: Promise<CodingCardResult> }>
  resultOf(owner: OwnerId, sessionId: string, runId: string): Promise<CodingCardResult | undefined>
}
export function codingTask(card: KanbanCard, parents: readonly KanbanCard[], continuing: boolean): string
export function continuedRun(card: KanbanCard): KanbanRun | undefined
export function settleCoding(cards: readonly KanbanCard[], card: KanbanCard, runId: string, result: CodingCardResult, now: number): KanbanCard[]
```

| Route | Change |
|---|---|
| create, update | accept `coding: { tool, environment_id } \| null`; 400 `coding_and_assignee` when both are set; 400 for an unknown tool or a sandbox that is not the owner's |
| `POST /agents/kanban/cards/{id}/send-back` | `{ text, revision }`: adds the comment and moves Review or Blocked to Ready in one step; 409 `not_waiting` from another column; works for agents' cards too |

Rules:
- `codingTask`: title, details, finished parents, owner comments; no mention of `kanban_*` tools. Continuing: only the owner comments newer than the last run's start.
- `continuedRun`: the last run with an `external_run_id`, unless the tool or sandbox changed since. Changing either clears it.
- The same card chat is reused when continuing, so the steps stay together; a fresh start makes a new chat with `kanban_card` metadata, left out of the chat list like other card chats. Pass a run id so continuing does not depend on "the last run in this chat": extend `DirectInput` with `continueRunId?`.
- Results follow the table in the spec. `limit` and `signed_out` block at once with the reason; `interrupted` goes to Ready without counting a failure; `cancelled` blocks with "Stopped".
- `#claim` skips a coding card whose sandbox is busy (reserved in the runner, or taken by a card claimed in this pass) and sets `waiting_for` once; it clears when the card starts or leaves Ready. `SandboxBusyError` at start does the same and does not count.
- When a coding run ends, dispatch runs again for that owner, so the next card does not wait a minute.
- `reclaim()` for a coding card reads `resultOf` first: a run that finished is settled, an interrupted one goes to Ready.

- [ ] **Step 1: Write the failing tests**

```ts
it('gives the tool the whole card first, and only the new comments when sent back', …)
it('an answer moves the card to review with its summary and files, never to done', …)
it.each([['limit','blocked'],['signed_out','blocked'],['other','ready']])('a %s failure moves the card to %s', …)
it('a busy sandbox keeps the card ready, says which, and counts no failure', …)
it('two cards on one sandbox run one after the other without waiting for the tick', …)
it('a changed tool or sandbox starts a new session', …)
it('a card the owner moved is not changed by the late result', …)
it('a deleted sandbox blocks the card with that reason', …)
it('after a restart the card continues its session', …)
it('refuses coding and assignee together, and another owner\'s sandbox', …)
it('send back works once per revision, for agent cards too', …)
```

- [ ] **Step 2:** Run `pnpm vitest run tests/kanban-coding.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** Run `pnpm vitest run $(ls tests/*kanban*) tests/coding-routes.spec.ts tests/openapi-drift.spec.ts tests/openapi-contract.spec.ts && pnpm typecheck`. Expected: PASS apart from the known error.
- [ ] **Step 5:** Commit `feat: kanban cards for coding tools`.

### Task 3: Web

**Files:**
- Modify: `src/api/types.ts`, `src/api/client.ts`, `src/server/allowlist.ts`, `src/kanban/columns.ts`, `src/kanban/use-kanban.ts`, `src/ui/kanban/CardDialogs.tsx`, `CardDrawer.tsx`, `KanbanBoard.tsx`, `KanbanPage.tsx`, `src/ui/bots/BotRoom.tsx`, `src/ui/bots/room-reducer.ts`, `docs/kanban.md`, `CHANGELOG.md`
- Test: `tests/component/kanban-card-drawer.spec.tsx`, `tests/component/kanban-board.spec.tsx`, `tests/unit/allowlist-kanban.spec.ts`, one bot room test

- [ ] **Step 1: Write the failing tests**

```ts
it('choosing a coding tool asks for a sandbox, and Ready is off until one is chosen', …)
it('saves coding or an agent, never both', …)
it('review shows the result and files, and Send back posts the text and revision', …)
it('Done starts with the first paragraph of the last answer', …)
it('a ready card says which sandbox it waits for', …)
it('a bot chat accepts a message while a coding run is shown running', …)
```

- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3: Implement** the layout in the spec.
  - Assignee Selector: section "Agents", then "Coding tools" with signed-in tools only; a saved tool that is signed out stays shown with "Sign in first". Sandbox Selector lists sandbox environments.
  - Card face: tool logo and name, sandbox name, then time while running or files and time when finished; `waiting_for` as "Waiting for <name>"; the block reason as today.
  - Drawer in Review or Blocked: Result, changed files, Open chat, a "What should change?" field with **Send back**, and **Done** in Review.
  - Filter chips include the coding tools. Bot mode's board and its new-card dialog do not offer them.
  - Bot chat: the running card stays at the bottom, above the composer, while newer messages are added above it; when it ends it becomes the one line above the bot's result.
- [ ] **Step 4:** Run `pnpm test && pnpm typecheck`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: coding cards on the board, and bot chats that stay free`.

### Task 4: Live checks (controller)

- [ ] Restart the API. In new chats: the example from Part 1 of the spec with a temporary bot; a coding card done, sent back and done again; two cards on one sandbox; Stop on a card's run.
- [ ] Look at the board, drawer and bot chat in light and dark, wide and phone.
- [ ] These join the final review and release of the unified delegation plan (its Task 9).
