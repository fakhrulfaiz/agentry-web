# Bot chat workspace Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restyle the Bot area as a chat-first workspace with a Chat | Bot shell switch, an avatar-led sidebar roster, astryx chat bubbles in rooms, and a drawer for bot settings, without changing bot behavior.

**Architecture:** Two small shared modules (`useBotRoster`, `openPrivateRoom`) feed the `/bots` launcher and the sidebar so both show the same bots, rooms and status words. `BotRoom` keeps its reducer, polling and live-session reconciliation but renders lines with astryx `ChatLayout`/`ChatMessage*` and the existing astryx-based `Composer`. Dialogs move to the shared `Drawer`/`FormDialog` anatomy already used elsewhere in Agentry.

**Tech Stack:** Next.js 16 App Router, React 19, astryx 0.7.17 (`Chat*`, `Drawer`, `SettingList`, `SideNav`, `SegmentedControl`), StyleX 0.19.1, Vitest + Testing Library, TypeScript `exactOptionalPropertyTypes`.

**Spec:** `docs/superpowers/specs/2026-11-30-bot-chat-workspace-design.md`

## Global Constraints

- "The product stays **Agentry**. The shell switch is **Chat | Bot** (singular), never "Agentry | Bots"."
- "Internal URLs stay `/bots` and `/bots/rooms/{id}`; the user-visible label is "Bot"."
- "This is **presentation only**. Queueing, `@everyone`, handoff, learning, approvals, presence and the API contract do not change."
- "OpenMausBot is an **idea source only**: its design rules and component structure inform the layout, but no code, assets, fonts, marks or colours are copied."
- "Astryx has chat components. Use them rather than hand-rolling chat UI: `ChatLayout`, `ChatMessageList`, `ChatMessage`, `ChatMessageBubble`, `ChatMessageMetadata`, `ChatComposer`/`ChatComposerInput`."
- "Agentry/astryx tokens only; no raw hex, px, `className` or inline `style` for new work. StyleX is layout glue only. No new CSS framework."
- "Every view handles loading, empty, error, long text, narrow width, keyboard focus and reduced motion."
- "Sentence case, plain words, singular "Bot"; no Anthropic names, marks or colours, and no OpenMausBot assets."
- Repo rules: never add `Co-Authored-By` or AI attribution; commit as `fakhrulfaiz <fakhrulfaiz2003@gmail.com>`. Prefix shells with `export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH`. Update `CHANGELOG.md` with every behavior change (dated bullet). Exact astryx `0.7.17` and StyleX `0.19.1` versions; no caret/tilde.

## Review Focus

- **Needs-you outranks other room states.** A room with a pending approval must show "needs you" even when busy and queued; pinned in Task 1's roster-status test.
- **Signed-out roster load.** A 401 anywhere in `collectNeeds()` must send the user to `/login`, not render a stale or empty roster; pinned in Task 1's signed-out test.
- **Live + stored room reply appears once.** Restyling the transcript must not reintroduce duplicate lines when a streamed reply is stored; pinned in Task 5's reconciliation test.
- **Saving bot identity must not erase live presence.** An untouched presence selector omits `presence` from `updateBot`; pinned in Task 6's test.
- **Drawer keyboard/escape and header layout.** Escape closes the settings drawer and returns focus; the collapse button sits before the Agentry wordmark, Expand uses the same top-left slot, and the collapsed rail hides the Chat/Bot switch; pinned in Tasks 6 and 4.

---

### Task 1: Shared bot roster status hook

**Files:**
- Create: `src/ui/bots/use-bot-roster.ts`
- Test: `tests/component/bot-roster.spec.tsx`

**Interfaces:**
- Consumes: `collectNeeds(): Promise<NeedsSnapshot>` from `@/ui/bots/NeedsYouPanel`; `roomStatus(input: RoomStatusInput)` and `botStatusLabel(presence)` from `@/ui/bots/room-status`.
- Produces: `useBotRoster(): BotRosterState` where `BotRosterState = { bots: Bot[]; rooms: Room[]; statusByRoomId: Record<string, RoomStatus>; queuedByRoomId: Record<string, number>; needs: Need[]; loaded: boolean; error: string | null; refresh(): Promise<void> }`. `refresh` re-runs `collectNeeds()` and replaces all fields. A 401 calls `goToLogin()`; other failures set `error`.

- [ ] **Step 1: Write the failing hook test**

`tests/component/bot-roster.spec.tsx` (jsdom) mocks `@/api/client` (`listRooms`, `listBots`, `listRoomMessages`, `getSession`), mocks `@/chat/use-conversation`'s `goToLogin`, then uses `renderHook(() => useBotRoster())`. Fixtures: room `r-need` busy with an approval line whose session still has that required action; room `r-queue` busy with a last `role: 'user'` line; room `r-work` busy with an assistant last line; room `r-free` idle. Assertions: after `waitFor`, `statusByRoomId` is `{ 'r-need': 'needs you', 'r-queue': 'queued', 'r-work': 'working', 'r-free': 'available' }`, `queuedByRoomId['r-queue'] === 1`, `bots` and `rooms` are the fixture arrays. A second test makes `api.listRooms` reject `new ApiError(500, 'error', 'nope')` and asserts `error === 'nope'`; a third rejects `new ApiError(401, 'unauthorized', 'bye')` and asserts the mocked `goToLogin` was called. A fourth calls `await act(() => result.current.refresh())` and asserts `api.listRooms` was called twice.

- [ ] **Step 2: Run the test to verify it fails**

Run: `export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH && pnpm exec vitest run tests/component/bot-roster.spec.tsx`
Expected: FAIL — `use-bot-roster.ts` does not exist.

- [ ] **Step 3: Implement the hook**

Create `src/ui/bots/use-bot-roster.ts` with the exact `BotRosterState` above. `useCallback` the loader, call it once in `useEffect`, and derive each room's status with `roomStatus({ busy: room.busy, queued: snapshot.queued.get(room.id) ?? 0, needsYou: snapshot.needs.some((need) => need.roomId === room.id), activePresence: snapshot.bots.find(...)?.presence ?? 'available' })`. Use the same error/sign-out wording as `BotsPage` ("Could not load your bots.") and set `loaded: true` in `finally`.

- [ ] **Step 4: Run the test to verify it passes**

Run: `export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH && pnpm exec vitest run tests/component/bot-roster.spec.tsx`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add src/ui/bots/use-bot-roster.ts tests/component/bot-roster.spec.tsx
git commit -m "feat: share bot roster status loading"
```

### Task 2: Shared private-room navigation helper

**Files:**
- Create: `src/ui/bots/room-navigation.ts`
- Test: `tests/unit/room-navigation.spec.ts`

**Interfaces:**
- Consumes: `api.createRoom({ kind: 'dm', member_bot_ids: [bot.id] })`; `Room`, `Bot` from `@/api/types`.
- Produces: `openPrivateRoom(bot: Bot, rooms: readonly Room[]): Promise<string>` returning the existing single-member DM's id, otherwise the created room's id. It does not navigate; callers do `router.push(/bots/rooms/${id})`.

- [ ] **Step 1: Write the failing unit test**

Mock `api.createRoom`. Assertions: with rooms containing `{ kind: 'dm', member_bot_ids: ['bot_a'] }`, `openPrivateRoom(botA, rooms)` resolves `'room_a'` and `createRoom` is not called; with no matching room it calls `createRoom` with `{ kind: 'dm', member_bot_ids: ['bot_b'] }` and resolves the returned id. Add a case where a group room contains the bot — it is not reused.

- [ ] **Step 2: Run the test to verify it fails**

Run: `export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH && pnpm exec vitest run tests/unit/room-navigation.spec.ts`
Expected: FAIL — module missing.

- [ ] **Step 3: Implement `openPrivateRoom`**

Keep the current `BotsPage.talk` rule: `kind === 'dm' && member_bot_ids.length === 1 && member_bot_ids[0] === bot.id`. Use `encodeURIComponent` in callers, not here.

- [ ] **Step 4: Run the test to verify it passes**

Run: `export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH && pnpm exec vitest run tests/unit/room-navigation.spec.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add src/ui/bots/room-navigation.ts tests/unit/room-navigation.spec.ts
git commit -m "feat: share private-room opening logic"
```

### Task 3: Rebuild the `/bots` launcher

**Files:**
- Modify: `src/ui/bots/BotsPage.tsx` (whole component body), `src/ui/bots/BotContactCard.tsx` (row layout only)
- Test: `tests/component/bots-page.spec.tsx`

**Interfaces:**
- Consumes: `useBotRoster()` (Task 1), `openPrivateRoom()` (Task 2), `CardGrid`, `EntityCard`, `BotContactCard`, `roomStatus`, `botStatusLabel`, `roomTitle`, `Banner`.
- Produces: no new exports.

- [ ] **Step 1: Write the failing tests**

In `bots-page.spec.tsx`, replace the overview first test's heading check with: `expect(screen.getByRole('heading', { level: 1, name: 'Bot' })).toBeInTheDocument()` and `expect(screen.getByRole('list', { name: 'Your bots' })).toBeInTheDocument()` / `{ name: 'Rooms' }` (`CardGrid` renders a labelled `ul`). Keep the existing Talk to, create-DM, links and empty-state assertions, changing empty text to "No bots yet." and "No rooms yet." if needed. Add a test where `room('r', 'group', 'Team', ...)` is busy: after load, `screen.getByRole('listitem', { name: /Team/ })` has text "working"; add another where a stored approval has a live required action and the same row reads "needs you".

- [ ] **Step 2: Run the tests to verify they fail**

Run: `export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH && pnpm exec vitest run tests/component/bots-page.spec.tsx`
Expected: FAIL — "Bot" heading / group names / status text absent.

- [ ] **Step 3: Implement the launcher**

Use `useBotRoster()` instead of local `collectNeeds()` state. Render one `Layout height="auto" padding={4} contentWidth={900}` with a single `VStack`: `Heading level={1}` "Bot", supporting line "Talk to a bot, or open a room you share.", the `Banner` on error, then `CardGrid label="Your bots" layout="compact"` of `BotContactCard`s and `CardGrid label="Rooms" layout="compact"` of `EntityCard`s. Room footer shows `statusByRoomId[room.id]`, queued marker and "Private"/"N bots"; contact footer shows `@handle` and `botStatusLabel`. `talk` uses `openPrivateRoom(bot, rooms)` then `router.push(\`/bots/rooms/${encodeURIComponent(id)}\`)`; keep a single-flight guard and sign-out redirect. In `BotContactCard`, keep the settings icon and Talk to button but drop the second description line so the compact row stays one line of facts.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH && pnpm exec vitest run tests/component/bots-page.spec.tsx tests/component/bot-contact.spec.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/ui/bots/BotsPage.tsx src/ui/bots/BotContactCard.tsx tests/component/bots-page.spec.tsx
git commit -m "feat: rebuild the bot launcher with compact rows"
```

### Task 4: Chat | Bot switch and sidebar roster

**Files:**
- Modify: `src/ui/shell/Sidebar.tsx` (header, `topContent`, Bot-mode body)
- Test: `tests/component/sidebar.spec.tsx`

**Interfaces:**
- Consumes: `useBotRoster()` (Task 1), `openPrivateRoom()` (Task 2), `SideNavSection`, `SideNavItem`, `AgentAvatar`, `NeedsYouPanel`, `roomTitle`, `botStatusLabel`.
- Produces: no new exports.

- [ ] **Step 1: Write the failing tests**

In `sidebar.spec.tsx`: make `apiMock` include `listBots`, `listRooms`, `listRoomMessages`, `getSession` and resolve empty lists in `beforeEach` (the roster hook runs in Bot mode). Replace the radio assertions in the "Bots mode" describe with `radio { name: 'Chat' }` checked on `/`, `radio { name: 'Bot' }` navigating to `/bots`. Assert the collapse button precedes the Agentry wordmark and the mode switch follows it; in both collapsed rails assert there is no mode switch. Add a test with `/bots` pathname and fixtures bots Ada/Bob and a room "Team": `findByRole('link', { name: /Ada/ })` exists under group "Bots", `findByRole('link', { name: 'Team' })` under group "Rooms" has `href="/bots/rooms/room_team"`, and with pathname `/bots/rooms/room_team` that link is selected. Clicking Ada's row with no DM calls `createRoom` and `nav.push` with the returned room id.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH && pnpm exec vitest run tests/component/sidebar.spec.tsx -t 'Bots mode'`
Expected: FAIL — radios and roster links do not exist.

- [ ] **Step 3: Implement the switch and roster**

Change `SegmentedControl` values to `chat` / `bot`, labels "Chat" / "Bot", `label="Chat or Bot mode"`, navigation `/` and `/bots`; keep it in the open header's trailing edge. Put the `Collapse sidebar` `IconButton` before `SideNavHeading` (the Agentry wordmark); collapsed mode renders only `Expand sidebar` in that same first slot and no mode switch. Do not rename the Agentry wordmark in the open header. In Bot mode, mount `useBotRoster()` in a child rendered only for Bot mode (see the ledger ruling) and render `SideNavSection title="Bots"` / `"Rooms"` inside `topContent` or the existing body: each bot row uses an `AgentAvatar` icon and `@handle`/status text, each room row uses `roomTitle` and `statusByRoomId`; the current room's row is selected. Keep `NeedsYouPanel` below the roster. Bot rows call the same `openPrivateRoom` + `router.push` helper as Task 3. Collapsed mode shows the same rows as icon-only items; remove the text-only guidance paragraph.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH && pnpm exec vitest run tests/component/sidebar.spec.tsx`
Expected: PASS (all tests, including the existing mobile/drawer and Ask Agentry cases).

- [ ] **Step 5: Commit**

```bash
git add src/ui/shell/Sidebar.tsx tests/component/sidebar.spec.tsx
git commit -m "feat: switch Chat and Bot with a sidebar roster"
```

### Task 5: Room transcript with astryx chat components

**Files:**
- Modify: `src/ui/bots/BotRoom.tsx` (presentation and header only; keep data hooks)
- Test: `tests/component/bot-room.spec.tsx`

**Interfaces:**
- Consumes: `ChatLayout`, `ChatMessageList`, `ChatMessage`, `ChatMessageBubble`, `ChatSystemMessage`, `ChatMessageMetadata` from `@astryxdesign/core/Chat`; `Composer`, `ApprovalCard`, `AgentAvatar`, `IconTile`, `Markdown`, `selectLines`, `roomStatus`, `approvalsIn`, `avatarOf`.
- Produces: no new exports; `LiveTurn` and its `onLive` callback stay intact.

- [ ] **Step 1: Write the failing tests**

Keep the existing bot-room tests unchanged for behavior and add: `expect(screen.getByRole('log')).toBeInTheDocument()`; a test that the two consecutive Bob lines are grouped (assert `within(screen.getByRole('log')).getAllByText('Bob')` has length 2, plus both Bob message texts); and a test that a queued user line after `sendRoomMessage` (fixture with `queued: true`) appears as a system notice containing "queued", not as a user bubble. Keep the deep-link approval and duplicate-reply tests as the regression guard for Review Focus #3.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH && pnpm exec vitest run tests/component/bot-room.spec.tsx`
Expected: FAIL — no `role="log"`, no "queued" system notice.

- [ ] **Step 3: Implement the chat view**

Wrap the room in `ChatLayout` with `composer={<Composer ... />}` and an `xstyle` copied from `Conversation.tsx`'s `chat` style (`flexGrow: 1, minBlockSize: 0, minInlineSize: 0, inlineSize: '100%'`). Inside, use `ChatMessageList`; map `selectLines(state)` to `ChatMessage sender={line.role === 'user' ? 'user' : 'assistant'}` with `avatar` (`AgentAvatar` / `IconTile`) only, following `ChatMessageAvatarName`: put the speaker label in `ChatMessageBubble name`, the timestamp in its `metadata`, and the `Markdown` body inside. Compute the bubble's `group` from the previous line's author id (`first`/`middle`/`last`). Activity/queued lines use `ChatSystemMessage`; approval lines keep `ApprovalCard` inline. Move the status sentence into a compact line above the log; keep Hand off and Stop in the header row and the address hint in the composer placeholder/status. Keep the existing `LiveTurn`, polling and confirmation dialog untouched.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH && pnpm exec vitest run tests/component/bot-room.spec.tsx tests/component/bot-contact.spec.tsx`
Expected: PASS (all bot-room tests).

- [ ] **Step 5: Commit**

```bash
git add src/ui/bots/BotRoom.tsx tests/component/bot-room.spec.tsx
git commit -m "feat: render bot rooms with astryx chat components"
```

### Task 6: Bot settings drawer

**Files:**
- Modify: `src/ui/bots/BotSettings.tsx`
- Test: `tests/component/bot-contact.spec.tsx`

**Interfaces:**
- Consumes: `Drawer`, `DrawerHeader`, `Layout`, `LayoutContent`, `LayoutFooter`, `Button`, `SettingList`, `SettingRow`, `Popover`, `AvatarPicker`, `BotRoutines`, `FormDialog`-free save form.
- Produces: same `BotSettings({ bot, bots, isOpen, onClose, onSaved })` signature.

- [ ] **Step 1: Write the failing tests**

In `bot-contact.spec.tsx`: keep the validation, presence, explicit-presence and full-save tests. Add: after opening settings, `const drawer = await screen.findByRole('dialog')`; `expect(within(drawer).getByRole('group', { name: 'Identity' }))`, `{ name: 'In rooms' }`, `{ name: 'Routines' }` exist; `fireEvent.keyDown(document, { key: 'Escape' })` closes the drawer (or use userEvent keyboard). Add a test that the Save button is reachable by Tab from the drawer's close button and saves with no change to `presence` (already covered by the existing presence test — reuse its assertion).

- [ ] **Step 2: Run the tests to verify they fail**

Run: `export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH && pnpm exec vitest run tests/component/bot-contact.spec.tsx`
Expected: FAIL — section groups absent.

- [ ] **Step 3: Implement the drawer**

Follow `src/ui/scheduled/ScheduleDetail.tsx:298-330`: `<Drawer isOpen={isOpen} onOpenChange={(open) => !open && onClose()} label={\`${bot.name} settings\`} width={480} purpose="form">` containing `Layout` with `DrawerHeader title={...} subtitle="How this bot appears in rooms and who it may address."`, `LayoutContent` with the `<form>` and three `SettingList` groups (Identity: icon, handle, greeting; In rooms: social prompt, contact scope, presence; Routines: `<BotRoutines botId={bot.id} />`), and `LayoutFooter` with supporting note, Cancel and Save. Keep all current state, validation, `scopeIds`, `presenceTouched` conditional spread and icon/color write exactly as they are.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH && pnpm exec vitest run tests/component/bot-contact.spec.tsx tests/component/bot-routines.spec.tsx`
Expected: PASS (all four existing settings tests plus the new section/escape tests).

- [ ] **Step 5: Commit**

```bash
git add src/ui/bots/BotSettings.tsx tests/component/bot-contact.spec.tsx
git commit -m "feat: move bot settings into a drawer"
```

### Task 7: Simplify the evolve dialog and finish

**Files:**
- Modify: `src/ui/bots/EvolutionDialog.tsx`
- Test: `tests/component/evolution-dialog.spec.tsx`
- Modify: `CHANGELOG.md`

**Interfaces:**
- Consumes: `FormDialog`, `CheckboxInput`, `api.createBot`, `api.createSession`, `setPendingFirst`, `SESSIONS_CHANGED`.
- Produces: no new exports; the `createBot` and `createSession` payloads stay byte-for-byte equivalent for a given set of checked steps.

- [ ] **Step 1: Write the failing tests**

In `evolution-dialog.spec.tsx`: update the first test to assert dialog title "Make a bot from Ada", the one-line summary "A separate bot; the source agent is not changed.", all five step checkboxes and the "m1" model text; assert `queryByRole('heading', { name: 'Optional steps' })` and `queryByRole('heading', { name: 'Always copied' })` are null. Keep the second test's API payload assertions and change its button click to "Make bot".

- [ ] **Step 2: Run the tests to verify they fail**

Run: `export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH && pnpm exec vitest run tests/component/evolution-dialog.spec.tsx`
Expected: FAIL — old title/action/headings.

- [ ] **Step 3: Implement the dialog**

Use one `FormDialog width={520}` with `title={\`Make a bot from ${agent?.name || 'this agent'}\`}`, `subtitle="A separate bot; the source agent is not changed."`, `note="The maker will propose a plan and ask before each step."`, `action={{ label: 'Make bot', ... }}`. Render exactly one short supporting line with the source name/model and a flat `VStack gap={2}` of the five `CheckboxInput`s. Keep `STEPS`, `submit`, the maker text and the source-agent safety line unchanged.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH && pnpm exec vitest run tests/component/evolution-dialog.spec.tsx`
Expected: PASS.

- [ ] **Step 5: Verify the whole change set**

Add a dated `CHANGELOG.md` bullet under Unreleased describing the Chat | Bot switch, roster, chat bubbles, settings drawer and simplified evolve dialog. Then run:

```bash
export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH
pnpm exec vitest run --no-file-parallelism
pnpm typecheck
```

Expected: all Vitest files pass and `tsc --noEmit` is silent. If a full-run timeout occurs on a loaded machine, rerun with the focused files from Tasks 1–7 only and report it.

- [ ] **Step 6: Commit**

```bash
git add src/ui/bots/EvolutionDialog.tsx tests/component/evolution-dialog.spec.tsx CHANGELOG.md
git commit -m "feat: finish the bot chat workspace redesign"
```
