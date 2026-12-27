# Plan: DSH computer use settings and cards in Agentry (2026-12-21)

Follows `2026-12-21-dsh-computer-use.md` (rounds 1 and 2). Start only after round 2 is committed. Repos: `~/code/dsh-agents-api`, `~/code/agentry-web`, both on `develop`.

## Checked in DSH first

DSH ships this UI for its own client (`dsh-pinned/packages/computer-use/cua/src/client/`: `ComputerUseSettings`, `PermissionPanel`, `ApplicationApproval`, `FirstUseNotice`). Those are DSH React components with CSS modules and DSH tokens, so they are not reused as code. Their data and actions are a host service, `ctx.cuaAccess` (`cua/src/access.ts`), which we reuse as is:

- `applications()` → `{ allowedApps, blockedApps, persistentAvailable }` (`CuaApplicationGrant`: `id`, `name`, `executablePath?`, `iconPath?`)
- `applicationIcons()` → icons by app id
- `revoke(id)`
- `systemInputConfiguration()` → `{ blocked, writable }`; `setSystemInputBlocked(blocked)` ("Allow requests to use the system mouse and keyboard", off by default)
- `sessionAppIcon(sessionId, id)`
- macOS only (`systemStatus`, `requestPermission`, `openSettings`): left out, macOS is not built.

DSH's app question (`application-access.ts:384`) is a user question with id `cua-app-access` and `intent: { kind: 'approval', approve, reject, remember?: { approve, reject }, subject: { name, icon? } }`. The first-use notice is id `cua-first-use` with one option "Got it", and its text points to DSH's "Plugins → Computer use" page, which Agentry does not have.

## Task 1 (API): routes over `cuaAccess`

Owner auth as the other `/v1/agents/screen` routes; answer `{ available: false }` (or 404 for actions) when the host has no `cuaAccess` (server edition, Linux adapter).

- `GET /v1/agents/screen/apps` → `{ object: 'list', available, persistent, data: [{ id, name, state: 'allowed' | 'refused', icon: string | null }] }` (icons from `applicationIcons()`; keep data URLs as DSH gives them, check their form).
- `DELETE /v1/agents/screen/apps/{id}` → `revoke(id)` (works for both lists: a refused app is asked again).
- `GET /v1/agents/screen/system-input` → `{ allowed: boolean, writable: boolean }` (`allowed = blocked === false`); `POST` `{ allowed }` → `setSystemInputBlocked(!allowed)`; 409 when not writable.
- OpenAPI spec, a small route test with a fake `cuaAccess`, CHANGELOG.

## Task 2 (web): API client and BFF

- Add the routes to `src/server/allowlist.ts` (GET, DELETE, POST as above) and methods + types in `src/api/client.ts` / `src/api/types.ts`. The mock API (`tests/` mock server) answers them.

## Task 3 (web): the Computer section

In the shared setting beside the switch (`src/ui/agents/BrowserSetting.tsx`, `ScreenSetting`, used by agents and bots; no bot imports), desktop app only (`useInDesktopApp()`), shown when the switch is on and `available`:

- "Apps" rows (`SettingList` / `SettingRow`): icon (image, else `AppLogo` letter fallback), name, "Allowed" or "Refused", and a Remove button (revoke). Empty: nothing shown.
- A row "Use the real mouse and keyboard" with a `Switch` (`system-input`); disabled when not writable. It is one setting for the whole computer: the row says "All bots and agents" as its description (the only text added; follow `no explanatory copy`).
- Reload the list when the section opens and after Remove.

## Task 4 (web): the cards in chat

In `src/ui/chat/QuestionCard.tsx` (generic):

- A question whose `intent.kind === 'approval'` with a `subject` renders as an approval: the subject's icon (when given) and name in the title, buttons from the intent's labels in this order: approve ("Allow for this chat"), remember.approve ("Always allow"), reject ("Deny"), remember.reject ("Always deny"). The answer sent is the chosen label, as a pick of that option (same payload as now). Keep the typed-answer path (0.8.8) for questions without an approval intent only: a typed line never answers an approval (in `src/ui/bots/BotRoom.tsx`, `LiveTurn` reports no open question when any of its questions has an approval intent, so the line is queued as before).
- Id `cua-first-use`: show the question with our own detail text ("Agentry can now use apps on this computer when a bot or agent has This computer's screen on. It asks before using an app; Stop ends what it is doing. Turn it off, or remove apps, in the bot's or agent's Computer section.") and its one option.
- Component test: an approval intent shows its buttons and sends the picked label; `cua-first-use` shows our text.

## Task 5: checks and release

Typecheck and the touched tests in both repos; version 0.8.11 in web `package.json` and `desktop/package.json`; CHANGELOGs; restart `api-dev` and `web-dev` with `hc`. Windows behaviour (icons, revoke, system input) cannot be run here: say so.
