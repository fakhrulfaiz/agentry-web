# Approval levels (design, 2026-12-06)

User's ask: fewer approval prompts, like OpenMausBot and Grok's bot. OpenMausBot has per-bot (and per-thread) modes
Ask / Auto-accept edits / Approve for me / Full access, plus "Always allow" on the approval card (remembered per bot,
capped). We copy the idea, not the code.

## Levels (per agent and per bot; a chat can change its own)
| Level | What asks |
|---|---|
| **Ask** (default, today's behaviour) | every tool that asks today |
| **Auto-accept edits** | file writes/edits in the workspace and reads never ask; commands, apps that write (Composio write slugs), browser/desktop actions still ask |
| **Full access** | nothing asks, except the **always-ask** list below |

Always ask, at every level: secret and sign-in requests, `publish_site` (going public), deleting a sandbox/computer,
spending past a limit (already refused), and anything an admin marks always-ask. No "Approve for me" level (we have
no provider auto-review).

## Always allow
The approval card gets a third button **Always allow** (web and the Telegram notifier). It remembers a key for that
agent or bot: the tool name, or for a command the exact command text in that workspace, or for a Composio action its
slug. Max 50 per agent/bot; listed under the agent's/bot's Access settings with Remove. Not offered for always-ask
items.

## Where it applies
- Agent and bot settings: an **Approvals** setting (three levels with one-line descriptions) and the Always-allow list.
- Composer: a small chip showing the chat's level; changing it affects only this chat.
- Helpers (subagents, delegation) and scheduled runs inherit the chat's level and can never be higher than it.
- Bot chats from Telegram use the bot's level.

## API
`approval_mode: 'ask' | 'edits' | 'full'` and `always_allow: string[]` on agents and bots (create/update/read);
`PUT /v1/agents/sessions/{id}/approval_mode { approval_mode }` (or the session update route if one exists); the
approval decision gains `remember: true` (Always allow). The approval bridge checks level + always-allow before it
asks. Every auto-approved call is still logged in the turn (a quiet "Allowed by Full access" / "Always allowed" line).
