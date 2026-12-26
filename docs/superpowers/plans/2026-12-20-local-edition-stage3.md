# Local edition, Stage 3: "This computer" runner, local browser, terminals, coding tools, folders, sandbox service Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** In the desktop edition an agent or bot can work on "This computer" (a chosen folder on the host): run commands, use a browser, open a terminal and hand coding to Claude Code or Codex, with a native folder dialog and a refused-folders list; and the desktop can also connect a sandbox service (Windows included) whose computers appear beside "This computer".

**Architecture:** The API keeps one `EnvironmentProvider` seam. A host provider (`local`, already in the API, runs DSH tools on the host under `dsh-sandbox-local`) is exposed as the environment "This computer" when the local profile is on. Browser, terminals and coding runs gain a provider interface with two implementations, sandbox (today, unchanged) and host (new). Folder choice goes through DSH's `ctx.directoryPicker` seam (native dialog in the desktop shell, the existing browse picker elsewhere). The sandbox service is an optional second provider configured by address and key.

**Tech Stack:** TypeScript (API, web), Electron main process (desktop), Playwright MCP, DSH `dsh-sandbox-local` / `directoryPicker`, `node-pty` prebuilds that DSH already ships, Vitest and `node --test`.

**Spec:** `docs/local-desktop-agentry.md` (sandbox tiers, runners), `docs/changes/2026-12-19-windows-first-spike.md`, `docs/changes/2026-12-19-local-stage2b.md`; browser prior art: `~/code/openbot/docs/architecture/browser.md` (BrowserHost, takeover, secrets), `~/code/OpenMausBot/docs/browser-packaging.md` (Chrome choice) and docs `bot-box.md`; backlog "From the OpenMausBot desktop and bot comparison".

## Global Constraints

- Server edition unchanged: nothing here changes behaviour when the local profile is off; existing sandbox browser, terminals and coding runs keep their tests.
- Tiers (user decision 2026-12-20, "This computer"): T0 host with approvals; T1 (default) `dsh-sandbox-local` OS sandbox: confines writes to the chosen workspace; on Windows reads and network stay unconfined and the API host runs on `node.exe` (Windows spike). Fail closed: never silently fall to a weaker tier.
- Refused folders (always, any OS): a drive root, the user's home folder itself, system folders (`C:\Windows`, `C:\Program Files*`, `/usr`, `/etc`, `/bin`, `/sbin`, `/System`, `/Library`), the Agentry data folder and anything containing or inside it; chosen folders must exist and be writable; a first use of any new folder asks for approval. Pure functions, unit-tested with `path.win32` and `path.posix`.
- Bots are always in the local edition. A bot's shell must not reach the local API as owner and sees an empty private data folder (OpenMausBot bot-box rule): enforced and tested.
- Browser: per-bot/per-workspace allow switch; one profile per bot under the data folder, never the user's own browser profile; the user's installed Edge or Chrome is used when present (Windows always has Edge), otherwise the Chromium shipped in Electron is NOT assumed: report "no browser" clearly. Secrets are entered by `submit_secret`-style tools that never pass through the model.
- Keys: a sandbox service key lives in the OS keychain and reaches the API host through its config file/stdin channel, never a command line or a bot-visible environment.
- No LibreOffice. No explanatory UI copy beyond errors. Commit by explicit path as `fakhrulfaiz <fakhrulfaiz2003@gmail.com>`, no AI attribution, no push. Repos: `~/code/dsh-agents-api` (branch off `feat/local-edition-stage1`, name `feat/local-edition-stage3`), `~/code/agentry-web` (develop). Windows checks through WSL interop use one temp folder under `C:\Users\User\AppData\Local\Temp\agentry-win-<name>-<random>`, deleted afterwards; never signal processes by name.
- Toolchain: `export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH DSH_ROOT=/home/mffaiz/code/dsh-pinned NODE_OPTIONS=--max-old-space-size=8192` for API typecheck; the owner's live services (3000/3080/3090, agentry-postgres, agentry-egress, bouquet, the live Telegram bot, `~/.dsh`) are off limits.

## Review Focus

- A bot told to write outside its workspace (`..\`, an absolute path, a symlink, a Windows junction, a UNC path) is refused or confined, on Linux and (as far as testable) Windows.
- The refused-folders list: choosing `C:\`, the home folder, a parent or child of the data folder fails with a named error, and a folder is never silently accepted.
- With no installed browser: the browser tool answers a clear "no browser available" and the chat continues.
- Switching a chat between "This computer" and a sandbox computer never mixes their files, profiles or running terminals.
- A sandbox service that is unreachable or rejects the key shows an error on its computers only; "This computer" keeps working.

---

### Task 1: Map the seams (read-only, short note)

**Files:** Create `docs/changes/2026-12-20-stage3-seams.md` in the web repo (not committed by the implementer).

- [ ] **Step 1:** Read and record, with file and line references: the `EnvironmentProvider` interface and the existing `local` provider (`src/environment/*`, `src/local/*`); how `src/mount-browser.ts` obtains a sandbox and the envd stdio bridge; how `src/gateway/terminals.ts` and `src/gateway/environments.ts` use provider methods; what `src/coding/targets.ts` needs from a sandbox id (`reserve(sandboxId, ...)`, `codingHost()`), and how `src/coding/` starts Claude Code and Codex there; how `bot-computer.ts` picks a bot's computer; DSH's `ctx.directoryPicker` seam (`~/code/deepseek-harness/packages/host/directory-picker*`, `api-workspace-controller`) and how Agentry's project folder routes (`FolderPicker` loader, `/agents/...folders`) would call it.
- [ ] **Step 2:** For each of browser, terminals, coding: the exact smallest interface a host implementation must satisfy, and what from the sandbox path can be reused. This note decides the signatures used below; where it contradicts this plan, the note wins and the deviation is reported.

### Task 2: "This computer" environment, workspace tiers, refused folders

**Files:**
- Create: `src/local/computer.ts` (the environment record and tier), `src/local/folders.ts` (refused-folders rules)
- Modify: `src/gateway/environments.ts` (list/create "This computer" when the local profile is on), `profiles/local.patch.yml`, `src/bot-computer.ts` (default bot computer on the local edition is "This computer")
- Test: `tests/local-computer.spec.ts`, `tests/local-folders.spec.ts`

**Interfaces:**
- Produces: `export type LocalTier = 't0' | 't1'`; `export function checkFolder(input: { path: string; dataDir: string; platform: NodeJS.Platform; home: string; exists(p): boolean; writable(p): boolean }): { ok: true; path: string } | { ok: false; reason: 'root' | 'home' | 'system' | 'data' | 'missing' | 'readonly' }`; the environment `{ id: 'this-computer', kind: 'host', tier, workspace }` listed by `GET /agents/environments` when the local profile is on.

- [ ] **Step 1: Write failing tests:** `checkFolder refuses C:\, D:\, /, the home folder, C:\Windows, C:\Program Files, /usr, /etc, a parent and a child of the data folder`, `accepts D:\code\app and /home/u/proj`, `win32 case-insensitive and trailing-separator forms are treated as the same folder`, `This computer is listed only when the local profile is on`, `a bot's default computer on the local edition is This computer`, `tier t1 is the default and an unavailable t1 fails closed instead of falling to t0`.
- [ ] **Step 2: Run → FAIL. Step 3: Implement.** **Step 4: Run → PASS** plus `pnpm typecheck`. **Step 5: Commit:** `feat: This computer environment, tiers and refused folders`.

### Task 3: Native folder dialog for projects, chats and bots

**Files:**
- Modify (API): the project/chat folder routes to ask `ctx.directoryPicker` when present, else `listFolders`; every chosen path goes through `checkFolder`
- Modify (web): the project dialog and the new-chat controls show "Choose folder" (button, native dialog result) when the API reports the picker capability, else the column `FolderPicker`; a per-chat folder choice beside the agent and environment controls; a per-bot home folder in the bot's computer settings
- Modify (desktop): main-process dialog handler (reuse the Stage 2b workspace dialog code), exposed through the preload and wired as the host's directory picker
- Test: API `tests/local-folder-routes.spec.ts`; web `tests/component/choose-folder.spec.tsx`; desktop `desktop/tests/folder-dialog.node-test.mjs`

- [ ] **Step 1: Write failing tests:** `a refused folder returns 422 with its reason`, `with the picker capability the dialog result is used and checked`, `without it the browse picker is used (server edition unchanged)`, `the web shows Choose folder only when capability is advertised in GET /agents/features`, `a new folder asks for approval on first use`.
- [ ] **Step 2: Run → FAIL. Step 3: Implement.** **Step 4: Run → PASS. Step 5: Commit:** `feat: choose any folder with the native dialog, with refused folders`.

### Task 4: Browser provider (sandbox and host)

**Files:**
- Create: `src/browser/provider.ts` (interface), `src/browser/host-browser.ts`, `src/browser/find-browser.ts`
- Modify: `src/mount-browser.ts` (select provider by the chat's environment), web browser controls to show host browser state like the sandbox one where the panel supports it
- Test: `tests/browser-provider.spec.ts`, `tests/find-browser.spec.ts`

**Interfaces:**
- Produces: `export interface BrowserProvider { start(input: { owner: string; botOrChatId: string; profileDir: string }): Promise<{ mcp: McpServerSpec; stop(): Promise<void> }> }`; `export function findBrowser(platform, env, exists): { path: string; kind: 'edge' | 'chrome' | 'chromium' } | undefined` (Windows: `%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe` then Chrome paths; macOS app bundles; Linux PATH names); the host provider runs the same Playwright MCP the sandbox runs, on the host, with `--executable-path`, `--user-data-dir <data>/browser/<bot>` and headless unless takeover is requested.

- [ ] **Step 1: Write failing tests:** `findBrowser prefers Edge on win32 and falls back to Chrome`, `returns undefined with no browser`, `the host provider uses a per-bot profile folder inside the data folder and never the user's profile`, `with no browser the tool answers "no browser available" and the chat continues`, `the server edition still mounts the sandbox browser unchanged`, `a bot with the browser switch off gets no browser tool`.
- [ ] **Step 2: Run → FAIL. Step 3: Implement.** Use Task 1's note for the bridge differences (no envd stdio bridge on the host: direct stdio spawn; scrub environment). **Step 4: Run → PASS. Step 5: Commit:** `feat: browser provider for This computer`.

### Task 5: Terminals and coding tools on This computer

**Files:**
- Modify: `src/gateway/terminals.ts` (host terminals through the host provider's PTY: DSH ships `node-pty` prebuilds for win32/linux), `src/coding/targets.ts` and the coding start path (a host target without `sandboxId`: runs the installed `claude`/`codex` CLI in the chosen folder with the user's own login; the budget and ledger behave as today; the run is confined by the chat's tier where the platform supports it, else it requires approval per command), signed-in detection for host CLIs (`claude --version` / login state files, read-only)
- Test: `tests/local-terminals.spec.ts`, `tests/coding-host-target.spec.ts`

- [ ] **Step 1: Write failing tests:** `a host chat gets a coding target for each installed and signed-in tool`, `no installed tool gives no target and a clear reason`, `the host run starts in the chosen folder and refuses a cwd outside it`, `the run's environment excludes the Agentry keys and the vault secrets (coding tools must not read a chat's vault secrets on the local edition)`, `a terminal opens in the workspace, resizes, and closes with no process left` (fake pty), `server edition: sandbox targets unchanged`.
- [ ] **Step 2: Run → FAIL. Step 3: Implement.** **Step 4: Run → PASS. Step 5: Commit:** `feat: terminals and coding tools run on This computer`.

### Task 6: Sandbox service connection in the desktop (Windows included)

**Files:**
- Modify (desktop): `desktop/settings.mjs` (service address), `desktop/secrets.mjs` (key), tray item and a small page "Sandbox service" (address, key, Test; errors only), `desktop/children.mjs` (pass `AGENTRY_SANDBOX_URL`/`KEY` to the API host only, through the API child's private config channel)
- Modify (API): nothing if `sandbox.url/key` already work in the local profile; add a probe route or reuse `GET /agents/environments` connection state; show the service's computers beside "This computer"
- Test: `desktop/tests/sandbox-service.node-test.mjs`

- [ ] **Step 1: Write failing tests:** `address rules: https, loopback, or *.ts.net over http; others refused`, `Test refuses an unreachable address, a rejected key (401) and a non-sandbox server, each with its own message`, `the key is stored in secrets and never in settings.json or the child's command line`, `with no service configured only This computer is listed`, `a rejected key marks only the service's computers as unavailable`.
- [ ] **Step 2: Run → FAIL. Step 3: Implement.** **Step 4: Run → PASS. Step 5: Commit:** `feat: desktop can connect a sandbox service`.

### Task 7: Verify on Linux and Windows, docs

- [ ] **Step 1:** Run `node --test desktop/tests/`, API `pnpm typecheck` and the new specs plus `pnpm test:no-bots`, web `pnpm typecheck && pnpm exec vitest run`.
- [ ] **Step 2:** Live check on the unpacked app under xvfb (Linux) and through WSL interop on Windows (one temp folder, no installer): This computer environment listed, folder dialog path with a refused folder (`C:\` rejected), host browser starts with Edge on Windows (headless, load a local file URL), a terminal opens, a fake coding CLI target is detected and run in the chosen folder, a sandbox-service address that is unreachable shows an error while This computer works. No model key and no real channel: drive the API directly with the generated key.
- [ ] **Step 3:** Update `docs/desktop.md`, `AGENTS.md`, `CHANGELOG.md` (dated), `docs/backlog.md` (what remains: signing, macOS, real window/tray/keychain checks, a real model turn on each runner, browser live view and takeover on the host, Electron-Chromium option, running the sandbox service locally through Docker/WSL2). **Step 4: Commit:** `docs: local edition Stage 3`.
