# Bot side panels and sandbox Implementation Plan

> **Done 2026-11-30, changed:** no group rooms; the Inbox is one drawer without a bot filter, and its count shows on the sidebar row only.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax. No image input is needed.

**Goal:** From the top right of a bot chat or room, open the bot's workspace or an Inbox, and choose which sandbox each bot works in.

**Architecture:** Reuse what Agentry has: `PreviewPanel` (files, browser, terminal, tasks, changes), the needs-you data, the sandbox environments and `ChatEnvironmentChip`. The only new backend piece is a per-bot `environment_id` that room sessions are created with.

**Tech Stack:** `~/code/dsh-agents-api` (TypeScript, Vitest) and `~/code/agentry-web` (Next.js, astryx, Vitest, Playwright).

**Run after:** `2026-11-30-bot-chats-and-rooms.md` (all five tasks).

## Global Constraints

Same as that plan (Node path, `develop`, commit identity, no AI attribution, `git add` only your files, no push, astryx only, CHANGELOG bullet per changed repo, "chat" for one bot and "room" for a group). Also:

- **Panels are closed by default.** The normal page is sidebar + chat, nothing else. At most one side panel is open at a time.
- Do not build a second file tree, browser view, terminal or approval path; reuse the existing ones.
- Add no control without a working backend. Not in Agentry, so not built: "Data" tab, "Cloud desktop / Private desktop / This PC" tiles, read/unread, pinning, reactions, voice.

## Reference, in words

A screenshot of another app with every panel open at once, used for ideas only:

| In the reference | In Agentry |
|---|---|
| Top-right buttons open panels | Header buttons **Inbox** and **Workspace** |
| Panel tabs Screen, Browser, Files | Existing `PreviewPanel` (its Browser tab is the live screen) |
| "Where <bot> works" tiles | A **Runs on** choice per bot: this server, or one of your sandboxes |
| Inbox panel: bot filter, Active, Finished | **Inbox** panel: Needs you, Working, Recent, with a bot/room filter |

```
default                          after clicking Workspace
┌list┬ header [env] [Inbox][▤][⋯]┐   ┌list┬ header … ┬ Workspace ───────┐
│    │ chat                      │   │    │ chat     │ files · browser  │
│    │            composer       │   │    │ composer │ terminal · tasks │
└────┴───────────────────────────┘   └────┴──────────┴──────────────────┘
```

## Review Focus

- A bot's sandbox was deleted: sending a message must show a notice in the chat and leave the room not busy (never stuck "working").
- Changing a bot's sandbox takes effect on the next message in a new session; the old session is not reused.
- A bot that never had a session: Workspace button is disabled with a tooltip, no request errors.
- In a room the workspace belongs to the responding bot and its title says which; switching bot must not show the previous bot's files.
- Below 768px a panel covers the page as an overlay and can be closed.

---

### Task 1: API — each bot has a sandbox

**Repo:** `~/code/dsh-agents-api`

**Files:** `src/types.ts` (`BotProfile`, `BotUpdate`), `src/bot-records.ts` (validate and apply), `src/gateway/bots.ts`, `src/room-turns.ts`, `src/gateway.ts` (`createRoomSchedule`, ~802), the OpenAPI/docs the repo keeps for bots; tests `tests/gateway-rooms.spec.ts` or the bots spec, `tests/room-turns.spec.ts`.

**Produces:** `BotProfile.environment_id: string | null` (missing in stored rows reads as `null`; the profile body is JSON, so no migration). `POST /v1/bots/{id}/update` accepts `environment_id: string | null`.

- Validation: a non-null id must be an environment owned by the caller (`store.environments.get(owner, id)`) of sandbox type; else the repo's 400 `BotInputError`.
- Session creation (`#sessionFor`): when set, pass `environment: { type: 'sandbox', environment_id }`. Store `bot_environment_id` (`''` for this server) in session metadata. Reuse an existing room session only when its `bot_environment_id` (missing = `''`) matches; otherwise create a new one.
- Room schedules pass the same environment.
- In `#runNow`, `#sessionFor` currently runs outside the `try`, so a failed creation leaves the room busy. Move it inside; on failure append an `activity` line `Could not start <bot name>: <error message>`, reset presence and busy.

- [ ] **Step 1: Failing tests:** update accepts an owned sandbox id and `null`, rejects another owner's id; the session created for a turn has that environment; after changing it the next turn creates a second session; when `createSession` rejects, the room ends `busy: false` with the activity line.
- [ ] **Step 2:** Run the two spec files → FAIL. Implement. Run them and the typecheck → PASS.
- [ ] **Step 3:** CHANGELOG; commit `feat: let each bot work in a sandbox`.

### Task 2: Web — "Runs on" per bot

**Repo:** `~/code/agentry-web` (all remaining tasks)

**Files:** `src/api/types.ts` (`BotProfile.environment_id: string | null`, `UpdateBotParams.environment_id?: string | null`), `mock/agentry-mock.ts` (fixtures and update), `src/ui/bots/BotSettings.tsx`, `RoomHeader.tsx`, `BotRoom.tsx`; tests `bot-contact.spec.tsx` (settings), `bot-room.spec.tsx`.

`BotProfile` is the `Bot` type, so **every** `Bot` fixture in the repo needs `environment_id: null` in this task or `pnpm typecheck` fails (it typechecks tests too): `tests/component/{bot-contact,bot-room,bot-roster,bots-page,evolution-dialog,needs-you,sidebar}.spec.tsx`, `tests/unit/{api-client,bot-rows,room-navigation,room-reducer,room-status}.spec.ts`. Also update the mock's bot fixtures.

- Settings: new `SettingList label="Where it works"` with one `SettingRow title="Runs on"`, a `Selector` (label hidden): `This server` (value `''`) then each item of `api.listSandboxEnvironments()` that passes `canChatIn` (from `src/ui/sandboxes/format.ts`) and has `provider === 'sandbox'`. Description: "Applies from the next message." Send `environment_id` only if the user changed it. If the saved id is not in the list, show it as "Removed sandbox".
- Header: `<ChatEnvironmentChip environment={…} />` from `src/ui/chat/ChatEnvironmentChip.tsx`, fed `{ type: 'sandbox', environment_id }` for the responding bot, or `undefined` when it runs on this server (the chip then reads "Server").

- [ ] **Step 1: Failing tests:** choosing a sandbox and saving calls `updateBot` with its id; saving without touching omits the key; header shows the sandbox name; a failed environments list still lets the drawer save other fields.
- [ ] **Step 2:** Run → FAIL. Implement. Run and `pnpm typecheck` → PASS.
- [ ] **Step 3:** Commit `feat: choose where each bot works`.

### Task 3: Web — Workspace panel in bot chats and rooms

**Files:** Create `src/chat/use-panel-data.ts`; modify `src/ui/chat/Conversation.tsx`, `src/ui/bots/BotRoom.tsx`, `RoomHeader.tsx`; tests `tests/component/bot-room.spec.tsx`, existing chat panel specs.

**Produces:** `export function usePanelData(input: { agentName: string | undefined; state: ReturnType<typeof useConversation>['state']; answer(id: string, a: ActionAnswer): Promise<void> }): PanelConversation` — the `panelData` logic moved out of `Conversation.tsx` (around lines 380–397, plus whatever `subagentItems` it needs), behaviour unchanged.

- `BotRoom` keeps **one** stream subscription: `LiveTurn` (which already calls `useConversation`) computes `usePanelData` and reports it to `BotRoom` through a callback; `BotRoom` holds it in state. Do not call `useConversation` twice and do not remount the transcript or composer when the session appears.
- Wrap the room layout in `PreviewPanelProvider sessionId={sessionId}`, `PanelConversationContext.Provider` and `SessionFilesContext.Provider`, and render `<PreviewPanel sessionId={sessionId} idle={!busy} environmentId={…} />` beside the chat, the same way `Conversation.tsx` does. `environmentId` comes from the session's own `environment` (`api.getSession` for a `?session=` link), so the Terminal appears only for sandbox sessions.
- Give the `PreviewPanel` `key={sessionId}` so another bot's files never linger.
- Header button: `IconButton` with `PanelRightIcon`, label `Open workspace panel` / `Close workspace panel`; without a session it is disabled with tooltip "Send a message first". In rooms the tooltip is "<bot name>'s workspace". No auto-open.

- [ ] **Step 1: Failing tests:** no `preview-panel` on first render; clicking the button shows it; disabled without a session; `useConversation` subscribes to only one session id.
- [ ] **Step 2:** Run → FAIL. Move the hook (run the chat specs, still PASS), then wire the room → PASS. `pnpm typecheck`.
- [ ] **Step 3:** Commit `feat: open a bot's workspace from its chat`.

### Task 4: Web — Inbox panel

**Files:** Create `src/ui/bots/InboxPanel.tsx`, `src/ui/bots/inbox-items.ts`; modify `use-bot-roster.ts`, `BotSidebarRoster.tsx`, `RoomHeader.tsx`, `BotRoom.tsx`, `NeedsYouPanel.tsx`; tests `tests/unit/inbox-items.spec.ts`, `tests/component/inbox-panel.spec.tsx`.

**Produces:**
```ts
export interface InboxItem { roomId: string; title: string; botName: string; href: string; at: string }
export function inboxSections(roster: BotRosterState, filterRoomId: string): { needs: Need[]; working: InboxItem[]; recent: InboxItem[] }
// filterRoomId '' = all. working = rooms whose status is 'working' or 'queued'.
// recent = other rooms with a lastAt, newest first, at most 20, excluding rooms already in needs or working.
// href = chatHref(room)
export function InboxPanel({ isOpen, onClose }: { isOpen: boolean; onClose(): void })
```

- Layout: `SidePanelLayout` (`src/ui/shell/SidePanel.tsx`) with title "Inbox" (it already becomes a drawer on narrow screens); give it a Close button. A `Selector` "All bots and rooms" / each; then `List`s "Needs you" (Approve / Deny, the existing handler moved out of `NeedsYouPanel` so there is one), "Working", "Recent" with relative time. Empty: `EmptyState` title "Nothing for you yet", description "When a bot needs your approval or finishes something, it shows here."
- Header button: `IconButton` with `InboxIcon`, label "Inbox", with a count `Badge` when anything needs you. Opening it closes the workspace panel and the reverse.
- The sidebar no longer renders `NeedsYouPanel`; instead a top row "Inbox" (`SideNavItem`, `InboxIcon`, count badge) opens the same panel on any `/bots` page. Hold the open state in one small store so both buttons share it. Delete `NeedsYouPanel`'s component once unused (keep `collectNeeds`).

- [ ] **Step 1: Failing tests** for `inboxSections` (grouping, filter, order, limit) and the panel (empty text, Approve calls `answerAction` with the owning session, link hrefs). Update `needs-you.spec.tsx` to drive the panel; keep its assertions.
- [ ] **Step 2:** Run → FAIL. Implement. `pnpm test` and `pnpm typecheck` → PASS.
- [ ] **Step 3:** Commit `feat: add a bot inbox panel`.

### Task 5: End to end and docs

- [ ] **Step 1:** In `tests/e2e/bots.spec.ts`: on load no panel is visible and the composer spans the chat column; opening Workspace shows files and keeps the composer visible; opening Inbox closes Workspace; at 390px wide the Inbox opens and closes.
- [ ] **Step 2:** `pnpm typecheck && pnpm test && pnpm test:e2e` → PASS.
- [ ] **Step 3:** CHANGELOG; in `AGENTS.md` add `InboxPanel` and `usePanelData` to the reusable list; commit `docs: record the bot side panels`.
- [ ] **Step 4:** Ask the user to restart the dev API and sandbox service and to check: set a bot to a sandbox, ask it to run `pwd`, open Workspace.

## Not in this plan

Read/unread state, threads inside a bot chat, reply paging, a per-bot browser switch, creating a sandbox from bot settings (use the Sandboxes page), two panels side by side.
