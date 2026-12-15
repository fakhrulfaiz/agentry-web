# Canvas click-to-edit (stage B) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans.

**Goal:** Click text in a slide or page in the canvas, type, save; the agent knows and builds on the edit.

**Spec:** `docs/superpowers/specs/2026-12-15-live-canvas-design.md` (stage B).

## Global Constraints

- Frame sandbox and CSP unchanged. API-first, owner-scoped. UI from astryx, no explanatory copy, no bot imports.
- Commits as `fakhrulfaiz <fakhrulfaiz2003@gmail.com>`, no AI attribution, own files by path. CHANGELOG bullets dated 2026-12-15. Minimal tests.

## Decisions

- Only text is editable. Saved edits change the **source** HTML, never the frame's rendered DOM.
- Edit mode renders the source with its `<script>` elements removed and animations/transitions forced to their end state, so frame text nodes match source text nodes. The frame reports `{index, text}` changes; the parent applies them to a `DOMParser` copy of the source. Text built by the app's own scripts is not editable.
- A save is a new version, stored in the database: the listing, canvas and agent all treat the newest of (last `show_app` call, last edit) as current.

## Review Focus

1. Text typed with `<`, `&` or pasted rich content is saved as plain text, never as markup.
2. Saving on top of a newer version (the agent changed it meanwhile) answers 409 and keeps the person's text on screen.
3. A fragment stays a fragment and a full document keeps its doctype, `<style>` and `<script>` after saving.
4. The agent tries to replace an app with an edit it has not read: the call fails and names `read_app`.
5. Another owner's session: 404.

### Task 1: API (`~/code/dsh-agents-api`)

- [ ] Migration and store for app edits (owner, session_id, app_id, title, kind, html, created_at), deleted with the session.
- [ ] `PUT /v1/agents/sessions/{id}/apps/{app_id}` `{ html, base_updated_at }` → the app as `GET .../apps` returns it; 404 unknown app; 409 `app_changed` when `base_updated_at` is not current; 413 over `SHOW_APP_HTML_MAX`.
- [ ] `GET .../apps` returns the current version and `edited: boolean`.
- [ ] Tool `read_app { app_id }` → `{ app_id, title, kind, html }` of the current version, in the same tool group as `show_app`.
- [ ] `show_app` replacing an app that has an unread edit fails: `The person edited this app. Call read_app first, then change that HTML.` If DSH or the API has a hook that adds context to the next turn (DSH `additionalContexts`, the API's instruction mounts), also add one line there naming the edited app.
- [ ] OpenAPI, docs/changes note, tests for Review Focus 2, 4, 5; typecheck; full `vitest run --testTimeout=30000`; commit.

### Task 2: Web (`~/code/agentry-web`)

- [ ] `src/chat/app-edit.ts`: `editableSource(html): string` and `applyTextEdits(html, changes: {index:number; text:string}[]): string`, both numbering text nodes the same way (skip script, style, whitespace-only).
- [ ] `public/app-frame.html` edit mode: text becomes `contenteditable="plaintext-only"`; posts changes on request. `AppFrame` gains `edit` and `onChanges`.
- [ ] `CanvasView` header: Edit; while editing Save and Cancel (Present, Download, Publish hidden). Disabled while a turn runs. Saved version shows at once and survives reload; 409 shows an error banner and keeps the text. Artifacts thumbnails use the current version (already from `GET .../apps`).
- [ ] BFF allow-list and CSRF for the PUT.
- [ ] Tests for Review Focus 1 and 3; typecheck; `pnpm test`; commit.
