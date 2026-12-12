# Bot messenger UI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
> **You do not need image input.** Everything from the reference screenshot is written out below. Do not ask for the image.

**Goal:** Make Bot mode look and work like a messenger: a contact list with two-line rows in the sidebar, and a room page with a compact header, quiet bubbles, time dividers and a short composer.

**Architecture:** Presentation only, in `agentry-web`. Pure helpers (time labels, sidebar row data) feed two new components (`BotSidebarRoster`, `RoomHeader`); `BotRoom` and `Sidebar` are rewired to use them. No API, proxy or mock-contract change.

**Tech Stack:** Next.js App Router, React, astryx 0.7.17, StyleX 0.19.1, Vitest + Testing Library, Playwright.

**Spec:** `docs/superpowers/specs/2026-11-30-bot-chat-workspace-design.md` (still binding; where this plan's "Changes to the spec" differs, this plan wins).

## Global Constraints

- Read `AGENTS.md` first. Prefix every shell with `export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH`.
- Branch `develop`. Commit as `fakhrulfaiz <fakhrulfaiz2003@gmail.com>`. No `Co-Authored-By` and no AI attribution anywhere.
- UI from astryx components and tokens only. No raw `<div>`, hex, `px` strings, `className` or inline `style` in new code. StyleX is layout glue only.
- Before using a component run `pnpm exec astryx component <Name>`.
- The reference app (OpenMausBot) is an **idea source only**: copy no code, assets, mascot icons, fonts, marks or colours. Keep the Agentry theme (do not edit `brand.ts`).
- Add no control that does nothing: no microphone, voice, hand or model-switch button.
- Sentence case. Product name "Agentry"; mode names "Chat" and "Bot".
- Queueing, `@everyone`, handoff, approvals, presence, learning and refresh timers keep their behaviour.
- Verify with focused Vitest files and `pnpm typecheck`. Run `pnpm test:e2e` once, in the last task (stop the dev server on port 3000/3019 first only if Playwright complains; ask the user before stopping it).
- You cannot see the result. Do not claim it "looks right"; report what the tests prove and ask the user to look.

## The reference screen, in words

The screenshot is a **layout reference only**, not a feature list. Do not add navigation or features because it shows them; Agentry has its own.

Dark window, two columns. Left about 1/4 (about 340 of 1390 wide), right the rest.

```
┌ sidebar ───────────────────┬ header ─────────────────────────────────────────────┐
│ [collapse] Agentry [Chat|Bot] │ (icon) SEO Growth ✎          [model chip] [▢] [⋯] │
│ [🔍 Search            ] [+] ├─────────────────────────────────────────────────────┤
│ Bots                        │                   Monday 6:00 AM                    │
│ ┌(icon) SEO Growth     now┐ │ ╭ Clicks are up 12% on last week. … ╮               │
│ └       Needs your approval┘│ ╰───────────────────────────────────╯               │
│ (icon) Chief of Staff       │ ╭ I've drafted a new title … ╮                      │
│        Weekdays at 7:30 AM  │ ╰────────────────────────────╯                      │
│ (icon) Support Triage       │                                       ╭ Approved ╮  │
│        Every 30 minutes     │                                       ╰──────────╯  │
│            …                │ ╭ Both are on the fix list … ╮                      │
│                             │                                                     │
│ [user menu]                 │                                                     │
└─────────────────────────────┴─────────────────────────────────────────────────────┘
```

| Element | Description | Agentry build |
|---|---|---|
| Sidebar top row | Collapse button, product name, mode switch | Already built. Keep as is. |
| Search row | Full-width search field with magnifier, `+` button beside it | `TextInput` + `MoreMenu` (Task 3) |
| Section label | Small muted "Bots" | `List header` |
| Bot row | ~40px icon; line 1 bold name; line 2 small muted status or schedule; time at far right on line 1; ~12px gap between rows | `ListItem` with `startContent`, `description`, `endContent` (Task 3) |
| Selected row | Whole row has a lighter rounded fill | `isSelected` |
| Footer | User menu only (ignore the screenshot's two links) | Existing `UserMenu`, unchanged |
| Header | One line, same background as transcript: icon, bold title (~20px), pencil; at the right a pill with the model name, a monitor icon, a three-dot menu | `RoomHeader` (Task 4) |
| Date line | Centred small muted "Monday 6:00 AM" | `ChatSystemMessage variant="divider"` (Task 5) |
| Bot bubble | Left aligned, filled grey, large radius, no avatar, no name, no time, up to ~85% wide, 8px between consecutive bubbles | `ChatMessage` + `ChatMessageBubble group` (Task 5) |
| Your bubble | Right aligned, lighter filled, fits its text | `ChatMessage sender="user"` |
| Composer | Rounded bar: paperclip left, "Message <bot name>", send at right | Existing `Composer`, `density="compact"` (Task 5) |

## Changes to the spec

- Bot rows show a status/schedule line and last-activity time instead of `@handle`.
- The sidebar "Bot" nav item is replaced by search + `+` menu ("All bots and rooms" lives in that menu).
- The Rooms list shows group rooms only; a private room is reached through its bot row.
- Private (`dm`) rooms hide avatars, names and per-line times. Group rooms keep avatars and names. Owner lines never have an avatar or name.
- The header has no "Bots /" breadcrumb; **Hand off** moves into the `⋯` menu. **Stop** stays a visible button while busy.
- Deliberate differences from the screenshot: composer stays two rows (astryx `ChatComposer` is a column; do not hack it); model chip is read-only (the API cannot change a bot's model); no footer links (Agentry already has Scheduled and Plugins in Chat mode); bot icons are Agentry's `AgentAvatar` tiles; sidebar width unchanged.
- `/bots` launcher page is unchanged.

## Review Focus

- A bot with no room, no messages and no routine still has a sensible row (`@handle`, no time).
- `listSchedules` or a per-bot `listSessions` failing must not break the roster or show an error.
- A live streamed line has `created_at: ''`: no divider, no "Invalid Date".
- A very long bot name or message truncates in the sidebar and does not push header buttons off screen.
- Clicking a bot twice quickly before its room exists creates only one room.

---

### Task 1: Time labels

**Files:** Create `src/ui/bots/room-time.ts`; test `tests/unit/room-time.spec.ts`.

**Produces:**
```ts
export function relativeTime(iso: string, now: Date, timeZone?: string): string
export function dividerLabel(iso: string, now: Date, timeZone?: string): string
export function needsDivider(previousIso: string | undefined, iso: string): boolean
```
All three return `''` / `false` for an empty or unparsable `iso`.

- [ ] **Step 1: Failing test** (use `now = new Date('2026-11-30T12:00:00Z')`, `timeZone 'UTC'`)

```ts
expect(relativeTime('2026-11-30T11:59:30Z', now, 'UTC')).toBe('now')
expect(relativeTime('2026-11-30T11:55:00Z', now, 'UTC')).toBe('5m')
expect(relativeTime('2026-11-30T09:00:00Z', now, 'UTC')).toBe('3h')
expect(relativeTime('2026-11-27T09:00:00Z', now, 'UTC')).toBe('Fri')
expect(relativeTime('2026-11-03T09:00:00Z', now, 'UTC')).toBe('Nov 3')
expect(relativeTime('', now, 'UTC')).toBe('')
expect(dividerLabel('2026-11-30T06:00:00Z', now, 'UTC')).toBe('Monday 6:00 AM')
expect(dividerLabel('2026-11-03T06:00:00Z', now, 'UTC')).toBe('Nov 3, 6:00 AM')
expect(needsDivider(undefined, '2026-11-30T06:00:00Z')).toBe(true)
expect(needsDivider('2026-11-30T06:00:00Z', '2026-11-30T06:30:00Z')).toBe(false)
expect(needsDivider('2026-11-30T06:00:00Z', '2026-11-30T07:00:01Z')).toBe(true)
expect(needsDivider('2026-11-30T06:00:00Z', '')).toBe(false)
```
- [ ] **Step 2:** `pnpm test tests/unit/room-time.spec.ts` → FAIL (module missing).
- [ ] **Step 3:** Implement. Thresholds: under 60 s `now`; under 60 min `Nm`; under 24 h `Nh`; under 7 days short weekday; else `MMM d`. Divider: under 7 days `<long weekday> <time>`, else `<MMM d>, <time>`; build the two parts with `Intl.DateTimeFormat('en-US', …)` separately and replace ` ` with a normal space. Divider is needed when there is no previous time or the gap is over 1 hour.
- [ ] **Step 4:** Same command → PASS.
- [ ] **Step 5:** Commit `feat: add room time labels`.

### Task 2: Sidebar row data

**Files:** Modify `src/ui/bots/NeedsYouPanel.tsx` (`collectNeeds`), `src/ui/bots/use-bot-roster.ts`; create `src/ui/bots/bot-rows.ts`, `src/ui/bots/routine-labels.ts`; test `tests/unit/bot-rows.spec.ts`, extend `tests/component/bot-roster.spec.tsx`.

**Consumes:** `describeTiming(timing, locale?, timeZone?)` from `@/schedule/describe`; the schedule lookup pattern in `src/ui/bots/BotRoutines.tsx`.

**Produces:**
```ts
// NeedsSnapshot and BotRosterState gain:
lastAtByRoomId: Record<string, string>          // created_at of each room's last stored line (in NeedsSnapshot: lastAt: Map<string, string>)
routineByBotId: Record<string, string>          // BotRosterState only

// routine-labels.ts
export async function loadRoutineLabels(bots: readonly Bot[]): Promise<Record<string, string>>

// bot-rows.ts
export interface BotRow { bot: Bot; roomId: string | null; subtitle: string; lastAt: string }
export function botRows(input: {
  bots: readonly Bot[]; rooms: readonly Room[]
  statusByRoomId: Record<string, RoomStatus>; lastAtByRoomId: Record<string, string>
  routineByBotId: Record<string, string>; query: string
}): BotRow[]
```

Rules: a bot's `roomId` is its `dm` room (same match as `openPrivateRoom`). Status = the DM room's status; if there is no room or it is `available`, use `botStatusLabel(bot.presence)`. Subtitle, first match: `needs you` → `Needs your approval`; `working` → `Working…`; `queued` → `Message queued`; `paused` → `Paused`; routine label; `bot.description`; `@handle`. Order: newest `lastAt` first, rows without one after, ties by name. `query` filters case-insensitively on name or handle.

`loadRoutineLabels`: one `api.listSchedules({ status: 'active', limit: 100 })`, plus per bot `api.listSessions({ metadata: { bot_id, schedule: 'true' }, limit: 100 })`; label = `describeTiming` of the matching task with the earliest `next_run_at`. Wrap everything in try/catch and return `{}` on any failure. In `readRoster` it must never set `error`.

- [ ] **Step 1: Failing tests** in `bot-rows.spec.ts`:
  - `needs you` DM → subtitle `Needs your approval`, even with a routine label.
  - available bot with routine `Weekdays at 7:30 AM` → that subtitle.
  - bot with no room, routine or description → `@ada`, `roomId === null`, `lastAt === ''`.
  - two bots with times and one without → newest, older, then the one without.
  - `query: 'AD'` returns only Ada.
- [ ] **Step 2:** In `bot-roster.spec.tsx` add: when `listSchedules` rejects, `error` stays `null`, `bots` are loaded and `routineByBotId` is `{}`.
- [ ] **Step 3:** Run both files → FAIL. Implement. Run → PASS. Also run `pnpm test tests/component/needs-you.spec.tsx tests/component/bots-page.spec.tsx` → PASS.
- [ ] **Step 4:** Commit `feat: derive messenger rows for the bot roster`.

### Task 3: Messenger sidebar

**Files:** Create `src/ui/bots/BotSidebarRoster.tsx`; modify `src/ui/shell/Sidebar.tsx` (delete `BotRosterRows`, change `topContent` and the Bot-mode body), `src/ui/bots/NeedsYouPanel.tsx`; test `tests/component/sidebar.spec.tsx` (the `Bots mode` block).

**Consumes:** `useBotRoster`, `botRows`, `relativeTime`, `openPrivateRoom`, `announceBotRosterChanged`.

**Produces:** `export function BotSidebarRoster({ pathname, isCollapsed }: { pathname: string | null; isCollapsed: boolean })`; `NeedsYouPanel({ hideWhenEmpty }: { hideWhenEmpty?: boolean })` (when true render nothing, spinner included, unless there are needs or an error).

Open layout, top to bottom:
1. `HStack`: `TextInput` (`label="Search bots"`, `isLabelHidden`, `placeholder="Search"`, `startIcon={MagnifyingGlassIcon}`, `size="sm"`, `hasClear`, fills the width) and `MoreMenu` (`label="New"`, `icon` = plus icon, items `Make a bot from an agent` → `/agents`, `All bots and rooms` → `/bots`).
2. Error `Banner` as today.
3. `List header="Bots" density="balanced"`, one `ListItem` per `BotRow`: `startContent` = `<AgentAvatar avatar={avatarOf(bot)} size="md" label={bot.name} />`, `label` = name in `Text weight="semibold"`, `description` = subtitle string, `endContent` = supporting secondary `Text` with `relativeTime(lastAt, new Date())` (omit when empty), `isSelected` when `pathname === '/bots/rooms/' + roomId`. With a room: `href` plus `onClick` that calls `preventDefault()` and `router.push`. Without: `onClick` runs `openPrivateRoom`, announces, pushes; ignore further clicks while one is in flight (a `useRef`).
4. `List header="Rooms"` for `kind === 'group'` rooms, filtered by the same query on `roomTitle`: label title, description = `Needs your approval` / status word / `N bots`, `endContent` time. Hide the list when there are none.
5. `<NeedsYouPanel hideWhenEmpty />`.

Collapsed: only `SideNavItem`s (`size="sm"`): one per bot with the `sm` avatar as `icon`, same click rules; then one per group room with `UserGroupIcon`. No search, no needs panel.

The hook also reloads on window `focus` (add in `BotSidebarRoster`: listener calls `refresh()`; remove on unmount).

In `Sidebar.tsx`: Bot mode `topContent` is `undefined`. The footer stays `<UserMenu>` in both modes; add no Scheduled or Plugins links to Bot mode. Chat mode is unchanged. The header is unchanged.

- [ ] **Step 1: Rewrite the failing tests** in `Bots mode`: add `listSchedules` to `apiMock` resolving `{ object: 'list', data: [] }`; assert `getByRole('textbox', { name: 'Search bots' })`; `findByRole('list', { name: 'Bots' })` contains "Ada" and its subtitle; the open DM row has `aria-current`; a group room "Team" links to `/bots/rooms/room_team`; typing "bo" hides Ada; no link named "Scheduled" or "Plugins" in Bot mode; clicking a bot with no room calls `createRoom({ kind: 'dm', member_bot_ids: ['bot_ada'] })` once even after a double click. Remove the old "link named Bot" assertion.
- [ ] **Step 2:** `pnpm test tests/component/sidebar.spec.tsx` → FAIL. Implement. → PASS. Run `pnpm typecheck` → no errors.
- [ ] **Step 3:** Commit `feat: show bots as a messenger list in the sidebar`.

### Task 4: Room header

**Files:** Create `src/ui/bots/RoomHeader.tsx`; modify `src/ui/bots/BotRoom.tsx`; test `tests/component/bot-room.spec.tsx`.

**Produces:**
```ts
export function RoomHeader(props: {
  room: Room | null; bots: Bot[]; responder: Bot | undefined; targets: Bot[]
  status: RoomStatus; queuedCount: number
  sessionId: string | null; model: string | undefined
  onHandoff(botId: string): void; onStop(): void; onBotSaved(): void
}): JSX.Element
```

`BotRoom` layout becomes `<Layout height="fill" header={<LayoutHeader>…<RoomHeader/>…</LayoutHeader>} content={<LayoutContent padding={0}>…ChatLayout…</LayoutContent>} />` (check props with `astryx component Layout LayoutHeader LayoutContent`; `src/ui/chat/Conversation.tsx` shows how to give `ChatLayout` a bounded height). The error `Banner` sits at the top of the content. The Stop `FormDialog` stays.

`model` comes from the session already fetched in `load`: keep `sessions.data[0]?.agent?.model` in state beside `sessionId`.

Header, one `HStack` (`vAlign="center"`, `gap={2}`):
- DM: `AgentAvatar` (`md`) of the bot; `Heading level={1}` with the **bot name**; `IconButton label="Edit <name>"` with `PencilIcon` opening `BotSettings` (`onSaved` → `onBotSaved`, which calls `load` and `announceBotRosterChanged`).
- Group: `IconTile` with `UserGroupIcon`; heading = `roomTitle`; no pencil.
- When `status !== 'available'`: supporting text `<status>` plus ` · queued` when `queuedCount > 0` and status is not `queued`; in groups prefix the responder name.
- `StackItem size="fill"`.
- `model` present: `Token label={model}`.
- `IconButton label="Open session"` with `ComputerDesktopIcon`, pushes `/c/<sessionId>`; not rendered when `sessionId` is null.
- `Button label="Stop"` only while `room.busy`.
- `MoreMenu label="Room options"`: `Hand off to <name>` per target; `Bot settings` in a DM; `All bots and rooms`. 

- [ ] **Step 1: Failing tests:** DM room renders level-1 heading "Ada" and button "Edit Ada"; group renders heading "Team" and no edit button; model token shows when `listSessions` returns `[{ id: 'sess_room_ada', agent: { model: 'test-model' } }]`; "Open session" absent when sessions are empty; update the handoff test to open "Room options" and find menu item "Hand off to Bob" (only in-scope members).
- [ ] **Step 2:** `pnpm test tests/component/bot-room.spec.tsx` → FAIL. Implement. → PASS.
- [ ] **Step 3:** Commit `feat: add a compact room header`.

### Task 5: Transcript and composer

**Files:** Modify `src/ui/bots/BotRoom.tsx`, `src/ui/chat/Composer.tsx` (density type); test `tests/component/bot-room.spec.tsx`.

**Consumes:** `needsDivider`, `dividerLabel`.

- `ChatLayout density="balanced"`, `ChatMessageList align="bottom" gap={2}`.
- Before a line where `needsDivider(previousDatedLine?.created_at, line.created_at)`: `<ChatSystemMessage variant="divider">{dividerLabel(line.created_at, new Date())}</ChatSystemMessage>`. A divider restarts bubble grouping.
- DM bot line: no `avatar`, no `name`, no `metadata`. Group bot line: `avatar` + `name` as today, no per-line timestamp. Owner line: `sender="user"`, no avatar, name or metadata. Remove the `IconTile`/`UserIcon` owner avatar.
- Queued, activity and approval lines and the live `ApprovalCard` render as today.
- DM with no lines and a `bot.greeting`: render the greeting as one bot bubble.
- `Composer`: `density="compact"` (widen the prop type to `'compact' | 'balanced' | 'spacious'`); DM placeholder `Message <bot name>`; group placeholder unchanged.
- After a successful send call `announceBotRosterChanged()` so the sidebar subtitle and time update.

- [ ] **Step 1: Failing tests:** DM has no `img` named "Ada" inside `role="log"`, no "You" text, and placeholder "Message Ada" is present; lines at 06:00 and 08:00 give two separators, lines one minute apart give one; a live item (`created_at ''`) adds none and "Invalid" never appears; greeting shows for an empty DM. Replace the test "renders the owner avatar as a themed icon tile" with "shows the owner line without an avatar or name".
- [ ] **Step 2:** Run file → FAIL. Implement. → PASS. `pnpm test tests/component` → PASS (chat composer tests included).
- [ ] **Step 3:** Commit `feat: quiet messenger bubbles and time dividers in bot rooms`.

### Task 6: End-to-end, docs, final check

**Files:** `tests/e2e/bots.spec.ts`, `CHANGELOG.md`, `AGENTS.md`.

- [ ] **Step 1:** In `bots.spec.ts` replace the "Hand off to…" clicks with button `Room options` → menuitem `Hand off to Bob`; adjust the heading expectation if the room it opens is a group named after Ada (it stays `/Ada/`).
- [ ] **Step 2:** Add one dated bullet at the top of `CHANGELOG.md` "Unreleased" describing the messenger sidebar, header, dividers and composer; in `AGENTS.md` mark the "Bot messenger UI" priority DONE with the date and add `BotSidebarRoster`/`RoomHeader` only if they become reused.
- [ ] **Step 3:** `pnpm typecheck && pnpm test` → all pass (if a heavy jsdom file times out, rerun with `--no-file-parallelism`). `pnpm test:e2e` → all pass.
- [ ] **Step 4:** `pnpm exec astryx doctor` → no new failures from the changed files.
- [ ] **Step 5:** Commit `docs: record the bot messenger UI`. Do not push; ask the user to look at `/bots` in the running app first.

## Not in this plan

Changing a bot's model (needs a new API route in `dsh-agents-api`), creating group rooms from the UI, voice or dictation, an approval-mode button, a resizable or wider sidebar, new icon art.
