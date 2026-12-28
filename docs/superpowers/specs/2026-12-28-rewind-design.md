# Rewind a chat

Agreed with the user 2026-12-28. Edit and Retry under a message of yours really go back: what came after it is taken back from the agent's memory and folded away on the page, and the files can go back with it. Web, phone and desktop; chats and bots.

## Checked in DSH first

- DSH 0.4 can replace a part of what the model sees without touching the log: a `user/message` with `surfaceOp: { op: 'replace', startSeq, endSeq }` and `sourceEventSeqs` naming every replaced surface node (`packages/core/session/src/surface.ts`; compaction does this in `compaction-basic/src/region.ts`). We use that.
- DSH also names a session origin `rewind` (a child session that takes its archived source's place), but no code in 0.4.0-rc.1 makes one. A new session id would break bot rooms, schedules, Kanban links, sandboxes and Undo's records here, so we rewind in place.
- Community plugins (`SiriLee/dsh-rewind`, `Anionex/dsh-turn-rewind`) do the same on DSH's own page; they know neither our API, nor sandboxes, nor bots. Ideas only, no code taken.
- `dsh-cli-agents` already starts a fresh session when the last message it answered is gone from the conversation (`src/messages.ts`, `asked()` returns undefined). Nothing to build for Claude Code as brain; test it.

## What the person sees

1. **Edit** opens the editor in the message, as today. The rows below turn grey (they stay readable).
2. When answers from here on changed files, a switch under the text: **Put 4 files back**, on by default. A chevron opens the list of names. If a file changed again after the answers, Send first asks with the dialog of Undo.
3. **Send**: the grey rows fold into one quiet line, **3 messages taken back**, which opens to read them (no actions inside). The new message follows. **Cancel** or Escape: nothing happened.
4. **Retry** does the same with the same text at once. When files changed since, it opens the editor instead, so the person sees the switch.
5. Attachments of the edited message stay with it.
6. Hidden while the chat works, as today.
7. Undo on an older answer, when only later answers changed the same files: the dialog says **Later answers changed these files too** and offers **Undo all 3 answers**. Changes by anybody else: the dialog of today.

No explaining text beyond this. One line where it cannot be done: "This part was summarised, so the chat cannot go back there."

## How it works

**Wire (additive).**
- `GET /agents/sessions/{id}/rewind?item_id=` → `{ object, item_id, messages, files: [{path, display, added, deleted}], total, can_restore, reason }`. `reason`: null or `summarised`, `turn_running`, `not_supported`.
- `agent.session.input.message` takes `rewind: { item_id, restore_files, force }`. Refusals before anything changed: 409 `turn_running`, `message_summarised`, `rewind_unsupported`, `files_changed` (with `files`), and the spending limit as for any message.
- Items taken back carry `taken_back: true` in lists and snapshots; the stream gets `agent.session.rewound { session_id, item_id, turn_ids }`. An older client shows the chat as before.

**Order in the API, under one lock per chat:** everything that can refuse, then the files, then the marker, then the message. A failure after the files were put back is reported and leaves the chat as it was; the files show as undone.

**The marker** is one `user/message` with a source kind of our own that replaces the surface from the chosen message's own node (never the context before it: system prompt, instructions, skills) to the last node. Its text is one short sentence for the model that messages were taken back here. When files were left as they are, the new message carries a flagged block (`agentryHeard`) that the files may still hold changes from what was taken back. Context that plugins inject later in the taken-back range must come again, as it does after a compaction: test with the skills catalog, project instructions and the canvas note.

**Taken back everywhere:** the projector marks the items, and everything that reads a chat's items leaves marked ones out: canvas and apps, deliverables, tasks and todos, the canvas note, chat titles, learning, compaction. Search still finds them. Usage still counts them. Rewinding twice, and to a message before an earlier rewind, works.

**Bots:** a room keeps its own lines; the lines from the chosen one on get the same mark.

**Files of several answers** (in `changes-recorder.ts`): the files of all recorded answers in the range that are not undone, from the state before the first one that touched each. A conflict is a file that is not now as the last answer left it, or that changed between two of the answers. All or nothing, as Undo. Answers without a copy: their files are not in the count.

**Not supported:** outside agents (LangGraph, CrewAI and others on a server keep their own memory): Edit and Retry send a new message, as today. A subagent's own chat.

## Not in this step

Bringing the taken-back part back into the agent's memory; picking single files; rewinding from the Trajectory view.

## Tests

API: rewind to first, middle and last message on DSH's real loop with a fake model that prints what it was sent; twice; after compaction (refused); while running (refused); with files, with a conflict, without files; a brain gets a fresh session with what is left; reload from the log gives the same items. Web: Edit, grey rows, Cancel, switch, Retry with and without files, the folded line, a bot room.
