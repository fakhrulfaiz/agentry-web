# Docs canvas (2026-12-15)

User's decision (2026-12-15): clicking Docs on Artifacts must open a real, blank, editable document (like claude.ai), not a prefilled prompt. You type in it; the chat beside it changes it through a tool and you watch the text arrive. Sheets follow later (Univer) with the same plumbing.

## Decisions (made by Claude)

- A doc is an **app of kind `doc`**: the same store as slides and pages (`show_app` log lines, `app_edits`, the apps listing, `read_app`, direct Publish, versions). Its `html` is a body fragment only: `h1-h4, p, ul, ol, li, blockquote, pre, code, strong, em, u, s, a[href], hr, br, table/thead/tbody/tr/th/td`. No `<script>`, `<style>`, event handlers, images in v1.
- Editor: **Tiptap** (MIT; `@tiptap/react`, `@tiptap/starter-kit`, table, link, placeholder extensions; exact versions). Tiptap parses into its schema, so anything outside the list above is dropped; that is the sanitiser for model- and person-written HTML. The doc renders in the canvas (not the locked frame) because it is editable.
- The agent writes docs with `show_app` (`kind: "doc"`, streamed live like slides) and changes parts with a new tool **`edit_app`** (`app_id`, `find`, `replace`, `replace_all?`): exact-text replacement on the current HTML, for any kind. Same guard as `show_app`: refused until `read_app` was called after a hand edit.
- The Docs tile creates a chat with **no model turn** (`api.createSession({ text: '', title: 'Untitled document', ... })`, which exists for coding runs), then creates a blank doc app in it, then opens `/c/<session>?app=<app_id>`. A new route creates the first version.
- Saving: debounced autosave (about 1.5 s after the last key) through the existing `PUT .../apps/{app_id}` (`base_updated_at`), a "Saved" / "Saving" / "Not saved" indicator; on 409 `app_changed` reload the latest. The editor is read-only while the agent is writing (live call) and shows the streamed text as it arrives.
- Export in v1: **Download** as Markdown (`.md`) and HTML (`.html`, `docStandalone()` with a simple page style), Publish through the existing dialog (standalone HTML). Word (`.docx`) is a follow-up, not v1.
- Out of scope: images, comments, tracked changes, multi-user editing, Word import.

## API (`~/code/dsh-agents-api`)

- [ ] `SHOW_APP_KINDS` gets `doc` (`src/mount-show-app.ts`, types, `openapi/agentry.yaml`); the tool description says: doc is a document (report, essay, notes, proposal): body HTML only, headings, paragraphs, lists, tables, no scripts or styles. Keep `tests/prompt-size.spec.ts` within budget (it was trimmed to pass; adjust descriptions, not the budget).
- [ ] `edit_app` tool: schema above; result `{ app_id, title, kind, html }` (the new full HTML, so the log and the web canvas see a new version exactly like a `show_app` result); errors: unknown app, `find` not found, `find` found more than once without `replace_all`. Uses the latest version (log merged with hand edits) and the same unread-edit guard as `show_app` (`read_app` first).
- [ ] `POST /v1/agents/sessions/{id}/apps` body `{ title, kind, html }` creates a hand-made app (new `app_<12 hex>`; stored as the first `app_edits` row) and answers `{ app_id, title, kind, updated_at }`; 400 on bad kind or empty title, 404 unknown session, 413 over the size limit. It then appears in the apps listing with `edited: true`. Check the listing and PUT work for an app that has no `show_app` line.
- [ ] Tests (route, tool, listing), `docs/changes/2026-12-15-docs-canvas.md`, CHANGELOG, OpenAPI. `pnpm typecheck`, full `vitest run --testTimeout=30000`. Commit.

## Web (`~/code/agentry-web`)

- [ ] Add the Tiptap packages (exact versions, MIT); AGENTS.md note on the licence check.
- [ ] `src/chat/doc.ts`: `AppKind` gets `doc` (`mini-app.ts`, `canvas.ts`); `docToMarkdown(html)`, `docStandalone(html, title)`, `blankDoc()`; unit tests. `edit_app` completed calls count as versions in `canvasGroups` (result carries `html`).
- [ ] `src/ui/preview/DocEditor.tsx`: Tiptap editor with a slim toolbar (paragraph/heading levels, bold, italic, underline, link, bullet and numbered list, quote, code block, table insert, undo, redo), autosave and status, read-only while live, streamed content while live. `CanvasView` renders it for kind `doc` instead of the frame: Preview/Code, device widths and Edit/Save hide; Download offers Markdown and HTML; Publish, version arrows and Refresh stay.
- [ ] Docs tile on Artifacts: `ArtifactsPage.tsx` makes the session and the blank doc and navigates (disabled while working, an error shows inline); remove the Coming soon state for Docs only (Data stays Coming soon). New route in `src/api/client.ts` (`createSessionApp`) and the BFF allow-list. Chat card, Artifacts list, filter chips and thumbnails treat `doc` as Docs (thumbnail: `docStandalone` in `AppThumb`).
- [ ] Tests: editor loads HTML and saving sends the edited HTML; Docs tile creates the session then the doc then navigates; Markdown export; read-only while live. CHANGELOG, `pnpm typecheck`, `pnpm test`. Commit.

## Check afterwards (me, in a browser)

Click Docs, type, reload (persists), ask the chat to write a proposal (streams in), ask "make the intro shorter" (`edit_app`), publish, download Markdown.
