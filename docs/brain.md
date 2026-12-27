# Brain: what belongs to Agentry and what belongs to the agent

A brain is who thinks for a chat, agent or bot: Agentry's own loop (a model through the API), or an agent that runs as a program (Claude Code, Codex, Gemini, OpenCode, Hermes, Pi, any ACP agent). The two are kept apart on purpose. The Agentry API stays in the middle in both cases: the browser talks to the web app, the web app to the API, the API stores the chat and, for an agent, starts the program and relays what it does.

| | Agentry's own loop | An agent as the brain |
|---|---|---|
| Who thinks | the model you pick (DeepSeek and others) | the agent's own model and login (its subscription or key) |
| Instructions, persona | Agentry's agent record | the agent's own files (`CLAUDE.md`, `AGENTS.md`) |
| Tools, presets, apps, connectors | Agentry's tool groups, Apps, connectors | the agent's own tools and MCP set-up; Claude Code as the brain on This computer also gets the chat's Agentry tools and apps as an MCP server `agentry` (2026-12-21; Codex and ACP agents not yet) |
| Skills | Agentry skills | the agent's own |
| Self-learning, "what it remembers" | Agentry's notes and skill proposals, told to new chats | Agentry keeps learning notes; a bot hands them to its agent with the first task. The agent's own memory stays its own |
| Approvals | Agentry's levels (Ask, Auto-accept edits, Full access) | the agent's permission requests become Agentry approvals (Claude Code and the ACP agents; Codex works inside its own sandbox and does not ask); the write fence still applies |
| Browser | the chat's browser | Claude Code on This computer uses the chat's browser over its control channel; Codex and the ACP agents that take HTTP MCP servers (Gemini CLI, OpenCode) through a one-run relay on 127.0.0.1; in a sandbox, Claude Code and Codex get the sandbox's browser (on a Desktop the Chromium on the screen) (2026-12-21). Gemini CLI and OpenCode do not run in sandboxes |
| Routines, delegation to sub-agents | Agentry's | not used for that brain |
| Chat history, files, workspace folder, Stop, resume | Agentry stores them | Agentry stores them (the run is saved with its steps and changed files) |
| Name, avatar, profile, status, unread | Agentry | Agentry |

**On a server, Claude Code is more than this table says** (2026-12-27, the plugin `@agentry/brains`): it answers in the chat itself, of a chat, a saved agent or a bot (`in_chat: true` in `GET /agents/coding-tools`). It then gets Agentry's instructions with every message, and the tools, presets, apps, connectors, skills, notes and other bots that the agent or bot has, next to its own tools. Nothing of a bot's settings is greyed. The table still holds for the desktop app and for the other agents.

In the UI: a bot's details grey what its agent brain does not get (Tools and Apps unless the bridge applies, Skills: "Not with <agent>"; Subagents: "<agent>'s own"). Nothing is deleted: switch back and they apply again. It is chosen with two pickers side by side (`src/ui/agents/BrainPickers.tsx`): **Brain** (who answers: Agentry, an agent, an external agent; one row each) and **Model** (only what that brain offers, its default first, by name when the brain says it). No Model picker while the default is followed or when the brain offers no choice. Another brain starts on its default model. Models of Claude Code, Codex and the other agents are read from the program itself, without a prompt (`POST /agents/coding-tools/{tool}/models`); when that fails the reason shows and a saved model stays. Where it is chosen: the Default brain row (Settings, Plugins, Connect agents), the first-run Brain step on the desktop, a bot's details, a saved agent's form (both with "Follow my default"), and the composer: a new chat offers Agentry and the external agents, an existing chat Agentry and the agents. A chat with a saved agent uses that agent's brain and model before the default.

A bot's learned notes are handed to its agent brain as background facts with the first task of the agent's session in that chat (one block, never instructions). Not built yet (backlog): notes for a plain chat's brain; the bridge for Codex and ACP agents, and Skills and the built-in tool switches for any agent.

## External agents (2026-12-22)

A third kind: an agent you run yourself (LangGraph, CrewAI, …), which the API lists in `GET /agents/harnesses` with `kind: 'agent'`. A chat, bot, saved agent or the default says so with `runs_on` (its id) and `model` (one of its own models, or null), never together with `brain`. `src/coding/brain.ts` holds both kinds as one `Brain`; `brainFields()` gives the update that chooses one and clears the other.

- It brings everything itself: instructions, tools, apps, skills, memory, approvals, reasoning effort and subagents are off ("Not with <agent>"), and files cannot be attached.
- A chat keeps the agent it started with. A bot can change; its open chat stays with the old one, a new chat takes the change.
- New chats and bots that chose nothing follow an external default. A saved agent does not, so its form has no "Follow my default" while the default is one of these. Document, slides and site drafts and links that prefill a message start on Agentry.
- It takes no Kanban cards and no workflow steps.
- The Agents page lists these agents after the saved ones. Opening one (`/agents?external=<id>`) reads `GET /agents/external/{provider}/{agent_id}/inside` and draws its graph or crew (`src/agents/picture.ts` places the nodes, `src/ui/agents/AgentPicture.tsx` draws them). The API gets it from the agent's plugin; every text in it is the author's and is shown as plain text. `/?runs_on=<id>` is a new chat with that agent as the Brain.
- "Edit in Agent dock" shows when the plugin gives a page address: the one in `AGENT_DOCK_PAGE_URL`, else the service's own when it runs on the same computer, and then only in a browser on that computer (`editPage` in `src/agents/external.ts`).
