# T3 Code and ACP: notes for Agentry (2026-12-20)

Source: `/home/mffaiz/code/reference/t3code` (MIT). Read: `apps/server/src/provider/`, `packages/provider-acp-registry`, `apps/web/src/components/chat` (provider status banner, model picker, mention matching, approval actions) and `components/settings`.

## What T3 does

- **Providers are instances.** Claude, Codex, Antigravity and an "ACP Registry" driver are all providers with an instance id, settings (executable override, auth method, source `registry` or `local`) and a status (`ready`, `warning`, `error`, `disabled`, with `installed` and `auth.status`). An ACP agent is picked from the official ACP Registry by id, or run from a local command.
- **Installed vs not installed is a first-class state.** The server probes each provider; the UI shows "Not installed" in settings, a status banner above the composer for a provider that is not ready (dismissible, keyed on status + auth + message so it comes back only when something changes), and a welcome flow that offers "install" or "sign in" when the provider can do it (`setup.canInstall`, `setup.canAuthenticate`).
- **Mentions are for models, not tools.** `@` lists models of providers that are "picker ready" (installed, enabled, available); unavailable or legacy models are skipped, ranked by name. Each row carries the provider name and icon.
- **Approvals for ACP agents** use the same card as every provider: Approve, Decline, Cancel, "Always allow this session", plus provider-supplied options (with a warning tooltip) in an overflow menu; some can be remembered per project (needs a settings-write scope).
- ACP sessions are listed and managed (resume, list) in a settings section.

## What we borrowed

- Installed / Not installed as the only state of an ACP tool (it brings its own login), and no Connect button when there is nothing to connect.
- Only ready tools in the `@` menu: a not-installed ACP tool is left out (we keep a signed-out Claude Code or Codex listed with its reason, as before).
- Install command shown only when the server provides one (`install_command`, with Copy), echoing `setup.canInstall`; the API sends none yet.
- Approvals: already the same shape as ours (level, Always allow, card on the chat); nothing new needed.

## What we skipped

- The ACP Registry catalogue and "add any agent by id" (Agentry has a fixed table in `acp-agents.ts`; one line to add a tool).
- Provider instances (several accounts of one tool), status banners above the composer, the welcome/installer flow, per-project remembered approvals, model-per-provider pickers (ACP model choice is not built in the API yet), session management UI.
- Kanban and sandbox runs for ACP tools: T3 runs everything locally; ours run ACP on This computer only, so Kanban assignee, the Kanban chips and "switch tool at limit" leave ACP tools out.
