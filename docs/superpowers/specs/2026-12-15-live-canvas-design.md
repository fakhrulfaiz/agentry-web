# Live canvas: websites and slides built while you watch (2026-12-15)

Status: approved in chat by the user (2026-12-15, "okay do"). Part 1 of "create like claude.ai". Docs (part 2) and sheets/data charts (part 3) get their own designs.

## Intent

People create and polish things without leaving Agentry. Normal chat stays as it is; a canvas opens beside it only when something is being made. They watch it appear, change it by asking, and later by clicking into it.

## Goals

- "Make 6 slides about X" or "build a website for Y": a canvas opens beside the chat and the page appears while the model writes it, with its animations.
- Ask for a change in chat; the canvas shows the new version. Earlier versions stay reachable.
- Present slides full screen; download the HTML; ask for publishing from the canvas.

Non-goals (part 1): docs and sheets; PowerPoint or PDF export from HTML slides (ask the agent for a `.pptx` as before); multi-page sites; builds with a toolchain (Vite, React); the canvas in bot rooms (their inline card stays).

Anti-goals: a separate app or mode to learn; a canvas that opens for ordinary chat.

## Checked first

- DSH emits `agent/assistant-stream` with `tool-call-delta` chunks (`core/agent`). The Agentry API does not listen: it sends a reply only after `assistant/message` is saved.
- `SessionRegistry.emitEphemeral` already sends live-only events.
- `show_app` + `AppFrame` already run agent HTML in a locked frame, with versions by `app_id`.
- Reference: `frontend-slides` (MIT), fixed 1920×1080 stage scaled as a whole. LibreChat (MIT) renders artifacts with Sandpack; not needed for single-file HTML.

## Approaches

1. **Extend `show_app` and stream its arguments (picked).** Smallest; reuses the locked frame, versions and publishing rules.
2. Write files in the sandbox and serve them live in the panel. Fits multi-file sites, but needs a running sandbox, is slow to start and shows nothing until a file is written.
3. Adopt bolt.diy or LibreChat's artifact stack. Big dependency; bolt.diy's runtime can need a paid licence for company use.

## Design

### Stage A: live canvas

**API** (`dsh-agents-api`)
- `show_app` gains `kind`: `app` (default) | `slides` | `page`. Schema order `title`, `kind`, `app_id`, `html`, so the small fields arrive first. The result echoes `kind`.
- For `slides` the model writes only `<section class="slide">` elements plus its own `<style>`, laid out at 1920×1080; the web frame supplies scaling and navigation.
- New live-only event `agent.session.tool_call.delta` `{ session_id, call_id, name, offset, delta }`, sent for `show_app` only. No frame id, never replayed. `offset` is the number of characters sent before this one; a client that sees a gap stops previewing and waits for the finished item. Deltas are batched (about 100 ms).

**Web**
- The reducer keeps the partial argument text by `call_id`; a pure parser reads `title`, `kind`, `app_id` and the `html` so far from the cut-off JSON.
- Panel view `canvas:<key>` (key: `app_id`, or the call id until known). It opens by itself once for a live `slides` or `page` call; closing it keeps it closed for that call. Old chats open it from the card. `app` calls stay inline as today.
- While streaming, the frame page receives chunks and writes them into the open document, like a loading page. When the call finishes it renders the final HTML.
- Header: title, version picker (every call with the same `app_id`), Present (full screen), Download, Publish (puts a publish request in the composer; the existing approval applies).
- The same sandbox and CSP as today.
- Artifacts page tiles: "Website" (new) and "Slides" start a canvas request. PowerPoint stays available by asking for it.

### Stage B: edit by hand

Click text in the canvas and type. Saving creates a new version stored by the API (`PUT /v1/agents/sessions/{id}/apps/{app_id}`, owner-scoped); the agent gets a `read_app` tool and is told before its next turn that the person edited the app. Planned after stage A works, with its own plan.

## Errors

- Live preview fails or has a gap: the card and canvas show "Building <title>…" and then the finished page.
- A failed call: the canvas shows the previous version, or the normal failed tool card in chat.

## Left to the builder

Batching interval details, header layout, how the slide runtime shows the slide being written (it follows the last one while streaming).

## Calls made by Claude (check these)

- Slides are HTML, not PowerPoint: that is what gives live building and animation.
- Only `show_app` is streamed. Live streaming of ordinary replies is a separate improvement, not included.
- Stage B comes after stage A.
