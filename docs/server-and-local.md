# What runs on a server and what is local first

2026-12-20. Written from the OpenMausBot comparison (`docs/research/2026-12-05-openmausbot-compare.md`, `2026-12-19-openmausbot-ports.md`), the local edition report (`docs/local-desktop-agentry.md`) and the ACP research (`docs/research/2026-12-20-acp-coding-agents.md`).

## Two starting points

- **OpenMausBot** is a desktop app first. The computer it runs on is the bots' home and it drives the Claude, Codex, Grok, OpenCode and Cursor CLIs on the person's own subscriptions. Its cloud runs that same home on a server: on a MausBot Cloud home every bot turn runs the engine (Claude Code, Codex, ACP agents) inside a bubblewrap box (`~/code/OpenMausBot/docs/bot-box.md`), with the engine's login files in the box's home folder (a Team Cloud binds the team's engine sign-in files instead; the Cloud trial also carries a Claude credit). One person, one dedicated home.
- **Agentry** is a server product first: web, API and sandbox service, signed-in users, every record owned by a user, DSH's loop as the one engine. The desktop app is the second edition of the same code (SQLite instead of Postgres, "This computer" instead of sandboxes).

They are converging, not the same. We do not know how OpenMausBot's cloud squares with Anthropic's terms for subscription logins; ours stays inside the rule in the backlog: never store or pass on another person's Claude sign-in.

## Where things run

| Piece | Server | Local (desktop) | Notes |
|---|---|---|---|
| Chat with the API brain (DSH loop) | yes | yes | same code |
| Agents, bots, Kanban, workflows, schedules, connectors, Vault, artifacts | yes | yes | Postgres on a server, SQLite locally |
| Sandboxes (Docker, E2B, SSH machines) | yes | optional | connect a sandbox service from the desktop app |
| This computer (own folders, terminals, host browser) | no | yes | only meaningful on the person's own machine |
| Claude Code and Codex on a subscription | the owner's own login in their own sandbox only | yes | safest on the person's own machine |
| ACP agents (Gemini CLI, OpenCode, more) | not yet (sandbox runs not built) | yes (spike) | one table entry per agent |
| Users, roles, Keycloak sign-in, usage limits | yes | not needed | |
| Coding tool as a chat's main brain | no | later, desktop first | research section 5 |

## Rules

1. The API brain is the default everywhere and the only brain for multi-user server use.
2. Coding agents run where the person's own login and repos are: the desktop edition first. On a server, a coding tool runs in the owner's sandbox, signed in by the owner in the Terminal for their own use, or on an API key for shared billing.
3. A capability goes in the API (or web) so both editions get it; the desktop shell holds only what the OS forces (rule of 2026-12-19).
4. The desktop app can connect to a server and switch (Servers, built). A hosted server reaches a person's laptop when they share windows and folders of it (Share this computer, or Agentry Link; built 2026-12-25).
5. A hosted per-person box like OpenMausBot's Cloud is possible with our sandboxes (one sandbox per user with their own engine logins) but is not planned until there is a need.
