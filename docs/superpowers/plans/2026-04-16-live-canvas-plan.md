# Live Canvas (Docs/Sheets) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Docs/Sheets a full-window live canvas (draft + in-chat) with a floating minimal composer that can be minimized/reopened, a progress card above it, no chat creation on draft edits (send only), and real-time sheet selection/fill animation via a sheet action player.

**Architecture:** Reuse the existing draft (`NewChat`/`DraftCanvas`), chat (`Conversation`/`PreviewPanel`/`CanvasView`), and sheet engine (`SheetEditor`/`univer-host`). Add a small floating-composer shell + progress card used by both surfaces, change draft promotion to send-only, and add a sheet action protocol/player that drives Univer imperatively (selection + progressive value writes) instead of whole-workbook reloads.

**Tech Stack:** Next.js App Router, React 19, TypeScript, astryx, StyleX, Univer (`@univerjs/presets` open-source only), Vitest.

**Spec:** `docs/superpowers/specs/2026-04-16-live-canvas-design.md`

## Global Constraints

- Browser JS/storage/requests never contain an Agentry access token, refresh token, or API key.
- UI from astryx components and tokens; StyleX only for layout glue; no other CSS framework.
- Branding "Agentry"; no Anthropic name/logo/mark/licensed fonts/exact colors. Third-party integration logos allowed where that integration appears.
- Univer open-source presets only (`@univerjs/presets`, `@univerjs/preset-sheets-core`, Apache-2.0); never `@univerjs-pro/*`. Only `src/ui/preview/univer-host.ts` imports Univer, via dynamic `import()` in `SheetEditor`.
- No `Co-Authored-By` or AI attribution in commits/PRs.
- Update `CHANGELOG.md` with every behavior change (dated bullet).
- Keep changes consistent with surrounding code; prefer dedicated tools; follow AGENTS.md.

## Review Focus

- Draft edit must NOT create a session/chat/app (no promote on typing); only Send creates/promotes. (Regression-prone because `DraftCanvas.onEdit` currently promotes.)
- Floating composer must be minimizable/reopenable and not block canvas interaction; minimized state still shows live progress indicator.
- Sheet live playback must move real selection and fill progressively without recreating the workbook per action (no flicker/reset); final saved format remains workbook JSON.
- Existing chat/trajectory/panel behavior must still work when no canvas is expanded.
- No new dependency; no `@univerjs-pro/*`; no token leakage.

---

### Task 1: Draft send-only (no promote on edit)

**Files:**
- Modify: `src/ui/chat/NewChat.tsx`
- Modify: `src/ui/chat/DraftCanvas.tsx`
- Test: `tests/component/draft-canvas.spec.tsx` (create if missing)

**Interfaces:**
- Consumes: `createDraftPromoter`/`promoteDraft` in `NewChat.tsx`; `DocEditor`/`SheetEditor` `onSave` in `DraftCanvas.tsx`.
- Produces: draft edits are local-only; `DraftCanvas` no longer calls promote/create on edit. Send path (`promoteDraft(message, files)`) unchanged.

- [ ] **Step 1: Write the failing test**

```tsx
// draft editor typing does not call promote/create; save handler returns ok without side effects
test('draft edit does not promote chat', async () => {
  // render DraftCanvas with onEdit spy
  // simulate editor save callback
  // expect onEdit not called / not required; or NewChat passes a no-op local save
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test -- tests/component/draft-canvas.spec.tsx -t "draft edit does not promote chat"`
Expected: FAIL because current DraftCanvas/NewChat promotes on edit.

- [ ] **Step 3: Implement local-only draft edits**

In `NewChat.tsx`, stop passing a promoting `onEdit`; pass a local no-op save (`async () => ({ ok: true })`) or remove the prop. In `DraftCanvas.tsx`, keep `readRef` updates but do not require promotion; adjust prop type so edit save has no side effects. Do not call `api.createSession/createSessionApp` from edit path.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm test -- tests/component/draft-canvas.spec.tsx -t "draft edit does not promote chat"`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/ui/chat/NewChat.tsx src/ui/chat/DraftCanvas.tsx tests/component/draft-canvas.spec.tsx
git commit -m "fix: keep draft edits local until send"
```

### Task 2: Floating minimal composer + progress card

**Files:**
- Create: `src/ui/chat/FloatingComposer.tsx`
- Create: `src/ui/chat/CanvasProgressCard.tsx`
- Test: `tests/component/floating-composer.spec.tsx`

**Interfaces:**
- Produces: `<FloatingComposer open={...} onOpenChange={...} progress={...}>{composer}</FloatingComposer>` (names may vary) rendering a floating bottom control that toggles minimized/open; `<CanvasProgressCard label status />` for progress above composer.
- Consumes: astryx Button/Icon/Text/Card/HStack/VStack/StyleX tokens; no new deps.

- [ ] **Step 1: Write the failing test**

```tsx
test('floating composer toggles open and minimized', async () => {
  // render with open=false shows floating control; click opens; click minimize closes
})
test('progress card shows live label', async () => {
  // render CanvasProgressCard label="Selecting A1:J10" live
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test -- tests/component/floating-composer.spec.tsx`
Expected: FAIL (components missing).

- [ ] **Step 3: Implement components**

`CanvasProgressCard`: small card/row above composer showing spinner + label when `live`/label present; hidden when idle. `FloatingComposer`: fixed/floating bottom container (safe padding) with a toggle button; when minimized renders only the floating button (and a small live dot/label when progress active); when open renders progress card + composer. Use StyleX tokens/vars; astryx primitives.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm test -- tests/component/floating-composer.spec.tsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/ui/chat/FloatingComposer.tsx src/ui/chat/CanvasProgressCard.tsx tests/component/floating-composer.spec.tsx
git commit -m "feat: add floating composer and canvas progress card"
```

### Task 3: Draft expanded-canvas layout

**Files:**
- Modify: `src/ui/chat/NewChat.tsx`
- Modify: `src/ui/chat/DraftCanvas.tsx`
- Test: `tests/component/draft-canvas.spec.tsx`

**Interfaces:**
- Consumes: `FloatingComposer`/`CanvasProgressCard` from Task 2.
- Produces: draft view renders full-window canvas (`DraftCanvas` fills viewport) and a floating minimal composer; progress card shows "Starting the chat…" when send is pending.

- [ ] **Step 1: Write the failing test**

```tsx
test('draft renders expanded canvas with floating composer', async () => {
  // render NewChat draft mode; assert draft canvas present and floating composer control present
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test -- tests/component/draft-canvas.spec.tsx -t "expanded canvas"`
Expected: FAIL.

- [ ] **Step 3: Implement layout**

Update `NewChat.tsx` draft branch: canvas area flexes to full available space; replace bottom-centered full composer with `FloatingComposer` wrapping the existing `Composer` (minimal density). Pass progress state (`pending` / sending) to `CanvasProgressCard`. Update `DraftCanvas.tsx` styles to fill height/width (remove 960px cap for expanded mode) while keeping editor usable.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm test -- tests/component/draft-canvas.spec.tsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/ui/chat/NewChat.tsx src/ui/chat/DraftCanvas.tsx tests/component/draft-canvas.spec.tsx
git commit -m "feat: expand draft canvas layout"
```

### Task 4: Sheet action protocol and Univer player

**Files:**
- Create: `src/chat/sheet-actions.ts`
- Modify: `src/ui/preview/univer-host.ts`
- Modify: `src/ui/preview/SheetEditor.tsx`
- Test: `tests/unit/sheet-actions.spec.ts`

**Interfaces:**
- Produces (new): `SheetAction` union in `src/chat/sheet-actions.ts` (`select`, `set`/`fill`, `progress`, `done`), `isSheetAction` guard, `applySheetAction`/player helper types as needed.
- Produces (univer): extend `SheetHandle` with `select(sheet, range): void` and `setValues(sheet, range, values): void` (or equivalent minimal imperative API) implemented via Univer API in `univer-host.ts` (no workbook recreation per action).
- Produces (editor): `SheetEditor` accepts optional `actions`/`onActionProgress` (or exposes ref player hook) to play actions with pacing; falls back to current JSON render when no actions.

- [ ] **Step 1: Write the failing test**

```ts
test('sheet action guard accepts select/fill/done', () => {
  expect(isSheetAction({ type: 'select', sheet: 'Sheet1', range: 'A1:J10' })).toBe(true)
  expect(isSheetAction({ type: 'done' })).toBe(true)
  expect(isSheetAction({ type: 'nope' })).toBe(false)
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test -- tests/unit/sheet-actions.spec.ts`
Expected: FAIL.

- [ ] **Step 3: Implement protocol + player wiring**

Add `src/chat/sheet-actions.ts` with typed union/guard. In `univer-host.ts` add imperative methods to `SheetHandle` (use Univer facade/commands to set selection and set range values; keep workbook instance). In `SheetEditor.tsx` add an effect-driven player: when `actions` are provided/live, apply them sequentially with small delay (`30-80ms` per step/row chunk), report progress label via callback, and on completion persist final workbook JSON via existing save path. Do not reload whole workbook per action.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm test -- tests/unit/sheet-actions.spec.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/chat/sheet-actions.ts src/ui/preview/univer-host.ts src/ui/preview/SheetEditor.tsx tests/unit/sheet-actions.spec.ts
git commit -m "feat: add sheet action player for live fills"
```

### Task 5: Wire live progress and expanded in-chat canvas

**Files:**
- Modify: `src/ui/preview/CanvasView.tsx`
- Modify: `src/ui/chat/Conversation.tsx`
- Modify: `src/ui/preview/PreviewPanel.tsx` (only if needed for expanded sizing)
- Test: `tests/component/canvas-progress.spec.tsx` (or extend existing)

**Interfaces:**
- Consumes: `CanvasProgressCard`/`FloatingComposer` (Task 2), sheet actions/player (Task 4), `group.live` from `canvasGroups`.
- Produces: active canvas shows progress label (`Building {title}…` or sheet action label). In-chat layout uses floating minimal composer when canvas is the dominant/expanded view; open chat remains normal.

- [ ] **Step 1: Write the failing test**

```tsx
test('canvas shows live progress label while building', async () => {
  // render CanvasView/CanvasProgressCard with live group and expect label
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test -- tests/component/canvas-progress.spec.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement wiring**

In `CanvasView.tsx`, compute progress from `group.live` (and sheet action player state) and render/provide it to the floating composer area. In `Conversation.tsx`, when preview panel has an active canvas view in expanded mode, render composer as floating/minimal with progress card; otherwise keep current ChatLayout composer. Ensure "open chat" path still uses normal layout. Keep changes minimal and stylex/astryx-only.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm test -- tests/component/canvas-progress.spec.tsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/ui/preview/CanvasView.tsx src/ui/chat/Conversation.tsx src/ui/preview/PreviewPanel.tsx tests/component/canvas-progress.spec.tsx
git commit -m "feat: show live canvas progress in chat"
```

### Task 6: Docs and verification

**Files:**
- Modify: `CHANGELOG.md`
- Modify: `docs/superpowers/specs/2026-04-16-live-canvas-design.md` (only if implementation detail changed)

- [ ] **Step 1: Update changelog**

Add a dated bullet describing: draft full-window canvas, floating minimal composer with minimize/open, progress card, draft no longer starts chat on typing (send only), and live sheet action playback foundation.

- [ ] **Step 2: Run verification**

Run: `pnpm typecheck`
Expected: PASS

Run: `pnpm test -- tests/component/draft-canvas.spec.tsx tests/component/floating-composer.spec.tsx tests/unit/sheet-actions.spec.ts tests/component/canvas-progress.spec.tsx`
Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add CHANGELOG.md
git commit -m "docs: note live canvas draft behavior"
```

## Notes / dependencies

- True end-to-end "agent selects/fills cells live" requires the agent/runtime to emit the sheet action stream defined in Task 4. This plan delivers the frontend contract/player and the live UI; without emitted actions, sheets still render the final workbook JSON (no fake animation).
- Confirm the exact Univer API calls for selection/range value writes during Task 4 against the installed Univer version; keep all Univer imports inside `src/ui/preview/univer-host.ts`.
