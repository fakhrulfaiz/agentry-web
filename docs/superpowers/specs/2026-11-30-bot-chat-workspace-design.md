# Bot chat workspace — design (2026-11-30)

## Problem

The bots layer works, but its screens do not look like the rest of Agentry. The
room transcript is a stack of plain rows inside a generic `Layout`, the
contacts and rooms page repeats headings and counts, and `BotSettings` puts
six unrelated fields plus routines into one tall modal. The sidebar calls the
two modes "Agentry" and "Bots", which suggests a second product.

OpenMausBot is an **idea source only**: its design rules and component
structure inform the layout, but no code, assets, fonts, marks or colours are
copied. We cannot view its screenshots in this session; the written design
rules and source were used instead.

## Decisions

- The product stays **Agentry**. The shell switch is **Chat | Bot** (singular),
  never "Agentry | Bots". The Agentry wordmark stays in the shell header; the
  Bot-mode sidebar heading is not renamed to a product name. The collapse
  control is the first header control, immediately before the wordmark; Expand
  uses the same top-left slot when closed. Chat | Bot sits at the open header's
  right edge and is hidden while collapsed.
- Internal URLs stay `/bots` and `/bots/rooms/{id}`; the user-visible label is
  "Bot". Changing paths is out of scope.
- This is **presentation only**. Queueing, `@everyone`, handoff, learning,
  approvals, presence and the API contract do not change.
- Astryx has chat components. Use them rather than hand-rolling chat UI:
  `ChatLayout`, `ChatMessageList`, `ChatMessage`, `ChatMessageBubble`,
  `ChatMessageMetadata`, `ChatComposer`/`ChatComposerInput`.

## Layout

### Sidebar (`src/ui/shell/Sidebar.tsx`)

- `SegmentedControl` items become `Chat` and `Bot`. Collapsed mode's icon
  button toggles with labels "Switch to Chat" / "Switch to Bot".
- In Bot mode the sidebar's main content becomes a roster, using
  `SideNavSection` + `SideNavItem` with `AgentAvatar` icons:
  - **Bots**: one row per contact, showing its handle and a small status mark
    (available / working / needs you / paused). Clicking a row opens a private
    room, reusing the existing "find or create DM" logic from `BotsPage`.
  - **Rooms**: one row per room, with the room title and a status mark; the
    selected row is the open room.
  - **Needs you** stays where it is, below the roster.
- A small `useBotRoster()` hook (under `src/ui/bots/`) loads bots/rooms/status
  once and is used by both the sidebar and `/bots`, so both agree without two
  independent contracts. Failed loads keep the existing inline error; a signed
  out response goes to `/login`.
- Collapsed Bot mode shows the same roster as icon-only rows; no text-only
  guidance paragraph.

### Launcher (`/bots`)

- One quiet heading: "Bot" with the line "Talk to a bot, or open a room you
  share." No repeated "Contacts"/"Rooms" headings with counts in the header.
- Two `SideNavSection`-like groups using existing `EntityCard` compact rows:
  "Your bots" (avatar, name, `@handle`, one-line status, **Talk to** action,
  settings icon) and "Rooms" (title, members/status, link). This stays the
  Agentry card/list pattern already used by Agents, Sandboxes and Scheduled.
- Empty states are one line plus one action; errors use the existing `Banner`.

### Room (`/bots/rooms/{id}`)

- Replace the plain row transcript with astryx chat components:
  `ChatLayout` for the scrolling area and docked composer, `ChatMessageList`
  for the transcript, and one `ChatMessage` + `ChatMessageBubble` per line.
  Bot lines carry `avatar`, a speaker name and optional metadata; consecutive
  lines from the same speaker use the `group` prop. Owner lines align right.
- Keep `Markdown` inside bubbles, `ApprovalCard` inline in the transcript, and
  queued/activity lines as `ChatSystemMessage`-style entries (no fake bubble).
- Keep the existing Agentry `Composer` (it is already built on astryx
  `ChatComposer`) so attachments, slash commands, Stop and focus behaviour are
  unchanged. It docks in `ChatLayout`'s `composer` slot.
- Header: room title, a compact responder/status pill (status text and queued
  count on one line), **Hand off to…** dropdown and **Stop** while busy. No
  long explanatory sentence under the title; group addressing guidance moves
  into the composer's placeholder/status.
- Refresh timers and session/item reconciliation stay exactly as they are.

### Dialogs

- `BotSettings`: a right-hand `Drawer`, not a tall `FormDialog`. Sections use
  `SettingList`/`SettingRow`: **Identity** (avatar, handle, greeting), **In
  rooms** (social prompt, contact scope, presence), **Routines**. The current
  inline validation, conditional `presence` write and icon/colour contract stay.
- `EvolutionDialog`: one small `FormDialog` titled "Make a bot from
  <agent>". A one-line summary ("A separate bot; the source agent is not
  changed.") followed by the optional steps as a plain `CheckboxInput` list.
  No nested headings or repeated explanations; action "Make bot".
- Stop confirmation stays a `FormDialog` with a title, one note and one
  destructive action.

## Visual rules

- Agentry/astryx tokens only; no raw hex, px, `className` or inline `style`
  for new work. StyleX is layout glue only. No new CSS framework.
- Bot icons keep using the existing `AvatarPicker`/`AgentAvatar` contract.
- Every view handles loading, empty, error, long text, narrow width, keyboard
  focus and reduced motion. Existing `use-reduced-motion` and `Entrance`
  helpers apply where relevant; astryx handles dialog focus and Escape.
- Sentence case, plain words, singular "Bot"; no Anthropic names, marks or
  colours, and no OpenMausBot assets.

## Tests (TDD, red before green)

- Update `tests/component/sidebar.spec.tsx`: Chat | Bot labels and header order,
  roster rows and selected room, no mode switch in the collapsed rail.
- Update `tests/component/bots-page.spec.tsx`: launcher heading/groups, Talk to
  creates/reuses a DM, status/empty/error states.
- Update `tests/component/bot-room.spec.tsx`: message bubbles with names and
  grouping, system lines, inline approvals, composer/Stop, no duplicate live
  reply.
- Update `tests/component/evolution-dialog.spec.tsx` and add settings-drawer
  coverage: sections present, validation inline, presence untouched when not
  changed, routines stay reachable.
- Run focused Vitest files plus `pnpm typecheck`; no full API suite as a
  routine gate. Update `CHANGELOG.md` with a dated bullet.

## Out of scope

- API changes, route moves, remote-channel bots (Telegram/Electron), public
  sharing, richer icon uploads, team hierarchy, and any change to learning or
  queue semantics.
