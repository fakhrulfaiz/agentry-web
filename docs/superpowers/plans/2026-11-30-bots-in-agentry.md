# Bots in Agentry Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a Bots layer inside the current Agentry web app: bots evolved from saved agents, contact cards, 1:1 and group rooms with multi-bot routing, handoff, and an optional-step maker agent, backed by the Agentry API.

**Architecture:** The API gains a bot profile on top of a distinct agent row (`metadata.kind = 'bot'`), so sessions, app grants, learning and approvals keep working; a social prompt section is added alongside copied instructions, never replacing harness sections. Rooms are new owner-scoped records with one session per `(room, bot)` turn, an explicit responder rule, a durable follow-up queue and active-responder handoff. The web app adds a `/bots` area and a sidebar switch; it reuses the shell, BFF, chat primitives and avatar system.

**Tech Stack:** TypeScript, Node, DeepSeek Agents/Cordis plugin API, existing Agentry API store + gateway + OpenAPI contract, Next.js App Router, astryx components, StyleX, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-11-30-bots-in-agentry-design.md`

**Research reference:** `docs/research/2026-11-30-openmausbot-ideas.md` (ideas only; do not copy OpenMausBot code).

**Repos:** API paths below are relative to `~/code/dsh-agents-api`; web paths are relative to `~/code/agentry-web`.

## Global Constraints

- No Agentry access token, refresh token or API key in browser JavaScript, storage or requests.
- All new HTTP endpoints are owner-scoped; another owner's bot/room/message must answer 404, never 403 or a body difference.
- State-changing web proxy calls need same-origin plus `x-agentry-csrf`; use `POST`/`DELETE` routes unless `STATE_CHANGING` in the web catch-all is deliberately extended to `PUT`/`PATCH`.
- The DeepSeek harness system prompt is never intercepted, replaced or edited. New prompt content is a named, ordered section via `ctx.systemPrompt.section`; copied agent instructions stay verbatim.
- Bots must not appear in `/agents`, agent pickers, delegation choices or library listings. One shared predicate decides "is bot" everywhere.
- Astryx components and tokens first; StyleX only for layout glue. No raw hex/px, `className` or `style` props in new UI. Read component props with `pnpm exec astryx component <Name>`.
- Branding is Agentry; third-party integrations may show their own names/logos where they appear. Bot avatars use the existing curated `metadata.icon`/`metadata.color` set, not uploaded images, in v1.
- Exact dependency versions stay pinned (astryx `0.7.17`, StyleX `0.19.1` and `@stylexswc/*`). No new framework.
- Every behavior change gets a dated `CHANGELOG.md` bullet in the repo it changes.
- Toolchain: prefix shells with `export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH`; API tests also need `export DSH_ROOT=/home/mffaiz/code/dsh-pinned`.

## Review Focus

- **Another owner's bot/room id:** every read, message send, handoff and stop must 404 with no data leak — pinned by owner-isolation tests in Tasks 1 and 3.
- **Prompt boundaries:** a long or adversarial `social_prompt` must not replace harness sections, remove copied instructions or exceed its byte limit — pinned by the section-collector test in Task 2.
- **Queued lines and Stop:** a line sent while a bot works must be appended before the next turn, never answered by the current turn, and kept after Stop — pinned by the queue tests in Tasks 3 and 4.
- **Ambiguous `@Name` / two bots in a room:** ambiguity is refused and only one bot answers a normal line; `@everyone` is sequential; a handoff persists for all following messages — pinned by routing and handoff tests in Tasks 3 and 4.
- **Stale session after edits / deleted source agent:** bot prompt edits apply from the next turn; deleting the source agent does not break an existing bot — pinned by tests in Tasks 1 and 4.

---

### Task 1: Bot records, profile service and CRUD routes

**Files:**
- API create: `src/bot-records.ts`, `src/bot-service.ts`, `src/gateway/bots.ts`, `src/store/migrations/0015-bots.sql`
- API modify: `src/types.ts`, `src/store/store.ts`, `src/gateway.ts`, `src/gateway/agents.ts`, `openapi/agentry.yaml`
- API test: `tests/bot-records.spec.ts`, `tests/gateway-bots.spec.ts`

**Interfaces:**
- Consumes: `createSavedAgent`, `updateSavedAgent` from `src/agent-service.ts`; `Store.agents` from `src/store/store.ts`; `descriptionOf` from `src/agent-description.ts`.
- Produces:
  - `isBotAgent(agent: { metadata?: Record<string, string> }): boolean` — true when `metadata.kind === 'bot'`.
  - `BotProfile { bot_id: string; owner_id: string; source_agent_id: string | null; handle: string; greeting: string | null; social_prompt: string | null; presence: 'available' | 'working' | 'needs_you' | 'paused'; contact_scope: string[] | null; created_at: string; updated_at: string }` (`null` scope = all owner bots).
  - `evolveAgentToBot(owner: string, input: { source_agent_id: string; handle?: string; greeting?: string; social_prompt?: string }): Promise<BotProfile>` — copies the source agent into a new agent row with `metadata.kind = 'bot'` and creates its profile; never mutates the source.
  - `listBots(owner)`, `getBot(owner, id)`, `updateBotProfile(owner, id, patch)`, `deleteBot(owner, id)`.
  - Routes: `GET /v1/bots`, `POST /v1/bots`, `GET /v1/bots/:id`, `POST /v1/bots/:id/update`, `DELETE /v1/bots/:id`.

- [ ] **Step 1: Write failing tests for evolution and isolation**

In `tests/bot-records.spec.ts`, assert: `evolveAgentToBot` returns a bot whose `source_agent_id` is the agent id, whose copied agent row has `metadata.kind === 'bot'`, has different id and unchanged source `instructions`; `isBotAgent({ metadata: { kind: 'bot' } })` is true. In `tests/gateway-bots.spec.ts`, assert a second owner gets 404 for `GET /v1/bots/:id`, `POST /v1/bots/:id/update` and `DELETE /v1/bots/:id`, and that `GET /v1/agents` and `POST /v1/agents` listings omit bot-kind rows.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH && export DSH_ROOT=/home/mffaiz/code/dsh-pinned && pnpm test tests/bot-records.spec.ts tests/gateway-bots.spec.ts`
Expected: FAIL — modules/routes do not exist.

- [ ] **Step 3: Implement the store, service and routes**

Add migration `0015-bots.sql` with table `bot_profiles (bot_id text primary key, owner_id text not null, source_agent_id text, handle text not null, greeting text, social_prompt text, presence text not null default 'available', contact_scope jsonb, created_at text not null, updated_at text not null)` and an index on `(owner_id, handle)`. Add `Store.bots` following the existing `OwnedCollection` pattern. Implement `isBotAgent`, `evolveAgentToBot` (copy via `createSavedAgent`, set `metadata.kind`, enforce unique handle per owner), and the CRUD functions. Register routes in `src/gateway.ts` before `/agents/:agent_id` and filter bot rows out of `AgentRoutes.listAgents`. Add matching schemas/paths to `openapi/agentry.yaml`.

- [ ] **Step 4: Run the tests and OpenAPI contract**

Run: `export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH && export DSH_ROOT=/home/mffaiz/code/dsh-pinned && pnpm test tests/bot-records.spec.ts tests/gateway-bots.spec.ts tests/openapi-contract.spec.ts tests/openapi-drift.spec.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/bot-records.ts src/bot-service.ts src/gateway/bots.ts src/store/migrations/0015-bots.sql src/types.ts src/store/store.ts src/gateway.ts src/gateway/agents.ts openapi/agentry.yaml tests/bot-records.spec.ts tests/gateway-bots.spec.ts CHANGELOG.md
git commit -m "feat: add bot profiles and owner-scoped bot routes"
```

---

### Task 2: Additive bot social and room prompt sections

**Files:**
- API create: `src/mount-bot-social.ts`
- API modify: `src/agent-setup.ts`
- API test: `tests/mount-bot-social.spec.ts`

**Interfaces:**
- Consumes: agent-scoped Cordis `Context` with `ctx.systemPrompt.section({ name, order, text })`; existing `AGENTS_API_INSTRUCTIONS_ORDER = 10` and guidance order `11` from `src/mount-instructions.ts`.
- Produces:
  - `mountBotSocialInstructions(agentCtx: Context, socialPrompt: string | null | undefined): void` — registers section `agentry:bot-social` at order 13 only for non-empty text.
  - `mountRoomInstructions(agentCtx: Context, input: { roomName: string; roster: string[]; transcript: string[]; activeBotHandle: string }): void` — registers section `agentry:room` at order 14.

- [ ] **Step 1: Write the failing section test**

In `tests/mount-bot-social.spec.ts`, build a fake `Context` whose `systemPrompt.section` collects `{name, order, text}`; assert that calling both functions with a 500-character social prompt and a 30-line transcript produces sections named `agentry:bot-social` and `agentry:room`, that the original `agents-api:instructions` section from `mountAgentInstructions` is unchanged, and that no harness-owned section name is overwritten.

- [ ] **Step 2: Run the test to verify it fails**

Run: `export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH && export DSH_ROOT=/home/mffaiz/code/dsh-pinned && pnpm test tests/mount-bot-social.spec.ts`
Expected: FAIL — module does not exist.

- [ ] **Step 3: Implement the mount functions and wire them**

Write `src/mount-bot-social.ts` using the collector-tested shape above; bound `socialPrompt` to 2,000 bytes and trim the transcript to the last 30 lines. Call `mountBotSocialInstructions` from `buildAgentSetup()` in `src/agent-setup.ts` only when the resolved agent has `metadata.kind === 'bot'`; call `mountRoomInstructions` from the room turn engine added in Task 4, not from every session.

- [ ] **Step 4: Run the test**

Run: `export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH && export DSH_ROOT=/home/mffaiz/code/dsh-pinned && pnpm test tests/mount-bot-social.spec.ts tests/mount-instructions.spec.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/mount-bot-social.ts src/agent-setup.ts tests/mount-bot-social.spec.ts CHANGELOG.md
git commit -m "feat: mount bot social and room prompt sections"
```

---

### Task 3: Rooms, routing, durable queue and HTTP routes

**Files:**
- API create: `src/room-routing.ts`, `src/room-queue.ts`, `src/gateway/rooms.ts`, `src/store/migrations/0016-rooms.sql`
- API modify: `src/types.ts`, `src/store/store.ts`, `src/gateway.ts`, `openapi/agentry.yaml`
- API test: `tests/room-routing.spec.ts`, `tests/room-queue.spec.ts`, `tests/gateway-rooms.spec.ts`

**Interfaces:**
- Consumes: `BotProfile` and `getBot` from Task 1; `Store` collection pattern.
- Produces:
  - `Room { id: string; owner_id: string; kind: 'dm' | 'group'; name: string | null; responder_mode: 'mentions' | 'lead' | 'everyone'; lead_bot_id: string | null; member_bot_ids: string[]; active_bot_id: string | null; created_at: string; updated_at: string }`.
  - `RoomMessage { id: string; room_id: string; author: { kind: 'you' } | { kind: 'bot'; bot_id: string }; role: 'user' | 'assistant' | 'system' | 'activity' | 'approval'; text: string; session_id: string | null; created_at: string }`.
  - `resolveMentions(text: string, members: BotProfile[]): { botIds: string[]; ambiguous: boolean }` — longest-name-first, case-insensitive, boundary-aware; `ambiguous === true` means do not answer.
  - `respondersFor(room: Room, line: string, members: BotProfile[]): { botIds: string[]; ambiguous: boolean }` — one bot for a normal line; `@everyone` returns all member ids in sequence; DM maps to its single member.
  - `queueRoomLine(owner, roomId, messageId)`, `drainRoomQueue(owner, roomId): Promise<RoomMessage[]>`, `clearRoomQueueForStop(owner, roomId)` must be a no-op on the queued lines (Stop keeps them).
  - Routes: `GET /v1/rooms`, `POST /v1/rooms`, `GET /v1/rooms/:id`, `GET /v1/rooms/:id/messages`, `POST /v1/rooms/:id/messages`, `POST /v1/rooms/:id/handoff`, `POST /v1/rooms/:id/stop`.

- [ ] **Step 1: Write failing routing tests**

In `tests/room-routing.spec.ts`, assert: two members named `Ada` and `Ada B` make `@Ada` ambiguous without a pick; `@everyone` returns both ids; a plain line in a group with `responder_mode: 'mentions'` returns no bots; a plain line with `responder_mode: 'lead'` returns only `lead_bot_id`; DM returns exactly its member. In `tests/room-queue.spec.ts`, assert two lines queued while a bot is working are returned by `drainRoomQueue` in order and that `clearRoomQueueForStop` leaves them queued.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH && export DSH_ROOT=/home/mffaiz/code/dsh-pinned && pnpm test tests/room-routing.spec.ts tests/room-queue.spec.ts`
Expected: FAIL — modules do not exist.

- [ ] **Step 3: Implement routing, queue, store and routes**

Add migration `0016-rooms.sql` for `rooms`, `room_messages` and `room_queue` with owner id on every table; add matching `Store` collections. Implement pure `resolveMentions`/`respondersFor` first, then `queueRoomLine`/`drainRoomQueue` with atomic drain. `POST /v1/rooms/:id/messages` appends the user line, queues it when the room is busy, and returns `{ responders: string[]; queued: boolean }`; `handoff` validates target is a member and inside `contact_scope`; `stop` cancels only the in-flight turn. Register routes before the catch-all and add OpenAPI schemas/paths.

- [ ] **Step 4: Run tests including owner isolation and contract**

Run: `export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH && export DSH_ROOT=/home/mffaiz/code/dsh-pinned && pnpm test tests/room-routing.spec.ts tests/room-queue.spec.ts tests/gateway-rooms.spec.ts tests/openapi-contract.spec.ts tests/openapi-drift.spec.ts`
Expected: PASS. `tests/gateway-rooms.spec.ts` must cover a second owner receiving 404 on every room route.

- [ ] **Step 5: Commit**

```bash
git add src/room-routing.ts src/room-queue.ts src/gateway/rooms.ts src/store/migrations/0016-rooms.sql src/types.ts src/store/store.ts src/gateway.ts openapi/agentry.yaml tests/room-routing.spec.ts tests/room-queue.spec.ts tests/gateway-rooms.spec.ts CHANGELOG.md
git commit -m "feat: add owner-scoped rooms, routing and follow-up queue"
```

---

### Task 4: Room turn engine, handoff and learning continuity

**Files:**
- API create: `src/room-turns.ts`
- API modify: `src/gateway/rooms.ts`, `src/agent-setup.ts`
- API test: `tests/room-turns.spec.ts`

**Interfaces:**
- Consumes: `createIdleSession` from `src/gateway/session-create.ts`; `mountRoomInstructions` / `mountBotSocialInstructions` from Task 2; `respondersFor` and queue functions from Task 3; `getBot` from Task 1.
- Produces:
  - `runRoomTurn(owner: string, roomId: string, botId: string, triggerMessageId: string): Promise<void>` — creates or resumes a session keyed by `(room_id, bot_id)`, drains queued lines into its prompt before the turn, appends assistant text/activity/approval messages with `session_id`, and sets room presence.
  - `handoffRoom(owner: string, roomId: string, fromBotId: string, toBotId: string, note: string): Promise<Room>` — appends a visible transfer line, sets `active_bot_id`, and makes the target answer all following messages.
  - `replayRoomQueue(owner: string, roomId: string): Promise<void>` — called after a Stop or failed turn.

- [ ] **Step 1: Write failing turn tests**

In `tests/room-turns.spec.ts`, with the existing fake model/session helpers, assert: a queued line is present in the model prompt before the first turn's text; the bot reply is stored as a `RoomMessage` with `author.kind === 'bot'` and the session id; `handoffRoom` changes `active_bot_id` and the next `runRoomTurn` uses the target bot; an approval card produced by the turn is stored with `role: 'approval'` and routes to the acting bot's session. Add cases where deleting the source agent after evolution does not stop the bot's turn, and where an edit to `social_prompt` is present in the next turn's prompt but not the already-finished turn's stored message.

- [ ] **Step 2: Run the test to verify it fails**

Run: `export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH && export DSH_ROOT=/home/mffaiz/code/dsh-pinned && pnpm test tests/room-turns.spec.ts`
Expected: FAIL — module does not exist.

- [ ] **Step 3: Implement the turn engine**

Implement `runRoomTurn` using `createIdleSession` with `agent_id = botId` and room metadata, a 30-line transcript window from `room_messages`, and `mountRoomInstructions`. Serialize turns per room. Wire the room routes to call `runRoomTurn`/`handoffRoom`/`replayRoomQueue`; keep learning on because bot rows are normal agent rows, so no learning resolver changes are needed.

- [ ] **Step 4: Run the room suite**

Run: `export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH && export DSH_ROOT=/home/mffaiz/code/dsh-pinned && pnpm test tests/room-turns.spec.ts tests/room-routing.spec.ts tests/room-queue.spec.ts tests/gateway-rooms.spec.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/room-turns.ts src/gateway/rooms.ts src/agent-setup.ts tests/room-turns.spec.ts CHANGELOG.md
git commit -m "feat: run bot room turns with queue, handoff and approvals"
```

---

### Task 5: Maker agent tools for evolution steps

**Files:**
- API create: `src/mount-bot-tools.ts`
- API modify: `src/builtin-agents.ts`, `src/agent-setup.ts`
- API test: `tests/bot-tools.spec.ts`

**Interfaces:**
- Consumes: `evolveAgentToBot`, `updateBotProfile` from Task 1; `getRoom`, `createRoom` from Task 3; `handoffRoom` from Task 4; schedule creation used by existing `mount-agentry-tools.ts`.
- Produces: `BOT_TOOL_NAMES = ['bot_create', 'bot_update', 'bot_social', 'bot_memory_seed', 'bot_room_create', 'bot_room_add', 'bot_handoff', 'bot_schedule']` and `mountBotTools(deps)` following the `tools/pre-execute` approval pattern in `src/mount-agent-tools.ts`.

- [ ] **Step 1: Write failing tool tests**

In `tests/bot-tools.spec.ts`, assert every tool in `BOT_TOOL_NAMES` is mounted with an approval hook, that `bot_create` calls `evolveAgentToBot` with the caller's owner id and refuses another owner's source agent, that `bot_social` writes only `bot_profiles.social_prompt`, and that `bot_handoff` refuses a target outside the room.

- [ ] **Step 2: Run the test to verify it fails**

Run: `export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH && export DSH_ROOT=/home/mffaiz/code/dsh-pinned && pnpm test tests/bot-tools.spec.ts`
Expected: FAIL — module does not exist.

- [ ] **Step 3: Implement and mount the tools**

Write `src/mount-bot-tools.ts` with typed input schemas and approval text; mount only for the built-in maker agent in `src/builtin-agents.ts` / `buildAgentSetup()`. `bot_memory_seed` copies approved notes from the source agent into the new bot using existing learning storage; `bot_schedule` creates a schedule whose delivery target is a room, and is implemented last so it can call the room routes.

- [ ] **Step 4: Run the test**

Run: `export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH && export DSH_ROOT=/home/mffaiz/code/dsh-pinned && pnpm test tests/bot-tools.spec.ts tests/mount-agent-tools.spec.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/mount-bot-tools.ts src/builtin-agents.ts src/agent-setup.ts tests/bot-tools.spec.ts CHANGELOG.md
git commit -m "feat: add maker tools for bot evolution"
```

---

### Task 6: Web BFF allow-list, client types and mock API

**Files:**
- Web modify: `src/server/allowlist.ts`, `src/api/types.ts`, `src/api/client.ts`, `mock/agentry-mock.ts`
- Web test: `tests/unit/allowlist.spec.ts`, `tests/unit/api-client.spec.ts`

**Interfaces:**
- Consumes: `allowedPath()` from `src/server/allowlist.ts`; `request()` from `src/api/client.ts`.
- Produces: client methods `listBots`, `getBot`, `createBot`, `updateBot`, `deleteBot`, `listRooms`, `getRoom`, `listRoomMessages`, `sendRoomMessage`, `handoffRoom`, `stopRoom`; types `Bot`, `BotProfile`, `Room`, `RoomMessage`.

- [ ] **Step 1: Write failing allow-list and client tests**

In `tests/unit/allowlist.spec.ts`, assert `GET /v1/bots`, `POST /v1/bots/agent_1/update`, `GET /v1/rooms/room_1/messages`, `POST /v1/rooms/room_1/handoff` are allowed and `/v1/bots/../agents` is rejected. In `tests/unit/api-client.spec.ts`, assert each new client method sends the right method/path, changes use the `x-agentry-csrf` header, and no Authorization header is set by browser code.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH && pnpm test tests/unit/allowlist.spec.ts tests/unit/api-client.spec.ts`
Expected: FAIL — rules/methods absent.

- [ ] **Step 3: Implement rules, types, methods and mock routes**

Add rules to `RULES` in `src/server/allowlist.ts` for `bots`, `bots/:id`, `bots/:id/update`, `rooms`, `rooms/:id`, `rooms/:id/messages`, `rooms/:id/handoff`, `rooms/:id/stop`. Add the types and methods to the web client. Add in-memory bot/room handlers to `mock/agentry-mock.ts` with two fixture bots and one group room so component and e2e tests can render real shapes.

- [ ] **Step 4: Run the tests**

Run: `export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH && pnpm test tests/unit/allowlist.spec.ts tests/unit/api-client.spec.ts tests/unit/proxy.spec.ts tests/unit/csrf.spec.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/server/allowlist.ts src/api/types.ts src/api/client.ts mock/agentry-mock.ts tests/unit/allowlist.spec.ts tests/unit/api-client.spec.ts CHANGELOG.md
git commit -m "feat: allow-list and client for bots and rooms"
```

---

### Task 7: Sidebar switch and Bots overview page

**Files:**
- Web modify: `src/ui/shell/Sidebar.tsx`, `src/ui/shell/AskAgentryLauncher.tsx`
- Web create: `app/(app)/bots/page.tsx`, `src/ui/bots/BotsPage.tsx`, `src/ui/bots/BotContactRow.tsx`
- Web test: `tests/component/bots-page.spec.tsx`, `tests/component/sidebar.spec.tsx`

**Interfaces:**
- Consumes: `listBots`, `listRooms` from Task 6; `AgentAvatar`/`avatarOf` from `src/ui/agents`; astryx `SideNav`, `AppShell`.
- Produces: `BotsPage` with a contacts list and rooms list; sidebar mode derived from `pathname.startsWith('/bots')`; switch navigates between `/` and `/bots`.

- [ ] **Step 1: Write the failing component tests**

In `tests/component/bots-page.spec.tsx`, render `BotsPage` with two bots and one room and assert both contact rows and the room row appear, each contact row has a **Talk to** action, and clicking it routes to `/bots/rooms/<id>`. In `tests/component/sidebar.spec.tsx`, assert the Agentry/Bots switch is present, selecting Bots navigates to `/bots`, and the floating Ask Agentry launcher is hidden on `/bots`.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH && pnpm test tests/component/bots-page.spec.tsx tests/component/sidebar.spec.tsx`
Expected: FAIL — components/routes absent.

- [ ] **Step 3: Implement the switch and page**

Read `pnpm exec astryx component SegmentedControl` before editing. In `Sidebar.tsx`, swap nav lists and scrollable content by URL prefix while keeping footer, user menu and collapse state. Add `/bots` route and `BotsPage` using astryx rows, `AgentAvatar`, and shared `EntityCard`/`lift` patterns. Hide `AskAgentryLauncher` on `/bots` paths.

- [ ] **Step 4: Run the tests and typecheck**

Run: `export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH && pnpm test tests/component/bots-page.spec.tsx tests/component/sidebar.spec.tsx && pnpm typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add 'app/(app)/bots/page.tsx' src/ui/bots/BotsPage.tsx src/ui/bots/BotContactRow.tsx src/ui/shell/Sidebar.tsx src/ui/shell/AskAgentryLauncher.tsx tests/component/bots-page.spec.tsx tests/component/sidebar.spec.tsx CHANGELOG.md
git commit -m "feat: add Bots sidebar mode and contacts overview"
```

---

### Task 8: Bot contact card and settings

**Files:**
- Web create: `src/ui/bots/BotContactCard.tsx`, `src/ui/bots/BotSettings.tsx`
- Web modify: `src/ui/bots/BotsPage.tsx`
- Web test: `tests/component/bot-contact.spec.tsx`

**Interfaces:**
- Consumes: `BotProfile`, `updateBot` from Task 6; `AgentAvatar`, `avatarOf`, `FormDialog`, `SettingList`.
- Produces: contact card showing name, handle, description, avatar, greeting, presence and **Talk to**; settings dialog editing handle, greeting, social prompt, contact scope and presence.

- [ ] **Step 1: Write the failing component test**

In `tests/component/bot-contact.spec.tsx`, assert the card shows `@handle`, the description, a presence label, and that editing the handle calls `updateBot` with the new value; assert a duplicate handle shows an inline validation message and no request is sent.

- [ ] **Step 2: Run the test to verify it fails**

Run: `export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH && pnpm test tests/component/bot-contact.spec.tsx`
Expected: FAIL — components absent.

- [ ] **Step 3: Implement card and settings**

Use `FormDialog` + `SettingList` from `src/ui/shared/`; reuse `AgentAvatar` with `avatarOf(bot)`; validate handle against the owner's bot list before calling `updateBot`. Presence is derived from API state, editable only for `paused`/`available` in v1.

- [ ] **Step 4: Run the test**

Run: `export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH && pnpm test tests/component/bot-contact.spec.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/ui/bots/BotContactCard.tsx src/ui/bots/BotSettings.tsx src/ui/bots/BotsPage.tsx tests/component/bot-contact.spec.tsx CHANGELOG.md
git commit -m "feat: add bot contact cards and settings"
```

---

### Task 9: Evolution dialog from an agent

**Files:**
- Web modify: `src/ui/agents/AgentsPage.tsx`
- Web create: `src/ui/bots/EvolutionDialog.tsx`
- Web test: `tests/component/evolution-dialog.spec.tsx`

**Interfaces:**
- Consumes: `createBot` from Task 6; existing `AskAgentryPanel` chat primitives; `FormDialog`.
- Produces: `EvolutionDialog` opened from the agent card menu; shows the optional steps as checkboxes and a preview of what will be copied; starts a maker conversation with the source agent id.

- [ ] **Step 1: Write the failing test**

In `tests/component/evolution-dialog.spec.tsx`, assert opening the dialog from an agent's More menu shows options *social persona*, *seed memory*, *create a room with this bot*, *add to an existing room*, *proactive schedule*; selecting *social persona* and confirming calls `createBot` with that step enabled and leaves the source agent unchanged in the mocked list.

- [ ] **Step 2: Run the test to verify it fails**

Run: `export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH && pnpm test tests/component/evolution-dialog.spec.tsx`
Expected: FAIL — dialog absent.

- [ ] **Step 3: Implement the dialog and menu item**

Add **Evolve to bot** to the agent card `DropdownMenu` items in `AgentsPage.tsx`; build `EvolutionDialog` with `FormDialog` and checkboxes, then hand the accepted steps to the maker chat seeded with `source_agent_id`. The maker owns execution through the tools from Task 5; the dialog does not call individual bot tools itself.

- [ ] **Step 4: Run the test**

Run: `export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH && pnpm test tests/component/evolution-dialog.spec.tsx tests/component/ask-agentry-panel.spec.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/ui/agents/AgentsPage.tsx src/ui/bots/EvolutionDialog.tsx tests/component/evolution-dialog.spec.tsx CHANGELOG.md
git commit -m "feat: add Evolve to bot dialog"
```

---

### Task 10: Room view, live stream, composer and handoff

**Files:**
- Web create: `app/(app)/bots/rooms/[id]/page.tsx`, `src/ui/bots/BotRoom.tsx`, `src/ui/bots/room-reducer.ts`
- Web modify: `src/ui/bots/BotContactRow.tsx`, `src/api/client.ts`
- Web test: `tests/component/bot-room.spec.tsx`, `tests/unit/room-reducer.spec.ts`

**Interfaces:**
- Consumes: `getRoom`, `listRoomMessages`, `sendRoomMessage`, `handoffRoom`, `stopRoom` from Task 6; `useConversation` from `src/chat/use-conversation.ts`; `Message`, `Markdown`, `ToolCard`, `ApprovalCard`, `Composer` from `src/ui/chat/`.
- Produces: `BotRoom` rendering stored transcript with author attribution, one live bot session stream, composer with @mentions, Stop, and a handoff control that only offers room members in the source bot's contact scope.

- [ ] **Step 1: Write failing reducer and component tests**

In `tests/unit/room-reducer.spec.ts`, assert a queued user line is rendered with a "queued" marker, a bot reply carries its bot id, and a handoff line flips the active responder. In `tests/component/bot-room.spec.tsx`, assert a group room shows two bot-authored messages with distinct avatars, a composer send calls `sendRoomMessage`, and the handoff menu lists only room members.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH && pnpm test tests/unit/room-reducer.spec.ts tests/component/bot-room.spec.tsx`
Expected: FAIL — files absent.

- [ ] **Step 3: Implement the room page and reducer**

Use the `AskAgentryPanel` precedent for reusing chat primitives in a nonstandard container; keep one `useConversation` for the active bot session and merge its live items into the room transcript by `session_id`. Hide session-specific composer settings; keep model/effort only if the active session supports live changes. Answer approval cards through the acting session. Implement **Stop** as `stopRoom` with a confirmation that says queued lines are kept.

- [ ] **Step 4: Run the tests and typecheck**

Run: `export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH && pnpm test tests/unit/room-reducer.spec.ts tests/component/bot-room.spec.tsx && pnpm typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add 'app/(app)/bots/rooms/[id]/page.tsx' src/ui/bots/BotRoom.tsx src/ui/bots/room-reducer.ts src/ui/bots/BotContactRow.tsx src/api/client.ts tests/unit/room-reducer.spec.ts tests/component/bot-room.spec.tsx CHANGELOG.md
git commit -m "feat: add bot room view with live turns and handoff"
```

---

### Task 11: Needs-you inbox and room status

**Files:**
- Web create: `src/ui/bots/NeedsYouPanel.tsx`, `src/ui/bots/room-status.ts`
- Web modify: `src/ui/shell/Sidebar.tsx`, `src/ui/bots/BotsPage.tsx`, `src/ui/bots/BotRoom.tsx`
- Web test: `tests/component/needs-you.spec.tsx`, `tests/unit/room-status.spec.ts`

**Interfaces:**
- Consumes: room messages with `role: 'approval'`, bot presence, room active responder, existing jobs/schedules lists.
- Produces: a Needs-you panel listing pending approvals/questions across rooms with a deep link to the exact room and card; status labels *working, queued, needs you, paused* for rows and room headers.

- [ ] **Step 1: Write failing tests**

In `tests/unit/room-status.spec.ts`, assert a room with a queued line and a working bot shows `queued`, a room with an unanswered approval shows `needs you`, and a paused bot shows `paused`. In `tests/component/needs-you.spec.tsx`, assert an approval row links to `/bots/rooms/<id>` and answering it from the panel calls the same approval answer endpoint used in chat.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH && pnpm test tests/unit/room-status.spec.ts tests/component/needs-you.spec.tsx`
Expected: FAIL — files absent.

- [ ] **Step 3: Implement panel and status helpers**

Use pure helpers in `room-status.ts` to derive labels from stored state; render the panel with astryx rows and link to the room. Reuse the existing approval answer path — do not add a second authority path.

- [ ] **Step 4: Run the tests**

Run: `export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH && pnpm test tests/unit/room-status.spec.ts tests/component/needs-you.spec.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/ui/bots/NeedsYouPanel.tsx src/ui/bots/room-status.ts src/ui/shell/Sidebar.tsx src/ui/bots/BotsPage.tsx src/ui/bots/BotRoom.tsx tests/unit/room-status.spec.ts tests/component/needs-you.spec.tsx CHANGELOG.md
git commit -m "feat: add bot needs-you panel and room status"
```

---

### Task 12: Proactive schedule delivery into a room

**Files:**
- API modify: `src/mount-bot-tools.ts`, `src/gateway/rooms.ts`
- Web create: `src/ui/bots/BotRoutines.tsx`
- Web modify: `src/ui/bots/BotSettings.tsx`, `src/ui/bots/BotRoom.tsx`
- Test: API `tests/bot-tools.spec.ts`; web `tests/component/bot-routines.spec.tsx`

**Interfaces:**
- Consumes: existing schedules API and `bot_schedule` from Task 5; `handoffRoom` only if a routine needs a responder.
- Produces: a schedule whose run creates a room turn and posts one result card only when the result is non-empty; a Bot routines list with pause, run now and next occurrence.

- [ ] **Step 1: Write failing tests**

In `tests/bot-tools.spec.ts`, add a case asserting `bot_schedule` stores a room delivery target and that an occurrence with empty output posts no room message. In `tests/component/bot-routines.spec.tsx`, assert a routine row shows next occurrence and that **Run now** calls the schedule endpoint.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH && export DSH_ROOT=/home/mffaiz/code/dsh-pinned && pnpm --dir ~/code/dsh-agents-api test tests/bot-tools.spec.ts && pnpm --dir ~/code/agentry-web test tests/component/bot-routines.spec.tsx`
Expected: FAIL — behaviour absent.

- [ ] **Step 3: Implement schedule delivery and UI**

Reuse the existing schedule/job lifecycle; count the run against the bot; deliver a single result card into the target room and leave quiet runs silent. Add the routines list to Bot settings using `SettingList`.

- [ ] **Step 4: Run the tests**

Run: `export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH && export DSH_ROOT=/home/mffaiz/code/dsh-pinned && pnpm --dir ~/code/dsh-agents-api test tests/bot-tools.spec.ts && pnpm --dir ~/code/agentry-web test tests/component/bot-routines.spec.tsx`
Expected: PASS.

- [ ] **Step 5: Commit in each repo**

```bash
git -C ~/code/dsh-agents-api add src/mount-bot-tools.ts src/gateway/rooms.ts tests/bot-tools.spec.ts CHANGELOG.md
git -C ~/code/dsh-agents-api commit -m "feat: deliver bot schedules into rooms"
git -C ~/code/agentry-web add src/ui/bots/BotRoutines.tsx src/ui/bots/BotSettings.tsx src/ui/bots/BotRoom.tsx tests/component/bot-routines.spec.tsx CHANGELOG.md
git -C ~/code/agentry-web commit -m "feat: show bot routines and run now"
```

---

### Task 13: End-to-end smoke test and branch review

**Files:**
- Web modify: `mock/agentry-mock.ts`, `tests/e2e/bots.spec.ts`
- Docs modify: `AGENTS.md` backlog line (one point referencing spec/research/plan), both `CHANGELOG.md` files.

**Interfaces:**
- Consumes: all API routes and web pages above.
- Produces: a Playwright flow that evolves an agent, opens its contact, sends a room line, sees the bot reply, and hands off to a second bot.

- [ ] **Step 1: Write the failing e2e test**

In `tests/e2e/bots.spec.ts`, start from the seeded agent, click **Evolve to bot**, accept the core steps, open the new contact's room, send `@Ada summarize this`, assert one bot reply, then hand off to the second bot and send another line, asserting the second bot answers.

- [ ] **Step 2: Run it to verify it fails**

Run: `export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH && pnpm test:e2e --grep "bots"`
Expected: FAIL — flow not wired.

- [ ] **Step 3: Finish the mock and add the backlog reference**

Extend `mock/agentry-mock.ts` so the flow works against the e2e mock. Add **one** backlog point to web `AGENTS.md` under P2 referencing the design doc, research report and this plan; do not duplicate the research into the backlog. Add dated CHANGELOG bullets in both repos if any task missed one.

- [ ] **Step 4: Run the full focused gates and e2e**

Run: `export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH && export DSH_ROOT=/home/mffaiz/code/dsh-pinned && pnpm --dir ~/code/dsh-agents-api typecheck && pnpm --dir ~/code/agentry-web typecheck && pnpm --dir ~/code/agentry-web test && pnpm --dir ~/code/agentry-web test:e2e --grep "bots"`
Expected: PASS. If a full Vitest run is flaky under load, rerun with `--no-file-parallelism`.

- [ ] **Step 5: Commit**

```bash
git -C ~/code/agentry-web add mock/agentry-mock.ts tests/e2e/bots.spec.ts AGENTS.md CHANGELOG.md
git -C ~/code/agentry-web commit -m "test: cover bots flow and record backlog reference"
```
