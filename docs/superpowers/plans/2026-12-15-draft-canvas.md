# Docs and Sheets open as a draft, not a chat (2026-12-15)

User's decision (2026-12-15): clicking Docs or Sheets on Artifacts must **not** create a chat ("Untitled document", "Untitled spreadsheet"). A click is not a new chat; the chat should exist only after the person does something in there.

## Decisions (made by Claude)

- The tiles go to `/?create=doc` and `/?create=sheet` (like the Slides and Website forms). The new-chat page shows a **draft canvas**: the real `DocEditor` / `SheetEditor` on blank content, full width, with the normal composer under it ("Ask Agentry to write it", no explanatory copy). No session, no app, no API write exists yet; nothing appears in the sidebar.
- The draft becomes a chat on the **first real action**:
  1. the person changes the content (first real edit, not mount; same baseline rule as the editors), or
  2. the person sends a message in the composer.
  Then, in this order: `createSession({ text: '', title, model, ... })` (no turn), `createSessionApp(sessionId, { title, kind, html })` with the current content, then if there was a message send it as the first turn (so the model's per-turn note already lists the doc), then `router.replace('/c/<id>?app=<appId>')`. The editor must keep focus and the caret across the switch if reasonably possible (if it cannot, say so in the report). A failure shows a Banner on the draft and keeps the content (nothing lost, retry possible).
- **Title of the chat**: never "Untitled document" / "Untitled spreadsheet". Use the first message if one was sent, else the first line of text (for a doc: the first heading or paragraph, trimmed to 60 characters; for a sheet: the first non-empty cell text), else (an edit with no text yet, e.g. only formatting) wait until there is text before creating the session. The canvas title for a doc/sheet app follows the same rule, falling back to "Untitled document" / "Untitled spreadsheet" only for the app title.
- Leaving the draft page without doing anything leaves nothing behind. Reload on `/?create=doc` shows a fresh blank draft.
- Remove the old flow completely: the tile no longer calls `createSession`/`createSessionApp`; dead code and tests go.
- The Data tile stays "Coming soon".

## Web (`~/code/agentry-web`)

- [ ] `ArtifactsPage.tsx`: Docs and Sheets tiles navigate to `/?create=doc|sheet` (no API calls, no busy/error state); `src/artifacts/create.ts` knows the two draft kinds (`isDraftKind`, `draftHref`).
- [ ] `src/ui/chat/DraftCanvas.tsx` (used by `NewChat.tsx` for `?create=doc|sheet`): editor + composer, the promotion sequence above (one function, `promoteDraft`, in `src/artifacts/draft.ts`, unit-tested with a mocked API: order of calls, title rule, failure keeps content, double-trigger creates only one session), Banner on failure.
- [ ] Tests: clicking the tiles makes no API call; first edit creates exactly one session and one app and navigates; sending a message first creates them then sends the turn; no title ever equals "Untitled ..." for the chat; reload/leave creates nothing. CHANGELOG. `pnpm typecheck`, `pnpm test`. Commit.

## Check afterwards (me, in a browser)

Click Docs, look at the sidebar (nothing new), wait, reload (still nothing), type a line (a chat named after it appears and the split opens), and separately: click Sheets, send "make a budget" without typing in the grid (chat named after the message, the sheet is filled by the agent).
