# Kanban board for agents — design

Status: awaiting approval (2026-12-12). Backlog item: "Kanban board for agents" (idea 2026-11-29).

## Intent and why

A standing board where you drop tasks, assign each to a saved agent, and watch agents pick them up and finish them, like Hermes Desktop's Kanban ("JIRA for AI agents"). It differs from one-off delegation: cards are durable, can depend on each other, can be blocked and resumed, and keep a record of every attempt. You supervise from one page instead of juggling chats.

## Goals

- Cards with title, body, priority, assignee (a saved agent), dependencies (parents), comments.
- Hermes statuses: triage, todo, scheduled, ready, running, blocked, review, done, archived.
- A dispatcher that starts a chat for the assigned agent when a card is `ready`, and moves the card on when the chat ends or the agent reports back.
- Run history per card, each run linked to its chat.
- A web board: columns, drag and drop (only moves the backend allows), card drawer, Nudge dispatcher.
- A user guide `docs/kanban.md` following Hermes' tutorial (create, chain, assign, nudge, answer a blocked card, review).

## Non-goals

- Several boards per user, tenants, bulk actions, attachments, Gantt, orchestration pill (later).
- Bot-specific behaviour: the board is generic (see AGENTS.md "Agents and bots stay loosely coupled").
- Live event stream in v1: the board polls like Hermes' desktop (6 s, visible tab) and refetches after each action.

## Anti-goals

A to-do list that never runs anything; a board that lives only in the web server (breaks "API is the product"); agents that can silently overwrite each other's card changes.

## Approaches considered

1. **Board in the Agentry API, dispatcher there too (chosen, option A).** Faithful; agents can later reach it with tools; web is one client.
2. Board in the web server: smaller, but only works while the web server runs and agents never see it.
3. Web-only manual board: a to-do list with a Run button.

Within option 1 the user chose to **reuse DSH where it fits**. Finding: DSH's `agent-team` task board has only four statuses (`pending`, `in_progress`, `completed`, `deleted`) and lives in one Lead session's log, so its state machine cannot be the board. What we reuse is the **dependency-graph validation** (missing / duplicate / cycle, `task-graph.ts`) and its **compare-and-set revision** pattern. Statuses, storage, owner scoping and the dispatcher are Agentry's own (Postgres, owner-scoped like schedules).

## Design

**API (`dsh-agents-api`)**, owner-scoped `/v1/agents/kanban/...`:
- Tables: card (id, owner, title, body, priority, status, assignee agent id, revision, scheduled_at, timestamps), link (parent, child), comment, run (card, session id, started, ended, outcome, summary).
- State machine copies Hermes' rules: `done`→complete(summary); `blocked`→block(reason); `scheduled`→schedule; `ready` refused while any parent is not `done` (409 names the parent); `running` only by the dispatcher; reopening a parent demotes stale `ready` children to `todo`; completing the last parent promotes children `todo`→`ready`. Updates carry `revision` (409 on a stale one).
- Dispatcher: in-process tick (default 60 s) plus `POST …/dispatch`. For each `ready` card with an assignee: claim it (`running`), create a session for the agent with the card as the first message (title, body, parent summaries, comments), record a run. When the session ends with no report: card goes to `review`. Crash recovery at startup reclaims `running` cards whose session is gone. A spawn-failure limit (3) auto-blocks a card.
- Agent reporting (v1): a small tool set mounted on card sessions only — complete, block, comment — so an agent can finish or ask for help. Create/link tools later.
- Triage: `specify` (one-shot rewrite into goal / approach / acceptance, then `todo`) is v1; AI decompose into child cards is later.

**Web (`agentry-web`)**: new `Kanban` page in the sidebar (`app/(app)/kanban`), `src/kanban/` helpers and types, `src/ui/kanban/` components (generic; no bot imports): columns with counts, `EntityCard`-style cards, drawer (body, assignee picker over saved agents, parents, comments with compose, run history with "Open chat", actions by status), new-card dialog via `FormDialog`, Nudge dispatcher. Allow-list entries for the BFF proxy; client methods in `src/api/client.ts`; CHANGELOG entry.

## Constraints

Owner scoping, CSRF and proxy allow-list as for schedules; no credentials in the browser; no explanatory copy in the UI (only errors, destructive effects, warnings); astryx components only; tests only where they protect real behaviour (state machine, dependency promotion, dispatcher claim, drag validity).

## Left to the builder

Table layout and migration names, exact tool names, tick implementation, card ordering inside a column, empty-state wording, whether `review` is entered by the agent (request review) in v1 or only by the session ending.

## Build order (for the plan)

1. API: schema, state machine, REST, tests. 2. API: dispatcher and card-session tools. 3. Web: client, proxy, page, drawer. 4. `docs/kanban.md` guide, CHANGELOG, backlog update.
