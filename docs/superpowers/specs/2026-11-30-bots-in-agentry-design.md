# Bots in Agentry — design

Date: 2026-11-30
Status: approved 2026-11-30

## Intent

Agentry today is a set of tools around one assistant: chat, agents, sandboxes, skills, connectors. The user wants a second, social layer on top of it: **bots as contacts**, with 1:1 chats and group rooms where several bots take part. A bot starts life as a *separate* entity evolved from an existing saved agent by an internal maker agent (the same family as the built-in `agentry` assistant). The source agent keeps its own identity and does not silently appear in the bots layer; bots do not clutter `/agents`.

The maker "gives the bot life": it copies the agent's prompt/tools/apps into the new bot, writes a social layer on top of that prompt when the original SOUL is stiff or static, and optionally performs other evolution steps chosen by the user. Every step is optional; the user picks them in the conversation. A bot then has its own memory and evolves independently of the source agent.

Why: the user wants OpenMausBot's "every chat is a real agent" feel, hosted and personal for now, with the DeepSeek harness, Agentry's agents/sandboxes/connectors/learning engine underneath, without giving up the existing product. Telegram and an Electron client may come later, so the engine should not depend on this web app.

## Goals

- A sidebar switch between the current Agentry view and a new Bots view, inside this web app (no separate web app in v1).
- Bots listed as contacts; 1:1 rooms (you + one bot) and group rooms (you + several bots).
- An "Evolve to bot" action on a saved agent, run by an internal maker agent, with an optional menu of evolution steps.
- Each bot has its own prompt (copied from the agent), tools/apps, memory, and social layer; the source agent is unchanged.
- Room turns routed by explicit address (DM or `@name` in a group), with a lead/fallback default per room, and a follow-up queue so a bot never answers words it never saw.
- Reuse the Agentry API's sessions, streaming, approvals, jobs and learning engine; do not fork the DeepSeek harness.

## Non-goals

- Telegram, Electron, public/shared bots, multi-user accounts, bot marketplace.
- Editing or replacing the DeepSeek harness's own system prompt.
- Making every saved agent a bot, or making bots appear in `/agents`.
- A separate web application (the API can serve a future one).
- A learned router that chooses a responder by model call in v1; explicit routing is enough.

## Anti-goals

- A bot whose "social" behaviour comes at the cost of the copied agent's capabilities or the harness's tool guidance.
- Bots talking over each other: unsolicited parallel replies to one line, or a bot responding to text that was queued while it was still working and that it never saw. An explicit `@everyone` may wake all members, but in sequence, one turn at a time.
- A new memory silo that bypasses the existing per-owner learning rules and approvals.

## Constraints and facts from the code

- Web: `src/ui/shell/Sidebar.tsx` declares the nav lists; `app/(app)/layout.tsx` guards all signed-in pages; `src/api/client.ts` / `src/server/allowlist.ts` define the BFF boundary; `useConversation` and the chat components in `src/ui/chat/` are the reusable chat primitives, but they are coupled to one session id. `AskAgentryPanel.tsx` is the existing precedent for reusing them in a different container.
- API: one session resolves exactly one agent (`src/gateway/session-create.ts`), with one projector and approval/job maps keyed by session id (`src/session-registry.ts`, `src/approvals/approval-bridge.ts`, `src/jobs.ts`). Multiple agents cannot be added to a running DSH session.
- Agent instructions are mounted as named, ordered system-prompt sections (`src/mount-instructions.ts`: identity 9, instructions 10, workspace guidance 11; notes 12). Extra sections are additive; this is how the social layer will be mounted without touching harness sections.
- Learning/memory is per `(owner, agent_id)` (`src/learning-settings.ts`, `src/gateway/learning.ts`, `src/mount-agent-notes.ts`); `agent_notes.agent_id` has a foreign key to `agents(id)` (migration `0010-agent-memory.sql`). Learning tools are mounted only for non-built-in saved agents (`src/agent-setup.ts`).
- Built-ins are code-defined and read-only (`src/builtin-agents.ts`); new model-facing tools follow the registration + `tools/pre-execute` approval pattern (`src/mount-agent-tools.ts`, `src/mount-agentry-tools.ts`). New HTTP routes require an OpenAPI entry (`openapi/agentry.yaml`) and owner-scoped 404s.
- OpenMausBot provides the room concepts worth porting: responder precedence and ambiguity refusal (`shared/room-mentions.ts`, `server/room-routing-members.ts`), durable follow-up queue with append-before-turn ordering (`server/channel-queue.ts`, `server/admission.ts`), a bounded transcript window (`server/host/room-transcript.ts`, 30 lines), one-turn-per-member lock (`server/room-member-lock.ts`), and the roster/bulletin/`@you` prompt shape. Its provider/session/SQLite/UI machinery should not be ported.

## Approaches considered

1. **Separate web app.** Clean product boundary, but duplicates sign-in, session secret, CSRF, proxy allow-list and stream plumbing before the first room works. Rejected for v1; the API keeps the engine portable so a client can be added later.
2. **A new mode inside Agentry web (chosen).** Same shell and auth, a switch in the sidebar between the Agentry view and the Bots view. Room logic lives in the Agentry API; the web client is a new area under `/bots`. Cheapest path to a usable product, and Telegram/Electron later re-use the same API.
3. **Port OpenMausBot's server wholesale.** Its room engine already works, but it is bound to its own providers, sessions, SQLite and Telegram-shaped UI; rebinding it to Agentry is most of the work anyway. Only its room rules are worth taking.

## Decisions (the design)

### Where it lives and how you get there

- Routes under `app/(app)/bots/`: `/bots` (bots and rooms), `/bots/rooms/[id]` (one room). The `(app)` layout keeps the auth guard and shell.
- `Sidebar.tsx` derives the mode from the URL prefix (`/bots` = Bots) and swaps the nav lists and scrollable content; it keeps the footer, user menu and collapse state. A segmented switch in the sidebar header toggles between **Agentry** and **Bots** by navigating to `/` or `/bots`. Mode survives in the URL; no extra client context.
- The floating Ask Agentry launcher is hidden in the Bots area: the maker is reached from bot flows instead.
- Bots are reachable only from the Bots area. `/agents` lists saved agents only.

### The bot entity and "evolving"

- A bot is a **separate entity with its own id, lifecycle, prompt, memory and social layer**. It is *not* an alias of the agent it came from, and the source agent is not modified. The UI records `evolved_from` as provenance.
- Storage call: bots live as their own rows in the API's existing agent collection, marked as `bot` (a shared kind predicate, e.g. `metadata.kind = 'bot'`), with a `bot_profiles` record for the social layer and room-facing details. This is a storage choice, not a mode on an agent: the bot has its own id and can diverge freely. It inherits sessions, streaming, app grants and learning without duplicating their storage, at the cost of one systematic rule: **every agent listing and picker filters bots out** (web `/agents`, delegate picker, `agent_*` tools, library). The builder should centralize that predicate in one helper and use it at every listing boundary.
- **Every bot is a contact.** It gets a contact card in the Bots area: display name (copied from the agent at evolution, then independently editable), one-line job description, icon + colour avatar (reusing `src/agents/avatar.ts` / `AgentAvatar`), a mention handle (derived from the name, editable, unique among the owner's bots), a greeting, and presence/status (available, working, needs you, paused). A contact card's **Talk to** action opens the 1:1 room. Agentry already supports the identity half — agents have names, descriptions and `metadata.icon`/`metadata.color` with a rendered avatar, and the prompt tells the bot its name (`agentIdentityLine`) — but there is no contact object, handle, greeting or presence today; those are new bot-profile fields.
- Evolution starts from **Evolve to bot** on an agent card / editor. It opens a maker conversation seeded with the source agent id. The maker proposes a plan of optional steps; the user ticks them, then the maker executes them behind approval cards.
- Optional steps (all independent):
  1. Copy the agent's prompt, tools/apps, model and other settings into the new bot (always on; it is what "evolved from" means).
  2. Write a social layer (persona, how it speaks in rooms, greeting) when the source SOUL is static. The maker proposes text; it is stored in `bot_profiles.social_prompt`, bounded in length, and shown in the bot's settings. The original prompt is never rewritten.
  3. Seed the bot's memory from approved notes/skills of the source agent (a copy, not a live link).
  4. Create a room with the bot and send the greeting.
  5. Add the bot to an existing room.
  6. Set up a proactive schedule for the bot, using the existing schedule machinery and delivering into a room (later slice if the room-turn plumbing is not yet available; the design reserves the step).
- The maker is an internal built-in-style agent. Its tools are separate (`bot_create`, `bot_update`, `bot_social`, `bot_memory_seed`, `bot_room_add`, `bot_schedule`), mounted only for the maker, with the same `tools/pre-execute` approval pattern as `agent_*`/`project_*`. It can only operate on the caller's own agents and bots. Model-generated text never becomes harness instructions directly: it is stored as profile data and mounted by our code as one extra system-prompt section, after the copied instructions and workspace guidance.

### Rooms and turns

- New API entities: `rooms` (id, owner, kind `dm|group`, name, responder mode, lead bot, timestamps) and `room_members` (room id, bot id). The human is the authenticated owner, not a member row — matching OpenMausBot's model. `room_messages` stores every line with author (`you` or bot id), kind (`text`, `activity`, `approval`, `system`), body, time, and the session id of the bot turn that produced it.
- DM: one bot member, addressed directly. Group: **one bot answers a normal message** — an `@Name` mention (ambiguity refused) or the room's lead/fallback. `@everyone` wakes all members **in sequence**, one turn at a time, never in parallel. Default for a new group is mentions-only, so bots do not chatter.
- A bot turn uses one Agentry session per `(room, bot)` pair, created/resumed through the existing session path with the bot as its agent. **Environments are separate for now**: each bot session uses the environment inherited from its source agent. Several agents can point at the same environment, but bots have no awareness of what another bot did there — no shared-workspace coordination in v1.
- The turn's system prompt adds a room section: room name, roster, `@you` rules, bulletin/instructions, and the bounded transcript window. The social layer section is mounted from the bot profile; the copied prompt stays intact; harness sections are untouched.
- Bot replies, tool activity and approval cards are appended to `room_messages` with the bot id and session id. The web renders them with the existing `Message`/`Markdown`/`ToolCard`/`ApprovalCard` pieces; approvals are answered on the bot's session.
- While a bot is working, new lines are queued (durable in the API) and appended to the room *before* the next turn, so the bot sees them; they are not shown as if already answered. **The whole room is serialized in v1** — only one bot turn at a time, with a single room-wide queue. **Stop cancels only the current turn; queued lines stay queued** and are seen by the next turn. A bounded coalescing window applies to queued lines.
- The web room view keeps one live session stream (the current responder) using `useConversation` in a room-specific container, following `AskAgentryPanel`'s precedent; the stored room transcript is loaded once and updated from the stream plus room events. `Composer` is reused for input; its session-specific settings are hidden in rooms.
- Bots inherit the source agent's learning settings; **room turns feed the existing learning engine with the normal review flow**. The maker can optionally enable learning as an evolution step. **Edits to a bot's prompt or social layer apply from the next turn/session**, not retroactively to an in-flight one.

### Contacts, delegation and handoff

- The Bots area has one owner-wide roster of your bots. By default every bot can address any other bot in a room. A bot's **contact scope** can be narrowed at evolution or in its settings (an explicit allow-list); **room membership is the hard boundary** — a bot cannot hand off to someone who is not in the room.
- Three different kinds of bot-to-bot work stay distinct:
  1. **Delegate / subagent** — the existing saved-agent delegation: a child session does work in the background and shows in a card; the parent remains the responder. Depth is 1; a child cannot present approval cards to the user.
  2. **Mention / reply** — `@Name` in a room wakes another bot for one turn, using the routing rules above.
  3. **Handoff / transfer** — an explicit "hand this to @Name" makes the target bot the active responder for that room **for all following messages**, until another handoff or the user takes control back. It receives a bounded transcript plus a handoff note, a visible transfer line is appended, and the original bot stops answering meanwhile.
- A handoff never widens permissions or lets one bot impersonate another: approvals still belong to the acting bot's session and the human owner, and the target must be inside both the room and the source bot's contact scope. Presence shows which bot is active.
- Left to the builder: exact handoff payload, whether a bot can hand back on its own, and the UI for editing contact scope.

### Prompt safety

```
harness persona + tool guidance     (DeepSeek / Agentry, untouched)
agent identity                      (copied name, adapted as "<bot>, a bot in Agentry")
original SOUL.md / agent.instructions (copied verbatim)
workspace guidance                  (untouched)
bot social layer                    (new additive section, from bot_profiles.social_prompt)
learned notes                       (bot's own memory, existing mount)
```

No interception, replacement or rewriting of the harness prompt. The only new thing is the social section, registered through `ctx.systemPrompt.section` with a distinct name and an order after the existing sections. Anything the maker writes is data the user can read and edit in the bot's settings.

### Boundaries and safety

- All new HTTP endpoints are owner-scoped; other owners' bots/rooms look like 404. Bots inherit the agent's app grants and cannot gain more at creation.
- The BFF allow-list gets rules for the new paths; browser code never sees an Agentry token. New state-changing routes use the existing CSRF path (`PUT`/`PATCH` are not currently in the state-changing set — use `POST`/`DELETE` or extend that set deliberately).
- Room transcript windows are bounded (start with 30 lines, matching OpenMausBot's queue coalescing cap). Long tool output is trimmed as it is in sessions today.
- Approval cards in rooms must identify the acting bot; answering one targets that bot's session.

## Resolved questions (design review, 2026-11-30)

- **Group answering:** one bot per message; `@everyone` is explicit and sequential (user confirmed). The anti-goal is unsolicited parallel replies, not an asked-for round table.
- **Environment:** separate per bot for now; agents may share the same environment by configuration, but bots have no awareness of each other's work there (user confirmed).
- **Room serialization:** v1 allows only one bot turn at a time in a room, with one queue and one live stream.
- **Stop:** cancels only the in-flight turn; queued lines remain and feed the next turn.
- **Edits:** bot prompt/social changes apply from the next turn, not to an in-flight session.
- **Learning:** inherited from the source agent; room turns use the existing reviewed learning engine. The maker can turn it on as an optional step.

## What is left to the builder

- Exact schema, migrations and route paths for bots, bot profiles, rooms, members and messages; the shared "is bot" predicate and where it is applied.
- Whether a `(room, bot)` session is kept for the room's lifetime or recreated per turn, and the exact replay/append ordering of queued lines.
- Exact component decomposition in `src/ui/bots/`, the room container's event model, and how much of `useConversation` can be reused without changing it.
- The maker's tool schemas, approval wording, and the optional-step conversation flow.
- Prompt wording for the room/social sections and the exact system-prompt order value.
- The proactive schedule step's transport into a room, and whether it ships in the first slice or immediately after it.
- Test layers and the CHANGELOG entries in both repos; mock API routes for web tests/e2e.

## Size

Project-sized, not a small change: API entities + routes + OpenAPI + room turn engine + maker tools, and a new web area with sidebar switch, rooms UI and bot settings. Expect several implementation tasks in both repos, with a first usable slice (bots, DM and group rooms with mentions, maker with the core optional steps) before proactive schedules and Telegram-shaped extras.
