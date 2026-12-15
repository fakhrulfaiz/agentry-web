# Live canvas (stage A) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use checkbox syntax.

**Goal:** Websites and slides appear in a panel beside the chat while the model writes them.

**Architecture:** The API forwards the partial arguments of `show_app` calls as a live-only event. The web keeps them outside the item list, parses the cut-off JSON and writes the HTML into the locked frame as it arrives.

**Tech Stack:** DSH `agent/assistant-stream`, Next.js, astryx, StyleX, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-15-live-canvas-design.md`

## Global Constraints

- Frame stays `sandbox="allow-scripts"` without `allow-same-origin`; the CSP in `next.config.ts` does not change.
- UI from astryx; StyleX for layout only; no explanatory copy. Generic code: no bot imports.
- Commit as `fakhrulfaiz <fakhrulfaiz2003@gmail.com>`, no AI attribution. Stage only your own files by path (both trees hold other people's uncommitted files). Update `CHANGELOG.md` with a dated bullet (2026-12-15).
- Web on `develop`: `export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH`. Minimal tests: only ones protecting real behaviour.
- Do not push, do not restart running servers, do not run e2e.

## Event contract (both tasks)

```ts
{ type: 'agent.session.tool_call.delta'; event_id: string; session_id: string; call_id: string; name: 'show_app'; offset: number; delta: string }
```
`delta` is a piece of the raw JSON argument text; `offset` is the string length already sent for this `call_id`. Live only: no SSE id, never replayed.

`show_app` args: `title`, `kind?: 'app'|'slides'|'page'` (default `app`), `app_id?`, `html` (schema in that order). Result: `{ app_id, title, kind }`.

## Review Focus

1. Cut-off JSON ends mid-escape (`\`, `\u00`): parser returns the text before it, never throws or shows the backslash.
2. Page loaded or reconnected mid-call (first delta has `offset > 0`): no preview, finished page still appears.
3. Turn stopped or failed mid-call: the live card disappears.
4. User closes the canvas while it streams: it does not reopen for that call.
5. Opening an old chat with slides: the panel does not open by itself.

### Task 1: API streams `show_app` arguments (`~/code/dsh-agents-api`)

**Files:** Create `src/history/tool-stream.ts`, `tests/history/tool-stream.spec.ts`. Modify `src/index.ts`, `src/types.ts`, `src/mount-show-app.ts`, `src/room-turns.ts`, `tests/show-app.spec.ts`, `CHANGELOG.md`, `docs/changes/2026-12-15-tool-call-stream.md` (new).

**Produces:** `class ToolCallStreamer { constructor(emit: (sessionId: string, e: {type:'agent.session.tool_call.delta'; session_id; call_id; name; offset; delta}) => void, delayMs = 100); accept(sessionId: string, frame: AssistantStreamFrame): void; dispose(): void }`

- [ ] Tests (fake timers): a `tool-call-delta` for `show_app` split over chunks emits batched deltas with offsets 0 then `first.length`; the name comes only on the first chunk and is remembered by `id`; other tool names emit nothing; an `end` frame flushes what is pending.
- [ ] Tests in `show-app.spec.ts`: `runShowApp` echoes `kind`, defaults to `app`, refuses `kind: 'x'`.
- [ ] Implement. In `src/index.ts`: `ctx.on('agent/assistant-stream', ({ agent, frame }) => …, { global: true })`, emitting through `sessionRegistry.emitEphemeral(sessionId, { ...event, event_id: mintEventId() })`; dispose with `ctx.effect`.
- [ ] Check that `show_app` is called under that name (not through a wrapper tool) in every tool loading mode; if a wrapper exists, say so in the report.
- [ ] `show_app` description: add `kind`. `page`: a whole single-page website. `slides`: only `<section class="slide">` elements plus `<style>`, each laid out for a fixed 1920×1080 box; the app scales them and handles navigation, so write no navigation code; put entrance animations under `.slide.active`; write `<style>` first. Use `slides` for decks asked for as slides unless a `.pptx` file is asked for.
- [ ] `room-turns.ts`: stored app lines carry `kind`.
- [ ] `pnpm typecheck` and the two spec files pass; commit.

### Task 2: Web state for live calls (`~/code/agentry-web`)

**Files:** Create `src/chat/canvas.ts`, `tests/unit/canvas.spec.ts`. Modify `src/api/types.ts`, `src/chat/reducer.ts`, `src/chat/mini-app.ts`.

**Produces:**
- `ConversationState.liveCalls: { callId: string; name: string; args: string; broken: boolean }[]` (kept out of `items`: the assistant text before the call arrives later and must stay above it).
- `MiniApp.kind: 'app'|'slides'|'page'`; `miniAppOf` and `miniAppFromLine` fill it.
- `parsePartialApp(json: string): { title?: string; kind?: string; appId?: string; html: string }`
- `canvasGroups(items: MessageView[], live: LiveCall[]): { key: string; appId?: string; title: string; kind: 'app'|'slides'|'page'; versions: { callId: string; html: string }[]; live?: { callId: string; html: string } }[]` where `key` is the group's first `callId` and calls group by `app_id`.

- [ ] Tests: Review Focus 1, 2, 3; a tool item with the same `call_id` removes the live call; two calls with one `app_id` make one group with two versions.
- [ ] Implement; a delta whose `offset` differs from `args.length` sets `broken`. Turn completed/failed/cancelled empties `liveCalls`.
- [ ] Commit.

### Task 3: Frame streams and shows decks

**Files:** Create `src/chat/deck.ts`, `tests/unit/deck.spec.ts`. Modify `public/app-frame.html`, `src/ui/shared/AppFrame.tsx`, `src/ui/chat/AppCard.tsx`, `tests/component/mini-app.spec.tsx`.

**Produces:** `deckPrefix(live: boolean): string` (style + script), `standaloneHtml(app: {html; kind}): string`; `<AppFrame title html kind? live? fill? />`.

- [ ] Frame protocol: `render {html, theme, prefix}`; `open {theme, prefix}`, `chunk {text}`, `close` for live. Live writes `<!doctype html>` + theme style + prefix, then chunks, into the open document; listeners are added after `document.open()`.
- [ ] `AppFrame` with `live` keeps one frame and posts only the new tail of `html`.
- [ ] Deck: `section.slide` fixed 1920×1080, centred, scaled to fit; only `.active` visible; `.active` is the last slide while live, otherwise the first; arrows, Space and click move; a small slide counter. Frame height for slides is width × 9/16 and the frame may take keyboard focus.
- [ ] Download of slides saves `standaloneHtml` (opens by itself in a browser).
- [ ] Tests: `standaloneHtml` contains the sections and the deck script; a live `AppFrame` posts `open` once, then only new text.
- [ ] Commit.

### Task 4: Canvas panel

**Files:** Create `src/ui/preview/CanvasView.tsx`, `tests/component/canvas-view.spec.tsx`. Modify `src/ui/preview/PreviewPanel.tsx`, the conversation view that renders items (`src/ui/chat/Conversation.tsx` / `Message.tsx`), `src/artifacts/seed.ts`, `src/ui/artifacts/ArtifactsPage.tsx`, `src/ui/chat/AppCard.tsx`, `AGENTS.md` reusable list, `CHANGELOG.md`.

**Consumes:** Task 2 and 3 names; `actions.openView(key, title)` from `src/preview/store.ts`; `usePanelConversation()`.

- [ ] View key `canvas:<group.key>`. Header: title, version `Selector` (hidden with one version; newest by default and follows new ones), Present (`FullscreenFrame`), Download, Publish (sends `Publish the page "<title>" with publish_site.` through the chat's normal send).
- [ ] Opens by itself once per call id, only for a **live** call of kind `slides` or `page` (Review Focus 4, 5). A new live version of an open group shows it.
- [ ] Chat: a live `show_app` call shows `AppBuilding` at the end of the conversation; a finished `slides`/`page` call shows a compact card (title, Open) instead of the inline frame; `app` calls unchanged. Bot rooms keep the inline card, with `kind` passed to the frame.
- [ ] Artifacts tiles: `slides` seeds `Make slides about `; new `website` tile seeds `Build a website for `.
- [ ] Tests: Review Focus 4 and 5; `pnpm typecheck` and `pnpm test`; commit.
