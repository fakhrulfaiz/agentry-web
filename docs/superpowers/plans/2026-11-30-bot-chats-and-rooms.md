# Bot chats and group rooms Implementation Plan

> **Done 2026-11-30, changed:** group chat was retired during execution, so the New room dialog (Task 4) and the Rooms lists were dropped; old room addresses redirect to `/bots`.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax. No image input is needed.

**Goal:** Each bot has its own chat, a room is only a group chat, and bot conversations never appear among normal Agentry chats.

**Architecture:** The API keeps its `dm` room as hidden storage for a bot's chat; only the web wording, routes and lists change. The API's session list leaves out room sessions unless the caller asks for them by `room_id` or `bot_id`, so every list in the web app is clean without client filtering.

**Tech Stack:** `~/code/dsh-agents-api` (TypeScript, Postgres, Vitest) and `~/code/agentry-web` (Next.js, astryx, Vitest, Playwright).

**Spec:** `docs/superpowers/specs/2026-11-30-bot-chat-workspace-design.md` and `docs/superpowers/plans/2026-11-30-bot-messenger-ui.md` (done). This plan wins where they differ.

## Global Constraints

- Read each repo's `AGENTS.md`. Prefix shells with `export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH`.
- Branch `develop` in both repos. Commit as `fakhrulfaiz <fakhrulfaiz2003@gmail.com>`. No AI attribution anywhere.
- `git add` only the files you changed. The API repo has untracked files from other work (`.claude/`, chat-sdk-channels docs): leave them.
- Do not push.
- User-visible words: a conversation with one bot is a **chat**; **room** means a group chat only. Never show "private room" or "With <bot>".
- Web UI: astryx components only; no raw `<div>`, hex, `px`, `className` or inline `style` in new code. Run `pnpm exec astryx component <Name>` before using one.
- Add a dated bullet to each changed repo's `CHANGELOG.md`.
- API room data, queueing, approvals, handoff and schedules keep their behaviour.

## Review Focus

- A normal chat whose metadata has no `room_id` (including ones with `metadata: null` or none) must still be listed.
- Paging: 30 normal chats mixed with room sessions return a full page of normal chats.
- `metadata[room_id]`, `metadata[bot_id]` queries (live stream, routines) and internal turn cancel still find room sessions.
- Opening `/bots/<bot id>` twice quickly (React double effects) creates one chat.
- Unknown bot id in the URL shows an inline error, not a spinner forever.

---

### Task 1: API hides room sessions from the normal list

**Repo:** `~/code/dsh-agents-api`

**Files:** `src/store/store.ts` (`SessionListQuery`, line ~103), `src/store/postgres.ts` (sessions `list`, ~473), `tests/support/memory-store.ts`, `src/gateway/sessions.ts` (`listSessions`, ~30), test `tests/gateway-rooms.spec.ts`, `CHANGELOG.md`.

**Produces:** `SessionListQuery.withoutMetadataKey?: string` — "keep only sessions whose metadata does not have this key". `GET /v1/agents/sessions` passes `withoutMetadataKey: 'room_id'` unless the request filters on `metadata[room_id]` or `metadata[bot_id]`.

- [ ] **Step 1: Failing test** using the file's existing harness: after a message to a room creates its session, `GET /v1/agents/sessions` returns the ordinary session and not the room one; `?metadata[room_id]=<id>` and `?metadata[bot_id]=<id>` return the room one; with `limit=1` and the room session newest, the page holds the ordinary session.
- [ ] **Step 2:** `pnpm vitest run tests/gateway-rooms.spec.ts` → FAIL.
- [ ] **Step 3:** Implement in all four source files. The filter belongs in the store query (before the limit), never after paging. Postgres condition, as a new parameter: `and ($12::text is null or not coalesce(body->'metadata' ? $12, false))`. Do not set the option in `src/room-turns.ts`.
- [ ] **Step 4:** `pnpm vitest run tests/gateway-rooms.spec.ts tests/room-turns.spec.ts tests/store.spec.ts` and the repo's typecheck → PASS.
- [ ] **Step 5:** Commit `fix: keep room sessions out of the normal session list`.

### Task 2: Mirror it in the web mock; remove the doorway into Chat mode

**Repo:** `~/code/agentry-web` (all remaining tasks)

**Files:** `mock/agentry-mock.ts` (generic `list`, ~612), `src/ui/bots/RoomHeader.tsx`, `src/ui/bots/BotRoom.tsx`, `tests/component/bot-room.spec.tsx`.

- Mock: for the sessions list only, drop rows with `metadata.room_id` unless the query has `metadata[room_id]` or `metadata[bot_id]`, before paging.
- Remove the "Open session" button from `RoomHeader` and its `sessionId` prop (`BotRoom` still keeps `sessionId` for the live stream; `model` stays).

- [ ] **Step 1:** Replace the two "Open session" tests with one: no button named "Open session" even when a session exists. Run `pnpm test tests/component/bot-room.spec.tsx` → FAIL.
- [ ] **Step 2:** Implement. Run the file and `pnpm typecheck` → PASS.
- [ ] **Step 3:** Commit `fix: keep bot conversations inside Bot mode`.

### Task 3: A bot's chat has its own page

**Files:** Create `app/(app)/bots/[botId]/page.tsx` (copy the guard/params style of `app/(app)/bots/rooms/[id]/page.tsx`), `src/ui/bots/BotChat.tsx`; modify `src/ui/bots/room-navigation.ts`, `BotRoom.tsx`, `BotSidebarRoster.tsx`, `BotsPage.tsx`, `NeedsYouPanel.tsx`; tests `tests/component/bot-chat.spec.tsx` (new), `sidebar.spec.tsx`, `bots-page.spec.tsx`, `needs-you.spec.tsx`.

**Produces:**
```ts
// room-navigation.ts
export function chatHref(room: Pick<Room, 'id' | 'kind' | 'member_bot_ids'>, session?: string): string
//   dm    -> /bots/<member_bot_ids[0]>          group -> /bots/rooms/<id>
//   plus ?session=<id> when given; both ids URL-encoded
export async function openPrivateRoom(bot: Bot, rooms: readonly Room[]): Promise<string>
//   unchanged signature; concurrent calls for the same bot share one in-flight createRoom
// BotChat.tsx
export function BotChat({ botId }: { botId: string })
```

- `BotChat` loads `api.getBot` and `api.listRooms`, calls `openPrivateRoom`, announces the roster change if it created one, and renders `<BotRoom key={roomId} roomId={roomId} />`. While loading: `Spinner`. On failure: `Banner` with the API message, else "Could not open this chat."; signed out → `goToLogin()`.
- `BotRoom`: when the loaded room is `dm`, and the URL is `/bots/rooms/...`, `router.replace(chatHref(room, linkedSession ?? undefined))`. Error and fallback texts say "chat" for a dm, "room" for a group.
- Sidebar bot rows: always `href="/bots/<botId>"`, selected when `pathname` equals it; remove the click-time room creation and its ref. Group rows unchanged.
- Launcher: **Talk to** pushes `/bots/<botId>`; the Rooms grid lists `kind === 'group'` only; remove the "Private" word; subtitle "Chat with a bot, or open a group room."
- Needs-you links use `chatHref(room, sessionId)` (add `roomKind` and `memberBotIds` to `Need`, or the ready `href`); a dm's label is the bot's name.
- `roomTitle` returns the bot's name for a dm (fallback "Chat"), no "With".

- [ ] **Step 1: Failing tests:** `chatHref` for dm, group and with session; two simultaneous `openPrivateRoom` calls → `createRoom` called once; `BotChat` renders the bot's heading and, for an unknown id, the error; launcher shows no dm under Rooms; sidebar row href `/bots/bot_ada` and selected there; needs-you dm link `/bots/bot_ada?session=…`. Update old assertions that expect "With Ada" or click-to-create in the sidebar.
- [ ] **Step 2:** Run those files → FAIL. Implement. Run `pnpm test tests/component tests/unit` and `pnpm typecheck` → PASS. The `Shell`/launcher rules that key off the `/bots` prefix must still apply on `/bots/<botId>`.
- [ ] **Step 3:** Commit `feat: give each bot its own chat page`.

### Task 4: Make group rooms, and fix the wording

**Files:** Create `src/ui/bots/NewRoomDialog.tsx`; modify `BotSidebarRoster.tsx` (`+` menu), `BotsPage.tsx`, `EvolutionDialog.tsx`, `mock/agentry-mock.ts` (the matched prompt text, ~775), `tests/e2e/bots.spec.ts`; tests `tests/component/new-room-dialog.spec.tsx` (new), `evolution-dialog.spec.tsx`.

**Produces:** `export function NewRoomDialog({ isOpen, bots, onClose }: { isOpen: boolean; bots: Bot[]; onClose(): void })`.

- Use `src/ui/shared/FormDialog.tsx`: title "New room", subtitle "A group chat with two or more bots.", a required "Name" `TextInput`, one `CheckboxInput` per bot, action "Create room" disabled until the trimmed name is non-empty and at least 2 bots are ticked.
- Submit: `api.createRoom({ kind: 'group', name, member_bot_ids })`, announce the roster change, close, push `chatHref(room)`. API error shows inline and keeps the dialog open.
- Open it from the sidebar `+` menu item "New room" (add it above the others; rename "All bots and rooms" stays) and a "New room" button beside the launcher heading.
- Evolution step `room`: label "Start a chat with this bot", description "Open its own chat and send its greeting."; step `schedule` description "Post a recurring result into one of its chats or rooms." Update the mock's prompt match and the e2e checkbox name to the new label (the mock may keep creating its group fixture room).
- Any other user-visible "private room" string (`grep -rniE "private room" src`) becomes "chat".

- [ ] **Step 1: Failing tests:** the button is disabled with one bot ticked and enabled with two and a name; submit calls `createRoom` with exactly those values and pushes `/bots/rooms/<id>`; a rejected call shows its message; evolution dialog has checkbox "Start a chat with this bot".
- [ ] **Step 2:** Run → FAIL. Implement. Run → PASS.
- [ ] **Step 3:** `pnpm typecheck && pnpm test && pnpm test:e2e` → PASS (timeouts on a loaded machine: `--no-file-parallelism`).
- [ ] **Step 4:** Add the CHANGELOG bullet; commit `feat: create group rooms and call one-bot conversations chats`.
- [ ] **Step 5:** Tell the user to restart the dev API (Task 1 needs it), then check: Chat mode's sidebar shows no bot conversations; a bot opens at `/bots/<id>`; a new room opens as a group chat.

### Task 5: UI fixes found in a visual check

Found with Playwright on 2026-11-30 (dark theme, 1392×800 and 390×780, mock data). You cannot see the screen, so prove each fix with layout measurements in `tests/e2e/bots.spec.ts` (`boundingBox()`, `getComputedStyle`).

**Files:** `src/ui/bots/BotRoom.tsx`, `RoomHeader.tsx`, `BotSidebarRoster.tsx`, `BotSettings.tsx`, `BotsPage.tsx`, `tests/e2e/bots.spec.ts`.

| # | Seen | Fix | Check |
|---|---|---|---|
| 1 | **Composer floats mid-page** (its box ends near y=420 of 800; the lower half is empty), at every width | The `VStack` inside `LayoutContent` uses `flexGrow`, but its parent is not a flex column, so it has no height. Give that `VStack` its own style `{ blockSize: '100%', minBlockSize: 0, minInlineSize: 0, inlineSize: '100%' }`; `ChatLayout` keeps `styles.chat`. `src/ui/chat/Conversation.tsx` (`styles.page`) is the pattern | Message box bottom ≥ viewport height − 100, at both sizes; with 40 lines the transcript scrolls and the document does not |
| 2 | Header title is huge (`display-2`) | `Heading level={1}` without `type`; header avatar/tile size `sm`; `LayoutHeader hasDivider` | Title computed font size ≤ 24px |
| 3 | Header is centred in 900px while the transcript is wider, so the avatar starts about 100px right of the messages and the menu ends about 100px left of them | Remove `contentWidth={900}` from the room `Layout` | Header avatar left edge within 24px of the date divider's left edge |
| 4 | Selected sidebar row is a solid blue block | On the two roster `List`s only, through `xstyle`, point `--color-accent-muted` at `var(--color-background-muted)`; no theme or hex change | Selected row background equals the resolved muted token |
| 5 | "Bots"/"Rooms" labels sit left of the row icons; room rows use a tiny bare icon, so room names do not line up with bot names | Rooms use `IconTile icon={UserGroupIcon} hue="slate" size="md"`; align label and rows with the `List` `edge` prop | Room name and bot name have the same left x; label and icon left x differ by ≤ 4px |
| 6 | Settings drawer prints each field name twice ("Greeting / Greeting", "Social prompt / Social prompt", "Mention handle / Handle") | `isLabelHidden` on the inputs inside `SettingRow`s (names stay accessible); drop the second `TextArea` description; greeting description "Shown when a new chat opens." | Visible text "Greeting" occurs once; `getByLabel('Greeting')` still works |
| 7 | `/bots` heading touches the top edge | Same top spacing as the Agents page | Heading box y ≥ 16 |

- [ ] **Step 1:** Write the checks as one e2e test; run `pnpm test:e2e tests/e2e/bots.spec.ts` → FAIL on 1–7.
- [ ] **Step 2:** Fix. Run it and `pnpm test tests/component` → PASS.
- [ ] **Step 3:** `pnpm typecheck`; CHANGELOG bullet; commit `fix: dock the bot composer and tidy bot page layout`.

## Not in this plan

Redirecting `/c/<room session id>` to the bot chat, hiding bot routines from `/scheduled`, sandbox/file access from a bot chat (it was only reachable through the removed button), renaming API routes or the `dm` kind, editing room members.
