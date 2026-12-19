# Live canvas for Docs and Sheets (expanded) — design

## Intent

Make Docs and Sheets feel like a live, full-window canvas (like Claude/Wren-style live generation): the document/sheet is the main surface, the composer stays but is minimal, and generation progress is visible while the agent works. This applies to both:

- the **draft** screen (`/?create=doc|sheet`, before a chat exists), and
- the **in-chat canvas** when a doc/sheet (or other canvas app) is open beside an existing chat.

Chosen approach: **A — real live actions**.

## Goals

- Sheet/Doc canvas can take the full window (expanded canvas).
- Keep the input composer, but make it minimal.
- Show a small **progress card above the composer** while work is live (what is happening now).
- In the draft, **do not start/create a chat when typing in the document**. Only start when the user clicks **Send**.
- When generating, content fills in real time:
  - Docs/pages/slides: HTML streams live.
  - Sheets: the agent's actions play into the real sheet so selection moves and cells fill live (animated/progressive), e.g. selecting `A1:J10` then filling values row by row.
- User can open the full chat; when chat is open it behaves like a normal chat.

## Non-goals / out of scope (for this pass)

- Rebuilding Univer or replacing it.
- A full "Wren AI" data product (connectors/modeling/SQL). The Data tile remains separate.
- Pixel-perfect imitation of Claude's UI; we follow Agentry/astryx patterns.

## Current state (grounding)

- Drafts: `src/ui/chat/NewChat.tsx` renders `DraftCanvas` for `/?create=doc|sheet`. `DraftCanvas` (`src/ui/chat/DraftCanvas.tsx`) hosts `DocEditor`/`SheetEditor` and promotes the draft on the **first real edit** (`onEdit` -> `promoteDraft`), which creates a session/app and navigates away. Sending in the composer also promotes.
- Live app streaming exists: `show_app` args stream (`src/chat/canvas.ts` `parsePartialApp`), `AppFrame` (`src/ui/shared/AppFrame.tsx`) supports `live` chunk appending, `CanvasAutoOpen`/`CanvasView` (`src/ui/preview/CanvasView.tsx`) open non-`app` canvas kinds live.
- Sheets are workbook JSON rendered by Univer (`src/ui/preview/SheetEditor.tsx`, `src/ui/preview/univer-host.ts`, `parseWorkbook`/`stringifyWorkbook`). There is no incremental action player; `SheetEditor` loads whole JSON.

## Design

### 1. Draft screen (Docs/Sheets)

**Layout**
- Make the draft canvas full-window: the editor fills the available viewport (not a 960px card). The page becomes an expanded-canvas layout.
- Keep the composer, but **floating and minimal**: compact density, pinned near the bottom over the canvas (with safe padding), same input/send behavior.
- The floating composer can be **minimized and reopened**: a small floating control/button toggles it (minimized = just the floating button/chip; open = minimal composer visible). This keeps the canvas unobstructed when needed.
- Add a **progress card above the composer** (visible when open, and summarized on the floating control when minimized during live work). States:
  - idle: hidden (or a small hint like "Ask Agentry to write/fill it in").
  - sending/starting: "Starting…"
  - live generation: shows the current step (e.g. "Writing…", "Selecting A1:J10…", "Filling rows…") and a spinner/progress indicator.
  - error: the existing error banner/message.

**Behavior change (explicit)**
- Remove promotion on edit: typing/editing inside the doc/sheet does **not** create a session/chat. `DraftCanvas` no longer triggers `promoteDraft` on `onEdit`; it only keeps local content readable for send.
- Only **Send** promotes: creates the session/app as needed and sends the message (existing `promoteDraft(message, files)` path), then navigates to the chat with the app open (`?app=<appId>` as today).

**Files:** `src/ui/chat/NewChat.tsx`, `src/ui/chat/DraftCanvas.tsx` (and small style/layout adjustments). The composer stays the same component with a minimal density/placement; avoid a bespoke composer fork.

### 2. In-chat canvas (both)

**Layout**
- When a canvas view is active/open (doc/sheet/page/slides), support an expanded mode where the canvas takes the main/full area and the composer is a **floating, minimal** control at the bottom with the progress card above it.
- The floating composer can be **minimized and reopened** by clicking a floating control/button (same behavior as draft), so the canvas can be full and unobstructed.
- "Open chat" / chat open behaves like normal chat: the existing chat+panel layout remains available; expanded canvas is the dominant view for the active canvas, with a clear way to open/return to chat (use existing panel/chat controls rather than a new navigation model).

**Progress card**
- Driven by live state: while a canvas call is being written (`group.live`) or sheet actions are playing, show progress above the composer. For docs/pages/slides: "Building {title}…". For sheets: current action label (see protocol). When idle, no progress card. When minimized during live work, the floating control shows a small live/progress indicator.

**Files:** `src/ui/chat/Conversation.tsx` (layout/composer placement when canvas is dominant), `src/ui/preview/CanvasView.tsx` / `PreviewPanel.tsx` (expanded sizing), `src/ui/chat/AppCard.tsx` / small shared progress component (reused).

### 3. Real-time docs/pages/slides (existing path)

- Keep `show_app` HTML streaming. `AppFrame` live chunking already renders incrementally; `CanvasAutoOpen` opens live non-`app` kinds. Ensure doc kind streams the same way (HTML) and the expanded canvas shows it live.
- No JSON snapshot reloading for the live frame.

### 4. Real-time sheets with live selection/fill (new)

Sheets need incremental actions (not whole-workbook reloads) to show selection moving and values filling.

**Action protocol (frontend contract)**
A small, ordered stream of actions (JSON objects), e.g.:
- `{"type":"select","sheet":"Sheet1","range":"A1:J10"}`
- `{"type":"fill","sheet":"Sheet1","range":"A1:A1","values":[["Name"]]} ` (or row batches)
- `{"type":"set","sheet":"Sheet1","cell":"B2","value":100}`
- `{"type":"clear","sheet":"Sheet1","range":"A1:J10"}`
- `{"type":"progress","label":"Filling rows 1-10"}` (optional label)
- `{"type":"done"}`

(Exact shape to be finalized during implementation, but it must be small, ordered, and apply incrementally.)

**Player**
- Extend `SheetHandle` in `src/ui/preview/univer-host.ts` with imperative methods (select range, set range/cell values, get active sheet) using the Univer API/book already in scope. Do **not** recreate the workbook per action.
- Add a sheet action player (hook/utility used by `SheetEditor` or `CanvasView`) that queues actions and applies them with short pacing (e.g. 30–80ms per row/chunk, chunked for large ranges) so selection and fills are visible.
- Selection animation = move real Univer selection to the target range before writing. Value animation = progressive writes (row-by-row/batched), not a single full JSON replace.
- While playing, show progress card label from the current action; on `done` (or stream end) persist the final workbook JSON (normal save format).

**Source of actions**
- The frontend player is built to consume this action stream. The agent side must emit these actions for true live selection/fill. If the agent only emits final workbook JSON, we fall back to rendering the final sheet (no fake selection animation) — no flickery whole-workbook replay.

**Files:** `src/ui/preview/univer-host.ts`, `src/ui/preview/SheetEditor.tsx`, `src/ui/preview/CanvasView.tsx`, new small player module (e.g. `src/ui/preview/sheet-player.ts`) + types in `src/chat/` or `src/preview/`.

### 5. Reuse / constraints

- Reuse astryx components, existing `Composer`, `AppFrame`, `CanvasView`, `SheetEditor`, `AppBuilding`/progress patterns; no new CSS framework.
- Keep mini-app frame sandbox rules intact.
- Univer remains the only import site boundary (`univer-host.ts` dynamic import). No `@univerjs-pro/*`.
- No AI attribution in commits.

## Risks / open dependencies

- **Agent/tooling dependency:** true "live selecting cell" requires the agent to emit sheet actions. Frontend can implement the player/contract now, but end-to-end animation depends on the agent producing that stream.
- **Univer API surface:** selecting/setting ranges must use supported Univer facade/command APIs; confirm exact methods during implementation.
- **Expanded in-chat layout:** must not break normal chat, trajectory view, or panel behavior.

## Verification (when built)

- Draft doc/sheet: typing in editor does not create a chat/session; clicking Send does.
- Draft layout: full-window canvas, minimal composer, progress card above composer.
- In-chat canvas: expanded canvas + minimal composer + progress card; open chat behaves normally.
- Doc live generation streams visibly.
- Sheet action playback moves selection and fills progressively (with paced player) and saves final workbook JSON.
- `pnpm typecheck` and relevant tests pass.
