# Usage, spending limits and Problems (design, 2026-12-05)

Agreed 2026-12-05 (backlog: usage page + limits, built into the API, no LiteLLM; then Problems in the Inbox). Repos:
`dsh-agents-api` (ledger, limits, problems) and `agentry-web` (Usage page, settings, Inbox and Overview). The user tests
it; builders run unit/component tests and typecheck only.

## A. Usage and spending limits

### What exists
- Every turn's token usage reaches the API: `agent.session.turn.completed|failed|cancelled` carry `usage`
  (`OAITokenUsage`: input, cached input, output, reasoning, total), summed from DSH's per-step usage
  (`src/history/projector.ts`). Nothing stores it across sessions; nothing prices it.
- DSH's model catalog (`packages/llm/llm-pi-ai/src/catalog.ts`, via the pinned packages, read-only) knows a price per
  model (`ModelCost`: input, output, cacheRead, cacheWrite, USD per million tokens) for many models; DeepSeek models may
  have none.

### Ledger (API)
- New table `usage_events` (Postgres migration + memory store): `id, owner, at, session_id, turn_id, agent_id,
  bot_id (nullable), model, provider, input_tokens, cached_tokens, output_tokens, reasoning_tokens, cost_usd (nullable),
  source ('chat' | 'bot' | 'schedule' | 'learning' | 'subagent')`. One row per finished turn (completed, failed or
  cancelled, when usage is known), written where the API already sees the turn end (one place, idempotent on
  `turn_id`). Subagent and self-learning model calls are recorded too if they pass through a seam the API owns; if
  not, say so and leave them out (the page says "chat turns only").
- Cost = tokens × price at write time (so later price edits don't rewrite history). Price source in order: the
  owner's override for that model, then the DSH catalog, else null ("no price": tokens still counted; the page shows
  "—" and a "Set a price" link).
- Owner price overrides: `GET/PUT /v1/agents/usage/prices` → `{ data: [{ model, provider, input, output, cached_input,
  source: 'catalog'|'custom'|'none' }] }` for every model the owner has used or configured; PUT `{ model, input,
  output, cached_input }` (USD per million; null clears).
- Read: `GET /v1/agents/usage?from=&to=&group=day|model|agent|bot|session` → `{ object:'list', from, to, total:
  { cost_usd, input_tokens, output_tokens, cached_tokens, turns, unpriced_turns }, data: [{ key, label, cost_usd,
  input_tokens, output_tokens, cached_tokens, turns }] }`. Default range: this calendar month in the owner's time
  zone if known, else UTC. Owner-scoped. Keep rows 400 days.

### Limits (API)
- `GET/PUT /v1/agents/usage/limits` → `{ daily_usd, monthly_usd, per_bot: { [bot_id]: { daily_usd } },
  per_agent: { [agent_id]: { daily_usd } }, warn_at: 0.8 }` (null = no limit).
- Checked **before a turn starts** (new message, scheduled run, bot wake, channel message). Over a limit the turn is
  not started: the API answers `429` with code `usage_limit_reached` and a message naming the limit ("Daily limit of
  $5.00 reached; resets at midnight" / "Wren's daily limit of $1.00 reached"). A turn already running finishes (no
  mid-turn kill). Unpriced usage does not count toward money limits.
- Scheduled runs and bots refused by a limit become a Problem (see B), kind `limit_reached`, not a silent skip.
- Crossing `warn_at` of a limit once per period creates an Inbox item "You've used 80% of today's limit" (kind
  `limit_warning`, same Problems feed, dismissable).
- Owner can raise or clear a limit at any time; it applies to the next turn.

### Web
- **Usage page** `/usage` (sidebar entry under Overview, or in Settings → Usage if the sidebar is full: pick the one
  that matches the current shell): headline = the answer ("$3.42 this month · $0.61 today"), a daily bar chart for the
  range (astryx chart component if there is one; otherwise simple bars from astryx primitives), then a breakdown table
  with a By model / By bot / By agent switch (cost, tokens in/out, turns), range picker (Today, 7 days, This month,
  Last month). Unpriced models show "—" with "Set a price".
- **Settings → Usage & limits**: daily and monthly limit fields, warn threshold, per-bot limits (list of bots with a
  field each), per-agent limits likewise, and a Prices table (model, source, editable input/output/cached prices).
- **Where limits bite**: the composer shows the 429 message in a Notice with "Change limit" (opens the settings
  section). Bot rooms likewise.

## B. Problems (Inbox and Overview)

### What counts as a problem
| kind | when | actions |
|---|---|---|
| `turn_failed` | a turn ends `failed` (model error, tool crash, provider down) | Retry (re-send the last user input as a new turn), Open chat, Dismiss |
| `stalled` | a session is `running` but has had no event for 10 minutes (config `AGENTRY_STALL_MINUTES`) | Open chat, Stop, Dismiss |
| `waiting_long` | an approval/sign-in/secret request has waited over 2 hours | Open chat, Dismiss (it is also already in Needs you; this only nags once) |
| `schedule_failed` | a scheduled task run failed or was refused (limit, environment down) | Run now, Open task, Dismiss |
| `limit_reached` / `limit_warning` | from A | Change limit, Dismiss |

### API
- Table `problems`: `id, owner, kind, created_at, session_id?, agent_id?, bot_id?, task_id?, title, detail,
  dismissed_at?, resolved_at?`. One open problem per (kind, session or task): a repeat updates it instead of adding.
  Resolved automatically when the cause clears (the session completes a later turn; a stalled session gets an event;
  the task's next run succeeds; the waiting request is answered).
- Detection where the API already sees these events (turn end, scheduler run result, approval bridge); the stall check
  runs on the existing sweep/timer if there is one, else a 60 s interval.
- `GET /v1/agents/problems?state=open|all` → `{ object:'list', data: [{ id, kind, created_at, title, detail,
  session_id, agent_id, bot_id, task_id, actions: ['retry'|'open'|'stop'|'run_now'|'change_limit'|'dismiss'] }] }`;
  `POST /v1/agents/problems/{id}/dismiss`; `POST /v1/agents/problems/{id}/retry` (turn_failed: re-sends the failed
  turn's input as a new turn; schedule_failed: runs the task now). Owner-scoped. SSE: if the API has an owner-level
  event stream the web already uses (Inbox/Needs you), emit `agentry.problem.created|resolved` there; otherwise the web
  polls every 30 s while visible.
- Titles in plain words: "Wren's turn failed: model provider returned 503", "Coder has been working with no progress
  for 12 minutes", "Daily report failed: environment is not running".

### Web
- **Inbox**: a "Problems" group at the top when any are open, each row with the actions above (astryx List/Item rows,
  not cards). Count in the Inbox badge.
- **Inbox filters** (user's ask 2026-12-05, like OpenMausBot's Inbox triage): a row of filter chips at the top of the
  Inbox with counts: **All · Needs you · Problems · Working · Finished · Scheduled**. Needs you = approvals, questions,
  sign-in and secret requests; Problems = B's feed; Working = running chats; Finished = chats that finished (last 7
  days); Scheduled = scheduled task results and failures. Plus a **From** picker (any bot, or Agents for non-bot chats).
  The chosen filter is remembered (like `useViewMode`). An empty filter says so in one line ("Nothing is working right
  now"). Chips with a zero count stay visible but quiet. Generic chip-row filter component goes in `src/ui/shared/`
  (no bot imports) and the AGENTS.md list.
- **Overview**: Needs you includes open problems (after approvals), with the same actions inline; the headline counts
  them ("2 things need you").
- Plain error text, no stack traces; a "Details" disclosure may show the raw error.

## Tests (minimal)
API: ledger row per finished turn with cost from override > catalog > null; usage grouping by day and model; limit
refuses a turn with 429 and the message, running turn untouched; warn once per period; problem created on failed turn
and auto-resolved by a later success; stall detection; dismiss and retry. Web: Usage page renders totals and the
breakdown switch; settings saves limits; Inbox shows a problem with Retry calling the API; allow-list entries.

## Out of scope
Per-user budgets in a team (Agentry is single-owner), invoices, provider billing APIs, cost forecasting.
