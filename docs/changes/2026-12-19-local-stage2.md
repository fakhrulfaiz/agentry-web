# Local edition Stage 2: findings (2026-12-19)

Web `develop`: `desktop/` (Electron 44.11.5, children on `ELECTRON_RUN_AS_NODE`), `scripts/desktop-assemble.sh`, `docs/desktop.md`. API branch `feat/local-edition-stage1`: commit `6a9f9cd` adds `lib/sqlite/schema.sql`, `profiles/local.patch.yml` and `scripts/local-key.ts` to the package `files`. Nothing pushed. Run on Linux x64 (WSL2) only, under xvfb with `--no-window`; no real window or tray was seen.

## Numbers (Linux x64)
- Assembled `desktop/resources`: dsh 842 MB, plugin (API + chat + Telegram adapter) 125 MB, web 108 MB. `linux-unpacked` 1.4 GB; AppImage 395 MB (the spike estimated about 200 MB from xz).
- Idle 120 s after ready: shell group (Electron main, Chromium helpers, Xvfb) 512 MB RSS, API child group 217 MB, web child 142 MB.
- SIGKILL of the API child: back up in 3.6 s (1 s backoff + restart + health); the web proxy answered again. Web child SIGKILL likewise recovers. Tray Quit path (SIGTERM to the shell, same `lifecycle.quit()`): no process and no port left. SIGKILL of the shell: children and their groups gone within a few seconds (`guard.mjs`).

## Findings
- `safeStorage.isEncryptionAvailable()` is false under xvfb with no dbus/keyring: encrypting throws. `secrets.mjs` stores the random secrets (secrets key, session secret) in 0600 `.plain` files then, and refuses the model key unless forced.
- DSH's own web UI starts as a second loopback port with a token (`dsh web: http://127.0.0.1:<port>/?token=...` in `api.log`). Not removed here. CORRECTION 2026-12-20: it is not a second port; DSH's web server is the same listener the API is mounted on (one `--port`, 127.0.0.1), so it cannot be switched off, and the launch capability already answers 403 without the token. The URL is no longer printed to `api.log` (`QUIET_WEB_RUNTIME` in `desktop/children.mjs`).
- A sandboxed preload cannot be ESM: `preload.cjs`, not `preload.mjs`.
- `files` in electron-builder must list every module (a missed `signin.mjs` crashed the packaged app on import); the config now globs `*.mjs`.
- The API repo's `pnpm build` needs `DSH_ROOT` (the assemble script sets the pinned checkout for the build only; the runtime DSH root is an empty folder).
- The tray has an extra item, Model key, so "Set up later" is not a dead end.
- The window signs in by posting the local key to its own web server and copying the session cookie (`signin.mjs`), so the person never sees a sign-in page.

## Not verified
- Windows NSIS and macOS dmg builds and runs; the AppImage itself was built but not run; a real window, tray and start-at-login on a desktop; a real model key and an agent turn (bwrap/Landlock under Electron); launch while offline; the keychain on a machine with a keyring.
