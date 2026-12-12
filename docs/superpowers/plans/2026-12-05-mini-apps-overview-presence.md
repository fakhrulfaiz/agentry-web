# Mini apps in chat, Overview page, bot presence (plan, 2026-12-05)

Agreed with the user 2026-12-05 ("do 2, 1, 6"). Three visible features. Repos: web `~/code/agentry-web`, API
`~/code/dsh-agents-api`. Never edit `~/code/dsh-pinned`. Do not commit. Add a dated CHANGELOG bullet (2026-12-05) per
behaviour change in each repo you touch. Minimal tests (only what protects real behaviour). Astryx components and
tokens only; StyleX for layout glue. Agents and bots stay loosely coupled: generic pieces live in shared places with no
bot names or imports from `src/ui/bots`. New generic UI goes in `src/ui/shared/` with a one-line doc comment and a line
in AGENTS.md "Reusable components". Toolchain: `export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH`; the API needs
`DSH_ROOT=$HOME/code/dsh-pinned`. Run `pnpm typecheck` and the focused tests at the end.

## Task A: Mini apps in chat (API + web)

What the person sees: the agent or bot makes a chart, calculator, small dashboard or game and it runs right in the
conversation, in a locked frame. Asking for a change makes the agent call again with the same `app_id`; the new version
shows, the older card says "Replaced by a newer version below". Card actions: **Full screen** (reuse
`src/ui/shared/FullscreenFrame.tsx`), **Download** (the HTML as `<title>.html`).

API (`~/code/dsh-agents-api`):
1. A function tool `show_app` mounted for every session, agents and bots alike (find how an always-on API tool such as
   `remember` or `request_sign_in` is mounted and follow that; respect any per-agent tool allow-list the same way those
   do). Arguments: `title` (≤120 chars), `html` (a full document or a fragment, inline style and script; ≤256 KB,
   refuse larger with a clear error), `app_id` (optional; to replace an earlier app). Output: `{ app_id, title }`
   (new id `app_<12 hex>` when absent). No storage needed: the HTML lives in the call's arguments in the item log.
2. Tool description (it is the model's only guide; keep it tight): when to use it (a mini app, chart, calculator,
   small dashboard, game, visual explainer; plain data stays a Markdown table); it runs locked: no network requests,
   no storage, no popups, no forms that post; scripts, styles and fonts load only from cdn.jsdelivr.net, unpkg.com,
   cdnjs.cloudflare.com and Google Fonts; images as data: URLs; embed the data. Theme variables it can use:
   `--app-bg`, `--app-fg`, `--app-muted`, `--app-border`, `--app-accent`, `--app-font` (the web sets them, light and
   dark). Call again with `app_id` to change it. Never put secrets or personal details in it.
3. Unit test: size limit, id kept when given, id made when absent.

Web (`~/code/agentry-web`):
4. A frame page served with its OWN CSP, never the app's: e.g. `public/app-frame.html` plus a `headers()` entry in
   `next.config.ts` for exactly that path (and exclude it from the catch-all entry, the same way `preview/` is):
   `default-src 'none'; script-src 'unsafe-inline' https://cdn.jsdelivr.net https://unpkg.com https://cdnjs.cloudflare.com;
   style-src 'unsafe-inline' https://fonts.googleapis.com https://cdn.jsdelivr.net https://unpkg.com https://cdnjs.cloudflare.com;
   font-src https://fonts.gstatic.com data:; img-src data: blob:; connect-src 'none'; form-action 'none';
   frame-ancestors 'self'`, and `X-Frame-Options: SAMEORIGIN`. The page holds a tiny loader script that waits for one
   `postMessage` `{type:'render', html, theme}` from its parent, sets the theme variables on `:root`, writes the HTML
   (`document.open/write/close`), and posts its content height back (`ResizeObserver`) so the card sizes itself
   (clamp 120–720 px in the card; full screen gets the whole height).
5. `src/ui/shared/AppFrame.tsx` (generic): `<iframe sandbox="allow-scripts">` (NO `allow-same-origin`, so the app has
   an opaque origin and can never reach the session cookie or the BFF) pointing at the frame page; sends the HTML and
   the current theme's colours after load, re-sends on theme change; only accepts messages whose `source` is its own
   iframe's `contentWindow`. `allow="..."` denies camera, microphone, geolocation, clipboard-read, display-capture.
6. Chat card: render `show_app` tool calls as a mini app card instead of the generic tool card, in normal agent chats
   AND in bot chats (find where tool items are drawn for each; `ToolCard.tsx`, `TurnGroup.tsx`, the bot room). While
   the arguments are still streaming: "Building <title>…" with a spinner. Bad or missing HTML: the normal tool card.
   Header: title, "Mini app" label, Full screen, Download. Later call with the same `app_id` in the same chat: earlier
   cards collapse to one line "Replaced by a newer version below".
7. Component test: the card renders an iframe with `sandbox="allow-scripts"` and no `allow-same-origin`; a replaced
   card shows the replaced line. Unit test for the frame page headers in `next.config.ts` only if one already exists
   for headers.

## Task B: Overview page and bot presence (web)

Overview (`/overview`, a sidebar link "Overview" near the top, both in the Agents and Bots sidebar views):
1. **Needs you** first (only when something waits): every unanswered approval, question and sign-in card across bots
   (reuse what `NeedsYouPanel` / `inbox-items.ts` already load; generic rows, deep link to the exact chat).
2. **Bots**: one card per bot (skip hidden ones) in a grid: avatar, name, status word from `room-status.ts`
   (working / queued / needs you / paused / available), the latest line from its active chat (one line, truncated),
   and when its computer is ready a live thumbnail of the screen (`LiveImage` on the environment's
   `/ports/6081/screen.png`, see `src/ui/shared/DesktopScreen.tsx` `screenUrl`) refreshing about every 3 s while the
   bot is working, a still otherwise, nothing when the computer is asleep or not made. Click the card: the bot's chat;
   click the thumbnail: the chat with Watch open (use the existing panel store / URL, whatever Watch uses now).
3. **Running now**: agent chats with a turn in progress (from the sessions list; skip bot chats), each a row with
   title and agent, linking to the chat. Hide the section when empty.
4. **Finished today**: the last 10 chats (agents and bots) that finished a turn today, newest first. Hide when empty.
5. Refresh on focus and every 10 s while visible (no polling when the tab is hidden). Empty state for a new user:
   one line and a "New chat" / "New bot" button.
   Start from an astryx template (`pnpm exec astryx build "overview dashboard of running bots and chats"`), keep its
   frame; dense lists as rows, the bot grid via `CardGrid`/`EntityCard` if it fits.

Bot presence (sidebar roster, `BotSidebarRoster.tsx` and friends):
6. Each bot's avatar gets a small state mark: working (pulsing accent), needs you (warning), asleep/paused (muted),
   nothing when available. Reuse `roomStatus` so the words match the room header; tooltips in plain words.
7. While a bot is working AND its computer is ready, a tiny live screen (16:10, the row's width, ~3 s refresh, only
   while the sidebar is visible) sits under its name; click opens Watch. At most 3 thumbnails at once (the first
   three working bots), to keep requests down.
8. Put the shared bits (status mark, live thumbnail) where both the Overview and the roster use them, bot-specific
   ones under `src/ui/bots/`, generic ones (a live screen thumbnail taking an environment id) under `src/ui/shared/`.
9. Tests: one component test for the Overview's sections (needs you shown first, empty sections hidden) and one for
   the roster thumbnail limit.

## Done when

Typecheck passes in both repos, the focused tests pass, CHANGELOG bullets added, AGENTS.md reusable list updated.
Report: files changed, decisions made, anything not done.
