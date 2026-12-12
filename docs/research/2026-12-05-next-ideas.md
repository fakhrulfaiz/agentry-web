# Next ideas (2026-12-05)

Ideas from the 2026-12-05 conversation that are not being built yet. Linked from `docs/backlog.md` ("Next ideas").
Building now (plan `docs/superpowers/plans/2026-12-05-mini-apps-overview-presence.md`): mini apps in chat, the Overview
page, bot presence in the roster.

## Visible features (seen in the first minutes)

- [ ] **Replay what the bot did**: after a task, a short video or timelapse of the bot's desktop screen with the steps
  marked ("opened site → signed in → downloaded report"), scrubbable like the browser recordings. Trust and demos. M.
- [ ] **Usage page with charts**: tokens and cost per day, per bot/agent, per model, with a cap you can set. This is the
  visible part of backlog "From the OpenMausBot comparison" items 1–2. M.
- [ ] **Talk to your bot**: mic in the composer (speech in) and Read aloud on replies. S–M.

## Usage, limits, backup model: built in, no LiteLLM (decided 2026-12-05)

OpenMausBot builds this into its own server (usage ledger, day/month caps per server and per bot, Pause, retry on a
backup model) and does not use LiteLLM. We do the same: the API already records tokens per step and knows the owner,
agent, bot and chat of each call. (1) a usage table, one row per model call, estimated cost from a price list (M);
(2) limits checked before each turn and scheduled run, Pause for agents (M); (3) backup model when the call fails
before any output, with a line in chat (S–M). LiteLLM only makes sense later for many providers behind one address or
per-key billing for customers; it could sit in front without changing these.

## Standalone services (own repo, usable without Agentry, connected to it)

Rule of thumb: use an active, permissively licensed project as it is (its own container, called over its API); fork
almost never; build our own when it is under about a week or is what makes Agentry different (Vault, approvals, bots,
the screen). Check each license and activity before adopting (listed from memory, not checked).

| Idea | Existing projects | Call |
|---|---|---|
| MCP hub: runs `npx`/`uvx`/Docker MCP servers in containers, one URL each, keys from the Vault, only allowed tools | ToolHive, MetaMCP, Docker MCP Gateway, IBM ContextForge | Use one (ToolHive or MetaMCP); keep the Vault and allow-list on our side. Covers backlog "paste an MCP server" and "Big MCP servers". |
| Hosting (publish what a bot built) | Coolify, Dokploy, CapRover | Our own small static host + adapters to Netlify/Cloudflare/Coolify. See backlog OpenMausBot item 12. |
| Browser service: browsers with saved sign-ins per agent, CDP, recordings | Steel Browser; Browserless (license limits commercial use) | Build small: a saved profile per bot on the desktop we already run. Covers backlog item 13. |
| Evals: replay saved chats/tasks against a new model, prompt or skill and score them | Langfuse, Promptfoo, Inspect AI | Use one, Langfuse first (send traces, score there). |
| Laptop connector: your computer connects out so chats can run there | frp, rathole, Tailscale | Build our own (speaks Agentry's protocol; envd + an outbound link), or document Tailscale. Backlog item 16. |

## agentry-sandbox upgrades

- [ ] **Faster desktops**: a small warm pool and pre-pulled browsers so the first start is not ~1 minute; later pause and
  resume with memory (CRIU) so a desktop comes back as it was. M, then L.
- [ ] **Saved browser profile per bot**: a volume that survives desktop resets, so bots stay signed in. S–M.
- [ ] **Desktop recordings**: MP4 of the bot's screen, played back like browser recordings (feeds "Replay" above). M.
- [ ] **Stronger isolation**: gVisor (`runsc`) as a runtime option (S); later Firecracker, Daytona or Modal as places
  (Daytona is AGPL: run it as a place, never embed). L.
- [ ] **Network control**: per-sandbox allowed sites from the UI, and a log of what it reached. M.
- [ ] **Metrics and audit log** (spec `2026-11-26-sandbox-next-design.md`). M.
- [ ] **Use outside Agentry**: a CLI, Python and TypeScript SDKs, the screen ticket for standalone noVNC, maybe an
  E2B-compatible API so E2B code works against it. M each.
