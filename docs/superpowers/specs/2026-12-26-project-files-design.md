# Project instructions and files

Date: 2026-12-26. Status: built 2026-12-27, with the changes under "As built".

## Intent

A project should help its chats, not only group them. Today a project holds a name, a default agent, a sandbox and skills. Without a sandbox its chats share nothing: the person explains the same thing in every chat and adds the same file again.

After this, a person writes the instructions once and adds the files once, and every chat in the project has them. Each chat still works in its own folder.

## Goals

- Instructions: one text per project, given to every chat in it.
- Files: added once, readable by every chat in it, with or without a sandbox.
- A result of one chat can be put in the project's files, so the next chat can use it.
- One page per project: message box, chats, instructions, files, skills.
- Same on a server and in the desktop app, on a computer and on a phone.

## Not in this work

- Project memory (Agentry writing down by itself what it learned). Later, on top of this.
- Search by meaning over many files. The agent lists, searches and reads.
- Sharing a project with other people.
- Projects for bots: a bot's chats have no project.

## What must not happen

- A chat changes or deletes a project file without the person knowing.
- A file of one project is read by a chat of another through Agentry's own routes or tools.
- Text inside a project file is treated as an order. Instructions are the person's words; files are material.

## Approaches

1. **Copy the files into each chat's folder.** Simple, works with every agent. But a file changed later is old in earlier chats, and ten chats keep ten copies.
2. **One folder per project that its chats read, and a separate step to save into it (chosen).** One copy, always the newest, and nothing is overwritten by accident. A sandbox gets a read-only copy, as skills do today.
3. **One shared working folder for all chats.** What a project with a sandbox does today. Two chats running together overwrite each other, so it stays a choice, not the default.

## How it works

### Instructions

- `instructions` on the project, up to 20,000 characters. Empty means none.
- They come after the agent's own instructions, under the heading of the project's name. When they conflict, the project's win: they are closer to the task.
- Read again for each turn: a change, or moving the chat to another project, counts from the next message.
- Agentry's own agents get them in the system prompt. Claude Code gets them with `--append-system-prompt`, Codex in `developer_instructions`, other agents (OpenCode, Gemini and so on) in front of the task.
- An agent on another server (LangGraph, CrewAI) does not get them. The project page says so when such an agent is the project's default.

### Files

- Stored by the API at `<files root>/<owner>/projects/<project id>/`, one flat list, names unique. The database keeps name, size, type, when, and who added it (the person or a chat).
- Limits: 25 MB a file (today's upload limit), 200 files and 500 MB a project.
- Each chat is told the folder's path and the names with sizes (at most 100 names, then "and N more"). Contents are not put in the prompt; the agent opens what it needs.
- In a sandbox chat, files are copied in at the same path, owned by root so the agent can read and not change them. Before a turn only new, changed and removed files are sent.
- Without a sandbox, the chat's fence already stops writes outside its own folder.
- With "Full access" on, a chat has no fence and could write there. The API checks size and checksum before a turn and shows a file changed outside it as changed.

### Putting a result in the project

- On a file card in a chat: an icon, **Add to project**. Only in a chat that has a project.
- For the agent: one tool, `project_file_save(path, name?)`. It is offered only in a project's chat. It follows the chat's approval level: Ask asks, the other levels do not.
- A name that is taken: the person is asked "Replace <name>?"; the agent must say `replace: true`, and that always asks except with Full access.

### The page

`/projects/[id]`. The sidebar's arrow opens and closes the list of chats, as now; the name opens the page.

- Left: name, message box (a new chat here), the project's chats.
- Right: Instructions (text, pencil to edit), Files (list, plus to add, drop to add, download, delete), Skills (what the Skills dialog has now).
- Phone: tabs Chats, Instructions, Files, Skills under the message box.
- Edit project (name, default agent, sandbox) stays a dialog, opened from the page's menu. The Skills item of the sidebar menu goes.
- The project's name in a chat's header opens the page.

### Life of the files

- Archive: kept; the chats cannot be started, the page can be read.
- Delete: files go with the project. The dialog says how many.
- Move bots to a server and back up: files go along (`move/out.ts`, `move/in.ts`).
- Storage page: counted as Project files.

## Checked in DSH first

- `workspace/workspace` keeps a list of project folders and their sessions. It holds no instructions and no files, and is tied to one folder on the machine; Agentry's projects belong to an owner and need no folder.
- `context/agent-instructions` reads `AGENTS.md` files from the working folder. It keeps working as now. It cannot carry project instructions, because a chat without a sandbox has an empty folder of its own.
- The system prompt sections (`dsh-system-prompt`), the file tools, the fence (`dsh-sandbox-local`) and the Office tools (`tool-document`) are used as they are.

## As built

- The folder is `<workspaces>/<owner>/<project id>/` and is the only truth; there is no table, so the page does not say who added a file.
- In a sandbox the copy is at `/project-files/<project id>`, so it is the same path from a Windows server too.
- The page does not say yet that an agent on another server does not get the instructions (`docs/backlog.md`).

## Steps

1. API: instructions, for every kind of agent.
2. API: files: store, routes, reading in chats with and without a sandbox.
3. API: `project_file_save`, move, storage.
4. Web: project page, on a computer and a phone.
5. Web: Add to project on file cards, header link.

Each step has tests for what matters: another owner gets 404, a chat of another project does not get the files, a taken name is not replaced silently, a sandbox copy follows changes. At the end a live check with a fake model and one with Claude Code.
