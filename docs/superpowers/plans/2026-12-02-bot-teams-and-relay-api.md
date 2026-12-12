# Bot departments, relay and crowned Agentry — API Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The API treats a bot as a contact: departments group bots, `@Wren …` makes the current bot relay Wren's answer in the same chat, a per-owner crowned Agentry bot is always reachable, group chat is gone, and Telegram can list and switch bots.

**Architecture:** A first-class `bot_departments` record plus `BotProfile.department_id`. A new `delegate_to_bot` tool reuses the delegation path (`delegatePresets.acquire` + `delegateActivation`) with DSH `delivery: 'caller'` and awaits the child's result inside the lead bot's turn. The crown is a real agent row + bot profile with a fixed id, created and refreshed by `ensureAgentryBot`. Rooms stay as the stored 1:1 chat (`dm`) only.

**Tech Stack:** `~/code/dsh-agents-api` — TypeScript (ESM, `.ts` imports), Postgres store, Cordis/DSH, Vitest. This plan lives in the web repo's plans folder, like earlier API plans.

**Spec:** `docs/superpowers/specs/2026-12-02-bot-teams-and-relay-design.md` (in `~/code/agentry-web`). Sections 1–4, 6, 7, 8 (API part), "API surface", "Data and migration", "Edge cases", "Permissions and safety". The web plan is `2026-12-02-bot-teams-and-relay-web.md`; it needs Tasks 1, 3 and 2 here for a live check.

## Global Constraints

- Read `~/code/dsh-agents-api/AGENTS.md`. Node 24: `export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH`. Tests: `pnpm test` (Vitest), `pnpm typecheck`.
- Branch `develop`. Commit as `fakhrulfaiz <fakhrulfaiz2003@gmail.com>`. **No `Co-Authored-By` or AI attribution** (also for subagents dispatched from this plan).
- The tree has other uncommitted work (bots always learn, bot sandbox, social prompt retired). `git add` only files you changed, by path; never `git add -A`. Do not push.
- Reference symbols, not line numbers (they move).
- Every department read/write and every bot target is owner-scoped; a foreign id is 400/404, never a silent lookup.
- Constants (exact values): `AGENTRY_BOT_ID = 'agentry_bot'`; crown handle `agentry`; department name 1–60 chars, unique per owner case-insensitive; department id `dept_<uuid without dashes>`; relay depth 1; normal turn timeout 5 minutes (`timeoutMs` default `300_000`); approval wait 30 minutes (`1_800_000`); roster hint shows when more than `DELEGATE_SEARCH_THRESHOLD` (20) contacts → `find_bot` is mounted.
- Migration is `src/store/migrations/0019-bot-departments.sql` (last is `0018-channel-configs.sql`).
- Prompt text built from bot names, descriptions and departments is data; keep the existing "conversation context only" warning.
- Add a dated (2026-12-02) bullet to `CHANGELOG.md` per task, a `docs/changes/2026-12-02-bot-teams.md` note at the end, and update `openapi/agentry.yaml`.
- Minimal tests: only ones that protect behaviour. Existing specs to extend: `tests/{bot-records,gateway-bots,gateway-rooms,room-routing,room-turns,mount-bot-social,mount-delegate-tools,delegate-catalog,bot-tools,builtin-agents-delegation,store}.spec.ts`.

## Review Focus

- A `contact_scope` that names a bot later deleted: filtered out, never an error, never lets the caller reach a foreign owner's bot.
- A bot already using handle `agentry` when the crown is first created: renamed, not collided.
- A relay target that asks for approval: the lead turn must pause with the card visible and **not** be stored as finished; the approval wait must not hit the 5-minute timeout.
- `@handle` for a bot outside the caller's reach, or in prose like `a@b.com`: the hint must say "not reachable" / not fire.
- A delegated bot calling `delegate_to_bot` (depth ≥ 1): refused, same message as `delegate_to_agent`.
- Stored legacy group rows: never listed, opened or written; deleting a bot never touches them.
- `POST /agents/agentry_bot` and the `agent_update` tool cannot rewrite the crown.

## File Structure

- Create `src/bot-departments.ts` — department CRUD service (owner-scoped, validation, delete moves bots to null).
- Create `src/bot-contacts.ts` — `resolveBotContacts` and contact-prompt text.
- Create `src/mount-bot-relay.ts` — `delegate_to_bot` / `find_bot` tools.
- Create `src/gateway/bot-departments.ts` — HTTP routes.
- Create `src/store/migrations/0019-bot-departments.sql`.
- Modify `src/types.ts`, `src/store/store.ts` (`Store.botDepartments`, `guardStore`), `src/store/postgres.ts` (`plainTable` union + collection), `src/bot-records.ts`, `src/builtin-agents.ts`, `src/agent-service.ts`, `src/gateway.ts` (routes, `createRoomSchedule`), `src/gateway/{bots,rooms,agents}.ts`, `src/gateway/session-setup.ts`, `src/agent-setup.ts`, `src/mount-bot-social.ts`, `src/mount-delegate-tools.ts`, `src/room-routing.ts`, `src/room-turns.ts`, `src/mount-bot-tools.ts`, `src/mount-agentry-tools.ts`, `src/channels/runtime.ts`, `openapi/agentry.yaml`.

---

### Task 0: Baseline

- [ ] **Step 1:** `pnpm typecheck && pnpm test` on the current tree; record failures that already exist so they are not blamed on this work.
- [ ] **Step 2:** Ask the user whether the existing uncommitted bot work should be committed first (it is theirs); if yes, commit it by path in its own commit before Task 1. Commit the spec and both plans in the web repo separately.

---

### Task 1: Departments (store, service, routes, profile field)

**Files:** Create `0019-bot-departments.sql`, `src/bot-departments.ts`, `src/gateway/bot-departments.ts`; modify `src/types.ts`, `src/store/{store,postgres}.ts`, `src/bot-records.ts`, `src/gateway/bots.ts`, `src/gateway.ts`, `openapi/agentry.yaml`. Test: `tests/bot-departments.spec.ts` (new), extend `tests/bot-records.spec.ts`, `tests/gateway-bots.spec.ts`, `tests/store.spec.ts`.

**Interfaces:**
- Produces (types.ts): `BotDepartment { id: string; object: 'bot_department'; owner_id: string; name: string; position: number; created_at: number; updated_at: number }` (`owner_id` stripped on the wire like `botWire`); `BotProfile.department_id?: string | null`; `BotUpdate.department_id?: string | null`.
- Produces (`bot-departments.ts`): `listDepartments(store, owner): Promise<BotDepartment[]>` (creation order), `createDepartment(store, owner, name: string): Promise<BotDepartment>`, `renameDepartment(store, owner, id, name): Promise<BotDepartment | undefined>`, `deleteDepartment(store, owner, id): Promise<{ moved: number } | undefined>` (sets `department_id: null` on its bots, then deletes), `class BotDepartmentInputError`.
- Store: `botDepartments: OwnedCollection<BotDepartment>` in `Store`, `guardStore`, and Postgres via `plainTable` (extend its table union).
- Routes: `GET/POST /bot-departments`, `POST/DELETE /bot-departments/:department_id`; `POST /bots/:bot_id/update` accepts `department_id`.
- `updateBotProfile` rejects a `department_id` not owned by the caller (`BotInputError`, 400).

- [ ] **Step 1: Failing tests:** `creates and lists departments in creation order with increasing position`; `rejects a duplicate name case-insensitively`; `rejects empty and 61-char names`; `rename changes the record once`; `delete moves its bots to null and returns the count`; `another owner cannot read, rename or delete a department`; `updateBotProfile rejects a foreign department id`; `a bot can be moved to a department and back to null`; store spec: collection round-trip.
- [ ] **Step 2:** `pnpm exec vitest run tests/bot-departments.spec.ts tests/bot-records.spec.ts` → FAIL.
- [ ] **Step 3:** Migration SQL exactly as in the spec ("Data and migration"). Implement the service (id `dept_${randomUUID().replaceAll('-', '')}`, `position` = current max + 1) and routes (reuse `readBody`, `json`, `badRequest`, `notFound`, `routeParam` from `../http.ts`). Parse `department_id` in `parseBotUpdateBody` (`string | null`).
- [ ] **Step 4:** Run specs → PASS. `pnpm typecheck`.
- [ ] **Step 5:** OpenAPI paths, CHANGELOG; commit `feat: bot departments`.

---

### Task 2: Remove group chat

**Files:** Modify `src/room-routing.ts`, `src/gateway/rooms.ts`, `src/gateway.ts` (drop the `/rooms/:room_id/handoff` route), `src/room-turns.ts`, `openapi/agentry.yaml`. Test: `tests/room-routing.spec.ts`, `tests/gateway-rooms.spec.ts`, `tests/room-turns.spec.ts`.

**Interfaces:**
- `createRoom(store, owner, input: { name?: string | null; member_bot_ids: string[] }): Promise<Room>` — always `kind: 'dm'`, exactly one member, `responder_mode: 'lead'`; any other `kind` → `RoomInputError('only 1:1 chats are supported')`.
- `listRooms`/`getRoom` return only `kind === 'dm'`; a stored group row is not listed, not openable (404), not writable. `Room` type keeps its stored shape; the wire serializer emits only fields the web reads (`id, object, kind:'dm', member_bot_ids, busy, created_at, updated_at`, plus `name`).
- Delete: `handoffRoom`, `resolveMentions`, `respondersFor` and their use in the post-message path. A posted line in a DM always runs the DM's one bot. `RoomMessageResult` keeps `{ responders: [botId], queued, ambiguous: false, message }` so existing clients still parse it.
- `removeBotFromRooms` handles only DMs (the bot delete flow deletes the DM and transcript).

- [ ] **Step 1: Update/failing tests:** `createRoom rejects kind group`; `listRooms hides a stored group row`; `getRoom of a group row is undefined`; `posting to a DM runs its only bot with no mention parsing`; `POST /rooms/:id/handoff answers 404`; remove group/handoff/mention cases from the specs.
- [ ] **Step 2:** Run the three specs → FAIL.
- [ ] **Step 3:** Implement the removals; fix compile errors from `pnpm typecheck` (the maker tools `bot_room_*`/`bot_handoff` are removed in Task 7; keep them compiling by deleting their use of the removed functions in this task if needed).
- [ ] **Step 4:** Run → PASS. `pnpm typecheck`.
- [ ] **Step 5:** OpenAPI, CHANGELOG; commit `refactor: bots chat 1:1 only, no group rooms or handoff`.

---

### Task 3: The crowned Agentry bot

**Files:** Modify `src/builtin-agents.ts`, `src/bot-records.ts`, `src/gateway/bots.ts`, `src/gateway/agents.ts`, `src/agent-service.ts`, `src/gateway.ts` (ensure before session setup where bots are used). Test: extend `tests/bot-records.spec.ts`, `tests/gateway-bots.spec.ts`, `tests/builtin-agents-delegation.spec.ts`.

**Interfaces:**
- `builtin-agents.ts` exports: `AGENTRY_BOT_ID = 'agentry_bot'`, `AGENTRY_BOT_REVISION: number` (start at `1`), `AGENTRY_BOT_INSTRUCTIONS: string` (the main working bot: does work itself, can also set things up; not the setup-only assistant; no "change yourself with agent_update" line), `crownedAgentry(model: string): OAIAgent` — same `AGENTRY_AGENT_TOOLS` plus the bot organisation tools (Task 7) and `bot_chat_open`; `multi_agent: { enabled: true, max_concurrent_subagents: 3 }`, `delegation: { mode: 'any', agent_ids: [] }`, `built_in: true`, `metadata: { kind: 'bot', agentry_bot: '1', agentry_revision: String(AGENTRY_BOT_REVISION), icon: 'sparkles', color: 'blue', description }`.
- `bot-records.ts`: `ensureAgentryBot(store, owner, defaultModel: string): Promise<BotProfile>` — idempotent; if no agent row `agentry_bot`, first rename any other bot holding handle `agentry` to the next free `agentry-N`, then `store.agents.create(owner, crownedAgentry(model))` (fixed id, not `createSavedAgent`) and `store.bots.create` a profile (`name: 'Agentry'`, handle `agentry`, icon `sparkles`, blue, `department_id: null`, `contact_scope: null`, presence `available`); if the stored `agentry_revision` differs from `AGENTRY_BOT_REVISION`, overwrite only `instructions`, `tools`, `host_tools.allow`, `multi_agent`, `delegation`, `built_in` and the revision, keeping stored model, profile, department, presence, environment and the DM. Also `isCrownedBot(agent | profile): boolean` (reads `metadata.agentry_bot`).
- Reserved handle: `createBlankBot`, `evolveAgentToBot`, `updateBotProfile` throw `BotInputError('the handle "agentry" is reserved')` for any bot but the crown.
- Counts toward `BOT_LIMIT` afterwards; the crown row itself may be created even when the limit is reached.
- Protection: `deleteBot` and `DELETE /bots/{id}` → 409 for the crown; `updateBotProfile` on the crown accepts only `presence` (any other key → `BotInputError`); `POST /agents/agentry_bot` → 409 `agent_crowned`; `updateSavedAgent` refuses the id; `GET /agents` still hides it (it is a bot).
- Wire: `botWire` adds `crowned: true` when the crown; `GET /bots` calls `ensureAgentryBot` (using `host.defaultModelName()`) and returns the crown first.

- [ ] **Step 1: Failing tests:** `ensureAgentryBot is idempotent and uses id agentry_bot`; `creating the crown renames an older bot holding handle agentry`; `other bots cannot take handle agentry`; `deleting the crown is refused`; `crown update rejects every field except presence`; `POST /agents/agentry_bot answers 409`; `a revision bump rewrites instructions and tools but keeps model, profile and department`; `GET /bots returns the crown first with crowned true`; `crown is created even at BOT_LIMIT`.
- [ ] **Step 2:** Run the specs → FAIL.
- [ ] **Step 3:** Implement. `updateSavedAgent` guard goes in `agent-service.ts` so the `agent_update` tool is covered too.
- [ ] **Step 4:** Run → PASS. `pnpm typecheck`.
- [ ] **Step 5:** CHANGELOG, OpenAPI (`crowned`); commit `feat: crowned Agentry bot`.

---

### Task 4: Reach, contacts and the bot prompt

**Files:** Create `src/bot-contacts.ts`. Modify `src/mount-bot-social.ts`, `src/agent-setup.ts`. Test: `tests/bot-contacts.spec.ts` (new), `tests/mount-bot-social.spec.ts`.

**Interfaces:**
- Produces:
  ```ts
  export interface BotContact { id: string; name: string; handle: string; department: string | null; description: string; model: string; crowned: boolean }
  export async function resolveBotContacts(store: Store, owner: OwnerId, callerBotId: string): Promise<BotContact[]>
  export function botContactsText(input: { callerName: string; callerDepartment: string | null; contacts: readonly BotContact[] }): string
  ```
  `resolveBotContacts`: the owner's bots minus the caller, narrowed by the caller's `contact_scope` when not `null` (ids of deleted bots ignored), **plus the crown always** (ensured when a default model is available, else skipped silently), ordered: own department first, then the rest, crown included in the list but marked `crowned`. Duplicate names get a short id suffix in the label used by Task 5.
- `mount-bot-social.ts`: `mountBotContacts(agentCtx, text: string)` writes section `agentry:bot-contacts` at order `ROOM_ORDER` (replacing the room/member wording; delete `mountRoomInstructions`'s members/responder/`@everyone` text). The 1:1 transcript section stays (30 newest lines, data-only warning) but describes a direct chat. Prompt text per the spec's "Prompt" block.
- `agent-setup.ts`: for every `isBotAgent(agent)` session (room turn **or** Telegram), mount contacts; mount the transcript section only when `roomContext` exists. `roomContextFor` drops group wording (`roomName` 'Direct message' only).

- [ ] **Step 1: Failing tests:** `excludes the caller`; `contact_scope narrows but the crown stays`; `a deleted id in contact_scope is ignored`; `own department listed first`; `contact text names the caller's department and each contact's handle and department`; `contact text never mentions members, responders or @everyone`; `a bot session without room context still gets contacts`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement; contacts for departments use `botDepartments` names.
- [ ] **Step 4:** Run → PASS; CHANGELOG; commit `feat: bots know their contacts and department`.

---

### Task 5: The relay tool

**Files:** Create `src/mount-bot-relay.ts`. Modify `src/mount-delegate-tools.ts`, `src/gateway/session-setup.ts`. Test: `tests/mount-bot-relay.spec.ts` (new), extend `tests/mount-delegate-tools.spec.ts`.

**Interfaces:**
- `mount-delegate-tools.ts`: `delegateActivation(agentCtx, target, task, exec, presetId, options?: { delivery?: 'parent' | 'caller' }): Promise<DelegateStart>` (default `'parent'`; the `SubagentsActivation.startActivation` spec type's `delivery` becomes `'parent' | 'caller'`). `DelegateStart.result` stays `Promise<unknown>`.
- `mount-bot-relay.ts`:
  ```ts
  export const BOT_RELAY_TOOL_NAMES = ['delegate_to_bot', 'find_bot'] as const
  export interface BotRelayDeps {
    contacts: readonly BotContact[]
    depthOf?: (agent: unknown) => number
    start: (target: BotContact, task: string, exec: DelegateExec) => Promise<DelegateStart>
  }
  export function mountBotRelay(agentCtx: Context, deps: BotRelayDeps): void
  export function resolveContact(contacts: readonly BotContact[], raw: string): BotContact | undefined  // @handle, handle, exact label, unique name, id
  ```
  `delegate_to_bot({ bot, task })`: unknown/ambiguous → `{ error }` listing current contact labels; depth ≥ 1 → the same message as `delegate_to_agent`; else `start(...)`, **await** `started.result`, map `output` content blocks with the existing `textFromContent` helper (find it with grep; reuse, do not copy) and return `{ bot: handle, name, answer }`; a non-`completed` stop reason adds `stop_reason` and any text. `find_bot({ query })` is mounted only when `contacts.length > DELEGATE_SEARCH_THRESHOLD`.
- `session-setup.ts` `extraTools`: for `isBotAgent(resolved)` mount the relay **outside** the `multi_agent.enabled` gate (before the early `return`). `start` acquires `delegatePresets.acquire(owner, target.id, sandbox…)` exactly like `delegate_to_agent`, calls `delegateActivation(..., { delivery: 'caller' })`, and releases the lease when `result` settles (also on throw).

- [ ] **Step 1: Failing tests:** `resolves handle, @handle, label, unique name and id`; `ambiguous name returns an error listing labels`; `unknown bot returns current labels`; `refuses at depth 1`; `awaits the result and returns the answer text`; `a failed stop reason is returned with stop_reason`; `find_bot only above 20 contacts`; (delegate tools) `delegateActivation passes delivery caller when asked and parent by default`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement. The bot's own `multi_agent`/`delegation` settings do not gate this tool; the child still runs with its own grants.
- [ ] **Step 4:** Run → PASS. `pnpm typecheck`; CHANGELOG; commit `feat: bots relay requests to other bots`.

---

### Task 6: Room turns — roster revision, mention hint, approval pause

**Files:** Modify `src/room-turns.ts`. Test: `tests/room-turns.spec.ts`.

**Interfaces:**
- `#sessionFor`: add `bot_roster_revision` to the session metadata; it is a hash of the caller's `department_id`, the ordered `resolveBotContacts` entries (`id`, department id, `name`, `handle`, `description`), the department names and the crown's presence. A change triggers the existing `refreshSession` path and `mergeMetadata`, like `bot_agent_revision`.
- `#promptFor`: read the newest user line; match `@handle`/`@Name` (at start or after whitespace; not `a@b.com`) against the caller's contacts and prefix the bracketed note from the spec ("The user addressed @wren. Hand this request to Wren with delegate_to_bot …"). An unreachable handle gets a note saying so. No change to the stored transcript; a mention alone does not change `bot_roster_revision`.
- `#waitForTurn`: on `requires_action` approval, write the approval lines immediately (existing storing path), keep waiting, and restart the timer with `approvalTimeoutMs` (default `1_800_000`); settle only when an idle arrives with no pending approval. `RoomTurnDeps` gains `approvalTimeoutMs?: number`.

- [ ] **Step 1: Failing tests:** `roster revision changes when a contact is renamed, moved or removed`; `a mention does not change the revision`; `known handle adds the relay note`; `unknown handle says it is not reachable`; `an email address adds no note`; `an approval pause is stored and the turn keeps waiting`; `approval wait uses the longer timeout, a normal turn times out at timeoutMs`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run → PASS; CHANGELOG; commit `feat: bot relay turns keep waiting for approvals`.

---

### Task 7: Maker tools, bot_schedule, Agentry assistant

**Files:** Modify `src/mount-bot-tools.ts`, `src/gateway.ts` (`createRoomSchedule`), `src/mount-agentry-tools.ts`, `src/builtin-agents.ts` (`AGENTRY_AGENT_TOOLS`, `AGENTRY_AGENT_INSTRUCTIONS`, maker brief), `skills/create-agent/SKILL.md` only if it names rooms/handoff. Test: `tests/bot-tools.spec.ts`, `tests/builtin-agents-delegation.spec.ts`.

**Interfaces:**
- `BOT_TOOL_NAMES = ['bot_update', 'bot_memory_seed', 'bot_department_set', 'bot_contact_set', 'bot_chat_open', 'bot_schedule'] as const`; remove `bot_room_create`, `bot_room_add`, `bot_handoff`; update `LABELS` and the maker's instructions.
  - `bot_department_set({ bot_id, department_id: string | null })`, `bot_contact_set({ bot_id, contact_scope: string[] | null })` (thin wrappers over `updateBotProfile`).
  - `bot_chat_open({ bot_id })`: finds or creates the bot's DM (`createRoom`) and posts its greeting (`appendRoomMessage`) only when the DM is new.
  - `bot_schedule({ bot_id, title, prompt, timing })`: no `room_id`; `RoomScheduleInput.delivery` stays `{ kind: 'room', room_id, bot_id }`, but the host (`createRoomSchedule` caller) resolves/creates the DM first. A run posts one assistant line via `deliverRoomScheduleResult` and does **not** touch presence.
- Agentry assistant tools (names added to `AGENTRY_AGENT_TOOLS`, implemented in `mount-agentry-tools.ts`, writes behind the approval card): `bot_list` (bots with department, presence, `crowned`), `bot_department_list`, `bot_department_create`, `bot_department_rename`, `bot_department_delete`, `bot_move({ bot_id, department_id | null })`, `bot_set_presence({ bot_id, presence })`. Keep `bot_new`. No room or handoff tools.
- `AGENTRY_AGENT_INSTRUCTIONS` gets a short "Bots and departments" section (bots are contacts; departments are folders, not walls; no group chat; `@mention` in a bot chat makes that bot relay; Agentry itself is the crowned bot; `agent_list` does not show bots). Bump `AGENTRY_BOT_REVISION` (Task 3) because the tool list changed.

- [ ] **Step 1: Failing tests:** `maker tool list has the new names and none of the room names`; `bot_chat_open creates the DM once and posts the greeting once`; `bot_schedule without a room resolves the DM and delivers there`; `scheduled run does not change presence`; `bot_move rejects a foreign department`; `Agentry tools include bot_list and department tools and not handoff`; `Agentry instructions mention departments and relay`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement and fix compile errors.
- [ ] **Step 4:** Run → PASS; `pnpm typecheck`; CHANGELOG; commit `feat: maker and Agentry tools for departments`.

---

### Task 8: Telegram `/bots` and `/bot`

**Files:** Modify `src/channels/runtime.ts`. Test: its existing channel runtime spec (find with `ls tests | grep channel`; add to the one that covers `/agent`).

**Interfaces:**
- Command regex becomes `^\/(start|help|new|status|agents|agent|bots|bot|pair)…`; `setMyCommands` gets `{ command: 'bots', description: 'List your bots' }` and `{ command: 'bot', description: 'Switch to a bot' }`; `/help` text lists both.
- `/bots`: `ensureAgentryBot` then `listBots`; each row `Name — @handle (Department)` with `👑` for Agentry and the id for disambiguation.
- `/bot NAME`: resolve by id, `@handle`/handle, or unique name (ambiguous → "Use its id from /bots"); on success `store.channelBindings.setAgent(ownerId, binding.id, bot.id)`, clear the session like `/agent`, reply `Switched to <name>. Your next message starts a new chat.`; unknown → "Bot not found. Use /bots."; unpaired accounts get the existing pairing guidance. `/agents` and `/agent` stay saved-agents only.

- [ ] **Step 1: Failing tests:** `/bots lists bots with departments and the crown`; `/bot by handle and by name switches the binding`; `/bot with an ambiguous name asks for an id`; `/bot unknown`; `setMyCommands body includes bots and bot`; `/agents does not list bots`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** CHANGELOG; commit `feat: Telegram /bots and /bot`.

---

### Task 9: Docs and full check

- [ ] **Step 1:** Write `docs/changes/2026-12-02-bot-teams.md` (what changed, the sync-relay trade-offs from the spec, how to live-check). Update `AGENTS.md`/`docs/README.md` mentions of rooms, group chat, handoff.
- [ ] **Step 2:** `pnpm typecheck && pnpm test`; fix only failures this work caused.
- [ ] **Step 3:** Live check (dev API restarted so migration 0019 applies): create a department, move a bot, `@Wren hello` in a bot chat relays and answers in the same chat, a target approval shows a card and the turn continues, `/bots` and `/bot` in Telegram, the crown cannot be deleted. Record the result in the change doc.
- [ ] **Step 4:** Commit `docs: bot teams change note`. Do not push.

---

## Order

1 → 2 → 3 → 4 → 5 → 6 → 7 → 8 → 9. Tasks 1, 2 and 3 unblock the web plan's live check; 4–6 are the relay chain and must go in order; 7 and 8 are independent of each other.

## Self-review notes

- Spec coverage: §1 T1; §2 T4; §3 T4–T6; §4 T3; §6 T8; §7 T7; §8 API T2; routes/migration T1; edge cases (deleted contact, handle collision, hidden group rows, depth) in Review Focus tests.
- Out of scope by spec: reordering departments, async relay, sharing Telegram thread with the web DM.
