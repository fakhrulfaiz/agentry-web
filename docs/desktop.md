# Agentry desktop app

One app that runs Agentry on this computer: the Agentry API (local profile, SQLite) and the web server start as background processes on loopback addresses, and the window shows the web app. Nothing is reachable from the network.

## Install and run

- Linux: run the `Agentry-<version>.AppImage` (make it executable first), or `desktop/dist/linux-unpacked/agentry`.
- Windows and macOS: the installers are configured in `desktop/electron-builder.config.mjs` but have not been built or tested yet.
- Build it yourself: `cd desktop && npm install && node node_modules/electron/install.js`, then `pnpm desktop:build` (assembles `desktop/resources/`, then packs; needs network on the first run).

First launch asks for the model key once (Set up later skips it; the tray item Model key opens the page again), then for the workspace folder (Skip keeps the default).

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

