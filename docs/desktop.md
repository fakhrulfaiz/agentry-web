# Agentry desktop app

One app that runs Agentry on this computer: the Agentry API (local profile, SQLite) and the web server start as background processes on loopback addresses, and the window shows the web app. Nothing is reachable from the network.

## Install and run

- Linux: run the `Agentry-<version>.AppImage` (make it executable first), or `desktop/dist/linux-unpacked/agentry`.
- Windows: the NSIS installer is built by `.github/workflows/desktop.yml` (marked incomplete, see Windows below); the unpacked app has been run and smoke-tested, the installer has not been run. macOS: configured only, never built.
- Build it yourself: `cd desktop && npm install && node node_modules/electron/install.js`, then `pnpm desktop:build` (assembles `desktop/resources/`, then packs; needs network on the first run). `scripts/desktop-assemble.sh --target win32` assembles for Windows; `--with-office` ships the Office runtime (below).

First launch asks for the model key once (Set up later skips it; the tray item Model key opens the page again), then for the workspace folder (Skip keeps the default).

## Windows

Verified 2026-12-20 by running the unpacked app (`electron-builder --win --dir`, built from WSL) from one temporary Windows folder through WSL interop, with a scrubbed environment, no model key and no channels: both servers start (cold, 21 s with Defender scanning the fresh tree; 6 s warm), `/health` and `/v1/agents/features` answer with the key, a wrong key gets 401, a request without the launch capability gets 403, killing the API process tree (`taskkill /T /F`) is recovered in about 5 to 6 s, and the graceful Quit leaves no process behind. Idle memory is about 500 MB in total: the Electron shell and its helpers about 300 MB, the API host about 200 MB.

- Runtime: on Windows the API host runs on a shipped, pinned `resources/node/node.exe` (Node 24.22.3, downloaded by the assemble script from nodejs.org and checked against the published `SHASUMS256.txt`; a mismatch stops the build). Reason: DSH's Windows sandbox runner (restricted token) fails for console programs when the host runs under the GUI-subsystem `electron.exe`; under `node.exe` `whoami`, `cmd` and `powershell` run inside it and a write outside the workspace is denied. The web server stays on Electron's own Node. Node's `--import` flag gets a file URL (a `C:\...` path is refused).
- The sandbox is partial by design: a write-restricted token and a Low-integrity label confine writes; reads are not confined, hard links alias, and the network is open. Workspace ACEs stay on the workspace folder after use.
- Processes: Node children die with their parent on Windows (job object), so nothing is left behind if the app is killed. Stopping a child there is an immediate terminate; the API host gets no chance to flush (SQLite WAL survives a hard kill).
- Build: the installer is built on a Windows runner by `.github/workflows/desktop.yml` (manual run or a `desktop-v*` tag; unsigned; artifacts only). Building the NSIS installer from Linux needs Wine and is not the release path. The web server's `node_modules` is flattened (no links) for Windows by `scripts/desktop-flatten-modules.mjs`.
- Installer window (2026-12-21): `installer.nsh` names the steps and `installer-unpack.nsh` replaces electron-builder's unpacking with one that reports a percentage. Both were run under Wine with a stand-in app (a first install and an upgrade), not yet on Windows.
- Not yet checked: the installer itself on Windows, SmartScreen (unsigned), a real window, tray and Start at login, the keychain, a path with spaces, a long install path or a non-ASCII user name, a real agent turn. Terminals, the host browser (Edge) and coding tools on This computer were checked on 2026-12-20 (see This computer).

## This computer (Stage 3)

Checked 2026-12-20 on Linux (a throwaway API from the stage 3 branch) and on Windows (the unpacked app from one temporary folder through WSL interop, with the stage 3 API and desktop code laid over it; the folder was deleted afterwards). Details and what is not yet checked: `docs/changes/2026-12-20-stage3-seams.md` (plan `docs/superpowers/plans/2026-12-20-local-edition-stage3.md`).

An agent or a bot works on one folder of the person's own machine, as them: it runs commands, uses a browser, opens a terminal and hands coding to Claude Code or Codex. Pick the folder with Choose folder... in the computer menus (system folder dialog; the dialog's answer counts as approval of a folder used for the first time). The default computer, "This computer", is a folder in the workspace folder; each bot has its own subfolder there.

- Refused folders: a whole drive, the home folder itself (or a folder that holds it), a system folder (`C:\Windows`, `Program Files`, `/usr`, `/etc` ...), Agentry's own data folder or one that holds it, a folder that does not exist or is not writable. The API answers 422 `folder_refused` with the reason; the web app shows the reason.
- Confinement (tier t1, the default): the operating system's write confinement of the DSH local sandbox. If it is not available the API refuses the folder (409 `tier_unavailable`) instead of running weaker. Reads are not confined (see Windows).
- Terminals: the person's own shell (PowerShell on Windows) in the folder, with no Agentry or model key in its environment.
- Browser: the app's own Chromium (2026-12-20): `browser-host.mjs` keeps one hidden window per chat and one saved session per bot (or chat without a bot); a window unused for 10 minutes closes and reopens at its address, and at most 12 stay open, `browser-mcp.mjs` serves the tools to the API over loopback with a per-launch token (given on the API child's start-up line, `AGENTRY_BROWSER_URL` and `AGENTRY_BROWSER_TOKEN` in that process only). Only http and https addresses. Without the app's browser (the API run by itself) the older route is used: the person's installed Chrome, Edge or Chromium, headless, driven by Playwright MCP (`@playwright/mcp` 0.0.80 is installed beside the API by the assemble script); one profile per bot or chat inside the app data folder. `file:` addresses are blocked by Playwright MCP by design: serve a page on a loopback address (a dev server in a terminal) to look at it. Without a browser the agent is told so. The chat's Browser tab watches the app's browser through the API (`GET /agents/sessions/{id}/browser/live`: the API reads the app's `/view/<chat>` picture) and can take control (`/input/<chat>`), through the same hub as a sandbox browser. Pages get no permission, no dialogs and no downloads.
- Agents: the `claude`, `codex`, `opencode` and `gemini` programs on the person's PATH, with their own login (`claude auth status`, `codex login status`). Nothing is installed or signed in unless the person presses Install or Sign in (`agent-setup.mjs`): Install runs the shipped npm (pinned) on the app's own runtime into `<userData>/agents`, which is last on the PATH, with pinned agent versions; Sign in runs the agent's own sign-in, the app opens its page in the browser and takes the code if the agent asks (OpenCode and Gemini CLI ask in a terminal window). No credential is read or copied. Runs start in the folder, never outside it, in the tool's own restricted mode, with an allow-list environment; one run per folder at a time. Not found or signed out: the agent is told why. On Windows an npm `.cmd` launcher works (arguments quoted whole); the tool's own `.exe` is the safer choice.
- The API child gets the real home folder and PATH as `AGENTRY_HOST_HOME` / `AGENTRY_HOST_PATH` (its own HOME is private), the app data folder as `AGENTRY_APP_DATA_DIR`, and on Windows `AGENTRY_HOST_APPDATA`, `AGENTRY_HOST_LOCALAPPDATA` and `AGENTRY_HOST_SYSTEM` (the session values a Windows program needs to start). Processes the API starts for This computer receive an allow-list built from these, never the API's environment. When the app starts from a launcher with a short PATH (a desktop menu on Linux or macOS) tools installed in the person's own folders may not be found.

### Sandbox service

Servers (tray: Sandbox service...) has an address and a key for a sandbox service. Test and connect asks the service with the key: unreachable, certificate, key rejected and not a sandbox service are told apart. Plain `http://` works only for this computer or a Tailscale name. The address is in `settings.json`, the key only in the keychain store; the API child receives both on its own start-up line (the guard sets them in that process; the spawn environment, the arguments and the web server never hold them). Connecting or disconnecting restarts the API. Without a service only This computer is listed; with an unreachable one the API still starts and This computer works.

## Office previews

The desktop app does not ship the LibreOffice runtime (190 to 250 MB; `--with-office` adds it). Without it `.xlsx` opens in the sheet viewer and `.docx` as text (converted in the browser); `.pptx`, `.ppt` and `.doc` previews show "Preview is not available for this file here" with a Download button. Sheets, documents and slides made by Agentry itself open in their own editors. The API answers 503 `render_unavailable` for the Office-to-PDF route; the server Docker image is unchanged.

## Workspace folder

The folder where chats keep their files. Default `<Documents>/Agentry`, created on first use. Choose another with the system folder dialog on the welcome page or from the tray item Workspace folder...; the API restarts on it. Existing chat folders stay where they were (they are not moved). The folder must be writable and cannot be, contain or sit inside the app data folder (below); a symbolic link into it is refused too. Windows drive letters, backslashes and network shares (`\\server\share\folder`) are accepted; a whole drive, a relative path or a device path is not.

## Tray

Closing the window hides it; Agentry keeps running. The tray icon has Open, Model key, Workspace folder..., Server, Sandbox service..., Start at login (on by default), Features (Bots) and Quit. Quit stops both background processes. Launching the app again while it runs shows the existing window.

If the API or the web process stops, it restarts after 1 s, 2 s, 4 s and then every 5 minutes; the window shows Reconnecting meanwhile. If the app itself is killed, the background processes end within a few seconds.

## Where things live

- Data directory: `%APPDATA%/Agentry` (Windows), `~/Library/Application Support/Agentry` (macOS), `~/.config/Agentry` (Linux). It holds `data/agentry.db` (SQLite), `data/local-key` (the sign-in key), `uploads/`, `dsh/`, `logs/api.log` and `logs/web.log`, `settings.json` and `secrets/`.
- The model key, the secrets key and the web session secret are stored through the operating system keychain (Electron safeStorage). Without a keyring on Linux the model key is refused unless you confirm storing it unprotected; the other two are then kept in 0600 files.
- Start at login: the tray checkbox; on Linux it is `~/.config/autostart/agentry.desktop`.

## Reset

Quit from the tray, then delete the data directory (all chats, agents and keys go with it). To keep the data but start fresh settings, delete only `settings.json` and `secrets/`.

## Servers (connections)

Each place (This computer, every server) keeps its own chats, bots and files; nothing is copied or mixed. The place shown is named above the profile in the sidebar, where you also switch.

The tray item Server lists This computer and any hosted Agentry servers you added by address and key (Add server... / Manage...). Only the web server restarts when you switch; the local API keeps running (bots and schedules on this computer keep working). The window title, the tray tooltip, a coloured bar along the top of the page and a coloured dot in the list say which one is active. Bots live where they were made: do not give one Telegram bot token to This computer and a server.

Design choices:
- Address rule: https, or plain http only to this computer or a `*.ts.net` name. Other plain http (LAN addresses included) is refused, because a key in a header would travel in the clear. No user name or password in the address; `/v1` and a trailing slash are dropped.
- Identity: a server answers `GET /v1/agents/server` without a key (id, label, version, capabilities; API 0.7+ on `feat/local-edition-stage1`). The id is saved with the connection; an address that later answers with another id is refused ("points to a different server"), and the app's own local API cannot be added. A server without that route is "too old to connect".
- Why add fails (each says so): not found (dns), certificate, refused, timeout, not Agentry, too old, key rejected (401), key not allowed (403), needs browser sign-in (Keycloak only), this app's own server. Keycloak and pairing codes are not supported yet; the saved shape (`label`, `createdAt`, `lastOk`) leaves room for a one-time code.
- Health per server: ok, transient (network, timeout, restart: retried after 2 s doubling to 5 min with jitter, "Can't reach" after 2 minutes, a window refocus retries at once) or blocked (only a 401/403, or a different server: waits for a new key). A server older than the app only warns; an unknown version never does. A newer route that answers 404 is shown as "needs updating", not as a failed connection.
- Switching: the latest click wins; a server must answer within 3 s before the window leaves where it is (Try again / Remove / Stay otherwise). Launch opens the remembered server only if it answers within 3 s, otherwise it silently shows This computer with a one-line notice.
- Screen (2026-12-21): with "This computer's screen" on in a bot's or agent's settings, a chat on This computer can see and use the person's apps through cua-driver (MIT, Cua AI), shipped in `resources/cua/` (Windows x64 0.45.4, Linux x64 0.41.3; `AGENTRY_NO_SCREEN=1` builds without it). `screen-host.mjs` runs one `cua-driver mcp` and serves it on 127.0.0.1 with a per-launch token that only the API child gets. Rules: the first call in each chat asks "Use your screen" at every approval level, and every action (click, type, keys, opening an app) goes through the chat's approvals like any tool; reading the screen asks nothing after the first answer (API, `src/screen/host-screen.ts`). An action that would take the mouse, keys or front window (no app given, or asked for the foreground) waits until nobody has touched the computer for 20 seconds (`powerMonitor`; on Wayland the system gives no idle time, so nothing waits there). The tray shows "A bot is using your screen" and has Stop bots using the screen. Linux: cua-driver supports X11; under Wayland (Fedora's default) expect it to fail until the session runs on X11.
- Browser isolation: one Electron session per connection (`persist:conn-<id>`), so storage and cookies never mix; Remove clears that session. Other sessions are blocked from the local ports. Permissions: notifications, clipboard and fullscreen only.
- Keys: kept in the secrets store, never in `connections.json`, never in a child's environment or command line. The shell sends a connection's key once, in the body of the web server's own sign-in call over loopback; the web server checks it with the API and keeps it only in its sealed session cookie. The per-launch capability (a random token, sent to each child as one line on stdin) is required on every request to the local web and API servers (`x-agentry-launch`): the window gets it from its Electron session below JavaScript, the web server adds it to its calls to the local API. A bot's shell that finds a port gets 403.
- Remaining gap: the local sign-in key file `data/local-key` is readable by any process of the same user (as is the keychain-less secrets fallback). The capability stops port access, not file reading.


## Other computers (Tailscale)

Settings → General → Let my other computers connect (default off): the local API is fronted by `tailscale serve --https=443` on this computer's `*.ts.net` name and that name is trusted as a Host. Needs Tailscale running and signed in, MagicDNS and HTTPS Certificates on for the tailnet; the row says which one is missing. Add a computer shows a one-time code. On the other computer: tray or Settings → Servers and sandbox service → Add a server: the address the host shows and the code (leave Key empty). Each computer gets its own key, listed on the host and signed out there. Turning the switch off removes the serve rule and the trusted name. Quitting the app leaves the serve rule pointing at a closed port until the next start. Not covered: phones, Tailscale Funnel, hosted servers with Keycloak.
