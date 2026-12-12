# Bots: departments, 1:1 relays, and a crowned Agentry

Date: 2026-12-02
Status: draft for approval

## Intent

The Bot layer stops being a room system and becomes a contact system. Each bot
has one 1:1 chat with the user. Bots can still work together, but never in a
shared transcript: when the user addresses another bot (`@Wren …`), the bot
they are already talking to hands the request to Wren, waits, and relays
Wren's answer in the same chat. Departments group contacts in the sidebar like
the existing Recents and Projects sections. They are folders, not walls.
Agentry is pinned above them as the crowned, most capable bot and is reachable
by every bot.

Why: the group-chat model made bots talk *about* each other in a thread nobody
wanted, and it hid the real need. The user wants individual bots they can talk
to, that can ask each other for help on their behalf, organised the way people
actually think about a team: one list per department, with the capable
assistant always on top.

## Goals

- Remove group chat: no group rooms, membership, responder modes, `@everyone`,
  active-bot switching or handoff.
- Keep one durable 1:1 chat per bot (stored as the existing `dm` room).
- Add teams/departments with a record, a name and an order. A bot belongs to
  zero or one department.
- A bot with no department appears in a **Bots** section first, exactly like
  OpenMausBot; named departments follow. Sections fold with the same chevron
  as Recents and Projects.
- Every bot can reach every other bot (folders, not walls). Its own department
  is listed first in its prompt, and the optional contact list can still narrow
  who it asks.
- `@Wren …` in a bot chat makes the current bot delegate to Wren and relay the
  answer in the same turn. The current bot never leaves the chat.
- Agentry is seeded as a real per-owner bot, shown first with a crown, cannot
  be deleted, and is reachable from every bot.
- Three-dot menus on bot cards and sidebar rows, and on department headers.
- Telegram gains `/bots` and `/bot NAME`.
- The built-in Agentry assistant's prompt and tools learn the new bot model.

## Non-goals

- Group rooms of any kind, group membership, responder modes, `@everyone`,
  handoff, or a shared bot-to-bot transcript.
- Bot-to-bot chains deeper than one hop. The existing delegation depth of 1
  stays; a delegated bot cannot delegate again.
- Sharing the web bot chat and a Telegram thread as one history. Telegram keeps
  its own session per bot in v1, like `/agent` does today.
- Department permissions. Departments do not gate reach or tools.
- Reordering departments by dragging; v1 uses creation order. (The record
  carries a `position` so this can be added later without a migration.)
- Editing the Agentry bot's instructions or tools. It is managed by the
  built-in definition; only chat and presence are available.
- Unifying the crowned bot with the existing Ask Agentry drawer. They share
  tools and knowledge of the bot model, but the drawer stays setup-first.

## Anti-goals

- A "team" that silently cuts a bot off from a colleague it could talk to
  yesterday.
- A relay that looks like a group chat: the other bot must not appear as a
  second speaker in the transcript.
- Reimplementing the turn engine or the subagent runtime for bots. The relay
  reuses the existing delegation path.
- Losing a user's bot chat because a department was renamed or deleted.
- A department row that can belong to another owner, or a relay target outside
  the caller's owner.

## What exists today

- A bot is a normal agent row with `metadata.kind = 'bot'` and a separate
  `bot_profiles` row (`src/bot-records.ts`, `src/agent-kind.ts`). Saved-agent
  listings filter bots out.
- A bot's chat is a `dm` room with exactly one member (`src/room-routing.ts`,
  `src/gateway/rooms.ts`). The web finds or creates it in
  `src/ui/bots/room-navigation.ts` and renders it with `BotRoom`.
- `mountRoomInstructions` (`src/mount-bot-social.ts`) currently tells the bot
  it is in a room with members, a responder mode and an `@everyone` mention.
  That is the source of "this room only has you and me".
- `BotProfile.contact_scope` is an optional allow-list of bot ids; `null`
  means every bot. It currently only gates handoff.
- Delegation already exists: `delegate_to_agent` starts a saved agent as a DSH
  subagent, shows a subagent card and routes child approvals to the parent
  (`src/delegate-catalog.ts`, `src/mount-delegate-tools.ts`,
  `src/delegate/presets.ts`, `src/gateway/session-setup.ts`). It is gated on
  `multi_agent.enabled` and the agent's `delegation` setting.
- `delegateActivation` hardcodes `delivery: 'parent'` and returns
  `{ childId, result? }`; `delegate_to_agent` returns the child id immediately
  and does not await the child.
- DSH's `startActivation` accepts `delivery: 'caller'`, does not notify the
  parent model, and returns `result: Promise<SubagentResult>` that settles when
  the child tears down (`packages/subagent/subagent/src/types.ts`;
  `workflow-ptc` already awaits it). `SubagentResult.output` is content blocks.
- `RoomTurns` stores only the final assistant text and any approval cards; the
  bot chat reducer keeps only assistant text. The bot chat has no tool or
  subagent cards.
- `delegatePresets.acquire(owner, agentId, sandbox)` is generic over an agent
  id; a bot's agent row works exactly like a saved agent's.
- Telegram commands are handled in `src/channels/runtime.ts`
  (`/start`, `/help`, `/new`, `/status`, `/agents`, `/agent`, `/pair`) and
  published with `setMyCommands`. `/agents` lists saved agents only.
- `mountBotSelfInstructions` runs for every bot session. The room roster and
  transcript section runs only when session metadata carries `room_id` and
  `bot_id`, so a Telegram bot session sees no contacts today.
- The built-in `agentry` assistant is defined in `src/builtin-agents.ts` with
  `multi_agent` and `delegation: any`, but its `AGENTRY_AGENT_TOOLS` has no bot
  organisation tools and its instructions do not describe departments or
  relays.
- `resolveDelegateTargets` lists saved agents plus `Agentry (Built in)`; bots
  are filtered out by `listSavedAgents`.
- The web already has the pieces to copy: `SectionHeader` is the folding
  chevron used by Projects/Recents; `EntityCard` and `MoreMenu` are used by
  cards elsewhere; `Composer` supports `ChatComposerTrigger` (the `/` menu).

## Approaches considered

### Departments: a record vs a label on each bot

- **Label on each bot** (OpenMausBot's `section` string): least schema work,
  but renaming rewrites every bot, empty departments cannot exist before their
  first bot, and order is ad hoc.
- **A first-class `bot_departments` record**: rename once, empty departments
  allowed, a stable id for folding and moving, and a place for `position`
  later. Chosen.

### Relay: delegation vs a new messenger vs rooms

- **Extend delegation** with a bot-only tool: the child runs with its own
  agent row, model, tools, apps and inherited sandbox; the subagent card shows
  its work; approvals already reach the parent; depth 1 is enforced. Chosen.
- **A new `bot_message` tool on top of the room turn engine**: duplicates
  session creation, queueing and streaming, and produces no card.
- **Reuse group rooms and route mentions as room turns**: that is the group
  chat being retired. Rejected.

### Relay delivery: synchronous vs OpenMausBot's async hand-off

OpenMausBot's `coordinate_bots` is asynchronous: it returns a receipt, the
caller ends its turn, the target runs on a work thread, and its result resumes
the caller as a new turn. That needs durable assignments and resumed turns.

Agentry's bot chat is one DSH turn with a simple final-text transcript, so v1
uses DSH's synchronous alternative:

- `delegateActivation` gains a `delivery` option (`'parent'` default, `'caller'`
  for bots).
- `delegate_to_bot` starts the child with `delivery: 'caller'` and **awaits**
  `activation.result`, then returns the child's `output` as the tool result.
- The lead bot's turn pauses while the target works, then answers with what it
  found. No second turn, no resume cursor, no assignment table.

Trade-offs recorded:

- Long work blocks the chat. The existing room turn timeout bounds it; if this
  bites, an async variant can be added later without changing the tool name.
- Parallel fan-out is not available in v1. One target per call; the lead can
  call again after the first result if it needs a second bot.
- The final answer is the lead bot's message, not the child's. That is what
  the DM transcript stores.

### Agentry as a contact: a seeded bot vs a virtual card

- **A per-owner bot copied from the built-in Agentry** (agent row +
  `bot_profiles` row, flagged `agentry_bot`): works with the existing DM room,
  can be a delegation target, and can be chatted with like any bot. Chosen.
- **A UI-only crowned card** that opens `/?agent=agentry`: pretty, but it is
  not a contact, has no DM room, and cannot be relayed into.
- **Special-case the built-in id as a room member**: `#sessionFor` creates a
  session with `agent_id: botId`, and `getBot` would have to fake a profile.
  More special cases, not fewer.

### Telegram: switch agent vs share the DM room

- **`/bot NAME` switches the channel binding to the bot's agent**, in its own
  Telegram thread. Reuses the existing binding path with no new delivery code.
  Chosen for v1.
- **Route channel messages into the bot's DM room**: shared history, but adds
  a channel→room adapter, room posting and reply plumbing. Its own job.

## The design

### 1. Department records

Add a first-class owner-scoped record:

```ts
export interface BotDepartment {
  id: string                 // dept_<uuid without dashes>
  object: 'bot_department'
  name: string               // 1..60 chars, unique per owner, case-insensitive
  position: number           // creation order; reserved for drag reordering
  created_at: number
  updated_at: number
}
```

- `BotProfile` gains `department_id: string | null` (absent reads as `null`).
- A bot belongs to zero or one department. `null` is the **Bots** section.
- Rename changes the record once; every bot follows.
- Delete moves its bots to `null` and deletes the record. The confirmation says
  how many bots will move; no bot or chat is deleted.
- Departments are scoped by owner. A foreign department id in a bot update is
  a 400, not a silent accept.
- A bot may be moved between departments from its card menu, its sidebar row
  menu, or its Profile page. Moving never changes reach.

### 2. Reach and contacts

- Reachable bots = the owner's bots, minus the caller, filtered by
  `contact_scope` when it is not `null`, **plus the Agentry bot always**.
- `contact_scope` keeps its wire meaning (`null` = every bot) but is presented
  in the UI as **Who this bot can ask**, with *Everyone* as the default.
  Selecting *Only some bots* switches to a multi-select of the owner's bots;
  Agentry is shown pinned and always reachable, not part of the selection.
- Departments do not restrict reach. A bot's prompt lists its own department
  first, then the remaining reachable bots, each with its department label.
  This is the "folders, not walls" rule.
- The department of a bot is part of its prompt context, so it can say where
  it is filed without treating that as a boundary.
- `resolveBotContacts` is a new helper (sibling of `delegate-catalog.ts`) that
  turns the owner's bots plus the caller's `contact_scope` into ordered
  `BotContact` entries: `{ id, name, handle, department, description, model,
  crowned }`. The crown is appended when it exists; if it does not, the caller
  does not fail — `GET /bots` and session setup ensure it.

### 3. The relay

**Tool.** Every bot session gets `delegate_to_bot` (and `find_bot` when there
are more than 20 reachable bots), independent of the bot's `multi_agent` or
`delegation` settings. It is mounted outside the existing saved-agent
delegation gate, but still uses the same preset lease and depth check.

- The tool takes `bot` (handle, exact label, unique name or id) and `task` (a
  complete, self-contained request).
- Resolution uses `resolveBotContacts`; unknown or ambiguous targets return the
  current contact labels.
- The tool starts the target with
  `delegatePresets.acquire(owner, target.id, sandbox)` and
  `delegateActivation(..., { delivery: 'caller' })`, then awaits the activation
  result.
- The result is mapped through the existing `textFromContent` and returned to
  the lead bot as `{ bot, name, answer }`; a non-`completed` stop reason also
  returns `stop_reason` and any text so the lead can explain it.
- The child shows in the existing subagent card; its approvals reach the parent
  chat. The chat does not need a second speaker.
- Labels are stable and unambiguous: `@wren — Wren (Research)` in the
  description; if two bots share a name, a short id keeps them distinct.
- The tool refuses at depth 1, exactly like `delegate_to_agent`.
- The target runs with its own grants; the caller cannot widen them.
- A preset lease is released when the activation result settles, exactly as
  `delegate_to_agent` does today.

**Prompt.** Replace the room/member wording in `mount-bot-social.ts` with bot
instructions that are mounted for every bot session, not only room turns:

```
You are Wren, a bot in the Research department.
Bots you can ask (by handle, your department first):
- @ember — Ember (Research): writes product briefs
- @sol — Sol (Engineering): builds prototypes
- @agentry — Agentry (Crowned): the most capable bot; ask it when you are stuck.
To hand a request to a bot, call delegate_to_bot with its handle and a complete
task. Wait for its answer, then tell the user what it found. Never answer as
another bot. Departments only say where a bot is filed; you can ask any bot
listed.
```

The DM transcript section stays (30 newest lines, data-only warning), but it
describes a 1:1 chat, not a room with members or responders. A Telegram bot
session gets the contact list too (it simply has no DM transcript section).

**Roster refresh.** `RoomTurns.#sessionFor` already refreshes a bot session
when the agent or social-prompt revision changes. Add `bot_roster_revision` to
its session metadata: a hash of the caller's own `department_id`, the ordered
reachable contacts (`id`, `department_id`, `name`, `handle`, `description`),
their department names and the crown's presence. It changes when a bot is
added, removed, renamed, moved between departments, or when `contact_scope`
changes, and triggers the existing `refreshSession` path. Telegram sessions
keep the roster they started with; `/bot` or `/new` starts a fresh one.

**@mention.** Do not put the mention hint in the system prompt: it changes per
turn and would force a session refresh for every message. `RoomTurns.#promptFor`
reads the newest user line, matches `@handle` and `@Name` against the caller's
current contacts, and prefixes a bracketed note to the prompt it sends:

```
[The user addressed @wren. Hand this request to Wren with delegate_to_bot and
answer with what Wren found. Do not answer on Wren's behalf.]
```

If the handle is not reachable, the note says so, so the bot answers honestly
instead of pretending. The prompt is the DSH turn's input, not a room
transcript line; the current bot stays the DM's only responder, and the stored
transcript never gains a line authored by Wren.

**Approvals during a relay.** With caller delivery the lead turn stays open.
If the target asks for approval, the existing approval card appears live on the
parent session (the bot chat already renders `requires_action`); the room
runner must not treat that pause as a finished turn. `#waitForTurn` writes the
approval lines immediately and keeps waiting until an idle arrives with no
pending approval, then stores the lead's final text. The approval wait uses a
longer timeout (30 minutes) and is restarted when a card appears; the normal
turn timeout stays 5 minutes.

**Web composer.** In a bot chat, the composer gains an `@` trigger listing the
current bot's reachable bots (Agentry first). Selecting a row inserts
`@handle `. It is only active in Bot mode, so email addresses in normal chats
are unaffected.

**Live feedback.** The bot chat currently keeps only assistant text. The room
reducer adds live-only activity lines from the lead session's
`delegate_to_bot` tool call (`@Wren is working…`, `@Wren answered`) and from a
child approval pause. They are not stored; the durable transcript gets the
lead's final answer.

### 4. Agentry, the crowned bot

**Identity and creation.** `ensureAgentryBot(store, owner, defaultModel)` finds
or creates a real bot:

- Agent row id `AGENTRY_BOT_ID = 'agentry_bot'` (stable, never generated), from
  a new `crownedAgentry(model)` builder next to `builtinAgents`.
- `AGENTRY_BOT_INSTRUCTIONS` is its own brief: the user's main bot and most
  capable assistant. It can do the work itself, and it can also set things up
  (projects, environments, agents, schedules) like the assistant. It is not
  the setup-only assistant.
- Same tool list as the built-in assistant (`AGENTRY_AGENT_TOOLS`) plus the
  bot organisation tools and the automatically mounted `delegate_to_bot`.
  `multi_agent` and `delegation: any` are on.
- Agent metadata `{ kind: 'bot', agentry_bot: '1', agentry_revision: '<n>' }`,
  `built_in: true` (managed like a built-in: broad host catalog, no learning,
  assistant-scoped app tools), but it is a bot, so `GET /agents` still filters
  it out.
- A `bot_profiles` row named **Agentry**, handle `agentry`, description from
  the definition, icon `sparkles`, blue, no department, `contact_scope: null`.

The creation writes the agent row directly (`store.agents.create` with the
fixed id) rather than `createSavedAgent`, so the id is stable and the
saved-agent limit cannot block the crown. It counts as one of the owner's bots
for `BOT_LIMIT` afterwards; user-created bots stop at the limit even if the
crown is the row that filled the last slot.

`GET /bots` ensures it exists and returns it first. `bot_new`, a bot chat and
session setup ensure it too. The bot wire carries `crowned: true` when
`metadata.agentry_bot` is set.

**Reserved identity.** Handle `agentry` is reserved for the crown:
`createBlankBot`, `evolveAgentToBot` and `updateBotProfile` reject it for any
other bot. If an older bot already holds `agentry` when the crown is first
created, `ensureAgentryBot` renames that bot to a free handle (e.g.
`agentry-2`) before creating the crown. Id `agentry_bot` is not generated by
the normal id path, so nothing else can take it.

**Protection.** The crown is read-only through both write surfaces:

- `DELETE /bots/{id}` answers 409/400 for the crown.
- `POST /bots/{id}/update` accepts only `presence` for the crown; name, handle,
  avatar, greeting, description, `department_id`, `contact_scope` and
  environment are rejected. The web renders those fields read-only with a
  one-line explanation.
- `POST /agents/{agentry_bot}` answers 409 `agent_crowned`; the service-level
  `updateSavedAgent` refuses the same id, so the bot's own `agent_update` tool
  cannot rewrite it either. The crown's self instructions omit the
  "change yourself with agent_update" line.
- `DELETE /agents/{id}` already refuses every bot row, including the crown.
- The crown's DM room, chat history and presence are not affected by the
  protection.

**Revision refresh.** When `AGENTRY_BOT_REVISION` differs from the stored
`agentry_revision`, the ensure step overwrites the agent row's instructions,
tools, `host_tools.allow`, `multi_agent`, `delegation` and `built_in` from
`crownedAgentry(defaultModel)`. It keeps the stored model, the bot profile,
department, presence, environment and DM room. The revision is bumped by hand
whenever `AGENTRY_BOT_INSTRUCTIONS`, `crownedAgentry` or `AGENTRY_AGENT_TOOLS`
changes.

**Role split.** The crowned bot is a working contact. The Ask Agentry drawer at
`/?agent=agentry` keeps the built-in setup-first assistant and its current
route. They share the Agentry tools and the bot-model guidance but have
different instructions. The drawer is not a bot and does not get
`delegate_to_bot` in v1.

**Reach.** It is always a target for every bot, regardless of
`contact_scope`, and it can itself call `delegate_to_bot` to any bot.

### 5. Web

**Sidebar (Bot mode).** `BotSidebarRoster` keeps the search box and Inbox,
then renders:

```
👑 Agentry
▾ Bots                 ← department_id === null, OpenMausBot's "Bots" section
   Pip
   Nova
▾ Strategy
   Wren
   Ember
▸ Engineering          ← folded
```

- The crown row is a normal selected row with a crown icon, always first.
- **Bots** and every department use `SectionHeader` (the same chevron as
  Recents/Projects). Folded state is remembered per browser in
  `localStorage`, keyed by department id, best-effort.
- A row keeps avatar, name, status subtitle and time. Each row gets a
  three-dot `MoreMenu`: Open chat, Edit details, Move to department, Pause /
  Resume, Delete. The Agentry row has no Move or Delete.
- A department header gets a three-dot menu: Rename, Delete (with the bot-count
  confirmation).
- The `+` menu offers New bot, New department, Make a bot from an agent, All
  bots.
- Empty departments show "No bots yet."; the Bots section is hidden when it
  is empty.
- Collapsed mode stays a flat avatar rail with Agentry first.

**Bots page `/bots`.** Group the cards the same way: Agentry crowned first as
its own square card, then **Bots**, then departments. `BotContactCard` gets a
three-dot menu (it replaces the lone cog) with the same actions, shows the
department in its footer, and a crown badge for Agentry.

**Bot details.** Profile gains a **Department** selector (*No department* plus
the departments) and the contact field becomes **Who this bot can ask**
(*Everyone* / *Only some bots* with a searchable multi-select; Agentry pinned
and always included). Agentry's fields are read-only with a one-line
explanation.

**Bot chat.** `BotRoom` becomes DM-only: no group members, responder mode,
`@everyone`, handoff or active-bot switching. `RoomHeader` keeps the bot's
name, presence, details and workspace/inbox panels. `room-reducer` drops the
group branches and adds the live relay lines. The composer gets the `@`
trigger described above.

**Evolution dialog.** The "Start a chat with this bot" step becomes "Open its
chat"; it still creates the DM and posts the greeting.

### 6. Telegram

- Extend the command regex in `src/channels/runtime.ts` with `bots` and `bot`.
- `/bots` lists the owner's bots (ensuring Agentry) as
  `Name — @handle (Department)`, with a crown for Agentry and its id for
  disambiguation.
- `/bot NAME` resolves by id, `@handle`, or a unique name, then switches the
  channel binding to that bot's agent id and clears the session, exactly like
  `/agent`. It replies with the bot's name and says the next message starts a
  new chat.
- `/help` and `setMyCommands` include `/bots` and `/bot`.
- `/agents` and `/agent` keep listing and switching saved agents only.
- v1: the Telegram thread is its own session; it does not post into the bot's
  web DM room. The bot's prompt still knows its department and contacts because
  the contact section is mounted for every bot session.

### 7. Built-in Agentry and the maker

**Agentry assistant.** Add bot tools and guidance:

- `bot_list` (bots, department, presence, whether crowned), `bot_department_list`,
  `bot_department_create`, `bot_department_rename`, `bot_department_delete`,
  `bot_move` (bot → department or none), `bot_set_presence`.
- Keep `bot_new`. Do not add room or handoff tools.
- Add these names to `AGENTRY_AGENT_TOOLS` and update
  `AGENTRY_AGENT_INSTRUCTIONS` with a short "Bots and departments" section:
  bots are contacts, departments are folders not walls, there is no group
  chat, an `@mention` in a bot chat makes that bot relay, Agentry itself is
  the crowned bot, and `agent_list` does not show bots.
- The crowned bot gets the same organisation tools through its copied allow
  list; the Ask Agentry assistant lists and organises bots but does not itself
  relay in v1.

**Maker.** `BOT_TOOL_NAMES` becomes `bot_update`, `bot_memory_seed`,
`bot_department_set`, `bot_contact_set`, `bot_chat_open`, `bot_schedule`.
Remove `bot_room_create`, `bot_room_add`, `bot_handoff`; `bot_chat_open` only
creates the DM and posts the greeting. Update the labels and the maker's
description. `bot_schedule` no longer takes a room:

- Input: `bot_id`, `title`, `prompt`, `timing`.
- The host resolves the bot's DM (find or create it) and stores its id in the
  scheduled session's `room_id` metadata, exactly as today.
- Each run still posts one assistant line into that DM through
  `deliverRoomScheduleResult`; the run does not set the bot's presence
  (`working`/`needs_you`), because it is not an interactive turn.

### 8. Removing group chat

- API: `createRoom` accepts only `kind: 'dm'` and exactly one member. The room
  routes drop `POST /rooms/{id}/handoff`; server-side mention routing
  (`resolveMentions`, `respondersFor`) is removed because a DM always has one
  responder and `@mention` is now a model instruction, not room routing. A
  queued line always runs the DM's bot. `Room` keeps its stored shape for
  legacy rows, but `listRooms`/`getRoom` return only DMs and the wire
  serializer emits only the DM fields the web reads. Existing stored group rows
  are not listed, not openable and not writable; their transcripts are left
  untouched. A later one-off cleanup may delete them.
- `removeBotFromRooms` only handles DMs; deleting a bot deletes its DM room and
  transcript through the existing bot delete flow.
- Web: remove the group path from `BotRoom`, `RoomHeader`, `room-reducer`,
  `NeedsYouPanel` and `bot-rows`; drop `handoffTargets` and the handoff
  controls. Update `src/server/allowlist.ts` to remove the handoff entry and
  add the department routes.
- The BFF allow-list gains `bot-departments` reads/writes and the bot
  department move (through `POST /bots/{id}/update`).

## API surface

New owner-scoped routes under `/v1`:

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/bot-departments` | List departments (creation order) |
| `POST` | `/bot-departments` | Create `{ name }` |
| `POST` | `/bot-departments/{id}` | Rename `{ name }` |
| `DELETE` | `/bot-departments/{id}` | Delete; its bots move to no department |

Changed:

- `GET /bots` ensures and returns the crowned Agentry first.
- `POST /bots/{id}/update` accepts `department_id` (string or `null`) for
  ordinary bots and rejects every field but `presence` for the crown.
- `DELETE /bots/{id}` refuses the Agentry bot.
- `POST /rooms` accepts only `kind: 'dm'`.
- `POST /rooms/{id}/handoff` is gone (404).
- `POST /agents/{agentry_bot}` answers 409 `agent_crowned`.

## Wire types

```ts
export interface BotDepartment {
  id: string
  object: 'bot_department'
  name: string
  position: number
  created_at: number
  updated_at: number
}

export interface BotProfile {
  // ... existing fields
  department_id?: string | null
  /** Derived from metadata.agentry_bot; read-only. */
  crowned?: boolean
}
```

The web `Bot` type mirrors this. `Room` narrows to `kind: 'dm'` on the wire and
drops the group-only fields; the web stops reading them.

## Data and migration

- `src/store/migrations/0019-bot-departments.sql`:

```sql
create table bot_departments (
  id text primary key,
  owner_id text not null references owners (id),
  body jsonb not null,
  created_at timestamptz not null,
  updated_at timestamptz not null
);
create index bot_departments_owner_idx on bot_departments (owner_id, created_at);
```

- `bot_departments` is added to `Store` as an `OwnedCollection<BotDepartment>`,
  to `guardStore`, and to the Postgres store via `plainTable` (extend its
  union).
- Uniqueness is checked in the service (case-insensitive, owner-scoped) to
  return a readable 400; the write is still owner-scoped by the collection.
- Existing bots have no `department_id`, so they appear under **Bots** with no
  data migration.
- `AGENTRY_BOT_ID` and `AGENTRY_BOT_REVISION` are constants in
  `src/builtin-agents.ts` (or a sibling); bump the revision when the crown's
  prompt, tools or definition changes.

## Edge cases

- **Two bots with the same name.** Delegate labels add a short id; the resolve
  helper accepts an exact label or a unique name/handle.
- **A bot asks a bot that was deleted or moved.** The target resolver returns
  `Unknown bot` with the current reachable labels; the caller answers honestly.
- **The Agentry bot is missing.** `GET /bots` and session setup ensure it; a
  relay target resolution also ensures it when a default model is available.
- **A department is deleted while a bot chat is open.** The bot's chat is
  unaffected; the sidebar moves it to **Bots** on the next roster refresh.
- **A new bot.** It has `department_id: null`, so it appears under **Bots**
  until the user moves it. The maker can set a department in the same flow.
- **`contact_scope` names a deleted bot.** It is filtered out of the reachable
  list; the stored id is ignored, and the settings screen drops it.
- **A group room row already stored.** It is not listed, not openable, and not
  writable; its transcript is left untouched.
- **Relay depth.** A delegated bot's `delegate_to_bot` call is refused with the
  same depth message as saved-agent delegation.
- **The target asks for approval.** The lead turn pauses without being stored;
  the approval card is written immediately and the turn continues after the
  answer.
- **The relay outlives the room turn.** It is cancelled with the lead turn at
  the 5-minute limit; the user sees the existing failed-turn notice. The
  approval wait is the one longer case.
- **A Telegram session has a stale contact list.** `/bot` or `/new` starts a
  fresh session and rereads contacts.

## Permissions and safety

- Every department read/write and every bot target is owner-scoped. A foreign
  department id or bot id is a 400/404, never a silent lookup.
- The relay starts the target with its own grants, apps and environment; the
  caller cannot change them. Child approvals reach the parent chat through the
  existing subagent approval path.
- The Agentry bot's agent row is readable but not writable through bot or agent
  routes; only the revision refresh writes it. Its DM is ordinary bot data.
- No new credential or token leaves the BFF; all calls go through the existing
  `/api/agentry/*` proxy and allow-list.
- Prompt text from bot names, descriptions and departments is treated as data,
  with the existing warning; it never widens tools or reach.

## Tests

**API**
- Department CRUD: create, duplicate name, rename, delete moves bots to `null`,
  owner scoping, position.
- Reach: self excluded, `contact_scope` narrowing, own department first, Agentry
  always included.
- `delegate_to_bot`: target resolution by handle/label/name/id, unknown or
  ambiguous target, depth refusal, preset acquisition, caller delivery,
  result text extraction, non-`completed` stop reason.
- @mention hint: known handle, unknown handle, no mention; contact changes
  produce a new `bot_roster_revision`; a mention alone does not.
- Agentry bot: ensure idempotent, fixed id, crowned wire flag, undeletable,
  update rejects every field but presence, `/agents/{id}` refused, revision
  refresh, handle collision repair, reachable regardless of `contact_scope`.
- Room: `createRoom` rejects group, handoff route 404, mention routing gone,
  group rows hidden.
- Schedule: `bot_schedule` without a room resolves/creates the DM and posts
  its result; presence unchanged.
- Telegram: `/bots` lists bots, `/bot` switches by name and handle, unpaired
  guidance, `setMyCommands`.

**Web**
- Sidebar: **Bots** section for no-department bots, department sections,
  chevron fold and persistence, crown first, three-dot actions, delete
  confirmation with bot count.
- Bots page: grouping, crown square card, three-dot menu, move to department.
- Bot details: department selector, *Who this bot can ask* control, Agentry
  read-only fields.
- Composer: `@` picker in a bot chat, insertion, normal chats unaffected.
- Bot chat: no group/handoff UI; a live `@Wren is working…` line; the relayed
  answer appears under the current bot; a child approval card appears without
  ending the turn.
- Evolution dialog wording.

**E2E** (when the live backend is available): create a department, move a bot,
mention another bot and see the relayed answer, open the crowned Agentry chat,
and `/bots`/`/bot` in the mock channel.

## Left to the builder

- The exact field list of `AGENTRY_BOT_INSTRUCTIONS` and how much of the
  setup-assistant brief it shares.
- The `@` trigger integration with astryx `ChatComposerTrigger` (cursor
  insertion and search ranking).
- The localStorage key shape for folded departments.
- The exact refresh diff for the Agentry bot (which fields are safe to
  overwrite; keep model, profile, presence and room).
- Whether live relay lines are one activity line per call or a small
  “Wren” group; v1 prefers one line per phase.
- The Bots page grouping: the design prefers headers for consistency with the
  sidebar.

## Open questions

None that change what gets built. Three later items, recorded so they are not
lost:

- Reordering departments by drag, and a department-level "pause all bots".
- Sharing a Telegram thread with the bot's web DM room.
- An asynchronous relay variant (OpenMausBot-style receipts and resumed turns)
  if long-running bot-to-bot work becomes common.
