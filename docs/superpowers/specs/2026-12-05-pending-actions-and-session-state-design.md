# Pending actions, session state, plan checklist (design)

Date: 2026-12-05. Status: draft, awaiting approval.
Repos: `agentry-web` (this one) and `dsh-agents-api`.

## Intent

Borrow interaction ideas from AG-UI 1.0 (`~/code/ag-ui`: interrupts, state snapshots, step progress in chat) without adopting its protocol. The user asked for web and API together, with the API staying OpenAI Agents API compatible.

## Goals

1. One consistent "waiting for you" card for every pause.
2. Several waiting pauses shown as one group, "1 of 3".
3. One API read that returns what opening a chat needs.
4. The agent's to-do list visible in the chat as a checklist.

## Non-goals and anti-goals

- No AG-UI wire format or SDK, no CopilotKit.
- No approve-with-edits (DSH approvals answer only allow or reject) and no expiry (no expiry on DSH approval requests).
- No generated UI, response schemas or activity events.
- A failure: any existing route, field, event, replay rule or `approval_response` behaviour changes.
- A failure: shared pieces importing from `src/ui/bots` or naming bots.

## Checked in DSH first

- `dsh-user-approval`: `ApprovalRequestEvent` has `agent`, `toolName`, `callId`, `reason`, `displayReason`, `signal`. Outcomes are allow or reject. Nothing new needed from DSH.
- `packages/client/ui-approval`: DSH's own web approval UI, same two decisions. Not reused: the web uses astryx and reads only the Agentry API.
- `todo_write`: already read by `src/chat/todos.ts`. Reused.
- Session state: not searched for a DSH equivalent. The planner checks `session-query` before writing the route.

## Approaches

- **A, small additions (picked):** keep today's actions; build the card from what the web already receives; add one read route.
- **B, schema-driven:** the API sends a `response_schema` and the web builds controls from it. Rejected: only a few kinds of pause exist.

Change from the proposal in chat: A first included new API fields (`reason`, arguments preview). Neither is needed. `kind` already is the reason, and the web already holds the tool call and its arguments, found by `call_id`. So parts 1, 2 and 4 are web only, and the API work is part 3.

## 1. Pending action card (web)

A shared frame in `src/ui/chat` used by `ApprovalCard`, `QuestionCard` and `SecretRequestCard`:

- header: title (from `kind`, or "Secret needed"), tool name, subagent name when `subagent_id` is set;
- body: the card's own prompt and fields;
- Details (collapsed): the arguments of the tool call matching `call_id`, from the chat's items, or from that subagent's items. Omitted when there is no match. Nothing is shown that tool cards do not already show;
- footer: the card's own buttons and error.

Answering, focus behaviour and the skill-install warning stay as they are. Main chat, subagent cards and bot rooms get it through the existing components. `function_call` and `environment_connection` stay as their one-line "Waiting for…" text.

## 2. Grouped pauses (web)

When one place holds more than one `approval` action, show one at a time with "1 of N", previous and next. One action looks as today, without the pager. A place is the end of the main chat, one subagent card, or a bot room. Each action is still answered separately. Typed but unsent answers survive paging. When an action disappears, the next one shows.

## 3. Session state route (API + web)

`GET /v1/agents/sessions/{id}/state`, marked Extension:

```
{ session, items, turns, subagents: [{ subagent, turns, items }], jobs }
```

- Each part has the same shape and redaction as its existing route; `session.required_actions` includes pending approvals as `GET /sessions/{id}` does. Lists are complete (no paging).
- Owner scoping as for the session (another owner: 404).
- A part that cannot be read for subagents or jobs is returned empty; it does not fail the request.
- API: route table, `openapi/agentry.yaml`, `docs/http-api.md`, CHANGELOG.
- Web: add to the BFF allow-list; `use-conversation` uses it on open. On any error other than sign-out or no access, fall back to today's separate reads (covers an older API).
- The event stream is unchanged, including replay from `Last-Event-ID: 0` and the rule that a stale snapshot never overwrites newer stream state. Reconnects keep today's reads.

Expected gain: fewer requests on open, mostly for chats with many subagents (today two per subagent). Measure before and after; payload size is the main risk.

## 4. Plan checklist in chat (web)

Show the current to-do list as a `StepChecklist` in the conversation, at the latest `todo_write` call of the newest turn that has one, updating in place. Earlier calls render as they do today. The side panel's Plan tab stays. `StepChecklist` is extended only if it cannot show pending, in progress and completed.

## Order and testing

1 and 2, then 3, then 4. Few tests, only for real behaviour: argument lookup for root and subagent actions; paging keeps drafts and survives an answered action; the state route's owner scoping and shapes; the web fallback. Web CHANGELOG for each.

## Left to the builder

Component names and file split, pager control choice, exact checklist placement markup.
