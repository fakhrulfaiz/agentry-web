# A powerful Agentry (part 2 of One Agentry and add-ons)

Built 2026-12-24 in the API and the web app. Works in the desktop app and on a server.

## What it is for

One Agentry that can do the work, not only talk about it: behind the Ask Agentry button it builds and runs workflows and puts work on the board; in Bot mode and Telegram it has a computer with a shell and files. It learns in both. The owner can change its settings, as for any bot.

## Decisions

- **Tools belong to a place.** The button sets the app up (projects, agents, bots, sandboxes, workflows, cards). Bot mode works on Agentry's computer (shell, files, documents, publishing). Remembering, learning and recalling earlier chats are in both. The same bot, memory, model and approvals everywhere.
- **One tool stands for a family.** `agentry_workflows`, `agentry_kanban` and `agentry_bots` cost about 200 to 400 tokens each. Called with nothing, one lists its tools and their arguments; called with `tool` and `arguments`, it runs one through the same REST route the app uses, as the owner. The tool list never changes inside a chat, so the cached start of the prompt stays valid.
- **Asking first.** Whatever is not a read asks, with a plain sentence ("Run the workflow "Invoice check""). "Always allow" is kept per inner tool (`tool:agentry_workflows.run_workflow`), never for the whole family.
- **Never its own limits.** `agentry_bots` cannot change approval levels or the Always allowed list, of itself or another bot.
- **Every bot can have them.** The families are the tool groups Workflows and Kanban board, and part of Bot departments and settings. Off for other agents and bots until switched on.
- **Its settings are the owner's.** Computer, approvals, screen recording, tools, apps, add-ons, skills and subagents can be changed. Name, instructions and greeting stay fixed. A newer Agentry keeps what was chosen.
- **Add-ons.** Agentry in Bot mode has every add-on that is on until the owner picks. `mcp_servers` is `null` until then; `[]` means none.

## Approaches

1. **All tools loaded always.** Simple; about 30 more tools in every prompt.
2. **Tools that appear when asked for.** Small at first, but the tool list changes inside a chat and the cached prompt is lost each time.
3. **One tool per family (chosen).** Small and stable; costs one extra call to see the list.

## Checked in DSH first

- DSH has no loading of tools on demand. Its program transport (PTC) lets a model write code that calls tools; it needs every tool declared and does not make the list smaller.
- DSH's `tools/pre-execute` gate and approval cards are used as they are.
- DSH fills `{{name}}` in prompt text and refuses the chat on any other `{{…}}`. Workflows are full of `{{Step.field}}`, so text written by a person or a model is now added with DSH's `interpolate: false`.

## Not checked

A real model choosing between these tools; Telegram; the Windows app. What was left out is in `docs/backlog.md`, "Left from A powerful Agentry".
