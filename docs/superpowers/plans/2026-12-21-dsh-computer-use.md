# Plan: computer use on DSH's engine (2026-12-21)

Design: `docs/superpowers/specs/2026-12-21-dsh-computer-use-design.md`. Repos: `~/code/dsh-agents-api` (API), `~/code/agentry-web` (web and `desktop/`). Work on `develop` in both. Commit as `fakhrulfaiz <fakhrulfaiz2003@gmail.com>`, never any AI attribution. CHANGELOG bullet (dated 2026-12-21) in each repo for each behaviour change. Minimal tests: only ones that protect real behaviour.

## Answers to the design's open questions (checked in code)

1. `tools.restrict` cannot hide `cua_run_code`: DSH registers it on `createScope(agent.ctx, agent)` (the agent's own scope key), and restrictions exempt a scope's own tools (`dsh-pinned/packages/core/tools/src/index.ts` `restrict`, `visible`). So the switch is enforced at call time: `agentCtx.tools.guard` (sync deny with a model-facing reason, as `src/mount-composio.ts:34` does) and an async `tools/execute` listener on the agent ctx (as DSH's `held-inputs.ts:148` does) for approval. The tool and its guidance stay visible (about 3 to 4k tokens): a small upstream DSH change (a per-agent opt-out for computer use) is written up as Task 6, not patched.
2. Skills: not masked by this either; leave the built-in `computer-use` skill as is.
3. DSH does not raise an approval for `cua_run_code`; only its app consent asks. Agentry asks in front of it (Task 1).

## Task 1 (API): the gate on DSH's computer use

New `src/screen/computer-use.ts` (replaces `src/screen/host-screen.ts`):
- `CUA_TOOLS = new Set(['cua_run_code', 'cua'])`.
- `installComputerUseGate(agentCtx, { screen: boolean, sessionId, approve, level(), alwaysAllow(), paused() })`:
  - `agentCtx.tools.guard`: for a CUA tool, deny when `screen` is false ("This computer's screen is off for this agent or bot. The person can turn on This computer's screen in its settings.") or when `paused()` ("The person stopped bots from using the screen.").
  - `agentCtx.on('tools/execute', async (exec, next) => …)` for CUA tools only: decide with `describeRequest`/`decideRequest` from `src/approvals/levels.ts` (key `tool:cua_run_code`); when the person must be asked, ask through `approve` (the same `ExternalApproval` path `gatedScreen` used) with prompt "Use your screen: run a step in your apps" and the program as args; a denial returns the tool's failure the way DSH expects from a listener (read `packages/core/tools/src/pipeline.ts` for how a `tools/execute` listener ends a call without `next()`; if it cannot, deny via a per-call flag the guard reads).
  - Wire it where `mountHostScreen` is today (`src/gateway/session-setup.ts`), for every chat on This computer in the desktop app (`chat.chatId !== undefined`), with `screen: resolved.screen === true`. Server edition: DSH computer use is not mounted there (Linux, and `dsh-web-app`'s patch disables it off darwin/win32), so the gate is harmless.
- Remove: `src/screen/host-screen.ts` and its tests, `mountHostScreen`'s relay, `screenRelays`, `use_screen` from `ALWAYS_ASK_TOOLS`, `SCREEN_NOTE`, the `AGENTRY_SCREEN_URL`/`TOKEN` reading. Keep `OAIAgent.screen` (the switch) as is.
- Activity and stop: `src/screen/activity.ts` listens to DSH `cua/operation-submit` on the host ctx (see `dsh-pinned/docs/subsystems/computer-use.md` "cua events") and keeps `{ busyUntil, sessionId }` (busy for 5 s after an operation). Routes (owner auth, the local key works): `GET /v1/agents/screen` → `{ object: 'agent.screen', available: boolean, busy: boolean, stopped: boolean, session_id: string | null }` (`available`: a computer-use provider is mounted, `ctx.get('computerUse')` or `cuaAccess`), `POST /v1/agents/screen` `{ stopped: boolean }` sets the flag `paused()` reads; stopping also ends running programs (`ctx.cuaPrograms.release(agent)` for agents with a running CUA call, or cancel those executions' signals). Add both to the OpenAPI spec.
- Coding runs (agent brains): `src/coding/host-target.ts` passed `gatedScreen` to the run. Replace with DSH's `cua-mcp` as a stdio MCP server for the run when `screen` is on: command = the `dsh` CLI of this host (find how the desktop runs it: `apps/cli/src/bin.ts` under `resources/dsh`), args `--profile cua-mcp`, env `DSH_HOME` (the host's), `DSH_CUA_CONSENT=allow` (our own approval asks first, through the brain's own permission flow), as in `dsh-pinned/packages/computer-use/cua-mcp/README.md` (Claude Code, Codex sections). If this cannot be made to work within the task, leave brains without the screen and say so in the CHANGELOG and the report.
- Tests (vitest): guard denies a CUA tool with the switch off and when paused, allows with it on; level Full access does not ask, Ask asks once per call, always-allow `tool:cua_run_code` does not ask. Routes: GET shape, POST stops.

## Task 2 (desktop): drop the cua-driver path

In `agentry-web/desktop`:
- Remove `screen-host.mjs`, `tests/screen-host.node-test.mjs`, its use in `main.mjs` (`startScreenServer`, `driverEnv`, `screenServer`, busy timers), the `screen` entry on the API child's stdin line (`children.mjs:158`, `guard.mjs:48-50`), and the cua-driver staging for win32 in `scripts/desktop-assemble.sh` and `electron-builder.config.mjs` (keep it for linux only if Task 3 needs it; else remove both).
- Tray and Screen view state come from the API: `main.mjs` polls `GET /v1/agents/screen` with the local key every 2 s while the API is up (the shell already calls the API with that key; find how, e.g. `signin.mjs`/`children.mjs`), and keeps `{ busy, stopped, available }`; the tray's Stop calls `POST /v1/agents/screen`. The `screen-frame` IPC keeps its shape (`busy`, `stopped` from that state); the shell's own capture of the screen picture stays.
- `docs/desktop.md` and the Desktop section of `AGENTS.md`: replace the screen-host text with the new flow.
- `pnpm desktop:test` passes.

## Task 3 (desktop, Linux): DSH's cua-driver adapter

Try mounting `@deepseek-ai/dsh-experimental-computer-use-cua-driver-mcp` in the API's local profile patch on Linux, pointed at the shipped cua-driver (`resources/cua/cua-driver`), per its README. If it works (a `cua_run_code` or its own tools list), keep cua-driver staging for linux; if not within reasonable effort, drop Linux screen support, remove the linux cua-driver staging too, and record it in `docs/desktop.md` and the report.

## Task 4 (web)

- `ScreenView` keeps reading `screen-frame`; no change unless Task 2 changes its shape.
- `ScreenSetting` (`src/ui/agents/BrowserSetting.tsx`): unchanged switch.
- The BFF allow-list does not need the new routes (only the shell calls them).
- CHANGELOG, version 0.8.9 in `package.json` and `desktop/package.json`.

## Task 5: checks

API: `pnpm typecheck` and vitest for touched specs. Web: `pnpm typecheck`, unit tests, `pnpm desktop:test`. Restart the dev servers with `hc` (`api-dev`, `web-dev`). Report what could not be checked live (Windows).

## Task 6: upstream note

`dsh-agents-api/docs/upstream/2026-12-21-cua-per-agent.md`: the small DSH change wanted (let a host exclude an Agent from computer use, so its tool, guidance and skill are not offered; e.g. a `cuaAccess.excludeAgent(agent)` or honouring `tools.restrict` deny for this provider's per-agent scope), why (tokens per chat, the switch), and the current call-time workaround.

## Round 2 (2026-12-21): Linux and agent brains

The user asked for both now; the round-1 fallbacks (no Linux screen, no screen for brains) are to be replaced.

### Task 7 (API + desktop, Linux host): DSH's cua-driver adapter

- Restore Linux-only cua-driver staging in `scripts/desktop-assemble.sh` and `desktop/electron-builder.config.mjs` from git history (before web commit `e78b285`: pinned 0.41.3, pinned SHA-256; Windows stays without it).
- The desktop shell passes the shipped binary's path to the API child on its stdin line (`guard.mjs` sets e.g. `AGENTRY_CUA_DRIVER` in that process only, like the old `screen` entry); Linux only, only when the file exists.
- The API's local profile patch (`profiles/local.patch.yml`) inserts, only when `AGENTRY_CUA_DRIVER` is set and the platform is Linux, `@deepseek-ai/dsh-computer-use` and `@deepseek-ai/dsh-experimental-computer-use-cua-driver-mcp` with `command: <that path>`, `args: [mcp]` (its README, "Minimal configuration"). Use `disabled: !!js` expressions; the patch must still load on Windows/macOS and in the server edition.
- The gate (`src/screen/computer-use.ts`) covers these tools too: every tool whose name starts with `mcp__cua-driver-mcp__`, same rules (switch, Stop, once per chat).
- Host-wide off (`host-switch.ts`): on Linux, switch the adapter row the same way if DSH allows (settings update or the row's `disabled`); if it cannot be switched live, leave it on and note the token cost.
- Activity: if the adapter emits no `cua/operation-submit`, mark busy from the gate (each allowed call touches `screenActivity`).
- No wait-while-you-use-it on Linux (DSH's `inputGap` is Windows only); note it.

### Task 8 (API): computer use for agent brains

- Restore the round-0 plumbing that handed a screen MCP server to coding runs (Claude Code, Codex, ACP) from git history (before API commit `7901668`: `host-target.ts`, `claude-control.ts`, `codex.ts`, `claude-code.ts`, `direct.ts`, `adapter.ts`, `browser-relay.ts`), but behind a new backend:
  - a per-run relay (`openBrowserRelay` pattern) whose gate asks once per chat through the same `allowedChats` and `use_screen` question as `computer-use.ts` (one question covers the chat's own model and its brain), refuses with the switch off or after Stop, and touches `screenActivity`;
  - forwarding to a stdio MCP child: Windows/macOS `dsh --profile cua-mcp` (the DSH CLI of this host, run on the API's own runtime: `process.execPath` with `ELECTRON_RUN_AS_NODE=1` when that is Electron; find the CLI entry in the installed `@deepseek-ai/dsh` package or `apps/cli/src/bin.ts` in dev), env `DSH_HOME` (the host's), `DSH_CUA_CONSENT=allow`; Linux: the shipped `cua-driver mcp` directly.
  - The child starts with the run and ends with it.
- Only when the brain's agent or bot has `screen: true` and the chat is on This computer.
- Claude Code's own permission prompt for the relay's tools must not ask a second time (the old code handled this in `claude-control.ts`).

### Task 9: checks and release

- Tests: gate covers `mcp__cua-driver-mcp__*`; the brain relay refuses with the switch off and asks once per chat (shared with the chat's own calls); the profile patch loads with and without `AGENTRY_CUA_DRIVER`.
- Live on this Linux machine if it has a display (WSLg): run the desktop app in dev (`pnpm desktop:dev`) or at least start the API with `AGENTRY_CUA_DRIVER` set and confirm the adapter mounts (`mcp__cua-driver-mcp__*` tools listed). Report what could not be run.
- CHANGELOGs, `docs/desktop.md`, `AGENTS.md` Desktop section; version 0.8.10 in web and desktop.
- Restart `api-dev` and `web-dev` with `hc`.
