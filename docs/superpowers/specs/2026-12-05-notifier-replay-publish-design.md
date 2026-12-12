# Notifier, Replay and Publish (design, 2026-12-05)

Agreed direction 2026-12-05: make bots trustworthy while the owner is away (Notifier, Replay), then let them ship what
they build (Publish). Three parts, built in this order, each its own build round. Repos: `dsh-agents-api` (most),
`agentry-sandbox` (Replay recording), `agentry-web` (settings, players, lists). Testing per the standing rules:
typecheck and unit/component tests while building; the user tests live; e2e only before a release to `main`.

---

## 1. Notifier: Agentry messages you first

### What exists
- **Channels** (`src/channels/runtime.ts`, `catalog.ts`; web Settings → Channels): Telegram, Discord, Slack and
  others through the `chat` SDK. You pair a platform account with `/pair CODE` (`channelBindings`: owner, provider,
  platform user id, agent, session).
- **Buttons already work**: in a chat started from Telegram, a tool approval posts a card with **Approve / Deny**
  (`agentry_approve` / `agentry_deny`), and pressing one answers it (`gateway.channelApproval`).
- **Missing**: Agentry never writes first; approvals of web, bot and scheduled chats never reach the channel;
  questions, sign-in and secret requests are not shown there; Problems (built today) have no channel side.
- The `chat` SDK can open a direct message to a user (`chat.openDM(userId)`), so a paired account can be messaged
  without an open thread.

### What gets sent
| Event | Message | Buttons in the channel |
|---|---|---|
| Approval waiting (any chat, bot or schedule) | "Wren wants to run `git push` in Website work" | Approve · Deny · Open |
| Question waiting | the question, with its choices if any | one button per choice; free text: "Reply to this message to answer" |
| Sign-in or secret waiting | "Wren needs you to sign in to github.com" | Open (never ask for a password in the channel) |
| New Problem (turn failed, stalled, schedule failed, limit reached) | the Problem's title and detail line | Retry / Run now · Dismiss · Open (as the Problem's `actions` allow) |
| Scheduled run finished (only tasks you mark "Tell me when done") | "Daily report is done" + first lines of the result | Open |
| Usage warning | "You've used 80% of today's limit" | Change limit (Open) |

Open links go to the web app (`AGENTRY_WEB_URL`, new API config; without it the message says "Open Agentry" with no
link). Messages carry no secrets, no tool arguments beyond the short summary the approval card already shows, and no
file contents.

### API
- New `src/notify/`: `notify(owner, item)` with `item = { kind, key, title, detail, buttons, link }`. Called where these
  already happen: approval/question/sign-in/secret requests (`setInteractionActions`), `problems.raise`, scheduler run
  results, the usage warning. One send per `key` (same approval twice = one message); a resolved item edits or
  follows up its message ("Approved in the web app") when the adapter supports edits, else nothing.
- **Destinations**: every channel binding of the owner whose adapter can post (`canReply`). Sent as a DM through
  `chat.openDM(platformUserId)`. Web push is a later destination (below).
- **Buttons**: new action ids `agentry_notify` with value `<verb>:<id>` (`approve`, `deny`, `retry`, `dismiss`,
  `run_now`, `answer:<choice>`). The handler finds the binding for the pressing user and refuses unless the binding's
  owner owns the item. Approve/Deny reuse the approval bridge for any session, not just the channel's own.
- **Replies to a question**: a text reply to a question message answers it (map message id → action id; kept 24 h).
- **Batching**: more than 3 messages within 60 s for one owner become one summary ("4 things need you") with Open.
- **Settings** per owner: `GET/PUT /v1/agents/notifications` → `{ kinds: { needs_you, problems, schedule_done,
  usage }: boolean, quiet_hours: { start: "22:00", end: "07:00", tz } | null, destinations: [{ binding_id,
  enabled }] }` and `POST /v1/agents/notifications/test`. Quiet hours hold messages and send one summary when they
  end (approvals waiting still show then).
- Per scheduled task: `notify_on_finish: boolean` (task create/update; web toggle on the task).

### Web
- **Settings → Notifications**: where (each paired channel, with a "Send a test" button; a link to Channels to pair
  one), what (four switches), quiet hours. Empty state: "Pair Telegram in Channels to get messages."
- Task editor: "Tell me when it's done" switch.

### Later: web push
Installable app (manifest, icons) and web push (VAPID keys in the API, service worker in the web app) as a second
destination with the same items. Needs HTTPS reachable from the phone (a server, or Tailscale HTTPS). Separate round.

---

## 2. Replay: see what a bot did on its computer

### What exists
- Browser recordings for chats (`browser_recording_start/stop`, spec `2026-11-27-browser-recording-design.md`):
  `.webm` + cursor sidecar, played in the file preview (`VideoView` + `BrowserCursor`).
- Bot computers are desktops (`agentry-sandbox-desktop`): `screen-server.mjs` already grabs the screen with `ffmpeg
  x11grab` for the live view; `desktop-mcp.mjs` performs the bot's clicks, typing and key presses; `secret-typing.mjs`
  types Vault values. The 6081 control lease says when the owner has taken control.

### Recording (agentry-sandbox, desktop image)
- `screen-server.mjs` gains `POST /record/start { id }` and `POST /record/stop`: a second ffmpeg (`x11grab`, 5 fps,
  H.264 `mp4`, `-preset veryfast -crf 32`, about 1 MB a minute at 1280×800) writing
  `/home/agent/.agentry-recordings/<id>.mp4`, plus `<id>.steps.jsonl` (time offset + step). Max 30 minutes or 300 MB
  per recording, then it stops itself.
- **Steps**: `desktop-mcp.mjs` appends each action it performs (click at x,y; typed N characters; pressed key; opened
  URL; scrolled) to the active recording's steps file. Typed text is never written, only its length; secret typing is
  written as "typed a saved secret".
- **Privacy**: recording pauses while the owner holds the control lease (their own typing is never recorded) and the
  steps file marks the gap ("You took control for 1 min").
- Old recordings are deleted after 7 days or when a bot's recordings pass 2 GB (oldest first).

### API
- When a bot turn starts and the bot has a desktop computer, the API starts a recording at the bot's first desktop
  action in that turn (not for turns that never touch the screen) and stops it when the turn ends. Per-bot setting
  `record_screen` (default on for bots with a computer).
- `GET /v1/agents/bots/{id}/replays` → `[{ id, session_id, turn_id, started_at, duration_seconds, size_bytes, title,
  steps_count }]`; `GET .../replays/{replay_id}/video` (Range requests, for seeking); `GET .../replays/{replay_id}/steps`;
  `DELETE .../replays/{replay_id}`. Bytes come from the sandbox file API (the computer may be stopped: the files are
  on its volume; if the sandbox is gone the replay is gone, said plainly).

### Web
- Bot room: a finished turn that has a recording shows **"Watch what Wren did (2:14)"**; it opens the player in the
  side panel.
- **Player**: the video, a step list beside it (time + plain words: "Clicked Sign in", "Typed 12 characters", "Opened
  github.com/login"); clicking a step jumps there; the bot's pointer drawn from the steps (reuse `BrowserCursor`);
  speed 1× / 2× / 4×.
- Bot details: a **Replays** tab (list, Delete).

---

## 3. Publish: put what a bot built at a real address

### What exists
Preview shows a running sandbox port to the signed-in owner only. Backlog item 12 (OpenMausBot comparison) has the
notes; Vault stores tokens the bot never sees (`type_secret` pattern).

### First version: Netlify + our own static links
- One tool for agents and bots: `publish_site({ folder, name?, destination? })` → `{ url, destination, files,
  size_bytes }`. `folder` is in the chat's workspace (sandbox or server) and must contain `index.html`.
- **Always asks first**: an approval card "Publish `loan-calculator` publicly to Netlify? 14 files, 380 KB" (in the
  web app and, through the Notifier, in Telegram). Nothing goes public without it.
- **Kept out of uploads**: `.env*`, `*.pem`, `*.key`, `id_*`, `.git/`, `node_modules/`, `.agentry*`, files over
  25 MB; at most 2,000 files and 50 MB in all. The approval card lists what was left out.
- **Destinations**:
  - **Netlify**: the owner's personal access token from the Vault (`NETLIFY_TOKEN`), used only by the API. First
    publish creates a site (`<name>-<4 random>.netlify.app`), later ones deploy to the same site (same URL).
  - **Agentry link** (self-hosting): the API stores the files and serves them at `<AGENTRY_PUBLIC_URL>/p/<slug>/`
    (static files only, its own CSP, no cookies; offered only when `AGENTRY_PUBLIC_URL` is set).
- **Same name, same address**: republishing a name updates it in place.
- Table `published_sites`: `id, owner, name, destination, url, site_ref, files, size_bytes, created_at,
  updated_at, session_id, agent_id, bot_id`. Routes: `GET /v1/agents/published`, `DELETE /v1/agents/published/{id}`
  (deletes the Netlify site or our copy).

### Web
- Chat card for a publish result: the address, Open, Copy link, and "Republished 2 min ago" on later runs.
- **Published** page in both modes (Chat: More → Published; Bot: the tools group): list (name, address, where, last
  published, by which agent or bot) with Open and Unpublish.
- Settings → Vault: a hint row "Netlify token: lets agents publish sites" linking to how to make one.

### Later
Cloudflare Pages and Vercel as more destinations (same tool); Coolify for full apps with servers and databases
(GitHub repo + Coolify API); a custom domain per site.

---

## 4. Pages in Bot mode (user's ask 2026-12-05)

Today Bot mode's sidebar has Overview, More (Artifacts, Plugins, Sandboxes, Usage), the Inbox and the bot list, and
every page link except Overview leaves Bot mode (the mode is the URL prefix `/bots`). The user wants the pages bots
use to open **inside Bot mode**, and Published to exist in both modes.

**OpenMausBot** (bot-first) keeps a tools group under the bot list: Automations, Files, Apps, Published apps (Team
map and Team files for teams); Usage and everything else is in Settings, which is the same in every view.

**Ours:**
| Page | Chat mode | Bot mode (under the bot list, as a small tools group) | Bot-mode content |
|---|---|---|---|
| Scheduled | `/scheduled` | **Routines** `/bots/scheduled` | tasks that run a bot (From picker: a bot, or all) |
| Artifacts | `/artifacts` (More) | **Files** `/bots/files` | files from bot chats (From picker) |
| Plugins | `/plugins` (More) | **Apps** `/bots/apps` | the same connectors, skills and app tools (shared) |
| Sandboxes | `/sandboxes` (More) | **Computers** `/bots/computers` | bot computers first, then the rest |
| Published | `/published` (More) | **Published** `/bots/published` | sites published by bots (From picker) |
| Usage | Settings → Usage | Settings → Usage | the dialog opens over Bot mode (it is a query on the current page) |
| Agents, New chat, Projects, Recents | chat only | not shown | bots have their own cards and chats |
| Settings | both | both | one dialog, same pages, except anything chat-only (none today) |

- **Same page, own frame**: the bot-mode routes render the same page components inside the Bot shell (bot list,
  Inbox, BotDock), each with the bot-mode filter applied. A page's own links (a task, a file, a sandbox) stay under
  `/bots/...` through one small helper (`useSectionHref('/scheduled/x')` → `/bots/scheduled/x` in Bot mode), so
  nothing jumps to Chat mode. Opening a chat from those pages opens the bot's room, not the chat page.
- Bot-mode labels follow the bots' words (Routines, Files, Apps, Computers), like OpenMausBot; Chat mode keeps
  today's labels.
- Chat mode's More keeps Artifacts, Plugins, Sandboxes, Usage and gains **Published**.

---

## Order and size
1. **Notifier** (M): Telegram first, Settings → Notifications. Builds on Problems and the channel buttons.
2. **Pages in Bot mode** (S–M, web only): the bot tools group and `useSectionHref`; done before Publish so Published
   lands in both modes from the start.
3. **Publish** (M): Netlify + Agentry links, approval card, Published in both modes.
4. **Replay** (M–L): desktop recording and steps in the sandbox image, API routes, player in the bot room.

## Tests (minimal)
Notifier: an approval in a web chat reaches a paired binding once; a button from another owner's binding is refused;
quiet hours hold and summarise; settings save. Publish: the secret filter; approval required before upload; same name
redeploys to the same site (Netlify client mocked). Replay: steps file never contains typed text; recording pauses
under the control lease; replay list and video route with Range. Web: settings page saves; publish card; player seeks
on a step click.

## Out of scope
Web push (separate round), SMS or phone calls, full-app hosting, recording chats without a desktop (browser recording
already covers those), sharing a replay outside Agentry.
