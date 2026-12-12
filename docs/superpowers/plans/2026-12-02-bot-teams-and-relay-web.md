# Bot departments, relay and crowned Agentry — Web Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The Bot mode web UI shows departments and a crowned Agentry, lets the user `@mention` a bot in a 1:1 chat, and no longer has any group-chat code.

**Architecture:** Pure grouping helpers feed the sidebar roster and the Bots page, so both group the same way (crown, **Bots**, departments). Departments are a new API record reached through the BFF allow-list. The relay itself is an API tool; the web only offers an `@` picker and shows live "working" lines from the lead session's `delegate_to_bot` tool call. Group-chat branches are deleted last.

**Tech Stack:** Next.js App Router, astryx (`pnpm exec astryx component <Name>` before use), StyleX for glue only, Vitest (jsdom), Playwright mock API.

**Spec:** `docs/superpowers/specs/2026-12-02-bot-teams-and-relay-design.md`. Sections 5 (Web), 8 (web part) and the "API surface" and "Wire types" tables are this plan's scope. Sections 1–4, 6, 7 and the API half of 8 are the API repo's plan (`~/code/dsh-agents-api`, written separately).

## Global Constraints

- Read `AGENTS.md`. Prefix shells with `export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH`.
- Branch `develop`. Commit as `fakhrulfaiz <fakhrulfaiz2003@gmail.com>`. No `Co-Authored-By` or AI attribution anywhere (subagents too).
- `git add` only files you changed; never `git add -A`.
- astryx components only; no raw `<div>`, hex, `px`, `className`, inline `style`. Reuse `SectionHeader` (`src/ui/shell/SectionHeader.tsx`), `FormDialog`, `MoreMenu`, `EntityCard`, `SettingRow`.
- Words: a conversation with one bot is a **chat**; never "room" in user-visible text. Section names exactly **Bots**; crown label **Agentry**; field label **Who this bot can ask** with options **Everyone** / **Only some bots**; department field **Department** with **No department**.
- Browser code never sees credentials; all calls go through `api` in `src/api/client.ts` and the allow-list.
- Add a dated (2026-12-02) bullet to `CHANGELOG.md` per behaviour change; update the AGENTS.md Priorities line for "Bots in Agentry" in the last task.
- Minimal tests: only ones that protect real behaviour. Vitest while working; no e2e run until Task 8.
- Do not push.

## Review Focus

- A bot with `department_id` pointing at a department that no longer exists (stale roster) must appear under **Bots**, not vanish.
- Empty **Bots** section is hidden; an empty department still shows with "No bots yet."
- Deleting a department with bots: dialog states the exact count; deleting never removes a bot.
- `@` picker must not open for an email address or in normal (non-bot) chats.
- The crowned Agentry: no Move/Delete/Pause-less edits shown; fields read-only; still first when searching matches only other bots (hidden when search excludes it).
- A legacy group room returned by an old API must not crash the roster (rooms filtered to `kind === 'dm'`).

## File Structure

- Create `src/ui/bots/bot-sections.ts` — pure grouping: crown, Bots, departments.
- Create `src/ui/bots/department-store.ts` — folded-section state in `localStorage` (best-effort).
- Create `src/ui/bots/DepartmentDialogs.tsx` — create/rename/delete-department dialogs via `FormDialog`.
- Create `src/ui/bots/BotMenu.tsx` — the shared three-dot menu items for a bot (sidebar row and card).
- Create `src/ui/bots/bot-mention.ts` — `@` trigger builder for the composer.
- Modify `src/api/types.ts`, `src/api/client.ts`, `src/server/allowlist.ts`, `mock/agentry-mock.ts`, `src/ui/bots/{BotSidebarRoster,BotsPage,BotContactCard,BotDetails,BotRoom,RoomHeader,room-reducer,bot-rows,use-bot-roster,NeedsYouPanel,EvolutionDialog}.tsx|ts`, `src/ui/chat/Composer.tsx`.
- Tests: `tests/unit/bot-sections.spec.ts`, `tests/unit/bot-mention.spec.ts`, `tests/unit/api-client.spec.ts` (extend), `tests/unit/allowlist-bots.spec.ts` (new), `tests/component/{bot-roster,bots-page,bot-contact,bot-room}.spec.tsx` (extend).

---

### Task 0: Park the unfinished work

The tree holds two uncommitted features (Channels settings; mascot picker and Bot Details Profile) that this plan builds on. Commit them first so this plan's diffs stay readable.

**Files:** none new.

- [ ] **Step 1:** `pnpm typecheck && pnpm test` on the current tree. Record any failure; fix only failures inside the files listed in `git status` (Channels: `src/ui/settings/ChannelsPage.tsx`, `app/(app)/settings/channels/`, `tests/unit/allowlist-channels.spec.ts`; mascot: `src/ui/bots/{BotAvatar,BotMascotPicker,StarterCard,use-new-bot}.tsx|ts`).
- [ ] **Step 2:** Commit in two commits by path: `feat: add Settings → Channels` (channels files, `src/api/*` channel parts, allowlist channel rules, `SettingsNav.tsx`, its CHANGELOG bullets) and `feat: bot mascots and bot details profile` (everything under `src/ui/bots/`, `AgentForm.tsx`, `AppsSection.tsx`, remaining CHANGELOG bullets). If a file mixes both (`client.ts`, `types.ts`, `allowlist.ts`, `CHANGELOG.md`), use `git add -p`.
- [ ] **Step 3:** Commit the spec: `docs: bot teams and relay design` plus this plan.

---

### Task 1: Wire types, client, allow-list, mock

**Files:**
- Modify: `src/api/types.ts`, `src/api/client.ts`, `src/server/allowlist.ts`, `mock/agentry-mock.ts`
- Test: `tests/unit/api-client.spec.ts`, `tests/unit/allowlist-bots.spec.ts`

**Interfaces:**
- Produces (types.ts), copied from the spec:
  ```ts
  export interface BotDepartment { id: string; object: 'bot_department'; name: string; position: number; created_at: number; updated_at: number }
  export interface BotDepartmentList { object: 'list'; data: BotDepartment[] }
  ```
  `BotProfile` gains `department_id?: string | null` and `crowned?: boolean`; `UpdateBotParams` gains `department_id?: string | null`.
- Produces (client.ts): `listBotDepartments(): Promise<BotDepartmentList>`, `createBotDepartment(name: string): Promise<BotDepartment>`, `renameBotDepartment(id: string, name: string): Promise<BotDepartment>`, `deleteBotDepartment(id: string): Promise<{ id: string; object: 'bot_department.deleted'; deleted: true }>`.
- `handoffRoom`, `CreateRoomParams` group fields, and `Room`'s group fields are **kept until Task 7** so the tree compiles between tasks.

- [ ] **Step 1: Failing tests.** In `api-client.spec.ts`: `createBotDepartment sends POST /bot-departments with { name }`, `renameBotDepartment sends POST /bot-departments/{id}`, `deleteBotDepartment sends DELETE`. In `allowlist-bots.spec.ts`: `allows GET/POST /bot-departments`, `allows POST and DELETE /bot-departments/dept_<32 hex>`, `rejects /bot-departments/../x`, `rejects GET /agents/channels style traversal`.
- [ ] **Step 2:** Run `pnpm exec vitest run tests/unit/api-client.spec.ts tests/unit/allowlist-bots.spec.ts` → FAIL.
- [ ] **Step 3:** Add types and client methods (paths `${AGENTRY}/bot-departments[/${seg(id)}]`, same `request` helper as `listBots`). In `allowlist.ts` add segment id `department` matching `/^dept_[a-f0-9]{32}$/` and rules `GET,POST ['bot-departments']`, `POST,DELETE ['bot-departments', DEPARTMENT]`.
- [ ] **Step 4:** Extend the mock: a `departments` Map; `GET/POST /bot-departments`, rename (`POST /bot-departments/{id}`), delete (moves bots to `department_id: null`); `POST /bots/{id}/update` merges `department_id`; the mock seeds a crowned bot `agentry_bot` (`crowned: true`, handle `agentry`, first in `GET /bots`) that rejects delete (409) and any update other than `presence` (400).
- [ ] **Step 5:** Run the two specs → PASS. `pnpm typecheck`.
- [ ] **Step 6:** CHANGELOG bullet; commit `feat: bot department wire types, client and allow-list`.

---

### Task 2: Grouping helper and fold state

**Files:**
- Create: `src/ui/bots/bot-sections.ts`, `src/ui/bots/department-store.ts`
- Test: `tests/unit/bot-sections.spec.ts`

**Interfaces:**
- Produces:
  ```ts
  export interface BotSection { id: 'bots' | string; label: string; department: BotDepartment | null; bots: Bot[] }
  export interface BotSections { crown: Bot | null; sections: BotSection[] }
  export function groupBots(bots: readonly Bot[], departments: readonly BotDepartment[]): BotSections
  export function useFolded(sectionId: string): [boolean, (next: boolean) => void]
  ```
  `groupBots`: `crown` is the bot with `crowned === true` (not in any section); **Bots** section (`id: 'bots'`) holds bots with `department_id` null/undefined **or not found in `departments`**, omitted when empty; then one section per department by `position`, kept even when empty; bots inside a section keep input order (callers sort).
  `useFolded` reads/writes `localStorage` key `agentry_bot_folded:<sectionId>` inside try/catch (renders correctly without storage).

- [ ] **Step 1: Failing tests.** `groups crown first and out of sections`; `bots with no or unknown department go to Bots`; `Bots section hidden when empty`; `empty department is kept`; `departments ordered by position`.
- [ ] **Step 2:** Run `pnpm exec vitest run tests/unit/bot-sections.spec.ts` → FAIL.
- [ ] **Step 3:** Implement both files.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: group bots by department`.

---

### Task 3: Roster loads departments; sidebar sections and menus

**Files:**
- Modify: `src/ui/bots/use-bot-roster.ts` (add `departments: BotDepartment[]` to `BotRosterState`/`EMPTY`; read with `api.listBotDepartments()` alongside `collectNeeds()`; a failure there is non-fatal, `departments: []`), `src/ui/bots/BotSidebarRoster.tsx`
- Create: `src/ui/bots/BotMenu.tsx`, `src/ui/bots/DepartmentDialogs.tsx`
- Test: `tests/component/bot-roster.spec.tsx`

**Interfaces:**
- Produces:
  ```ts
  export function botMenuItems(args: { bot: Bot; departments: readonly BotDepartment[]; onOpen(): void; onEdit(): void; onMove(departmentId: string | null): void; onTogglePause(): void; onDelete(): void }): MoreMenuItem[]
  export function CreateDepartmentDialog(p: { isOpen: boolean; onClose(): void; onDone(): void }): JSX.Element
  export function RenameDepartmentDialog(p: { department: BotDepartment | null; onClose(): void; onDone(): void }): JSX.Element
  export function DeleteDepartmentDialog(p: { department: BotDepartment | null; botCount: number; onClose(): void; onDone(): void }): JSX.Element
  ```
  Menu items: Open chat, Edit details, Move to department (submenu: No department + each), Pause / Resume (`api.updateBot(id, { presence: 'paused' | 'available' })`), Delete (existing delete confirm flow from `BotDetails`). For `bot.crowned`: only Open chat, Edit details (opens details read-only), Pause / Resume.
  Delete dialog text: `"<n> bot(s) will move to Bots. No bot or chat is deleted."`.

- [ ] **Step 1: Failing tests** in `bot-roster.spec.tsx`: `renders the crown first, then Bots, then departments`; `a department header folds its rows and remembers it`; `row menu Move to department calls updateBot with department_id`; `delete department dialog shows the bot count and calls deleteBotDepartment`; `crowned row menu has no Move or Delete`.
- [ ] **Step 2:** Run `pnpm exec vitest run tests/component/bot-roster.spec.tsx` → FAIL.
- [ ] **Step 3:** In `BotSidebarRoster`: keep search and Inbox; compute rows with `botRows` (unchanged), then `groupBots`. Render the crown row, then per section a `SectionHeader` (with a department's `MoreMenu`: Rename, Delete; **Bots** has none) and its `List` of `ListItem`s with `endContent` = time + row `MoreMenu`. Empty department: `<Text type="supporting">No bots yet.</Text>`. The `+` menu gets New department. Collapsed rail: flat avatars, crown first. A search hides the crown unless it matches.
- [ ] **Step 4:** Implement `BotMenu.tsx`, `DepartmentDialogs.tsx` (names 1–60 chars; show the API's 400 message inline for a duplicate name; call `announceBotRosterChanged()` via `refresh` on done).
- [ ] **Step 5:** Run the spec → PASS.
- [ ] **Step 6:** CHANGELOG; commit `feat: departments and crowned Agentry in the bot sidebar`.

---

### Task 4: Bots page grouping and card menu

**Files:**
- Modify: `src/ui/bots/BotsPage.tsx`, `src/ui/bots/BotContactCard.tsx`
- Test: `tests/component/bots-page.spec.tsx`, `tests/component/bot-contact.spec.tsx`

**Interfaces:**
- Consumes: `groupBots`, `botMenuItems`, dialogs (Tasks 2–3).
- `BotContactCard` props become `{ bot: Bot; departments: readonly BotDepartment[]; onTalk(bot: Bot): void; onChanged(): void }`; the cog is replaced by `MoreMenu` from `botMenuItems`; footer shows `@handle · <department name or "Bots">`; crowned card shows a crown badge text "Agentry" (no Move/Delete).

- [ ] **Step 1: Failing tests:** `groups cards under Agentry, Bots and department headings`; `card menu Move to department updates the bot`; `crowned card has a crown badge and no Delete`; (bot-contact) `footer shows the department name`.
- [ ] **Step 2:** Run both specs → FAIL.
- [ ] **Step 3:** `BotsPage`: Agentry as a standalone `CardGrid` first, then one headed `CardGrid` per section from `groupBots`; New department button beside New bot.
- [ ] **Step 4:** Run → PASS. CHANGELOG; commit `feat: group the Bots page by department`.

---

### Task 5: Bot Details — Department and Who this bot can ask

**Files:**
- Modify: `src/ui/bots/BotDetails.tsx` (Profile section; replaces the comma-separated "Contact scope" `TextInput` at the `scope` state and the `scopeIds` call near line 201)
- Test: new cases in `tests/component/bot-contact.spec.tsx` (or the existing details spec if one exists)

**Interfaces:**
- Consumes: `BotDepartment[]` (pass from `useBotRoster` in the caller).
- Save body: `department_id: string | null` and `contact_scope: string[] | null` (`null` = Everyone; `Only some bots` → a searchable multi-select of the owner's other bots, Agentry shown pinned and disabled, never included in the array).
- Crowned bot: every Profile field except presence is read-only with one line: "Agentry is managed by Agentry. You can chat with it and pause it."

- [ ] **Step 1: Failing tests:** `saving a department sends department_id`; `Everyone sends contact_scope null`; `Only some bots sends the chosen ids and never agentry_bot`; `crowned bot fields are read-only`; `a contact_scope id for a deleted bot is dropped on save`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement with astryx `Select` (Department) and a `SettingRow` with a two-option control plus the multi-select (read `pnpm exec astryx component Select` / `MultiSelect` first; fall back to checkbox rows in a `SettingList` if no multi-select exists).
- [ ] **Step 4:** Run → PASS. CHANGELOG; commit `feat: department and contact scope in bot details`.

---

### Task 6: `@` picker in bot chat and live relay lines

**Files:**
- Create: `src/ui/bots/bot-mention.ts`
- Modify: `src/ui/chat/Composer.tsx` (new optional prop `extraTriggers?: ChatComposerTrigger[]`, merged into the `triggers` at line ~290 so the slash rule is unchanged), `src/ui/bots/BotRoom.tsx` (pass it), `src/ui/bots/room-reducer.ts`
- Test: `tests/unit/bot-mention.spec.ts`, `tests/unit/room-reducer.spec.ts` (new or existing)

**Interfaces:**
- Produces: `export function mentionTrigger(contacts: readonly Bot[], self: Bot): ChatComposerTrigger | null` — character `@`, rows = reachable bots (all bots except `self`, narrowed by `self.contact_scope` when not null, **Agentry always included and first**), label `@handle`, description = department name or description; `onSelect` returns `@handle ` . Returns `null` when no contacts.
- `isMentionContext(value: string, caret: number): boolean` — true only when the `@` starts the text or follows whitespace (so `a@b.com` never triggers). Use it if astryx does not already limit triggers to word starts; read `ChatComposerTrigger` docs first.
- Reducer: `live` action turns tool views `{ kind: 'tool', name: 'delegate_to_bot', args: { bot }, status }` into activity lines `@<handle> is working…` (running) and `@<handle> answered` (done), `role: 'activity'`, **live-only** (never added to `lines`), ids `live:<sessionId>:<callId>`. A child approval pause keeps the existing approval card path.

- [ ] **Step 1: Failing tests:** `lists reachable bots with Agentry first`; `excludes the bot itself`; `respects contact_scope but keeps Agentry`; `returns null with no contacts`; `an email address does not trigger`; (reducer) `delegate_to_bot running adds a working line`; `done changes it to answered`; `activity lines are dropped when the session changes`.
- [ ] **Step 2:** Run both specs → FAIL.
- [ ] **Step 3:** Implement. The normal chat page passes no extra triggers, so it is unaffected.
- [ ] **Step 4:** Run → PASS. CHANGELOG; commit `feat: @mention picker and live relay lines in bot chat`.

---

### Task 7: Remove group chat from the web

**Files:**
- Modify: `src/ui/bots/{BotRoom,RoomHeader,room-reducer,NeedsYouPanel,bot-rows,use-bot-roster}.ts*`, `src/api/client.ts`, `src/api/types.ts`, `src/server/allowlist.ts`, `mock/agentry-mock.ts`
- Test: `tests/component/{bot-room,needs-you}.spec.tsx`, `tests/unit/allowlist-bots.spec.ts`

**Interfaces:**
- `Room` narrows to `kind: 'dm'` and drops `name`, `responder_mode`, `lead_bot_id`, `active_bot_id` reads (keep `member_bot_ids: string[]` of length 1, `busy`, timestamps). `CreateRoomParams` = `{ member_bot_ids: string[] }`. The responder of a room is `member_bot_ids[0]`.
- Delete: `handoffRoom`, the `handoff` reducer action and `handoffTargets`, `isGroupRoom` paths, `@everyone` placeholder, `RoomHeader`'s `targets`/`onHandoff`/responder prefix, the `rooms/{id}/handoff` allow-list rule. `use-bot-roster` and `collectNeeds` filter `rooms` to `kind === 'dm'` so legacy rows from an old API never render.
- `BotRoom` composer placeholder: `Message <bot name>`.

- [ ] **Step 1: Update tests first:** delete group/handoff cases in `bot-room.spec.tsx` and `needs-you.spec.tsx`; add `a legacy group room from the API is ignored by the roster` and allow-list `rejects POST /rooms/{id}/handoff`.
- [ ] **Step 2:** Run → FAIL (handoff still allowed, group still read).
- [ ] **Step 3:** Delete the code above; fix every compile error `pnpm typecheck` reports.
- [ ] **Step 4:** `pnpm typecheck && pnpm test` → PASS.
- [ ] **Step 5:** CHANGELOG; commit `refactor: remove group chat and handoff from the web`.

---

### Task 8: Evolution dialog, docs, final check

**Files:**
- Modify: `src/ui/bots/EvolutionDialog.tsx` (step label "Start a chat with this bot" → "Open its chat"), `AGENTS.md` (Priorities: mark web part of "Clean up after the group chat removal" DONE; add the departments/relay/crown line with status), `docs/superpowers/plans/2026-12-02-bot-teams-and-relay-web.md` (note done tasks)
- Test: existing evolution dialog test if present

- [ ] **Step 1:** Change the wording; update any test that asserts the old text.
- [ ] **Step 2:** `pnpm typecheck && pnpm test`; then one `pnpm test:e2e` (user's rule: e2e only before merge), adding to `tests/e2e/bots.spec.ts`: create a department, move a bot into it, see the sidebar section, open the crowned Agentry chat.
- [ ] **Step 3:** Commit `docs: bot teams status`. Leave the live check with the real API (relay via `@Wren`, child approval card, `/bots` in Telegram) to the user after the API plan lands.

---

## Dependencies and order

Tasks 1–5 and 8 need only the mock; the real API must ship departments, `crowned`, `department_id` and the removal of `POST /rooms/{id}/handoff` before a live check. Task 6's live relay lines need `delegate_to_bot` (API). Do Task 0 first; Tasks 2→3→4 in order; 5 and 6 are independent of each other; 7 last before 8.

## Self-review notes

- Spec coverage: sidebar (T3), Bots page (T4), details (T5), composer `@` and live lines (T6), group removal and allow-list (T1, T7), evolution wording (T8). Telegram, maker, Agentry-assistant tools, relay engine, departments table, crown ensure/protection are API-only and belong to the API plan.
- Not in this plan by design: drag reorder, department pause-all, async relay.
