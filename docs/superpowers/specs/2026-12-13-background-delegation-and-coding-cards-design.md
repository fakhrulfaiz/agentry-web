# Bots that don't block, and Kanban cards for coding tools

Status: awaiting approval, 2026-12-13. Builds on `2026-12-12-unified-delegation-design.md`, same release. "My call" marks
a choice made by the writer.

## Why

A coding run takes minutes. Today a bot is busy until it ends and new messages queue. On the Kanban board, coding only
happens through an agent that spends its own model's tokens passing the work on, and sending a card back starts over.

## Goals

- You keep talking to a bot while work it handed over is running, and the result arrives by itself.
- A card can be given straight to Claude Code or Codex, with no other model involved.
- A card sent back with a comment continues the same coding session.

## Non-goals (next release)

Several coding runs at once in one sandbox, a branch per card, bots creating cards, and one tool reviewing another.

## Part 1: bots don't block

### Behaviour

```
You         Have Claude Code add a login page
Wren        Claude Code is on it.
            ┌ Claude Code · Add a login page · 1m 12s · Stop ┐
You         Meanwhile, what's on my calendar?
Wren        Two meetings: …
            Claude Code · 4 files · 6m
Wren        The login page is ready. It added …
```

- The bot's turn ends once it has answered, even if work is still running. The chat is free.
- When the work ends, the bot gets the result, writes a new message, and it counts as unread like any other.
- If you write while the bot is reporting, your message waits for that one answer, as today.
- This covers helpers, saved agents and coding tools, and also **asking another bot**, which waits today (my call).
- The bot list shows the bot as working while anything it handed over is running.
- **Stop** in the chat stops the bot's current answer. **Stop** on the card stops that run. Deleting the chat stops both.
- A run that fails or is stopped is reported once. After an API restart the card shows "Interrupted" with Continue.
- Two results that arrive together become one message when the bot answers them in one turn.

### How

`RoomTurns` stops waiting for open delegations and stores the turn at the first idle. While a chat has open delegations,
it listens to that session. A turn the room did not start (the result waking the bot) is taken as a follow-up: it holds
the same lock as a normal turn, is stored with the same code (text, files, apps, approvals), and replies to the message
that started the work. Listening ends when nothing is open and the session is idle.

Bot targets change from waiting (`delivery: 'caller'`) to `'parent'`; the bot's prompt changes with it. A bot that was
itself asked by a bot still waits for its own work before it answers.

Ordinary chats already work this way. Kanban cards keep waiting, because a card is finished only when its work is.

## Part 2: cards for coding tools

### Behaviour

- **Assignee** lists agents, then "Coding tools" with the signed-in ones. Choosing one shows **Sandbox**, which is
  required before the card can be Ready.
- The dispatcher starts the tool directly with the card's title, details, finished parents and your comments. No chat
  model is called.
- It runs when that sandbox is free. If a chat or another card is using it, the card stays in Ready with "Waiting for
  Test sandbox". That is not a failure.

| The run ends with | The card |
|---|---|
| An answer | Review, with the answer as its summary and the changed files |
| Plan limit, or not signed in | Blocked, with the reason and the reset time when known |
| Stopped by you | Blocked, "Stopped" |
| API restart | Ready; the next run continues the same session |
| Another failure | Ready again; Blocked after three in a row, as today |

- A coding card never moves to Done by itself: you check it (my call).
- **Send back** (Review and Blocked): write what to change. The comment is saved, the card goes to Ready, and the next run
  continues the same session with only the new comments. If the sandbox was reset, a new session starts with the whole
  card, and the run says so.
- Changing the tool or the sandbox starts a new session.
- **Done** suggests the last answer's first paragraph as the summary, for cards that depend on it.
- Each run keeps its chat, where the steps are and where you can go on with `@`.

```
┌ Add a login page ───────────────┐
│ [logo] Claude Code · Test sandbox │
│ 4 files +120 −8 · 6m              │
└───────────────────────────────────┘

Drawer, in Review:
  Result      The login page is at /login. Tests pass.
              4 files +120 −8                 Open chat
  What should change?  [                              ]
                              [Send back]  [Done]
```

Send back is also there for agents' cards; their next run starts a new chat with the comments, as Ready does today.

### How

- A card gains `coding: { tool, environment_id } | null`, exclusive with `assignee`. A run gains `external_run_id`,
  `changes` and `failure`. Cards are one JSON record, so there is no table change.
- The card's chat is a session in that sandbox with `kanban_card` metadata. The run starts through `startDirect()`, so
  locks, sign-in, skills, usage and Stop are the same as for `@`.
- `#claim` treats a sandbox as the thing that is busy for coding cards, and the agent for agents' cards.
- Coding cards are on the Chat mode board only; Bot mode's board stays for bots.

## Approaches

- **Bots.** Chosen: end the turn and take the waking turn as a new message. Rejected: letting your messages start a second
  session while the first waits, because the bot would not know what the other session is doing.
- **Cards.** Chosen: the tool runs the card directly. Rejected: a hidden agent that only passes the card on, because it
  costs tokens and can change the task.

## Checks

Automated: a message sent while work runs is answered before the result; the late result is stored once, in order, with
its files; two results at once; stop, delete and restart while work runs; card outcomes per the table; a busy sandbox is
not a failure; Send back continues with only the new comments; a changed tool starts fresh.

Live, in new chats: the example in Part 1, and a card that is done, sent back and done again.

## Order and size

1. Bots don't block (API, small web change): 1 to 2 days. 2. Coding cards (API, then web): about 2 days.
