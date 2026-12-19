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
