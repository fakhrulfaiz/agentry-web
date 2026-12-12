# Agentry vs OpenMausBot — what we do better, what to improve, what to add

Date: 2026-12-05. Source: OpenMausBot `~/code/OpenMausBot` at `77f41d352` (code, `docs/`, README) and Agentry's three repos.
Ideas only; no code copied. Builds on `2026-11-30-openmausbot-ideas.md` (bot UI, inbox, routines), which this does not repeat.
Everything here applies to agents and bots alike unless it says "bots" (AGENTS.md: they stay loosely coupled).

## The difference that shapes everything

OpenMausBot is a **desktop app**: the computer it runs on is the bots' home, and it drives the Claude, Codex, Grok,
OpenCode and Cursor CLIs with the person's own subscriptions. Its cloud, VPS and phone features exist to reach that home
from elsewhere.

Agentry is a **server product**: web + API + sandbox service, signed-in users, every record owned by a user, an
OpenAI Agents API–compatible API as the product and the web app as one client. So we copy *what the person gets*, not
how OpenMausBot gets there. "This computer" for us means "the Agentry server"; "other computers" are places agents run.

## 1. What we already do better

| Area | Agentry | OpenMausBot |
|---|---|---|
| Multi-user server | Keycloak or API keys, every record owner-scoped, browser never holds a token (BFF + CSRF) | One person per home; teams need their paid Team Cloud |
| An API as the product | Full Agents API (sessions, items, SSE with replay, approvals, schedules, environments) any client can use | A per-bot "send a message, get a reply" endpoint and a local MCP server |
| Sandboxes | Own service: Docker, Docker over SSH, SSH machine, E2B; templates with packages/limits/GPU, egress guard, snapshots (workspace/disk) with download/upload, port preview, terminals | Rented cloud desktops (Boat), a local VM, or one container on your VPS |
| Seeing the work | Trajectory (every step, tokens, time to first token), per-turn file diffs, Office/xlsx preview, jobs with live output, subagent cards | Activity chips and screenshots in the transcript |
| Self-learning | Reviewed notes and skills per agent: diffs, versions, rollback, lock/pin, curator, recall, limits | Plain markdown memory files the bot edits |
| Agents | Library, import from GitHub/gist/paste, export, delegation to saved agents with their own tools and apps | Bot templates and team packages |
| Browser | Live view, take control, agent cursor, recordings with cursor playback | Live screen and "open desktop" |
| Projects | Projects with folders and chats | Channels and departments |

Keep these as the selling points; nothing below should weaken them (in particular: no secrets in the browser, owner scope
on every new record).

## 2. What they do better, and how we would do it our way

Ordered by value for an everyday user. Size: S < half a day, M ≈ a day, L several days, XL a week+.

### 2.1 Settings that scale (M)
They have one settings window: a left list of pages, a search box (`/`) that finds any setting by synonyms, and an
**Advanced mode** switch that hides the technical pages. Pages: Overview, Phone & devices, AI, Bots, Desktops, Vault,
Spending, Import & export, Data, People, Workspaces, Account, App, Appearance.
Ours: `/settings` with General and Channels, Connectors and Plugins elsewhere.
**Ours:** one settings area with a side list (we have `SectionNav`), search across rows, and pages grouped as
*Account* (profile, appearance), *AI* (models, defaults, backup model), *Apps & keys* (connectors, MCP servers, Vault),
*Places* (sandboxes and machines), *Spending*, *Channels*, *Import & export*, *Admin* (only for admins: F2). Advanced mode is
worth copying: most people never need templates, places or limits.

### 2.2 Vault: passwords and keys the agent can use but never sees (L)
Benefit: an agent can sign in to a site or call an API with your key, and the value never enters the chat, the
prompt, the model provider, the logs or the trajectory. Without it people paste keys into chat, where they live forever.
How they do it: `request_credential` shows a card; the value becomes a one-use reference (1 hour) or an owner-only file
in a private folder (24 h) that nothing syncs or exports; every held value is masked in transcripts and logs; saved
website logins (with one-time codes) are filled straight into the bot's browser; 1Password and Bitwarden (also Secrets
Manager, self-hosted Vaultwarden) are linked and read only when a value is used.
**Ours:** do not write a password manager. Reuse our sealed per-owner store (`src/secrets/`, `AGENTRY_SECRETS_KEY`) for
saved secrets, and link Bitwarden/Vaultwarden and 1Password as sources. The part to build is the plumbing: a
secret-request card (approval bridge, generic), handing a value to a sandbox command as an environment variable or file,
login fill in the Playwright browser, and masking every held value in items, SSE frames, logs and the trajectory.
Infisical or HashiCorp Vault fit later for teams (F2).

### 2.3 Spending: usage page, limits and a stop switch (M)
They keep a usage ledger and let the owner cap dollars or tokens per day and month, for the whole server and per bot;
**Pause bot/department** stops all work at once.
We record tokens per step and learning usage, but there are no totals, no limits and no pause for plain agents.
**Ours:** a usage page (tokens and estimated cost per day, per agent/bot, per model, reviewer cost included — already in
the self-learning backlog), limits per owner and per agent checked before each turn and scheduled run (refuse with a clear
notice), and "Pause" for an agent (bots already have one).

### 2.4 Places: "this server", your other computers, private network (L–XL)
They let a person **lend** another computer: the app on that computer connects out to the home and lends folders,
terminal, screen and Chrome; Tailscale makes the home reachable from phones and other computers without opening ports.
We already have places (Docker, Docker over SSH, SSH machine, E2B), but only an admin adds them and users never see them.
**Ours, in steps:**
1. A *Places* settings page for users: what this server offers, which places are online, how many sandboxes each runs.
2. "Add my own machine": a user adds their own SSH machine or Docker host as a private place (owner-scoped), reusing the
   existing drivers and host-key check.
3. A small **Agentry connector** for a laptop that dials out to the API (no inbound port, works behind NAT), so a chat can
   run on "my laptop" — the same envd-style bridge the API already speaks. This is the big one.
4. Private network: document running Agentry on a Tailscale network, and accept tailnet addresses for places. No Tailscale
   code inside Agentry unless step 3 needs it.

### 2.5 Approval levels per agent and per chat (M)
They have Ask / Approve for me / Full access on each bot, changeable mid-chat; a chat's level carries into anything it
starts; "always allow this exact command"; reading the bot's own files never asks.
We have `send_policy` (ask/auto) for app writes and DSH's per-tool approvals.
**Ours:** one level per agent and per chat in the composer, inherited by delegated helpers and schedules (never higher
than the chat), plus "Always allow" on an approval card for that exact tool and arguments shape.

### 2.6 Backup model when the main one fails (S–M)
They retry a turn on a backup model when the provider never started it or the account hit its limit, and say so in chat.
We have nothing; a provider outage just fails the turn. **Ours:** per-deployment backup route plus optional per-agent
list, used only when the model call fails before output; a line in the chat says which model answered.

### 2.7 Add an MCP server by pasting anything (S–M)
Their one box takes a URL, a `claude mcp add` line, an `npx`/`uvx`/`docker run` line or an `mcpServers` JSON block, works
out the fields, asks only for missing secrets (never saves `$VAR` or `YOUR_API_KEY` as values), tests the connection
("Connected: 12 tools") and names the header to fix on 401.
**Ours:** same parser and test in our MCP server form; secrets go to the Vault (2.2).

### 2.8 Failed and stalled runs are reported (M)
A failed, stalled (20 min silent) or unstartable run, or a failed routine, is reported to the coordinator bot, which
retries the thread, re-assigns, or tells the person in one or two sentences what only they can fix.
**Ours:** a "Problems" list in the Inbox for every failed or stalled chat and scheduled run (agents too), with Retry; the
crowned Agentry bot may get the report for bots.

### 2.9 Fewer tools in the prompt — with their measurement (S)
Our P2 "Prompt size per session" item. They built `find_tool` + `use_tool` and measured it: same success, **no money
saved** once the prompt cache is warm (6 real Sonnet turns, $0.56 full vs $0.58 bridged), so it is on only for small
local models. Lesson for us: measure first (as our backlog says), and fix cache stability before hiding tools; hiding
tools pays for small-context models and very large MCP servers, not in general. Their per-bot **tool selection**
(allow/exclude lists by tool name) is cheap and worth having.

### 2.10 Messages from outside: per-agent API key and webhooks (S–M)
Per bot, "Let apps talk to this bot": a key shown once and stored hashed, `POST /hooks/api/bots/<id>/messages`, reply in
the answer, optional thread to continue. Our API already does this with a full API key; what is missing is a **narrow key
for one agent or bot** and an inbound webhook that starts an agent (in our backlog).

### 2.11 Share and install whole setups (M)
They share a bot or a department as a package (instructions, skills, pictures, paused routines, app names; never chats,
memory or keys) and install a whole team from one Markdown file with a review screen.
We import/export one agent. **Ours:** an export of several agents/bots with their skills and schedules (paused, no
secrets), and import with a review list — also our "Import & export" settings page.

### 2.12 Phone (M)
They have a phone app and an installable web app. **Ours:** make the web app installable (manifest, icons, standalone
layout check) and add web push for "needs you" and finished scheduled runs. No native app.

## 3. Smaller things worth taking

- **Model picker with reasons:** unavailable models stay visible, dimmed, with why (no key, not allowed). S.
- **Voice:** dictation in the composer and read-aloud of a reply (already in backlog 14). M.
- **Image generation** tool and generated avatars (backlog 14, and backlog 15 for icons). M.
- **Copy link** on a chat row (we have URLs; just add the menu item). S.
- **Health scan** for admins: group failures from logs into issues (their "Sentinel"); fits F2. M.
- **"Keep an eye on my day"**: one ready-made daily routine over connected mail and calendar, made on first use. S–M.
- **Drive Agentry from another tool:** an MCP server exposing our API (start a chat, wait, read results) so Claude Code or
  other clients can use Agentry agents. M.
- **One record for every hand-off** (their runtime contract): they merged two delegation systems and six wake paths into
  one. Lesson for us before bot-to-bot delegation: keep delegation, room queue, schedules and relays on one lifecycle. Design
  note, no build.

## 4. Not worth copying

- Running other vendors' CLIs as engines with the user's subscriptions: conflicts with one engine (DSH) behind our API;
  Claude Code as a delegate already covers the useful case.
- Their own cloud plans, billing, sponsor announcements, analytics to PostHog.
- Meeting-joining bots and Slack company apps: big, narrow; revisit after F2.
- Group chat and model-picked responders: retired by the user's decision.

## 5. Suggested order

1. Settings layout (2.1), with Spending (2.3) and the Model picker reasons as its first new pages. M + M.
2. Approval levels and Always allow (2.5); backup model (2.6). M + S–M.
3. MCP paste box (2.7) and tool selection (from 2.9). S–M.
4. Vault (2.2): design spec first. L.
5. Problems in the Inbox (2.8); installable web app + push (2.12). M + M.
6. Places for users (2.4 steps 1–2), then the laptop connector (step 3) as its own spec. L, then XL.
7. Share/install setups (2.11), per-agent keys and webhooks (2.10). M each.
