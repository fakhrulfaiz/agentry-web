# Machines (admin) and bot computers — design

Date: 2026-12-05. Status: Part A and Part B built 2026-12-05; Part C decided 2026-12-05 and being built.

## Why

Agentry Sandbox can already run sandboxes on more than this server ("places"): Docker over SSH on your own server, a Linux machine over SSH with no containers, and E2B. Adding, testing, editing and removing them exists only on the sandbox service's own HTML admin page behind its admin key. Agentry Web shows places read-only in the Providers tab. OpenMausBot (Apache-2.0, `~/code/OpenMausBot`) shows the experience to aim for: "Add a device → Your own server", a short form, then a checklist (Connecting to studio-mini ✓, Checking the machine, Installing, Starting it).

The user is the only person on the deployment and signs in with the API key, so today they are the admin. F2 admin comes later; this builds the first admin surface so that only an admin sees it.

## Part A — Machines (build now)

### Admin

- API config `auth.admins` (env `AGENTRY_ADMIN_OWNERS`, comma-separated owner ids). Unset: in `development` auth mode the dev key's owner is an admin; nobody else is.
- API config `sandbox.adminKey` (env `AGENTRY_SANDBOX_ADMIN_KEY`, already in the shared `.env`): the sandbox service admin key. Unset: machine management answers 501 `machines_not_configured`.
- `GET /v1/agents/me` → `{ "object": "owner", "id": "<owner>", "is_admin": true, "can_manage_machines": true }`.

### API routes (admin only: 403 `admin_only` otherwise)

Each forwards to the sandbox service's `/v1/admin/...` with the admin key and passes status and body through (errors mapped to the API's error shape, the sandbox message kept). Request bodies are never logged; the service never returns secrets.

| API | Sandbox service |
|---|---|
| `GET /v1/agents/admin/machines` | `GET /v1/admin/places` |
| `POST /v1/agents/admin/machines` | `POST /v1/admin/places` |
| `POST /v1/agents/admin/machines/test` | `POST /v1/admin/places/test` |
| `PUT /v1/agents/admin/machines/{id}` | `PUT /v1/admin/places/{id}` |
| `DELETE /v1/agents/admin/machines/{id}` | `DELETE /v1/admin/places/{id}` |
| `GET/PUT/DELETE /v1/agents/admin/sandbox-limits` | `/v1/admin/limits` |
| `GET /v1/agents/admin/sandbox-overview` | `GET /v1/admin/overview` |

Machine body (from the sandbox service): `{ name, kind: 'docker-ssh' | 'ssh-machine' | 'e2b', config: { url: 'ssh://user@host:port', host_key?, ... }, secrets: { private_key } | { api_key }, host_key, enabled?, max_running? }`. Test answers `{ ok, reason?, host_key?, gpus? }`. A row: `{ id, name, kind, enabled, default, max_running, config, has_secrets, available, reason?, gpus, sandboxes }`. Local Docker is built in (`kind: 'docker'`), not removable, no connection settings.

### Web

- The Sandboxes page's "Providers" tab becomes **Machines**: where sandboxes run.
  - Everyone: one bordered row per machine: name, the kind in plain words ("This server, in Docker", "Your server, in Docker over SSH", "Your machine over SSH, no containers", "E2B, hosted"), status dot (Available, or Unavailable with the reason), Default, GPUs, how many sandboxes. Below it the existing "what each kind gives you" cards, kept.
  - Admin (`is_admin`): **Add a machine** (primary), and per row a menu: Edit, Make default, Turn off / Turn on, Remove (confirm). A **Limits** section: the live limits as setting rows with number inputs, Save, Reset to defaults.
  - Not admin: read-only, no buttons. Admin but `can_manage_machines` false: a notice saying how to turn it on (`AGENTRY_SANDBOX_ADMIN_KEY`).
- **Add a machine** dialog, modelled on OpenMausBot's flow:
  1. Choose: Your own server (Docker, recommended: each sandbox is its own container) · Your own machine, no containers (warning: no isolation, agents get this user's sudo) · E2B (hosted).
  2. Details: Name; for SSH: Address (`user@host`, port 22 by default) and Private key (textarea; "Kept encrypted by the sandbox service and never shown again"); for E2B: API key and template.
  3. Checklist card: **Connecting to <host>** → **Checking the machine** (first connection: shows the host key fingerprint, "Is this your machine?", Confirm) → **Saving it and looking for GPUs** → **Ready** ("<name> is ready. New sandboxes can run on it."). Done steps get a green check, the current one a spinner, later ones their number. A failing step shows a red mark, the reason in plain words, and Try again / Back.
- **Edit machine**: name, how many can run at once, on/off; changing the address or key re-runs the test and asks for the host key again.

### Not now

Every owner's sandboxes (`/v1/admin/sandboxes`) and owner keys: one owner today; add with F2.

## Direction: Agentry Sandbox is the computer orchestrator

Agentry Sandbox grows from "sandboxes with a terminal" into the service that runs **computers** of every kind behind one driver interface (`src/places/driver.ts`): containers (local Docker, Docker over SSH, E2B), a machine's own OS (SSH machine), desktops (a container with a screen), and later VMs (a driver for QEMU/libvirt or Firecracker over SSH). It creates, starts, stops and reports them and gives one way in (envd for commands and files, the port relay for screens). The API decides **who uses which computer**; the web app shows it.

## Part B — Bot computers (decided 2026-12-05, building)

Agents keep choosing any sandbox ("Runs on"). Bots get a **computer**.

### Kinds

| `computer.kind` | What it is | Stored |
|---|---|---|
| `own` | A sandbox Agentry creates for this bot on first use (standard template, default machine) and keeps between chats. Default for new bots. | `environment_id` set once created; the environment's metadata carries `bot_id` |
| `desktop` | Like `own`, from the **Desktop** template: a screen with Chromium the bot uses; the chat can show it (Watch). | same |
| `sandbox` | An existing sandbox you pick, possibly shared with other bots or on "your machine directly". | `environment_id` |
| `server` | No sandbox: works in a folder on the Agentry server (today's behaviour for a bot without a sandbox). | — |

Existing bots migrate without change: `environment_id` set → `sandbox`, unset → `server`. "Auto" and "browser only" are left out of the first version.

### API

- Bot: `computer: { kind, environment_id: string | null }` on read; `PATCH`/update accepts `computer: { kind, environment_id? }` (`sandbox` requires one of your sandbox environments; `own`/`desktop` ignore it and create on first use). `environment_id` on the bot stays readable for old clients.
- Chat override: a bot chat (room) accepts `computer: { kind: 'sandbox' | 'server', environment_id? } | null` (null: use the bot's). A turn uses the chat's override, else the bot's computer (`room-turns.ts` already keys a session on the environment).
- `GET /v1/agents/bots/computers` → `{ object: 'list', now, data: [{ bot_id, room_id?, kind, environment_id, name, place, state, state_at }] }`: one row per bot, plus one per chat whose override differs. `state` ∈ `ready` (running) · `asleep` (stopped) · `starting` (provisioning/starting) · `unreachable` (its machine is unavailable) · `none` (`server`, or `own`/`desktop` not created yet). Built from what the API already holds about environments and places: no probes per row.
- Built-in template **Desktop** (image `ghcr.io/fakhrulfaiz/agentry-sandbox-desktop:1`, internet on). In a desktop environment the browser tools run headed on the sandbox's screen (`DISPLAY=:99`) so what the bot does is visible.

### Agentry Sandbox

- Image `images/sandbox-desktop`: `agentry-sandbox-browser` plus Xvfb on `:99` (1280x800), a light window manager, and a tiny screenshot server on port **6081**: `GET /screen.png` (the screen now, PNG) and `GET /screen.json` (`{ width, height }`), started with the sandbox. Built by `pnpm images:build` and `images.yml`.
- Docs: places can now be added from Agentry Web by an admin (the key passes once through the web app's server and the API to this service, like a Vault secret, and is never returned).

### Web

- Bot details → **Computer** section (replaces "Runs on" for bots): choices in plain words: Its own computer (recommended) · A desktop it can use · A sandbox you choose (picker of sandboxes, showing which bots share it) · This server, no sandbox. Shows the state.
- Bot chat → the room menu gets **Computer for this chat** (Use the bot's · a sandbox · this server).
- State: a small badge on the bot's avatar and row only for Starting and Can't reach it; the details panel always says Ready, Asleep (wakes on the next message), Starting, Can't reach its machine, or Not created yet.
- **Watch** (desktop bots): a button in the bot chat header opens a side panel with the bot's screen, refreshed about once a second while the panel is open and the tab visible, from `/api/agentry/agents/environments/{id}/ports/6081/screen.png`. Watch only; taking control comes later.

## Part C — A real shared computer (decided 2026-12-05, building)

Take control (screenshots + `POST /input`, built earlier on 2026-12-05) worked but was choppy. Part C makes the Desktop a computer you and the bot share.

**Why not VNC.** noVNC needs a WebSocket; the web app is plain Next.js (no custom server, route handlers cannot upgrade) and every request goes through its server (BFF). Opening a VNC port to the browser would bypass that. Instead the screen streams as **MJPEG** (`multipart/x-mixed-replace`), which an `<img>` plays and every layer (web proxy, API port relay, sandbox relay) already streams. Input stays `POST /input`.

### Contract: the Desktop image's screen server (port 6081)

| Route | What |
|---|---|
| `GET /screen.png`, `GET /screen.json` | unchanged |
| `GET /stream.mjpg` | live screen, `multipart/x-mixed-replace` JPEG, about 10 fps (`ffmpeg -f x11grab ... -f mpjpeg`); one ffmpeg shared by every viewer, stopped 10 s after the last leaves; `?fps=` 1–15 |
| `POST /input` | as before, plus `{ type: 'move', x, y }`, `{ type: 'down' \| 'up', x, y, button? }` (drag, hover). **Needs control**: 409 `{ error: 'not_in_control' }` when the person does not hold it |
| `GET /control` | `{ holder: 'person' \| null, since, idle_timeout_seconds: 120 }` |
| `POST /control` | `{ action: 'take' \| 'release' }` → the state. Taking while held renews. Control ends by itself after 120 s with no person input |

### Desktop image

- **A desktop:** a bottom taskbar (tint2) with launchers for Browser, Terminal (xfce4-terminal), Files (pcmanfm), Text editor (mousepad); normal windows open maximised without frames, the taskbar is not maximised.
- **One browser that stays:** on start, Chromium runs on the screen with a persistent profile (`/home/agent/.config/agentry-chromium`) and `--remote-debugging-port=9222` (localhost only). Sign-ins and tabs survive chats and restarts.
- **`desktop-mcp`** (stdio MCP server, `/usr/local/lib/agentry/desktop-mcp.mjs`, run as `node ...`): tools `screenshot` (returns an image of the screen, JPEG), `click {x,y,button?,double?}`, `move {x,y}`, `drag {from_x,from_y,to_x,to_y}`, `scroll {x,y,dy}`, `type {text}`, `key {key}` (xdotool names such as `Return`, `ctrl+l`), `open_app {app: 'browser'|'terminal'|'files'|'editor'}`. Every action tool returns a fresh screenshot. When the person holds control (`GET /control` on 6081), actions refuse with "The person has control of the screen right now. Wait, or ask them to hand it back." (screenshot still works).

### API

- A desktop environment's session mounts `desktop-mcp` as MCP server label `desktop` (tools `mcp__desktop__*`) through the same stdio bridge as the browser, `DISPLAY=:99`. Guidance in the prompt: you have a desktop you share with the person; use the browser tools for web pages and the desktop tools for anything else or when a page needs real mouse work; check `screenshot` before acting.
- On a desktop the browser tools attach to the persistent Chromium (`--cdp-endpoint http://127.0.0.1:9222`) instead of launching their own, so the page the bot uses is the one on the screen and stays between chats. Browser guidance stops saying "headless" there.

### Web

- Watch plays `stream.mjpg` (falls back to screenshots if the stream fails). The panel says who is in control.
- Take control: `POST /control take`, renewed while you act; Stop control and leaving the panel or hiding the tab release it. Mouse move (throttled), drag, hover, wheel, keys and paste (Ctrl+V sends the clipboard as text) go to `/input`. When control ends on its own, the panel says so.
- In the bot chat, while a desktop bot is working, a small live screen sits above the composer ("Wren is using its computer", Watch larger).

## Part D — Real VNC over a WebSocket (user's decision 2026-12-05: "if we need websocket, implement it")

Take control and Watch use **noVNC** (real VNC: real-time, hover, drag, clipboard). MJPEG (Part C) stays for the small in-chat screen and as the fallback.

Path of one connection (every hop authenticates; no port is opened to the browser):

```
browser noVNC ──ws──> Agentry Web custom server  /api/agentry-ws/screen?environment=<id>
   (same-origin check; session from the cookie through an internal Next route; upstream credential stays on the server)
  ──ws──> Agentry API  GET /v1/agents/screen-socket?environment_id=<id>   (Bearer; own environment; webServer.registerUpgrade)
  ──ws──> Agentry Sandbox  /v1/sandboxes/{id}/ports/6080/   (service key + owner, like the HTTP port proxy; upgrade → portConnect, raw pipe)
  ──ws──> websockify :6080 → Xvnc (TigerVNC) on a Unix socket, display :99 (no TCP VNC port)
```

- **Image:** TigerVNC `Xvnc :99 -geometry 1280x800 -depth 24 -rfbport -1 -rfbunixpath /tmp/agentry-vnc.sock -SecurityTypes None -AlwaysShared -AcceptSetDesktopSize=0 -nolisten tcp` is the screen itself (replaces Xvfb) and `websockify 6080 --unix-target=/tmp/agentry-vnc.sock`; started by on-start, websockify restarted if it exits.
- **Agentry Sandbox:** `server.on('upgrade')` for `/v1/sandboxes/{id}/ports/{port}/<path>`: the same auth and owner check as the HTTP port proxy, `portConnect`, write the request line and the request's own headers (no credentials, `host: localhost:<port>`), then pipe both sockets.
- **API:** `ctx.webServer.registerUpgrade({ path: '/v1/agents/screen-socket' })`: authenticate like any request (Bearer), `environment_id` must be the caller's and a desktop (desktop template or image), open the sandbox upgrade on port 6080 and pipe. 4xx answered as a plain HTTP response before upgrading.
- **Web:** a small custom server (`server.mjs`) wrapping Next for `dev` and `start` and the Docker image: upgrades on exactly `/api/agentry-ws/screen` are checked (Origin must equal the host; a per-process internal secret lets it ask an internal Next route that reads the session cookie and returns the upstream URL and Authorization, never sent to the browser) and piped to the API; every other upgrade goes to Next (dev HMR). `@novnc/novnc` (exact version), loaded only in the Watch panel; view-only unless you hold control (`POST /control` as Part C; renewed while you act).

## Part E — Google Chrome as an admin option, a slimmer desktop, full-screen Watch (decided 2026-12-05, building)

User's decisions: real Chrome only as an admin choice, never shipped inside the published image ("we don't want to auto ship"); a slow first start is fine.

### Agentry Sandbox (owns the setting: it is the computer orchestrator)
- Admin setting kept with the limits in the service's store: `GET /v1/admin/desktop` → `{ "browser": "chromium" | "chrome" }` (default `chromium`), `PUT /v1/admin/desktop` with the same body (400 for anything else). Admin key only, like `/v1/admin/limits`.
- Bootstrap runs `/etc/agentry/on-start` with `AGENTRY_DESKTOP_BROWSER=<setting>` in its environment, so the choice applies at each desktop's next start.
- Image: `chromium` keeps the bundled Chrome for Testing. `chrome`: if `google-chrome-stable` is missing, on-start downloads the current `.deb` from `https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb` and installs it with sudo apt (once per desktop; amd64 only, on other architectures it logs and falls back to Chromium), then launches it with its own profile `/home/agent/.config/agentry-chrome` and the same flags and CDP port 9222. Nothing from Google is in the image. Install progress and failure go to `/tmp/agentry-desktop.log`; a failed install falls back to Chromium.
- Slimmer image: build `images/sandbox-desktop` from the standard image (`agentry-sandbox:1`) and install what the browser image adds except the headless shell (Playwright `install chromium --no-shell`, playwright-mcp at the same pinned version), saving about 260 MB.

### API
- `GET/PUT /v1/agents/admin/desktop-settings` → the sandbox service's `/v1/admin/desktop` (admin only, same forwarding and errors as `sandbox-limits`).

### Web
- Sandboxes → Machines, admin section: **Desktop browser**: Chromium (bundled, starts at once) · Google Chrome (each desktop downloads it from Google once, at its first start after the choice, about a minute; it stays installed; plays more video and DRM, fewer bot checks; Google's terms apply; Intel/AMD machines only). Applies at each desktop's next start; switching means signing in again in the new browser.
- Watch: a **Full screen** button (Fullscreen API on the screen; scaled to fit). In full screen while in control, Chrome's Keyboard Lock (`navigator.keyboard.lock()`) keeps Esc for the desktop (hold Esc to leave, as the browser says); elsewhere Esc leaves full screen. Exiting returns to the panel.

## Part E2 — Browsers chosen per desktop, allowed by the admin (user's decisions 2026-12-05)

Part E put one "Desktop browser" switch in Machines, which read as a property of a machine. Now it is the admin who allows, and each desktop who chooses. Agentry Sandbox stays usable on its own: the choice lives in the sandbox service and nothing there calls the Agentry API.

- **Admin allows:** Machines → admin section: **Browsers desktops may use**, a card with the logo for each of Google Chrome, Microsoft Edge, Brave and Firefox (extra app); Chromium is always allowed; default none. Sandbox service `GET/PUT /v1/admin/desktop` is `{ "allowed_browsers": ["chrome","edge","brave","firefox"] }` (a subset; an old saved `{ browser: 'chrome' }` or `{ allow_chrome: true }` reads as `["chrome"]`). API `desktop-settings` forwards it; every owner can read the list (and nothing else) at `GET /v1/agents/desktop-options`.
- **The desktop chooses:** its main browser is `chromium` (default, bundled) | `chrome` | `edge` | `brave` (all Chromium-based, so the bot's browser tools attach over CDP 9222 as before), kept in the sandbox's template env as `AGENTRY_DESKTOP_BROWSER`. Optional extra app: Firefox, env `AGENTRY_DESKTOP_FIREFOX=1` (installed beside the main browser with its own taskbar launcher, for the person who takes control and the bot's desktop tools; the bot cannot drive it, Playwright cannot attach to stock Firefox over CDP). A desktop uses a vendor browser only when it chose it **and** the admin allows it, else Chromium (and the desktop page says why); Firefox only when asked and allowed.
  - **Where it is set:** at create (template/spec env, standalone: `POST /v1/sandboxes` with `template.env`; in the API a template's `desktop_browser` / `desktop_firefox`, folded into its env) and later with `PUT /v1/sandboxes/{id}/desktop-browser` `{ browser?, firefox? }` (API: `POST /v1/agents/environments/{id}` with `desktop_browser` / `desktop_firefox`, remembered in `provider_metadata`). It applies at the desktop's next start.
  - **Template editor:** a template whose image is the desktop image (new "Desktop" image preset) shows **Browser** as selectable cards with logos and one line each (Chromium: bundled; Chrome: plays more video, fewer bot checks; Edge; Brave: blocks ads and trackers; Firefox: your bot can't drive it, you and its desktop tools can); not-allowed cards are disabled with "Not allowed by your admin". Other templates show nothing. The built-in Desktop template stays Chromium.
  - **Desktop detail page:** a Browser row with Change, and a note "Using Chromium: Google Chrome is not allowed" when the choice is no longer allowed.
  - **Bot computers** (`desktop` kind) are made from the built-in template, so Chromium, switchable on the desktop's page.
- **Desktop image** (nothing from any vendor is baked in): the browser is installed once per desktop at its first start, under a lock, logged to `/tmp/agentry-desktop.log`, falling back to Chromium on failure; each has its own profile (`agentry-chrome`, `agentry-edge`, `agentry-brave`, `agentry-firefox`). Chrome: the `.deb` from dl.google.com (amd64). Edge: Microsoft's apt repository (amd64). Brave: Brave's apt repository (amd64, arm64). Firefox: Debian's `firefox-esr` through apt. The taskbar Browser launcher opens the chosen browser; on-start writes a per-desktop tint2 config that adds a Firefox launcher only when Firefox is wanted.
- **Sandbox service:** bootstrap passes `AGENTRY_DESKTOP_BROWSER` (the sandbox's choice only if allowed, else `chromium`) and `AGENTRY_DESKTOP_FIREFOX` to `/etc/agentry/on-start`. Only images with that script act on it; no other sandbox installs anything.

## Part F — Screen on the computer's page, sign-in card, typing secrets (user's decision 2026-12-05)

Desktops default to Google Chrome (built-in Desktop template env `AGENTRY_DESKTOP_BROWSER=chrome`; Chromium where the admin has not allowed it).

**F1. Screen and full screen everywhere.** The desktop's own page (Sandboxes → a desktop) gets a **Screen** tab (first for desktops): the live VNC screen, Take control and Full screen. The generic screen + control + full-screen piece moves to `src/ui/shared` and is used by the bot Watch panel and this tab (no bot imports in shared). Full screen becomes a visible labelled button in the screen's toolbar, not only a corner icon; the chat's live screen card gets it too.

**F2. "Sign in needed" card.** Desktop tool `request_sign_in { site, url?, reason }`: the agent calls it when a page needs a login it cannot do itself (no saved secret, 2FA, captcha). It raises a pending action through the same generic mechanism as questions and permission requests: a card in chat "<Agent> needs you to sign in to <site>" with **Take control** (opens the screen with control), **Done** and **Skip**. The turn waits like it does for any open card. Done answers the tool "The person signed in"; Skip answers "The person skipped signing in". Works in bot chats and agent chats on a desktop.

**F3. `type_secret`.** Desktop tool `type_secret { name }` types the value of a Vault secret granted to this agent into the focused field (xdotool), from the session's secrets folder. The value is never in the tool's input or result ("Typed SITE_PASSWORD, 14 characters"). It refuses while the person has control, for names not granted, and when the session has no secrets. The agent is told: click the field first; prefer `type_secret` for passwords; ask with `request_sign_in` when no secret fits or a code is needed.

### Later

VM driver; taking control of a desktop (remote-desktop stream); Auto; browser-only bots; every owner's computers for admins (F2).
