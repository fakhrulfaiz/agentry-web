# Stage 3 seams (read-only map), 2026-12-20

API = `~/code/dsh-agents-api` (branch `feat/local-edition-stage3`). Not committed. Where this note differs from the plan, the note wins (Deviations at the end).

## Environments

- `src/environment/provider.ts:41` `EnvironmentProvider` (create/status/destroy/listFiles/readFile/writeFile); `src/sandbox/contract.ts` `SandboxProvider` adds `kind` and `capabilities {templateFields, files, exec}`. `src/sandbox/registry.ts` `SandboxRegistry` (default kind `local`).
- `src/environment/local.ts:77` `createLocalProvider(root)`: workspaces under `<root>/<owner>/<env id>`; `workspaceOf` (l.80) REFUSES any `workspace_directory` outside the root, so a chosen folder cannot be a `local` environment. Registered at `src/index.ts:588`; the sandbox provider is registered only when `runtime.sandbox` (config `sandbox.url/key` or `AGENTRY_SANDBOX_URL/KEY`) is set (`src/index.ts:595`). Task 6 needs no API change: the env pair already switches it on.
- Session creation: `resolveSessionWorkspace` / `sandboxWorkspace` in `src/gateway/session-create.ts:561-690` read `record.provider_metadata.workspace_directory` as cwd (l.606) and call `needsExec(provider)`; `ensureFolder` (l.675) does `mkdir` for `provider.kind === 'local'`. `src/gateway/session-setup.ts:163` `mountSessionPreset`: `record.provider === 'local'` mounts the default preset (host tools under `dsh-sandbox-local`, workspace-write on cwd) and returns no `BrowserSandbox`. Other `=== 'local'` sites: session-setup.ts:124 (skills), environments.ts:240 (record metadata), environment-files.ts:101 (folders), environment-compat.ts:89 (`type`), mount-sandbox-tools.ts:155.
- `GET/POST /agents/environments` in `src/gateway/environments.ts` (`provisionEnvironment`, l.168: provider by body, template or default). `store.environments` records `{provider, provider_metadata}`.
- Bots: `src/bot-computer.ts:60` `environmentFor`: without the sandbox provider (`#available()` false) a bot gets `undefined`, which means the server (cwd `workspaces/<owner>/<chat>`). A computer `kind: 'sandbox'` with an `environment_id` is the one the owner picked (l.64-69); that is the hook for a bot's "This computer".

## Browser

- `src/mount-browser.ts:213` `browserMcpTool(sandbox, credentials, bridgePath)` builds an in-memory stdio MCP tool whose command is `process.execPath bridge.js`; the bridge (`src/sandbox/remote/stdio-bridge.ts`, env names `BRIDGE_ENV`) pipes stdin/stdout to `playwright-mcp` inside the sandbox over envd. Mounted by `SessionSetup.mountBrowser` (`session-setup.ts:201`): mode `off` returns, a chat with no sandbox gets only the prompt notice `BROWSER_LOCAL_NOTICE`. Playwright MCP is NOT a dependency of the API (`package.json`, `node_modules`): the sandbox image ships it (`PLAYWRIGHT_MCP_VERSION` 0.0.80).
- Host implementation: no bridge. The same Playwright MCP is spawned directly as the stdio MCP command, `--executable-path <found browser> --user-data-dir <data>/browser/<bot or chat> --headless --isolated`-free (a persistent profile is the point), environment scrubbed. Reusable: `BROWSER_GUIDANCE` text, `mountMcpTools(agentCtx, [tool], cwd)`, the `browser` agent field and `browserMode`. Not reusable on the host: ports/CDP allocator (`browserPorts`), recordings, live view (`gateway/browser.ts` reaches the sandbox over envd): the host provider gives no live view yet (backlog).

## Terminals

- `src/sandbox/terminals.ts` `TerminalHub`: open/attach/input/resize/close/closeEnvironment, 256 KB replay buffer, 4 per owner, idle reap; its only sandbox-specific part is `open` (an envd `process.start` with `pty`) and `input`/`resize` (envd `sendInput`/`update`). Routes in `src/gateway/terminals.ts:62-190` (`terminalTarget` insists on `provider.api` and `sandbox_id`). `node-pty` is a DSH dependency (`dsh-pinned`, `node-pty@1.2.0-beta.15`), not an API dependency: the host terminal takes a pty factory, loaded lazily with `import('node-pty')` from the DSH closure, and answers a clear 503 when it cannot load.
- Smallest host interface: `HostPty { onData(cb), onExit(cb), write(s), resize(c,r), kill() }` from `spawn(shell, args, {cwd, cols, rows, env})`; hub-side bookkeeping is the same as `TerminalHub`, so the host hub extends the same event/buffer behaviour (`HostTerminalHub`), selected in the routes by `record.provider === 'host'`.

## Coding tools

- `src/coding/targets.ts:35` `codingTargets({sandboxId, ...})` returns nothing without `sandboxId`; `begin` calls `reserve(sandboxId, ...)` (`run.ts:70`) then `ctx.subagents.startActivation({provider: coding-<sandboxId>})`; the provider (`run.ts` `codingProvider`) runs the CLI through the sandbox's `subprocess` service (bash -lc, `preflight` installs the CLI, credentials placed as files/env). Wired in `session-setup.ts:357` (`codingTargets`) and `:374` (`codingNeedsSandbox` for chats with no sandbox); a helper in `coding/child.ts:24`.
- Adapters (`coding/adapter.ts`): `command`, `authCheck`, `argv(input)`, `env(credential)`, `drive(io, input)`; `RunIo` is process-agnostic (write/endInput/lines/step/session/stderr/usage/plan). So a host run reuses `ADAPTERS`, `explainFailure`, `resultText` and the host (`codingHost()`: `record`, `budget`, `open`, `rootSession`, `timeoutMs`, `defaultModel`) and replaces only the spawn and the sandbox shell steps (no install, no credential file: the user's own CLI login is used). Needed from a host target: `{owner, workspace, delegation, signedIn tools by detection, wait, agentCtx, ledger}` and a one-run-per-workspace reservation keyed by the folder (the `reserve` map is keyed by an opaque string, so the folder path works).
- Host spawn environment: the API child runs with `HOME=<data>/home` and an allow-list `PATH` (desktop `children.mjs`/`env.mjs`), so the user's own `claude`/`codex` (on their PATH, logged in under their real home) are invisible. The desktop passes `AGENTRY_HOST_HOME` and `AGENTRY_HOST_PATH` (the shell's real HOME and PATH, no secrets) to the API child only; the host run builds its own environment from those plus a short allow-list, never `process.env`.

## Folder choice

- DSH `ctx.directoryPicker` / `__DSH_DIRECTORY_PICKER__` (`deepseek-harness/packages/client/ui-directory-picker-native/src/client/index.ts`, `-browse`) is a CLIENT plugin seam for DSH's own web app (a renderer-side slot flow). The API host (server side) cannot call it. Not usable as the plan assumed.
- Existing project folders: `GET /agents/environments/{id}/folders?path=` (`environment-files.ts:79`) lists subfolders of one environment's workspace; the web `FolderPicker` (`src/ui/shared/FolderPicker.tsx`) is fed by `api.listEnvironmentFolders` (`src/api/client.ts:832`) in `project-actions.tsx:188`. A project/chat/bot folder is a `directory` inside an environment (`normalizeWorkspaceSubdir`), so "any folder on this computer" = a "This computer" environment whose `workspace_directory` is the chosen folder.
- Capabilities: `GET /agents/features` is a closed toggle registry (`FEATURE_IDS = ['bots']`, web `src/features/parse.ts`), not for capabilities. `GET /agents/server` (`gateway/server-descriptor.ts`) carries `capabilities`; the new flag goes there.

## Desktop

- `desktop/children.mjs` builds the API env from an allow-list (`apiEnv`); the sandbox service key must go over the stdin line (`stdinLine()`, read by `guard.mjs`/`capability.mjs`) not the environment. The API child reads `AGENTRY_STDIN_CONFIG=1` start-up JSON (`token`, `attach`); the key rides in that same line as `sandbox: {url, key}` and the API host's guard sets `AGENTRY_SANDBOX_URL/KEY` in-process before the plugin reads config. `desktop/connections.mjs` already has `parseServerUrl` (https, loopback or `*.ts.net`), `probeServer`, `failureKind` (reusable shape for Test); `secrets.mjs` stores the key; `settings.mjs` holds the address (`settings.json` is 0600, no key).
- Workspace dialog code: `desktop/main.mjs:102-121` (`dialog.showOpenDialog`) + `desktop/workspace.mjs` (`parseFolder`, `relation`, win32-tested). The preload exposes `agentryDesktop` only to `file:` pages; the web app pages get nothing. A `chooseFolder` bridge for the web pages needs a separate exposure limited to the active local window (below).

## Deviations from the plan

1. `ctx.directoryPicker` cannot be called from the API: the native dialog is the shell's `dialog.showOpenDialog`, exposed to the local web pages as `window.agentryHost.chooseFolder()` through the preload (only for the local connection's session, main process re-checks the sender's URL); the API checks the returned path (`checkFolder`) and answers 422 with a reason. Without the bridge the web keeps the column `FolderPicker`.
2. The capability is advertised in `GET /agents/server` (`capabilities.hostFolders`), not `GET /agents/features` (closed toggle list).
3. "This computer" is a new provider kind `host` (the `local` provider is confined to the workspaces root and is used by the server edition), registered only when the database is SQLite (the local edition).
4. First use of a folder: the create call must say `approved: true` (the native dialog result is the person's approval); any other caller gets 409 `folder_needs_approval` the first time. Later environments for the same folder pass.
5. Host coding does not go through the DSH subagent provider machinery (that is bound to a sandbox preset): it is a standalone runner over the same adapters.

## What was built (2026-12-20, after the checks)

Deviations from the plan, all in the same direction as the note above:

- The capability lives in `GET /agents/server` (`capabilities.hostFolders`), not in `/agents/features`.
- The folder dialog is the shell's own (`dialog.showOpenDialog` over IPC, `desktop/folder-dialog.mjs`); DSH's `directoryPicker` is a client seam the API cannot call.
- Host coding is a standalone runner over the same adapters as the sandbox runner (`src/coding/host-target.ts`), in the tool's own restricted mode, not the DSH subagent provider.
- The sandbox service key does travel on the API child's stdin line (`sandbox: { url, key }`); `guard.mjs` sets it in that process before the plugin config is read. Verified: not in the spawn environment (`/proc/<pid>/environ`) nor in the arguments.
- Found by running it: the guard also ran in node-pty's worker thread on Windows and ended it, so every terminal exited at once; fixed. A Windows process started for This computer needs more session values than the API child has (`AGENTRY_HOST_SYSTEM`). A `.cmd` launcher needs hand-quoted arguments. Playwright MCP blocks `file:` pages.
- `@playwright/mcp` 0.0.80 is not an API dependency; the assemble script installs it beside the API.
