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
- Not yet checked: the installer itself, SmartScreen (unsigned), a real window, tray and Start at login, the keychain, a path with spaces, a long install path or a non-ASCII user name, terminals (`node-pty` install scripts are blocked), a real agent turn.

## Office previews

The desktop app does not ship the LibreOffice runtime (190 to 250 MB; `--with-office` adds it). Without it `.xlsx` opens in the sheet viewer and `.docx` as text (converted in the browser); `.pptx`, `.ppt` and `.doc` previews show "Preview is not available for this file here" with a Download button. Sheets, documents and slides made by Agentry itself open in their own editors. The API answers 503 `render_unavailable` for the Office-to-PDF route; the server Docker image is unchanged.

## Workspace folder

The folder where chats keep their files. Default `<Documents>/Agentry`, created on first use. Choose another with the system folder dialog on the welcome page or from the tray item Workspace folder...; the API restarts on it. Existing chat folders stay where they were (they are not moved). The folder must be writable and cannot be, contain or sit inside the app data folder (below); a symbolic link into it is refused too. Windows drive letters, backslashes and network shares (`\\server\share\folder`) are accepted; a whole drive, a relative path or a device path is not.

## Tray

Closing the window hides it; Agentry keeps running. The tray icon has Open, Model key, Workspace folder..., Start at login (on by default), Features (Bots) and Quit. Quit stops both background processes. Launching the app again while it runs shows the existing window.

If the API or the web process stops, it restarts after 1 s, 2 s, 4 s and then every 5 minutes; the window shows Reconnecting meanwhile. If the app itself is killed, the background processes end within a few seconds.

## Where things live

- Data directory: `%APPDATA%/Agentry` (Windows), `~/Library/Application Support/Agentry` (macOS), `~/.config/Agentry` (Linux). It holds `data/agentry.db` (SQLite), `data/local-key` (the sign-in key), `uploads/`, `dsh/`, `logs/api.log` and `logs/web.log`, `settings.json` and `secrets/`.
- The model key, the secrets key and the web session secret are stored through the operating system keychain (Electron safeStorage). Without a keyring on Linux the model key is refused unless you confirm storing it unprotected; the other two are then kept in 0600 files.
- Start at login: the tray checkbox; on Linux it is `~/.config/autostart/agentry.desktop`.

## Reset

Quit from the tray, then delete the data directory (all chats, agents and keys go with it). To keep the data but start fresh settings, delete only `settings.json` and `secrets/`.

## Servers (connections)

The tray item Server lists This computer and any hosted Agentry servers you added by address and key (Add server... / Manage...). Only the web server restarts when you switch; the local API keeps running (bots and schedules on this computer keep working). The window title, the tray tooltip, a coloured bar along the top of the page and a coloured dot in the list say which one is active. Bots live where they were made: do not give one Telegram bot token to This computer and a server.

Design choices:
- Address rule: https, or plain http only to this computer or a `*.ts.net` name. Other plain http (LAN addresses included) is refused, because a key in a header would travel in the clear. No user name or password in the address; `/v1` and a trailing slash are dropped.
- Identity: a server answers `GET /v1/agents/server` without a key (id, label, version, capabilities; API 0.7+ on `feat/local-edition-stage1`). The id is saved with the connection; an address that later answers with another id is refused ("points to a different server"), and the app's own local API cannot be added. A server without that route is "too old to connect".
- Why add fails (each says so): not found (dns), certificate, refused, timeout, not Agentry, too old, key rejected (401), key not allowed (403), needs browser sign-in (Keycloak only), this app's own server. Keycloak and pairing codes are not supported yet; the saved shape (`label`, `createdAt`, `lastOk`) leaves room for a one-time code.
- Health per server: ok, transient (network, timeout, restart: retried after 2 s doubling to 5 min with jitter, "Can't reach" after 2 minutes, a window refocus retries at once) or blocked (only a 401/403, or a different server: waits for a new key). A server older than the app only warns; an unknown version never does. A newer route that answers 404 is shown as "needs updating", not as a failed connection.
- Switching: the latest click wins; a server must answer within 3 s before the window leaves where it is (Try again / Remove / Stay otherwise). Launch opens the remembered server only if it answers within 3 s, otherwise it silently shows This computer with a one-line notice.
- Browser isolation: one Electron session per connection (`persist:conn-<id>`), so storage and cookies never mix; Remove clears that session. Other sessions are blocked from the local ports. Permissions: notifications, clipboard and fullscreen only.
- Keys: kept in the secrets store, never in `connections.json`, never in a child's environment or command line. The shell sends a connection's key once, in the body of the web server's own sign-in call over loopback; the web server checks it with the API and keeps it only in its sealed session cookie. The per-launch capability (a random token, sent to each child as one line on stdin) is required on every request to the local web and API servers (`x-agentry-launch`): the window gets it from its Electron session below JavaScript, the web server adds it to its calls to the local API. A bot's shell that finds a port gets 403.
- Remaining gap: the local sign-in key file `data/local-key` is readable by any process of the same user (as is the keychain-less secrets fallback). The capability stops port access, not file reading.

