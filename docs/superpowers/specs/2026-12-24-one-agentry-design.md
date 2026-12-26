# One Agentry (design, 2026-12-24)

Part 1 of "One Agentry, and add-ons that bring tools and workflow nodes", approved by the user on 2026-12-24.
Parts still to build are listed in `docs/backlog.md` (One Agentry and add-ons).

## Intent

Ask Agentry and the crowned Agentry bot are two assistants with the same tools and separate chats. The user wants one:
the same memory, model and brain in the drawer, in Bot mode and in Telegram.

## Changed while building (user, 2026-12-24)

"Even though it is a bot, its tools should differ when used as a bot and when used as an agent; should it become a bot or
stay separate?" Decision: one bot, two places. The Ask Agentry button has an ongoing chat of its own (`Room.place = 'app'`)
with the tools to set up the app; Bot mode and channels have the assistant's tools. Name, memory, model, brain and
approvals are shared. This replaces "one chat continues drawer, Bot mode, Telegram": now one chat continues between Bot
mode and Telegram, and memory connects it to the button's. Reasons: a session's tools are fixed when it starts, all tools
in one chat cost more on every message and blur the choice, and two separate assistants would forget what the other knows.
The built-in `agentry` agent stays for new chats and workflow steps.

| Tools | Button (`app`) | Bot mode, channels |
|---|---|---|
| Projects, saved agents, sandboxes, Library, saved app tools | yes | look up only |
| Departments, moving and pausing bots | no | yes |
| Apps, schedules, new bot, delegate, web, reading files, questions | yes | yes |

Part 2 adds to each side: workflows and cards behind the button; its own computer's shell and files in Bot mode.

## Goals

- With bots on, the Ask Agentry drawer shows the crowned bot's latest chat of the button (New chat starts another).
- Each message sent from the drawer says which page it was sent from, so "this workflow" has a meaning.
- Bot chats take files, in the drawer and in Bot mode.
- A Telegram (or other channel) account paired with Agentry or with a bot talks in that bot's chat, not in a session of its own.
- With bots off, the drawer keeps working as the plain built-in agent.

## Not goals (now)

New tools for Agentry (part 2), add-ons (part 3), Tracepage's own add-ons (part 4), moving old Ask Agentry chats into the bot.
Old ones stay readable in the chat list.

## Checked in DSH first

DSH has attachments (already used by `AttachmentIngest`) and sessions, but no bots, rooms or side assistant. Files in bot chats
reuse `AttachmentIngest` and `attachFiles`; nothing is rebuilt.

## Approaches

1. **The drawer shows the bot's room (chosen).** One transcript, one memory. The bot chat gets a compact form; Shell passes it in,
   so shared code still imports nothing from bots.
2. Give the built-in agent memory and keep two chats: two histories stay, so it is not one assistant.
3. Copy lines between the two chats: duplicates and ordering problems.

## How it works

- `POST /v1/rooms/{id}/messages` takes `{ text, files?, page? }`. `files` are staged file ids; `page` is `{ path, title? }`.
  The line stores what it carried (`files` with name, type and size; `page`). A line may have files and no words.
- The turn gets the files through the same `attachFiles` as ordinary chats. The page goes before the text as one bracketed
  sentence, cleaned (one line, no brackets, at most 300 characters of path and 120 of title), as background and not as a request.
- A queued line that carries files runs as its own turn, so files stay with their words and the ten-file limit holds.
- A bot whose brain is Claude Code, Codex or another agent gets the files copied into the workspace and named in its task.
  A bot that runs outside Agentry refuses files with 400 `model_takes_no_files`, as chats do.
- Channels: a binding with no agent, the built-in Agentry or a bot uses that bot's latest chat. The answer is sent when the
  turn ends. `/new` starts a new chat of that bot. Plain saved agents keep a session of their own.

## Left to the builder

The compact chat's exact layout; the words of the page chip.
