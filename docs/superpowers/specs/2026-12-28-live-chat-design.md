# A chat that is live and calm

2026-12-28. Asked for by the user, with Claude Code's desktop app as the example. Built the same day in the web app and the API; it works in the browser, the desktop app and bot chats.

## What was wrong

- With Claude Code as the brain, a chat said "thinking" for minutes: its words and steps were shown late or not at all.
- A chat stopped being live and only a reload helped: a connection can die without an error (sleep, a changed network, a proxy), and nothing noticed.
- The header was high, and the plan of an agent was hidden in the steps.

## Checked in DSH first

- To-dos: DSH has them (`packages/todo`), the profile loads them, and the panel reads them. Claude Code (`TodoWrite`, `TaskCreate`) and Codex (`update_plan`) say theirs in their steps; `src/chat/todos.ts` reads all three.
- Goals: DSH has `packages/goal`, a goal that a chat works towards until it is met. The ticked list in Claude Code's app is a to-do list and not that. Goals are not loaded in Agentry (backlog).
- Pictures of tools: DSH keeps those of its own tools. An outside agent's tools run outside DSH, so the API keeps them (`src/coding/step-pictures.ts`).

## How it is now

- **Words as they are written.** The API sends `agent.session.writing`; `WritingNow` shows it until the step is saved.
- **Always live.** The API sends a sign of life every 15 seconds. After 40 seconds without one (17 when the person comes back to the page), the page connects again from the last event it has. Requests that never answer end after 60 seconds.
- **What an agent says stays, what it does is one quiet line** ("Edited release.html, read 4 files"), with the last three pictures at its end. Press the line for the steps. "Always show steps" still opens them all.
- **A new message is added at the end, about 70% down the screen**, and the answer grows below it (the owner's change of 2026-12-28; it stood near the top before).
- **About this chat**, the panel at the right: where it works, the ticked to-dos, helpers, changed files. On a phone it is in the ⋯ menu.
- **One low header.** Chat and Trajectory are icons of their own, not used anywhere else.
