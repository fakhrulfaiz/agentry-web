# One Agentry Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ask Agentry becomes the crowned Agentry bot: one chat in the drawer, Bot mode and channels, with files and page context.

**Architecture:** Room messages in the API learn `files` and `page` and pass them to the session turn. The web app's `BotRoom` gets a compact form that Shell hands to the Ask Agentry drawer. Channels post into the bot's room instead of a separate session.

**Tech Stack:** `@agentry/api` (TypeScript, DSH), Next.js, astryx, StyleX, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-24-one-agentry-design.md`

## Global Constraints

- No AI attribution in commits; work on `develop`; commit (as `fakhrulfaiz <fakhrulfaiz2003@gmail.com>`) and push only when the user says so.
- Shared web code imports nothing from `@/ui/bots`; only `Sidebar.tsx` and `Shell.tsx` may.
- Works on server and desktop. No explanatory copy in the UI. CHANGELOG in both repos; `openapi/agentry.yaml` for wire changes.
- **Anything shipped as "just for now" gets its follow-ups in `docs/backlog.md` in the same change** (user, 2026-12-24).

## Review Focus

- A message with files and no words is sent, stored, answered and shown.
- Files on a queued line stay with that line and are not merged into another one.
- A page title with brackets or line breaks cannot end the note early.
- The drawer on a page with its own `?session=` does not open that session as the bot's.
- A Telegram message sent while the bot is working is answered after that turn, once.

---

### Task 1: API, files and page on room messages

**Files:** `src/types.ts`, `src/room-routing.ts`, `src/room-page.ts` (new), `src/gateway/rooms.ts`, `src/room-turns.ts`, `src/room-direct.ts`, `src/gateway.ts`, `openapi/agentry.yaml`. Tests: `tests/gateway-rooms.spec.ts`, `tests/room-turns.spec.ts`, `tests/hand-over-coding.spec.ts`.

**Produces:** `RoomMessage.files?: RoomFile[]` (`{ id, name, media_type, bytes }`), `RoomMessage.page?: RoomPage` (`{ path, title? }`); `parsePage(value: unknown): RoomPage | undefined`, `pageNote(page: RoomPage | undefined): string`; `RoomTurnDeps.triggerTurn(sessionId, text, files?: readonly string[])`; `RoomDirectDeps.attach?(owner, sessionId, ids): Promise<AttachedFiles>`.

- [x] Failing tests: files-only message accepted and stored; unknown file 404; outside bot 400; page note cleaned; queued line with files gets its own turn; brain run names the files.
- [x] Implement, run the three specs and `pnpm typecheck`.

### Task 2: API, channels talk in the bot's chat

**Files:** `src/channels/runtime.ts`, `src/channels/bot-chat.ts` (new), `src/gateway.ts`, `src/agentry-bot.ts` (instructions, revision 5). Test: `tests/channels-bot-chat.spec.ts` (new).

**Produces:** `AgentsGateway.channelBot(owner, agentId): Promise<string | undefined>`, `newChannelBotChat(owner, botId)`, `channelBotMessage(owner, botId, text, onSession): Promise<string[]>`.

- [x] Failing tests: default binding posts into the crown's latest room and answers with the bot's lines; a plain agent keeps its session; `/new` makes a room.
- [x] Implement, run the spec and `pnpm typecheck`.

### Task 3: Web, files in bot chats

**Files:** `src/api/types.ts`, `src/api/client.ts` (`sendRoomMessage(id, text, extra?: { files?: UserFile[]; page?: RoomPage })`), `src/ui/bots/BotRoom.tsx`, `src/ui/bots/room-reducer.ts`. Tests: `tests/component/bot-room.spec.tsx`.

- [x] Failing test: a line with files shows them; sending with a file passes its id.
- [x] Implement, run the spec.

### Task 4: Web, the drawer is the bot

**Files:** `src/ui/bots/BotRoom.tsx` (`compact`), `src/ui/bots/AgentryDrawerChat.tsx` (new), `src/ui/shell/AskAgentryLauncher.tsx` (`Chat?: ComponentType<HelperChatProps>`), `src/ui/shell/page-context.ts` (new), `src/ui/shell/Shell.tsx`, `src/ui/chat/NewChat.tsx`. Tests: `tests/component/agentry-drawer-chat.spec.tsx` (new), `tests/component/ask-agentry-launcher.spec.tsx`.

- [x] Failing tests: with bots on the drawer opens the crown's latest room and sends the page; New chat makes a room; with bots off the old panel shows.
- [x] Implement, run the specs.

### Task 4b: Tools by place (added 2026-12-24 at the user's request)

**Files (API):** `Room.place`, `createRoom({ place })`, `ensureBotChat` (never an `app` chat), `agentryAt(agent, place)` in `src/agentry-bot.ts`, used by `resolveSessionAgent` and `refreshSessionAgent` through the session's `bot_place`. **Web:** `everyChat` / `botChats` / `openPrivateRoom(bot, rooms, place?)`.

- [x] Tests: the two tool sets, neither brief names a tool it lacks, a refresh keeps the place, the drawer and channels use their own chats.

### Task 5: Check it live, then record it

- [x] Both test suites and `test:no-bots`; a live drawer chat on this machine (separate instance, stand-in model; not tried: Telegram with a real account, Windows, e2e); CHANGELOG, AGENTS.md, backlog; one review of the whole change (by the author).
