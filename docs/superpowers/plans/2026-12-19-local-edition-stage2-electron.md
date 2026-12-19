# Local edition, Stage 2: Electron shell that keeps Agentry always ready Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One installable desktop app that starts the Agentry API (local profile, SQLite) and the web server as supervised children on loopback, shows the web UI in a window, stays running in the tray, starts at login, and keeps the model key in the OS keychain.

**Architecture:** A thin Electron main process in `desktop/` (plain ESM `.mjs`, no renderer code of its own beyond a first-run page) supervises two children on free loopback ports with a per-launch environment: the DSH host running the Agentry local profile, and the Next.js standalone server (`server.mjs`). The window loads `http://127.0.0.1:<web port>`. Closing the window hides it; the app keeps running. The server edition is untouched: nothing in `src/` or the API changes except where a task says so.

**Tech Stack:** Electron, electron-builder, Node `node:test` for shell logic, existing Next.js standalone output, API local profile and `scripts/local-launch.sh` as the working reference.

**Spec:** `docs/local-desktop-agentry.md` (packaging, sandbox tiers, always-on sections); findings `docs/changes/2026-12-19-local-stage1.md` and `2026-12-19-local-launcher-stage0.md`; peer references (read first, copy patterns, never their code verbatim): `~/code/OpenMausBot/electron/` (`server-supervisor.mjs`, `always-on-home.mjs`, `secure-credentials.mjs`, `electron-builder.yml`), `~/code/deepseek-harness/apps/desktop` and `apps/desktop-host` (DSH's own host child, per-launch credential, welcome window).

## Global Constraints

- Everything binds to `127.0.0.1` on free ports (never 3000, 3080, 3090 or a fixed port); the window must load the same `http://127.0.0.1:<port>` origin the web server sees (its origin check); no HTTPS needed.
- Child environments are built from an allow-list, never inherited: no variable from the user's shell, and no `.env` file is read (DSH loads `<DSH_ROOT>/.env` for names the environment does not define: the shell ships a `DSH_ROOT` without a `.env` and also sets every name that file could define to empty).
- Secrets: the model key, the secrets key and the session secret live in the OS keychain via Electron `safeStorage`; if `getSelectedStorageBackend()` reports `basic_text` (Linux without a keyring) the shell warns and refuses to store the model key unless the user confirms.
- Data directory: Electron `userData` (`%APPDATA%/Agentry`, `~/Library/Application Support/Agentry`, `~/.config/Agentry`) holds the SQLite file, `local-key`, workspaces and DSH home; mapped to `AGENTRY_WEB_DATA_DIR` and the API's `database.file`.
- One instance: `app.requestSingleInstanceLock()`; a second launch focuses the first.
- Node: DSH needs Node `^24.22.3 || >=26.13.1`; the web app dev toolchain is 24.19.0. The children run on whatever runtime Task 0 decides; never on the user's system Node.
- Bots are always in the local edition; `AGENTRY_FEATURES_DISABLE` is honored from a settings file, not the shell environment.
- No auto-update, signing or notarisation in this stage (Stage 4). No Windows installer verification possible in WSL: the Windows target is configured and marked unverified.
- Commit by explicit path as `fakhrulfaiz <fakhrulfaiz2003@gmail.com>`, no AI attribution, work on `develop` (or a branch off it) in `~/code/agentry-web`, no push. Never touch the owner's live services (ports 3000/3080/3090, `agentry-postgres`, `agentry-egress`, `bouquet`, the live Telegram bot, `~/.dsh`); tests use their own ports and temp dirs.
- Toolchain: `export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH`; CHANGELOG dated bullet; `AGENTS.md` and `docs/backlog.md` updated.

## Task 0 outcome (spike `docs/changes/2026-12-19-electron-runtime-spike.md`, 2026-12-19) - binds Tasks 1 to 6

- Runtime decided: both children run on Electron's own Node with `ELECTRON_RUN_AS_NODE=1`; Electron is pinned to exactly `44.11.5` (no caret). DSH accepts only Electron 43.0.0, 44.0.0, 44.7.0, 44.11.5 and 45.0.0-alpha.6 (`node-addon-require-builtin`); 43.5.0 and 45.8.2 fail to boot the host. The shell checks `process.versions.electron` at startup and shows a clear error if it is not in that list. No separate Node binary.
- The packed API lacks `lib/sqlite/schema.sql`, `profiles/local.patch.yml` and `scripts/local-key.ts`: add them to the API's `package.json` `files` (branch `feat/local-edition-stage1` in `~/code/dsh-agents-api`, commit there) or copy them in `desktop-assemble.sh`; the bundle also needs the peers `chat` and `@chat-adapter/telegram` (4.45.0) installed beside the API.
- electron-builder drops a top-level `node_modules` inside an `extraResources` copy: use a separate entry `{ from: web/node_modules, to: web/node_modules }` and `filter: ["**/*", ".next/**"]` on the main web entry.
- Size: DSH npm closure is 841 MB of an about 1.1 GB unpacked app (installer about 200 MB, estimated). Trimming `libreoffice-kit-linux` (244 MB) boots fine but its effect on Office preview/render is unknown: keep it in this stage, list trimming as a backlog item.
- The native addon cache `$TMPDIR/node-addon-native-custom-loader-<uid>` is shared with any other DSH of the same addon version; harmless, document it.
- Not yet verified: a real agent turn under Electron (needs a model key), Windows and macOS boots.

## Review Focus

- Killing the API child (SIGKILL) restarts it with backoff 1 s, 2 s, 4 s, then every 5 minutes; the window shows a reconnecting state, never a blank page; killing the web child likewise.
- Closing the window, then `Quit` from the tray stops both children and leaves no process or port behind; a crash of the shell leaves no orphaned children (they exit when the parent dies).
- Launch with the machine offline: the app starts, bots poll and retry, nothing crashes.
- A second launch while running focuses the existing window and starts no second set of children.
- Environment scrubbing: a test starts a fake child and asserts it sees none of the user's `DEEPSEEK_API_KEY`, `DATABASE_URL`, `AGENTRY_*`-from-shell values and no `.env`-sourced names.

---

### Task 0: Runtime and bundle spike (decides the runtime)

**Files:**
- Create: `docs/changes/2026-12-19-electron-runtime-spike.md`

- [ ] **Step 1:** Find the Node version bundled in the Electron release the peers use (`~/code/OpenMausBot/package.json`, DSH desktop) and the newest stable Electron; record whether it satisfies DSH's `^24.22.3 || >=26.13.1` (`process.versions.node` under `ELECTRON_RUN_AS_NODE=1`).
- [ ] **Step 2:** If it does, the children use `ELECTRON_RUN_AS_NODE` (one runtime, smaller installer). If not, decide between a pinned Node binary shipped in `resources/node/` or waiting for a newer Electron; measure both installer sizes from `electron-builder --dir` output.
- [ ] **Step 3:** Record which native or optional packages the DSH host and API need at runtime (Landlock/bwrap helpers, `node:sqlite`), whether they load under the chosen runtime, and the unpacked size of API `lib/` + DSH packages + web standalone.
- [ ] **Step 4: Commit** the note: `docs: Electron runtime and bundle spike`. Later tasks follow its decision (the plan assumes `ELECTRON_RUN_AS_NODE`; change task text only where the spike says otherwise).

### Task 1: Shell scaffold and supervisor module

**Files:**
- Create: `desktop/package.json` (or root scripts, per the spike), `desktop/main.mjs`, `desktop/supervisor.mjs`, `desktop/ports.mjs`, `desktop/env.mjs`
- Test: `desktop/tests/supervisor.node-test.mjs`, `desktop/tests/env.node-test.mjs`

**Interfaces:**
- Produces: `export function supervise(spec: { name: string; command: string; args: string[]; env: Record<string,string>; cwd: string; healthUrl?: string; onState(state: 'starting'|'up'|'restarting'|'failed', info: {attempt:number;nextInMs?:number}): void }): { stop(): Promise<void>; state(): string }` (backoff 1000, 2000, 4000 then 300000 ms; healthy once `healthUrl` answers 2xx or any HTTP response for the web server; children die with the parent); `export function freePort(): Promise<number>` (loopback); `export function childEnv(allow: Record<string,string>, blank: string[]): Record<string,string>` (returns only the allow-list plus the blanked names set to empty, never `process.env`).

- [ ] **Step 1: Write failing tests:** `backoff runs 1s 2s 4s then 5min` (fake timers), `a crashing child restarts and reports restarting with nextInMs`, `stop() ends the child and does not restart`, `childEnv drops every inherited variable and blanks the listed names`, `freePort returns a bindable loopback port`.
- [ ] **Step 2: Run** `node --test desktop/tests/` → FAIL. **Step 3: Implement** the three modules. **Step 4: Run → PASS. Step 5: Commit:** `feat: desktop supervisor, ports and scrubbed child environment`.

### Task 2: Start the API host and the web server

**Files:**
- Create: `desktop/children.mjs`, `desktop/paths.mjs`
- Modify: `desktop/main.mjs`
- Test: `desktop/tests/children.node-test.mjs`

**Interfaces:**
- Consumes: Task 1; the Stage 1 local profile and key bootstrap in the API repo (`profiles/local.patch.yml`, `ensureLocalKey`), and the exact command lines in `scripts/local-launch.sh`.
- Produces: `export function startAgentry(opts: { resources: string; userData: string; features?: string[]; modelKey?: string; onState(s: AppState): void }): Promise<{ webUrl: string; key: string; stop(): Promise<void> }>` where `AppState = { api: string; web: string }`.

- [ ] **Step 1: Write failing tests** (fake commands standing in for the children): `the API starts first and the web server only after the API health answers`, `the web child gets AGENTRY_API_URL, apikey mode, a generated session secret of at least 32 bytes and a free port`, `the API child gets database.file under userData and AGENTRY_PUBLIC_WEBHOOKS off`, `the same key is returned after a restart of the shell` (key file reused), `neither child sees the parent environment`.
- [ ] **Step 2: Run → FAIL. Step 3: Implement** by porting `local-launch.sh` (sqlite mode) to JS; paths resolve to packaged `resources/` in a build and to the repo checkouts when run with `--dev` (flag documented in the file header). **Step 4: Run → PASS. Step 5: Commit:** `feat: desktop starts the local API host and web server`.

### Task 3: Window, tray, always-on

**Files:**
- Modify: `desktop/main.mjs`; Create: `desktop/tray.mjs`, `desktop/autostart.mjs`, `desktop/assets/tray.png` (and a template icon for macOS)
- Test: `desktop/tests/autostart.node-test.mjs`, `desktop/tests/lifecycle.node-test.mjs`

**Interfaces:**
- Produces: `export function setAutostart(enabled: boolean, platform: NodeJS.Platform, io: { app; fs; home: string }): void` (Windows/macOS through `app.setLoginItemSettings({ openAtLogin, openAsHidden })`, Linux through `~/.config/autostart/agentry.desktop`); `export function createLifecycle(deps): { onWindowClose(e): void; quit(): Promise<void> }` (close hides the window while children run; only `quit()` stops them).

- [ ] **Step 1: Write failing tests:** `Linux autostart writes and removes the .desktop file`, `closing the window hides it and does not stop the children`, `quit stops both children and exits`, `a second instance focuses the window`, `the tray menu has Open, Start at login (checkbox), Features, Quit`.
- [ ] **Step 2: Run → FAIL. Step 3: Implement** window (loads `webUrl`, `contextIsolation` on, `nodeIntegration` off, external links open in the system browser, navigation locked to the loopback origin), tray, autostart default on at first run (the user can switch it off from the tray), a reconnecting overlay page driven by `AppState`. **Step 4: Run → PASS. Step 5: Commit:** `feat: desktop window, tray, close-to-tray and start at login`.

### Task 4: First run, model key and settings

**Files:**
- Create: `desktop/secrets.mjs`, `desktop/settings.mjs`, `desktop/firstrun/index.html`, `desktop/preload.mjs`
- Modify: `desktop/children.mjs`
- Test: `desktop/tests/secrets.node-test.mjs`, `desktop/tests/settings.node-test.mjs`

**Interfaces:**
- Produces: `export function createSecrets(deps: { safeStorage; fs; dir: string }): { get(name): string|undefined; set(name, value): void; backend(): string }` (encrypted with `safeStorage`, files 0600; throws `WeakBackendError` unless forced when the backend is `basic_text`); `export function loadSettings(dir): { features: string[]; autostart: boolean }` (JSON file, defaults bots on, autostart on).

- [ ] **Step 1: Write failing tests:** `set then get returns the value and the file is not plaintext`, `basic_text backend refuses to store the model key without force`, `first run with no model key shows the welcome page with Set up later`, `the model key is passed to the API child as DEEPSEEK_API_KEY and to nothing else`, `settings default to bots on and autostart on`.
- [ ] **Step 2: Run → FAIL. Step 3: Implement** the welcome page (one field, Save and Set up later, no explanatory copy beyond errors), IPC through the preload only, and the Features tray submenu writing `settings.json` then restarting the API child. **Step 4: Run → PASS. Step 5: Commit:** `feat: desktop first run, model key in the keychain and feature settings`.

### Task 5: Package and smoke-test

**Files:**
- Create: `desktop/electron-builder.config.mjs`, `scripts/desktop-assemble.sh` (builds API `lib/` from the pinned ref, DSH packages, web standalone into `desktop/resources/`; no `.env`), `desktop/tests/smoke.node-test.mjs`
- Modify: `package.json` (scripts `desktop:dev`, `desktop:build`), `.gitignore` (`desktop/resources`, `desktop/dist`)

- [ ] **Step 1:** Write `desktop-assemble.sh` reusing the build steps of `scripts/local-launch.sh`; the DSH root it assembles has no `.env`.
- [ ] **Step 2:** Configure electron-builder targets: Linux `dir` and AppImage (verified here), Windows NSIS and macOS dmg (configured, unverified, say so in the file header).
- [ ] **Step 3: Write the smoke test:** run the unpacked app headless (`xvfb-run` if installed, otherwise the shell's `--no-window` flag which runs everything except creating the window) with a temp `userData`: assert the web login page answers on the reported port, `GET /agents/features` answers through the web proxy with the printed key, a wrong key gets 401, SIGKILL of the API child is followed by recovery, `Quit` leaves no child and no port.
- [ ] **Step 4: Run** `pnpm desktop:build` then the smoke test; record installer/unpacked sizes and idle RSS of shell + both children after 2 minutes. **Step 5: Commit:** `feat: package the desktop app and smoke-test it`.

### Task 6: Docs and backlog

- [ ] **Step 1:** `AGENTS.md` (web): a "Desktop app" section (layout of `desktop/`, how to run `desktop:dev`, the env-scrubbing rule, never read `.env`), `docs/backlog.md` (mark Stage 2, list Stage 3 and 4 items and the unverified Windows/macOS targets), `CHANGELOG.md` dated bullet, a short `docs/desktop.md` user note (install, tray, start at login, where data lives, how to reset).
- [ ] **Step 2: Run** `pnpm typecheck && pnpm exec vitest run` (web unaffected) and `node --test desktop/tests/`. **Step 3: Commit:** `docs: desktop app`.

### Task 7: Connections (Local plus hosted servers; added 2026-12-19, run after Tasks 1 to 6)

User decision: the desktop app is local first, and can also connect to a hosted Agentry by API URL and key; Local stays local, the active connection can be switched, and the window then loads everything from that server.

**Files:**
- Create: `desktop/connections.mjs`, `desktop/switcher` (tray submenu plus a small switcher page for add/edit/remove), `desktop/tests/connections.node-test.mjs`
- Modify: `desktop/children.mjs` (the web child takes the active API url and key; switching restarts only the web child), `desktop/tray.mjs`, `desktop/main.mjs`, `desktop/secrets.mjs` (server keys live there)
- Docs: `docs/desktop.md`, `AGENTS.md`, `docs/backlog.md`, `CHANGELOG.md`

**Interfaces:**
- Produces: `type Connection = { id: string; name: string; kind: 'local' | 'server'; url?: string }` (keys are never in this object; `secrets.get('connection:<id>')`); `export function createConnections(deps: { dir: string; secrets; fetch }): { list(): Connection[]; add(input: { name: string; url: string; key: string }): Promise<Connection>; remove(id): void; active(): Connection; setActive(id): void }` (`add` probes `GET <url>/health` and `GET <url>/v1/agents/features` with the key and refuses on failure; the local connection cannot be removed; non-loopback `http://` urls are refused).

- [ ] **Step 1: Write failing tests:** `Local is always present and cannot be removed`, `add refuses an unreachable url, a wrong key (401) and a non-HTTPS non-loopback url`, `the key is stored in secrets and never in connections.json`, `switching restarts only the web child and leaves the API host running`, `after switching the web child talks to the chosen api url with that connection's key`, `each connection keeps its own web session (a separate session cookie name or data dir)`, `a server whose API version is older than the web app shows a mismatch warning in the switcher state`.
- [ ] **Step 2: Run → FAIL. Step 3: Implement** the store (`connections.json` in userData plus keys in the keychain), the tray submenu "Server: <name>" (radio list plus Add server and Manage), the add/manage page (name, URL, key, Test, errors only), and the web child restart. Keycloak servers are out of scope: an `add` that finds the server needs browser sign-in says so in an error. **Step 4: Run → PASS** plus `node --test desktop/tests/`. **Step 5: Commit:** `feat: desktop connections, Local plus hosted servers`.

Review focus for Task 7: a wrong or revoked server key shows a clear "key rejected" state and switching back to Local always works; the local host keeps polling bots while a server is active; a server that goes offline does not freeze the window.

**Task 7 additions from the OpenMausBot comparison** (`docs/research/2026-12-19-openmausbot-ports.md`, Part 1; these bind Task 7 and override the simpler text above where they differ):
- Our case differs: the local UI talks to a remote API with a key, so UI-newer-than-API skew and a shared origin (`127.0.0.1:<port>`) for localStorage are new problems. Use one Electron session partition per connection (`persist:conn-<id>`), cleared on Forget; and capability flags instead of a version gate (use a feature only if the server advertises it in `GET /agents/features`; a 404 on a newer route means "server needs updating", not "connection failed"; show a warning only when the server is older, never when the version is unknown).
- Identity pin: add a public descriptor route to the API (`GET /agents/server`: stable server UUID, label, version, capabilities) in the API repo on its branch; save the id per connection, refuse "this address now points to a different server", and refuse adding the app's own local API.
- Add failure taxonomy: dns, certificate, refused, timeout, not-Agentry, 401 key rejected, 403 key not allowed, Keycloak-only, own local API. Transport rule stays strict: HTTPS, loopback, or `*.ts.net` over http; no RFC1918 http (a key in a header over a LAN IP travels in clear).
- Per-server status `ok | transient | blocked`: only 401/403 is "key rejected"; network errors are never reworded as rejected; jittered backoff 2 s to 5 min, "Can't reach" after 2 minutes, retry on window refocus.
- Latest-click-wins switching with a 3 s reachability pre-check before leaving the current connection (Try again / Remove / Stay); never navigate to a dead server; start-up falls back silently to Local when the remembered server cannot answer.
- Make the active connection obvious: window title, tray tooltip, a colour dot per connection, one line that bots live where they were made, and a warning not to give the same Telegram token to Local and a server.
- Keys: never in a child's environment (stdin or IPC; a bot shell can read `/proc/<pid>/environ`). Same-machine owner rule for the local API: a per-launch capability header, a browser is never the owner, bot shells must not reach the API as owner, other Electron sessions are blocked from the ports, only the shell's own page may call the connection IPC; add an Electron permission allow-list.
- Shape `Connection` so a later one-time pairing code can slot in. Avoid: multi-kind places, vendor-account pairing and relay, live bot move (start with export/import with schedules paused; never run a schedule on both sides).

