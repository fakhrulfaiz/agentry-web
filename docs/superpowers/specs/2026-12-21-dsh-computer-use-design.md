# Computer use on DSH's engine (design, 2026-12-21)

Status: proposed. Repos: `dsh-agents-api` (tools, approvals, profile), `agentry-web/desktop` (shell, tray, assemble), `agentry-web` (settings, Screen view).

## Why

0.8.5 to 0.8.7 built "This computer's screen" on cua-driver: the desktop shell runs cua-driver behind a loopback MCP gate (`desktop/screen-host.mjs`), the API mounts it as `mcp__screen__*` behind its own gate (`src/screen/host-screen.ts`), and agent brains reach it through a relay. The same host already loads DSH's own computer use: the desktop profile's bundles are `dsh-base`, `dsh-web-app`, `@agentry/api` (`desktop/children.mjs:99`), and `dsh-web-app`'s `cua.patch.yml` mounts `dsh-cua-windows` (or `-macos`) with `cuaEnabled`, on by default since DSH 0.3.0-rc.2. So a bot on Windows has two screen paths today: ours (off unless its switch is on) and DSH's `cua_run_code` (always on, outside our switch, the tray Stop and our wait rule). The live chat of 2026-12-21 ("open artcraft launcher") used DSH's.

Goal: one screen path, DSH's, with Agentry's controls on top of it. Remove what DSH already does.

## Checked in DSH first

| Need | DSH has | Use |
|---|---|---|
| Operate desktop apps (Windows, macOS) | `dsh-cua-windows` (UI Automation, .NET helper shipped in the package), `dsh-cua-macos` (Swift) via `dsh-cua` | Engine. Keep `agentPreset: ptc` (the model writes `cua_run_code` programs). |
| Ask before touching an app | `dsh-cua` application consent through User Questions, saved grants and refusals, a permissions page (`ctx.cuaAccess`) | As is. Its question shows as our QuestionCard; a typed line answers it (0.8.8). |
| First-use notice | `CUA_FIRST_USE_QUESTION` ("New feature: computer use") | Keep; check its text in our card (it names "Plugins → Computer use", a DSH page we do not have: see Open questions). |
| Wait while the person uses the PC | `inputGap` policies on Windows: `USER_ACTIVE`, `INPUT_GAP_TIMEOUT` mean the action had no effect (`docs/upgrade-guide/v0.2.3-alpha.4/cua-windows-user-active`) | Replaces our 20 s idle rule in `screen-host.mjs`. Tune `quietForMs` in the provider config if needed. |
| Stop | Stop in the conversation stops all its operations; held keys and buttons are released (`held-inputs.ts`) | Room Stop already cancels the turn. |
| Turn it all off | Built-in plugin setting `enabled` (`ctx.reflect` `cuaEnabled`); every `inject: [cuaEnabled]` row unmounts | Tray "Stop all screen use" flips this setting (not a gate of our own). |
| Show what it touches | `dsh-cua-animations` (cobalt border and pointer on the operated window), `dsh-app-cast` (floating preview, DSH Desktop only) | Animations as is. App-cast is DSH Desktop's client; our Screen view stays (see below). |
| Who is using it | `cua/*` events: `cua/operation-submit` with `sessionId`, `method`, `target` | "A bot is using your screen" (tray, Screen view) reads these instead of our gate's counter. |
| Skill | Built-in `computer-use` skill, `offerSkill: true` by default since 0.3.0-rc.2 | Keep; hide it with the tool (below). |
| Other agents (Claude Code, Codex) | `dsh-cua-mcp`: `dsh --profile cua-mcp` serves `cua_get_api_reference`, `cua_run_code`, `cua_reset` over stdio; consent by `DSH_CUA_CONSENT` (`elicit` or `allow`) | Replaces our relay for agent brains, see Open questions. |
| Linux | Not in the native providers. `dsh-experimental-computer-use-cua-driver-mcp` registers an installed cua-driver as the provider | Linux desktop app: mount this adapter with the cua-driver we already ship (Linux x64 0.41.3). |

Agentry already has the per-chat switch machinery: tool groups compile to DSH's `tools.restrict` for DSH's tools (`src/tool-groups.ts`), layered server default → preset → agent or bot → chat.

## Design

1. **A `computer` tool group** in `TOOL_GROUPS` (API): `cua_run_code`, `cua` (the raw preset tool), and the skill name `computer-use` if skills can be masked the same way. Server default per kind: `off` for agent, bot and builtin. The bot's and agent's "This computer's screen" switch (`ScreenSetting` in `src/ui/agents/BrowserSetting.tsx`) sets this group to `loaded` for that agent or bot. Result: DSH's engine stays mounted for the host, and only chats whose agent or bot has the switch on see the tool.
2. **Approvals.** App consent stays DSH's (per app, saved). On top, Agentry's level applies to `cua_run_code` as to `bash`: Ask asks for each program, Auto-accept edits asks, Full access does not. The first-use question replaces our `use_screen` always-ask question; `use_screen` goes from `ALWAYS_ASK_TOOLS`.
3. **Tray Stop** sets DSH's computer-use `enabled` to false through the settings seam the API already uses for live configuration (`dsh-settings`), and back on with the switch. Running programs end as on a conversation Stop.
4. **Using-now signal.** The API subscribes to `cua/*` events and exposes "in use by <chat>" on the existing desktop status the tray and the Screen view read.
5. **Screen view stays** (it is the shell's own capture, independent of the engine); its "a bot is using it" line comes from (4).
6. **Agent brains** (Claude Code, Codex, ACP agents) get `dsh --profile cua-mcp` as an MCP server for the run instead of our relay, with `DSH_CUA_CONSENT=elicit` and the same `DSH_HOME`, so grants are shared. Only when the brain's bot or agent has the switch on.
7. **Remove ours:** `desktop/screen-host.mjs` and its tests, the cua-driver download for Windows in `scripts/desktop-assemble.sh` (Linux keeps it for the adapter), `src/screen/host-screen.ts` and the `mcp__screen__` relay in the API, `AGENTRY_SCREEN_URL`/`TOKEN` on the API child's stdin line. Settings keep their names.
8. **Linux desktop:** mount `dsh-experimental-computer-use-cua-driver-mcp` pointing at the shipped cua-driver, in the local profile patch, so the same tool group and approvals apply. Server edition: computer use stays off (the patch disables it when not the desktop app).

## Migration

- A bot that had "This computer's screen" on keeps it (the switch maps to the group).
- A bot that had it off loses `cua_run_code`, which it had without asking before. Note it in the changelog.
- Saved DSH app grants stay. Grants given through our cua-driver gate are not carried (they were per chat).

## Open questions (answer before the plan)

1. Can `tools.restrict` hide `cua_run_code` per chat while the provider is mounted, given the provider registers per Agent with `agentPreset`? Check `tool-registration.ts` (`modeOf`) against a restricted chat.
2. Is the `computer-use` skill masked by the same restriction, or does it need the skill catalog filter?
3. Does `cua_run_code` go through DSH's user-approval path (so our levels apply), or only through app consent? If not, the API's approval bridge wraps it like other tools.
4. The first-use text points to "Plugins → Computer use". Agentry has no such page: show the permissions (`ctx.cuaAccess`: saved grants, refused apps, revoke) under the agent's or bot's Computer section, or patch the notice text upstream.
5. `cua-mcp` consent by elicitation: do Claude Code and Codex show MCP elicitation, and does it reach the person in our chat? If not, `allow` with our own approval in front.
6. Does flipping `enabled` while a program runs stop it at once, or only new ones?
7. Linux adapter maturity (experimental): try it with the shipped cua-driver before removing our Linux path.

## Tests

Minimal: the tool group hides `cua_run_code` for a bot with the switch off and shows it with it on (API unit, against the compiled `tools.restrict`); approval level for `cua_run_code` (unit); tray Stop flips the setting (desktop node test). One live check on Windows: a bot with the switch off cannot use the screen; with it on, the first-use notice, the app question, one click, Stop.
