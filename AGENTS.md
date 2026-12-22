# Agentry Web — agent guide

Read this first in every session. `CLAUDE.md` is a symlink to this file; edit `AGENTS.md`.

## What this is

**Agentry Web**: the claude.ai-style frontend for Agentry. Next.js (App Router) + astryx design system + StyleX, with a backend-for-frontend (BFF) that keeps every Agentry credential out of the browser. Backend: Agentry API in `~/code/dsh-agents-api` (`@agentry/api`, OpenAI Agents API–compatible; see its `AGENTS.md`).

## Status

Built (details in CHANGELOG.md): F1 shell, sign-in and chat; F1.1 chat fidelity (live reasoning and tool cards, subagent cards, Trajectory, full composer); Agents page (CRUD, Library, import/export, delegation to saved agents, self-learning); Sandboxes (named environments, templates, snapshots, terminals); bots, Vault and settings; scheduled tasks; artifacts and the workspace panel; Kanban board (cards for saved agents and coding tools, dispatcher in the API; `docs/kanban.md`); coding tools (Claude Code and Codex on the owner's subscription, by `delegate`, `@` or a card; set up under Plugins, Connect agents); Workflows (`/workflows`: canvas editor in `src/ui/workflows`, the large step view in `StepDialog.tsx` (settings in `StepSettings.tsx`, input fields in `DataTree.tsx`), graph rules, data references and autosave in `src/workflows`; the canvas under `canvas/` is vendored from xyflow, change it as little as possible and list changes in its `NOTICE.md`). Skills open as a page (`/plugins/skills/[name]`: Overview and Files tabs, zip download; `src/ui/plugins/SkillPage.tsx`, `SkillFiles.tsx`; read-only so far); project skills (`src/ui/projects/ProjectSkills.tsx`, from the project's sidebar menu) and sandbox skills (`src/ui/sandboxes/SandboxSkills.tsx`, the sandbox's Skills tab). Specs: `docs/superpowers/specs/`; plans: `docs/superpowers/plans/`. The Agentry API is in `~/code/dsh-agents-api` (see its `AGENTS.md`), the sandbox service in `~/code/agentry-sandbox`; sandbox user guide: `docs/sandboxes.md`. Open work, live checks and ideas: `docs/backlog.md`.

## Architecture now (0.7.0)

- Three repos, released in this order: `~/code/agentry-sandbox` (service and the helper image `agentry-dsh-runtime:<dsh version>`), `~/code/dsh-agents-api` (DSH plugin pinned to `dsh-v0.3.0-rc.4`), then this web app. The browser talks only to this app's BFF; the BFF talks to the API; only the API talks to the sandbox service.
- Connectors: the catalog page lists connected apps first, curated MCP servers, and Composio apps collapsed and searchable behind one Connect dialog (`docs/superpowers/specs/2026-12-19-connector-catalog-design.md`).
- Optional features (built 2026-12-19): the API can switch `bots` off (`GET /agents/features`, `AGENTRY_FEATURES_DISABLE`). `app/(app)/layout.tsx` reads it per request (`src/server/features.ts`, `loadFeatures()`; an older API, an error or a malformed body means everything on) and hands it to `Shell` in a context; components ask `useFeature('bots')` (`src/ui/shell/features.tsx`; pure parts in `src/features/parse.ts`). With bots off the Sidebar has no Bot mode switch or roster, `app/(app)/bots/layout.tsx` answers 404 for every bot page, `/overview` goes to `/`, and Vault, Usage limits, Memory, Published, Kanban and the Agents page (Evolve to bot) do not load bots. "Bots only" stays a navigation mode on the same full backend. Spec `docs/superpowers/specs/2026-12-19-modular-features-design.md`, plan `docs/superpowers/plans/2026-12-19-modular-features-web.md`. Tests: `pnpm test:no-bots` runs Vitest with `MOCK_FEATURES_DISABLE=bots` (the mock API reports bots off and the feature context defaults to off, `tests/stubs/features-off.tsx`); bot-only specs use `skipIf(BOTS_OFF_RUN)` from `tests/helpers/features.tsx`; `withFeatures({ bots })(ui)` renders with a chosen list.
- Deploy notes: set `AGENTRY_TRUSTED_HOSTS` on the API for every name that reaches it; recreate sandboxes built from an older helper image.

## Rules

- Never add `Co-Authored-By` or any AI attribution to commits or PRs. Commit as `fakhrulfaiz <fakhrulfaiz2003@gmail.com>`.
- Follow the plan's Global Constraints (below).
- Update `CHANGELOG.md` with every behavior change (dated bullet).
- **Check DSH before adding anything (user's rule, 2026-12-21).** Before designing or building a feature, search `~/code/dsh-pinned` (`packages/`, `apps/`, `packages/client/*`, `docs/`) and the DSH bundles the profile already loads (`dsh-base`, `dsh-web-app`). If DSH has it, use it and improve on it (wrap, configure, add what it lacks) instead of building a second one; say why if it does not fit. Every design doc has a "Checked in DSH first" section. Example of the cost: 0.8.5 built a cua-driver screen path while DSH's own computer use (`packages/computer-use`, loaded by `dsh-web-app`) was already on in the same host.

## Agents and bots stay loosely coupled (user's decision 2026-12-04)

Enforced since 2026-12-19 by `tests/unit/no-bot-imports.spec.ts`: no file outside `src/ui/bots` and `app/(app)/bots` imports `@/ui/bots`, except the allow-list in that test (now only `Sidebar.tsx`, for the roster it shows when bots is on). Bot-only code that other pages need moved out or gets passed in: `EvolutionDialog` is `src/ui/agents/EvolutionDialog.tsx`, `ChatKanban` is `src/ui/kanban/ChatKanban.tsx`, and the Overview lives in `src/ui/bots/overview`.

Agentry has both agents and bots, and both are current focus. They may need to be separated later (no need to now), so do not tie them together:
- Anything both use (components, types, helpers, API seams such as approvals) is generic: no bot names, no imports from `src/ui/bots` or bot modules.
- Bot behaviour builds on the shared pieces, never the other way round.

## Global Constraints (from the F1 plan)

- Browser JavaScript, storage, and requests to the web app never contain an Agentry access token, refresh token, or API key.
- Cookie `agentry_session`: `httpOnly`, `SameSite=Lax`, `Secure` in production when the request came over HTTPS (`X-Forwarded-Proto`; `AGENTRY_WEB_COOKIE_SECURE=always` forces it, decided 2026-11-25 so plain-HTTP deployments on a LAN address can sign in); secret `AGENTRY_WEB_SESSION_SECRET` ≥ 32 bytes, required at startup.
- `AGENTRY_WEB_AUTH` ∈ `keycloak` | `apikey`; keycloak mode requires `AGENTRY_WEB_KEYCLOAK_ISSUER`, `AGENTRY_WEB_KEYCLOAK_CLIENT_ID`, `AGENTRY_WEB_KEYCLOAK_CLIENT_SECRET`; `AGENTRY_API_URL` is required and server-only. Missing or invalid values fail startup with a named error (`ConfigError`).
- Proxy allow-list only (spec §5); other paths answer `404`. State-changing calls need same-origin plus an `x-agentry-csrf` header matching the session's CSRF token.
- Reconnect backoff: 1s doubling to a 30s cap; always resend `Last-Event-ID`.
- UI from astryx components and tokens; StyleX only for layout glue; no other CSS framework. Branding "Agentry"; no Anthropic name, logo, mark, licensed fonts, or exact colors in Agentry's own brand. Exception (user's decision 2026-11-29): third-party integrations may show their own name and logo where that integration appears (connectors, Connect agents such as Claude Code), like Gmail's logo on its connector.
- Check a new dependency's licence (MIT or similar) before adding it; the Tiptap packages (document editor) are MIT.
- Spreadsheet editor: Univer open-source presets only (`@univerjs/presets`, `@univerjs/preset-sheets-core`, `@univerjs/preset-sheets-drawing` for charts floating over the cells, and the `-conditional-formatting`, `-data-validation`, `-filter`, `-sort`, `-find-replace`, `-hyper-link` and `-note` presets, all Apache-2.0); never `@univerjs-pro/*`. A plugin whose data is not mapped in `src/chat/sheet-extras.ts` (or `sheet-style.ts`) is lost on save: map it before adding its preset. Only `src/ui/preview/univer-host.ts` (sheets) and `src/ui/preview/univer-doc-host.ts` (documents, `@univerjs/preset-docs-core`) import it, through a dynamic `import()` in `SheetEditor` and `UniverDocEditor`, so other pages do not load it. Documents are stored as Univer documents (JSON `{ body, tableSource }`; the API converts Markdown and older HTML); `docHtml` in `src/chat/doc.ts` gives one as HTML for thumbnails, downloads and publishing, via `src/chat/doc-univer.ts` (Univer's own converters lose text, do not use them). Excel export uses `exceljs` (MIT). Native charts in the export are added by `chartsheet` (MIT, one maintainer), loaded only for a workbook with charts (`src/chat/sheet-xlsx.ts`). Sheet charts use Recharts (`recharts`, MIT, React 19 supported); only `src/ui/preview/ChartPlot.tsx` imports it, through a dynamic `import()` in `SheetCharts`, so a sheet that never opens Charts does not load it. Excel import is `src/chat/sheet-import.ts` (`exceljs`, loaded only on import).
- Editable slides use Univer 1.3.1 (the last release with a slide editor, Apache-2.0), patched and prebuilt into `public/slides-editor/` and shown in a same-origin frame by `src/ui/preview/DeckEditor.tsx`. Sources, the patch and how to rebuild: `vendor/slides-editor/`. Never edit the built files, and do not add the 1.3.1 packages to the app's own `package.json`.
- Exact dependency versions (no `^`/`~`) for astryx (`0.7.17`) and StyleX (`0.19.1`, including the `@stylexswc/*` compiler packages).

## Toolchain and commands

- The `pnpm` on the default WSL PATH is a Windows binary. Prefix shells with `export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH` (Node 24, pnpm 11).
- Custom server (2026-12-05): `server.mjs` wraps Next (`pnpm dev` = `node server.mjs --dev`, `pnpm start`, the Docker image's `CMD`); it adds the screen WebSocket `/api/agentry-ws/screen` (Origin check, session via the internal route `app/api/internal/screen-auth`, pipe to the API). Do not run bare `next dev`/`next start` when you need Watch over VNC. In dev it starts `next dev` on an internal loopback port through `node_modules/.bin/next` and forwards to it: running Next in-process (or `node .../next/dist/bin/next dev` directly) breaks Turbopack ("Could not parse module '[project]/instrumentation.ts', file not found") and leaves a bad `.next/dev` cache; if you see that error, `rm -rf .next/dev`.
- Launchers (README "Running it"): `scripts/dev.sh` (`node server.mjs --dev`), `scripts/dev.sh image` (Docker image → `dist/agentry-web-<tag>.tar`), `scripts/start.sh` (deploys the newest tar as container `agentry-web`; `--no-docker` for `next start`). All check that the Agentry API is up first.
- Vitest runs with `maxWorkers: 3` (`vitest.config.ts`); if a full run still times out on a loaded machine, use `--no-file-parallelism`.
- Branches: work on `develop`; `main` only via a `develop` → `main` PR. CI (`.github/workflows/ci.yml`) runs typecheck + Vitest on pushes to `develop`, plus e2e and a Docker build on PRs to `main`; `publish.yml` releases on merge to `main`: image to GHCR, tag `v<version>`, GitHub Release. A release needs a new `package.json` version (the PR fails otherwise) and a `## <version>` CHANGELOG section for its notes.
- `pnpm dev` · `pnpm build` · `pnpm start` · `pnpm typecheck` · `pnpm test` (Vitest) · `pnpm test:e2e` (Playwright).
- pnpm 11 blocks dependency build scripts; decisions live in `pnpm-workspace.yaml` (`allowBuilds`).

## Desktop app (`desktop/`)

The local edition's Electron shell (2026-12-19; plan `docs/superpowers/plans/2026-12-19-local-edition-stage2-electron.md`, user note `docs/desktop.md`, findings `docs/changes/2026-12-19-local-stage2.md`). Plain ESM `.mjs`, its own `package.json` (Electron pinned exactly to `44.11.5`: DSH's host only boots on Electron builds in its fingerprint table, checked at startup by `runtime-check.mjs`), installed with `npm` inside `desktop/`; the web app's `package.json`, tsconfig and Vitest do not see it.

- Layout: `main.mjs` (app, single-instance lock, tray, signals), `children.mjs` (starts the API host, then the web server once the API answers; `ensureLocalKey`), `supervisor.mjs` (restart 1 s, 2 s, 4 s, then every 5 min; `stop()` ends the process group), `guard.mjs` (loaded into each child with `--import`: the child and its group end when the shell is gone), `env.mjs` (allow-list environment), `paths.mjs` (packaged `resources/`, or the repo checkouts with `--dev`), `window.mjs`, `tray.mjs`, `lifecycle.mjs`, `autostart.mjs`, `secrets.mjs` (`safeStorage`), `settings.mjs`, `firstrun.mjs` + `firstrun/index.html` + `preload.cjs` (model key page; preload is CommonJS because the window is sandboxed), `signin.mjs` (the window signs in with the connection's key), `pages/status.html`, `pages/connections.html`; workspace folder: `workspace.mjs` (pure path rules, win32-tested); connections (Task 7): `connections.mjs` (address rules, probe taxonomy, store), `server-status.mjs`, `switcher.mjs`, `manager.mjs`, `connections-ipc.mjs`, `sessions.mjs` (per-connection sessions, permissions), `capability.mjs` (per-launch token over stdin, read by `guard.mjs`), `dots.mjs`. Design notes: `docs/desktop.md` (Servers).
- Run: `pnpm desktop:dev` (`electron . --dev`; uses `desktop/resources` when assembled, else the checkouts), `pnpm desktop:build` (`scripts/desktop-assemble.sh` fills `desktop/resources/`: DSH from npm at the pin, the API packed from `AGENTRY_API_REF` (default `develop`; the local edition was merged there 2026-12-20), the web standalone; then electron-builder), `pnpm desktop:test` (`node --test`; the smoke test is opt-in: `AGENTRY_DESKTOP_SMOKE=1` and a built `desktop/dist/linux-unpacked`, otherwise skipped).
- Children run on Electron's own Node (`ELECTRON_RUN_AS_NODE=1`) and are started ONLY with `childEnv(allow-list, blanked names)` from `env.mjs`: never pass `process.env`, and never read a `.env` file (DSH would load `DSH_ROOT/.env`; the shell's `DSH_ROOT` is an empty folder and the names such a file could define are set to empty). Model key goes to the API child only, as `DEEPSEEK_API_KEY`.
- Windows (2026-12-20): the unpacked app (`--win --dir`) was built and smoke-tested from WSL; the NSIS installer is built only by `.github/workflows/desktop.yml` (manual or `desktop-v*` tag; marked incomplete: needs the API, sandbox and DSH checkouts, see its header) and has not been run. The API host runs on a shipped `resources/node/node.exe` (24.22.3, checked against nodejs.org SHASUMS) because DSH's Windows sandbox runner fails under `electron.exe`; `paths.mjs` resolves it (`nodeBinary`), `children.mjs` uses it for the API child only. `--import` takes a file URL (`fileurl.mjs`). `scripts/desktop-assemble.sh [--target linux|win32] [--with-office]`: win32 installs with `--os=win32 --cpu=x64`, flattens the web `node_modules` (`scripts/desktop-flatten-modules.mjs`). The Office runtime (libreoffice-kit) is NOT shipped by default; previews fall back (`OfficePdfView` `fallback`, download card). `--no-window` quits when `<user-data>/quit-now` appears (tests). macOS is configured only.
- Stage 3 (2026-12-20, `docs/desktop.md` This computer): `folder-dialog.mjs` (native folder dialog over IPC, local web origin only), `sandbox-service.mjs` (address in settings, key in secrets, Test; the API child gets it on its stdin line, set by `guard.mjs` in that process), `env.mjs` `hostEnv` (the real home, PATH and Windows session values for the API child only). Screen (2026-12-21): the engine is DSH's own computer use inside the API host (no cua-driver, no screen server in the shell); the API gates it (`src/screen/computer-use.ts` there: switch, one question per chat, Stop; `host-switch.ts` keeps DSH's computer use off while no agent or bot has the switch) and `screen-state.mjs` polls `GET /v1/agents/screen` for the tray's "A bot is using your screen" and Stop; on Linux the API mounts DSH's cua-driver adapter on the cua-driver the build ships (`screenDriverFor` in `paths.mjs`, `cuaDriver` on the API child's stdin line, `guard.mjs` sets `AGENTRY_CUA_DRIVER`), and agent brains get the screen through a per-run relay in the API (`src/screen/brain-screen.ts` there). `ScreenSetting` in `src/ui/agents/BrowserSetting.tsx` turns it on per agent or bot (desktop app only) and, with it on, shows `ScreenApps.tsx` (apps allowed or refused with Remove, and the real mouse and keyboard switch, over DSH's `cuaAccess` through `/agents/screen/apps` and `/system-input`). The guard reads its stdin line in the main thread of the child the shell started only (node-pty's Windows worker once exited for lack of it, which ended every terminal). The assemble script installs `@playwright/mcp` beside the API (the host browser). Terminals, Edge and a `.cmd` coding tool were run on the Windows unpacked app.

## Project conventions

- Layout: routes in `app/` (repo root); all other code in `src/` (`src/config`, `src/server`, `src/api`, `src/chat`, `src/ui`). The `@/*` alias maps to `src/*` (tsconfig and Vitest).
- Configuration: read it only through `getConfig()` from `@/config/env` (server-only, memoized). `instrumentation.ts` validates it when the Node server starts and exits on a `ConfigError`. Pages and routes that call `getConfig()` must render dynamically so `pnpm build` works without env vars.
- Server-only modules import `server-only`; Vitest aliases it to `tests/stubs/server-only.ts`.
- Tests: `tests/unit/**/*.spec.ts` and `tests/component/**/*.spec.tsx` (Vitest, `node` environment by default; DOM tests start with `// @vitest-environment jsdom`), `tests/e2e/` (Playwright). Vitest does not compile StyleX: `tests/stubs/stylex-setup.ts` (a setup file) makes our `stylex.create()` return empty styles. `pnpm test:e2e` starts the mock API (port 4019) and `next dev` (port 3019, apikey mode) itself, so stop other dev servers first; Chromium needs its system libraries (`sudo pnpm exec playwright install-deps chromium` once).
- Styling: astryx ships prebuilt CSS (`app/globals.css` imports `reset.css` + `astryx.css`; the theme CSS is the prebuilt Agentry theme, see Theme). Our own `stylex.create()` code compiles with `@stylexswc/nextjs-plugin/turbopack`, and `@stylexswc/postcss-plugin` extracts it into the `@stylex;` directive in `app/globals.css`. The compiler only scans `app/` and `src/`, never `node_modules/@astryxdesign`.
- Theme: `src/ui/theme/brand.ts` defines the Agentry theme (`theme-neutral` re-coloured to the user's tweakcn palette (2026-12-08): deep blue `#19398d` / `#6a8dd8`, cool paper beside a white sidebar, 0.5rem corners, raised buttons, Inter for text and headings, JetBrains Mono for code); `pnpm exec astryx theme build src/ui/theme/brand.ts --out src/ui/theme/agentry.css` writes the generated `agentry.{css,js,d.ts}` (do not edit; rebuild after changing `brand.ts` or upgrading astryx). `src/ui/theme/AppTheme.tsx` applies it in the mode from the `agentry_theme` cookie (`system` | `light` | `dark`, helpers in `src/ui/theme/theme-cookie.ts`), read by `app/layout.tsx`. `src/astryx-themes.ts` is the CLI's theme registry and is not imported by the app.
- Shell: `app/(app)/layout.tsx` guards every signed-in page (`requirePageSession()`), renders `<meta name="agentry-csrf">`, and wraps pages in `src/ui/shell/Shell.tsx` (astryx `AppShell` + `Sidebar`). DOM tests import `tests/helpers/dom.ts` for jsdom's missing `<dialog>` methods.

## Reusable components (check here before building new UI; keep this list current)

Generic, reused pieces. New generic UI goes in `src/ui/shared/` with a one-line doc comment saying what it is; add it here.

- `src/ui/shell/NavRail.tsx`: the icon rail left of the sidebar (`items`: id, label, href, icon, isCurrent); hover lifts the glyph and slides a label out, a selection tile glides between items, reduced motion off (2026-12-20).
- `src/ui/agents/ConnectAgent.tsx`: "Connect an agent" button that opens the Connect agents list over the page; `SubagentsSection.tsx`, `BrowserSetting.tsx` (with `ScreenApps.tsx`, the Computer section) beside it and `src/agents/efforts.ts` are the settings agents and bots share (2026-12-21).
- `src/ui/shell/PlaceSwitcher.tsx`: desktop app only: names the Agentry this window shows (this computer or a connected server) above the profile and switches; hidden with only one place (2026-12-21).
- `src/ui/shell/panels/`: the second panel beside the rail. `panel-kind.ts` says which panel a path gets (or `null`: full width), `PanelHost` opens, closes and cross-fades it (the chat list stays mounted), `SectionPanel` / `PanelSection` are the frame and the staggered groups for a panel built on astryx `SideNav`, `panel-feed.ts` (`usePanelState`) is the small store a page and its panel share (Artifacts: what it found, what the panel picked). New section panel: add a kind, a component, a case in `Panel` in `Shell.tsx` (2026-12-20).
- `src/ui/shell/features.tsx`: `FeaturesProvider` + `useFeature('bots')`, which optional parts of Agentry the API has on (default all on); use it instead of importing bot modules to hide or gate bot UI (2026-12-19).
- `src/ui/shared/CapabilitiesBlock.tsx`: tool groups as rows (help, token cost, Loaded / Off, "from preset" / "changed", Reset to preset); `src/ui/shared/PresetCards.tsx`: preset cards to start from; `src/ui/agents/CapabilitiesPanel.tsx` adds the preset picker and Save as preset for agents and bots, `src/agents/capabilities.ts` the mode maths (2026-12-06).
- `src/ui/chat/CanvasSplit.tsx`: a canvas with its chat beside it or full screen (divider that drags shut into full screen, Ask chat button opening an `AskDock`, `CanvasLayoutToggle`); the draft page and Create chats both use it (2026-12-17).
- `src/ui/shared/AskDock.tsx`: a composer floating over a page that is the main surface, with a `header` (last reply or starter chips) and `status` shown while work runs; it closes when the person clicks the content and stays mounted, the caller shows the button that reopens it; give it a `Composer` with `tucked` (2026-12-17). `src/ui/chat/ReplyPeek.tsx` is the newest reply for its header, one line unfolding to Markdown.
- `src/ui/shared/WorkingVeil.tsx`: says work is under way on the surface itself: a blurred veil with changing text and seconds over an empty one, a thin moving line over one with content (2026-12-16, sheets).
- `src/ui/shared/PageTitle.tsx`: `PageTitle` (the h1 of every top-level page, 1.5rem semibold) and `PAGE_PADDING` (room above the title) (2026-12-05).
- `src/ui/shared/BrowserLogo.tsx`: a browser's logo (Chrome, Edge, Brave, Firefox, Chromium) on the white logo tile, from `public/logos/` (2026-12-05, browser cards for desktops).
- `src/ui/shared/IconTile.tsx`: coloured icon tile (agents, environments, cards).
- `src/ui/shared/FolderPicker.tsx`: Finder-style column folder browser (breadcrumb, lazy columns, new folder); takes any `listFolders(path)` loader (2026-11-28, used by the project dialog).
- `src/ui/shared/AppLogo.tsx`: a connected app's or agent's logo (Composio logo host) with a letter-avatar fallback (2026-11-29, Connect cards, Connect agents).
- `src/ui/shared/PromptChips.tsx`: wrapping row of small clickable suggestion chips (starter prompts) (2026-11-28, Ask Agentry on the new-chat page).
- `src/ui/shared/AppFrame.tsx`: runs agent-written HTML in a locked frame (`sandbox="allow-scripts"` only, own CSP via `public/app-frame.html` + `next.config.ts`; theme colours in, height out, own-iframe messages only); `src/ui/chat/AppCard.tsx` is the chat card (Full screen, Download, replaced-by-newer line), `src/chat/mini-app.ts` reads a `show_app` call, also a cut-off one (2026-12-05, mini apps in chat; the card is for any chat, bots store `app` lines). With `live` the frame writes HTML as it arrives, and `kind="slides"` adds the deck runtime of `src/chat/deck.ts`; `src/ui/preview/CanvasView.tsx` is the canvas tab beside agent chats, grouped by `src/chat/canvas.ts` (2026-12-15, live canvas).
- `src/ui/shared/AppThumb.tsx`: an app (`show_app` HTML) as a picture: `AppFrame` at 1280x720 scaled to the width, inert, made only once scrolled into view (2026-12-15, Artifacts page).
- `src/ui/shared/DefinitionRow.tsx`: label/value rows for About panels; `src/ui/shared/CopyButton.tsx`: copy-to-clipboard icon button (2026-11-28, Sandboxes detail).
- `src/ui/shared/RemoteScreen.tsx`: live remote screen (MJPEG stream, falling back to `LiveImage` screenshots) with take-control input: hover, drag, wheel, keys, paste (2026-12-05).
- `src/ui/shared/DesktopScreen.tsx`: a desktop's live screen (VNC, MJPEG fallback) with Take control (the 6081 control lease) and a labelled Full screen button in one toolbar row; takes the environment id, a name and the surrounding words; `screen-control-request.ts` lets a sign-in card ask it to take control when it shows (2026-12-05, bot Watch panel and a desktop's Screen tab).
- `src/ui/shared/VncScreen.tsx`: noVNC remote screen over a WebSocket (view-only or controlling, clipboard both ways); noVNC is imported only in the browser (2026-12-05, Watch).
- `src/ui/shared/LiveImage.tsx`: an image that refreshes itself about once a second while active and the tab is visible, swapping without a flash, with waiting and failed text (2026-12-05, Watch a desktop bot).
- `src/ui/shared/LiveScreenThumb.tsx`: small 16:10 picture of a desktop's screen (takes an environment id, refreshes about every 3 s while `isLive`, once a minute otherwise) that opens something on click (2026-12-05, Overview and the bot roster).
- `src/ui/bots/BotStatusMark.tsx`: `WithStatusMark` puts the working / needs you / paused mark on an avatar and `statusWords` gives the plain words, from `roomStatus` (2026-12-05).
- `src/ui/shared/FullscreenFrame.tsx`: wraps content (a remote screen) with a Full screen button and, in full screen, an overlay bar (your controls + Exit) and optional Keyboard Lock for Esc (2026-12-05, Watch).
- `src/ui/shared/FlowGraph.tsx`: root card joined by elbow lines to a column of status node cards; stacks when narrow (2026-11-29, Tasks tab Flow view).
- `src/kanban/coding.ts` + `src/ui/kanban/CardDialogs.tsx` (`AssigneeFields`): coding-card helpers (assignee choice, card face, suggested summary) and the Assignee + Sandbox fields for a card; generic, no bot imports (2026-12-13).
- `src/ui/kanban/use-card-layer.tsx`: `useCardLayer({ board, cards, agents, tools?, isAssigneeRequired })` gives `open(cardId)`, `create(assignee?)`, `move(card, action)` and a `layer` (CardDrawer + New card + the form a move needs) wired to a `useKanban()` board; the Kanban page and the Office both use it, no bot imports (2026-12-13).
- `src/ui/cards/EntityCard.tsx`: `EntityCard`, `CardGrid` (`layout="grid"`, `"rows"` or `"compact"` for long lists), `Fact` for card grids and bordered lists (Agents, Sandboxes, Scheduled, Skills).
- `src/ui/shared/page-scope.tsx`: `PageScopeProvider` / `usePageScope` / `useChatHref` narrow a shared page to a set of sources (Bot mode: the bots; chats they own, where a chat opens, computers listed first); `src/ui/shared/SourcePicker.tsx` is the From picker over it; `src/ui/shell/section-href.ts` has `useSectionHref()` / `useInBotMode()` so a page's own links stay in Bot mode (2026-12-05).
- `src/ui/preview/ReplayPlayer.tsx`: a screen recording (mp4 + steps) with speed 1×/2×/4×, a clickable step list and the pointer from click steps; takes a video address and steps, no bot imports; helpers in `src/preview/replay.ts` (2026-12-05).
- `src/ui/chat/PublishCard.tsx`: card for a published site (address, Open, Copy link, Updated, skipped files); `src/chat/publish-site.ts` reads a `publish_site` result (2026-12-05).
- `src/ui/shared/ApprovalsSetting.tsx`: an agent's or bot's Approvals setting (Ask / Auto-accept edits / Full access + Always allowed list); `src/ui/shared/ApprovalLevelChip.tsx`: composer chip that changes one chat's level; helpers in `src/approvals/levels.ts` (2026-12-06).
- `src/ui/shared/TemplateField.tsx`: a text field whose `{{…}}` references show as removable chips, the value staying plain text; `TemplateContext` gives it the step names, the preview and the picker hook (2026-12-15, workflow steps).
- `src/ui/shared/FormDialog.tsx`: the one dialog layout (title with close, fields, footer note + Cancel + action); use it for every form or confirm dialog that needs fields (2026-11-29).
- `src/ui/shared/StepChecklist.tsx`: rounded checklist of steps (done check, spinner, failed mark with reason, numbered later steps); each step can carry detail or controls (2026-12-05, Add a machine).
- `src/ui/shared/SectionNav.tsx`: side menu of sections for a wide editor dialog (`SECTION_NAV_QUERY` picks the width; `isDisabled` greys a section) (2026-11-29).
- `src/ui/shared/FilterChips.tsx`: row of filter chips with counts (zero stays visible but quiet) and `useStoredChoice(name, fallback, valid)` that remembers the choice in this browser (2026-12-05, Inbox filters).
- `src/ui/shared/UsageLimitBanner.tsx`: warning banner for a turn refused by a spending limit, with Change limit (opens Settings → Usage & limits) (2026-12-05, chat, new chat, bot room).
- `src/ui/problems/ProblemRows.tsx` + `src/problems/use-problems.ts`: open problems as rows with their actions, and the 30 s visible-tab poll (2026-12-05, Inbox and Overview).
- `src/ui/published/PublishHosts.tsx` + `src/publish/hosts.ts`: Published page's host list (Netlify / Vercel tokens saved in the Vault, Agentry link), `PublishSite.tsx` the build-and-publish form; `src/chat/draft.ts` hands a first message to the new-chat composer; guide in `docs/publishing.md` (2026-12-12).
- `src/ui/shared/EntryCards.tsx`: `EntryList` / `EntryCard`, one card per item (text, then what and when with its actions); same props as `SettingList` / `SettingRow` (2026-12-12, Memory page).
- `src/ui/shell/SidebarDock.tsx`: the sidebar's icon row above the profile (label, href, icon; a column when collapsed) (2026-12-12).
- `src/ui/chat/coding-mention.ts` + `src/ui/chat/use-coding-mentions.ts` + `Composer`'s `coding` prop: the `@` menu of coding tools (bots first when `lead` is given) and the rule for a direct send (only a leading `@tool task`; a bot with the same handle wins); `src/ui/chat/CodingRunLine.tsx`: a coding run outside a card stream (the card while running, one line after); `src/ui/chat/BrainReply.tsx`: a run of the chat's brain read as the chat's own reply (its step, then its answer); `src/coding/tools.ts`: coding-tool calls, plan-usage words; `src/chat/delegation.ts`: `isDelegation` and the readers of old and new delegation calls; `src/ui/settings/CodingTools.tsx`: Connect agents list; `src/ui/agents/HandOverCoding.tsx`: the Hand over all coding switch (2026-12-12). No bot imports in any of them.
- `src/ui/shared/ToolStatusBanner.tsx`: dismissible line above the composer when a coding tool is not ready (not installed with its install command and Copy; needs a sign-in in a terminal); dismissal is per tool and state (2026-12-20, ACP tools).
- `src/ui/agents/BrainPickers.tsx`: the Brain and Model pickers side by side (`look`: `field` in a form, `setting` on a settings row, `composer` bare); use it wherever a brain is chosen. It loads a brain's models with `src/coding/use-brain-models.ts`; rows come from `brainRows` / `modelRows` in `src/coding/brain.ts` (also `brainOf`, `brainFields`, `brainLabel`). `src/ui/agents/brain-options.tsx` has `brainIcon`, a brain's logo; a new agent needs `public/logos/<slug>.svg`, the same file in `desktop/assets/logos/`, its slug in `codingLogo` and in `AppLogo`'s `SAVED`. `src/coding/use-harnesses.ts` has `useHarnesses()` and `useModelName()` (a stored model id in words) (2026-12-22).
- `src/ui/shared/NameTile.tsx`: a small tile with a colour and letter from a name, for things without a logo (external agents, added agents) (2026-12-22).
- `src/ui/shared/HostAgentSetup.tsx`: Install / Sign in for an agent on this computer (desktop app), with its progress and code field; sends `HOST_AGENTS_CHANGED` when one is ready (2026-12-20).
- `useInDesktopApp()` in `src/ui/shared/choose-folder.ts`: whether the page runs in the desktop app, safe while rendering; `inDesktopApp()` only in effects and handlers (2026-12-20).
- `src/ui/shared/lift.ts`: `liftStyles.card`, the hover lift for a card you can act on (2026-11-29).
- `src/ui/shared/SettingList.tsx`: `SettingList` + `SettingRow`, bordered setting rows with the control on the right; use for settings in dialogs instead of loose toggles (2026-11-29).
- `src/ui/shared/ViewToggle.tsx`: Grid / List switch and `useViewMode(name)` that remembers it (2026-11-29). Give every `Drawer` a Close button (Ask Agentry sits beside it).
- `src/ui/shared/Entrance.tsx`: slides content in when a tab or section appears; give it a `key` (2026-11-29).
- `src/ui/preview/FileTree.tsx` + `src/preview/tree.ts`: keyboard-accessible file tree built from flat paths (`buildTree` takes a path filter; `FileTree` takes `renderEnd`, `emptyText`, `expandTop`).
- `src/ui/preview/renderers/index.tsx`: `RendererBody` previews a file by type (text, code, CSV, images, PDF, Office as PDF, video with cursor track).
- `src/ui/chat/Markdown.tsx`: Markdown with streaming support and Connect links.
- `src/ui/chat/Notice.tsx`, `ConnectionPill.tsx`: inline notices with retry; live/reconnecting pill.
- `src/ui/preview/BrowserCursor.tsx`: agent cursor, click ripple and focus outline over a page image.
- `src/ui/shell/session-actions.tsx`: chat Rename/Delete dialogs and the star toggle; `src/ui/shell/sidebar-view.ts`: sidebar Group by/Order by/Show helpers.
- `src/ui/chat/use-reduced-motion.ts`, `src/ui/chat/reveal.ts`: reduced-motion hook and text reveal.

## Priorities and backlog

In `docs/backlog.md` (moved there 2026-12-05). Read it before choosing work; mark items DONE with the date there.

## Astryx conventions (installed by `pnpm exec astryx init`)

The managed block below is written by `astryx init`; refresh it with the CLI, do not hand-edit it. In short: read a component's props with `pnpm exec astryx component <Name>` before using it; build layout from astryx components (`Center`, `VStack`, `HStack`, `Layout`, …) instead of raw `<div>`s; style with component props first, then `xstyle` + StyleX tokens, never raw hex/px or `className`/`style`; colors go through the theme, never `:root` overrides; start new pages from `pnpm exec astryx build "<idea>"` / `astryx template`.

<!-- ASTRYX:START -->
Astryx v0.7.17 · 174 components
CLI: run every command as `pnpm exec astryx <cmd>` (shown below as `astryx ...`).

SETUP (once, in app entry e.g. main.tsx) — without these, components render unstyled:
  import "@astryxdesign/core/reset.css";
  import "@astryxdesign/core/astryx.css";

WORKFLOW — start every page from a template, never from scratch:
1. `astryx build "<idea>"` — names the template to scaffold from and the parts it lacks.
2. `astryx template <name> <path>` — scaffold it; keep its frame, gap and padding; replace the content.
3. `astryx component <Name>` to read props before using one; `astryx template <Block>` prints a block example to read for a part it lacks. Astryx names differ from other libraries: buttons, badges, tokens and tabs take their text in `label` (Text, Heading and Link take children), booleans start with `is` or `has` (`isOpen`, `isDisabled`), and every input takes `value` and `onChange`.
Changing an existing page? Keep it: skip step 2 and add components inside its sections; read a block example when it helps.
Before you deliver a build, run `astryx doctor --built <dir>`; don't deliver it if it fails.

RULES:
- No <div> — components handle all layout and spacing.
- Read `astryx docs layout` before changing a template's frame.
- Dense data = rows (Table, List/Item), not Card-wrapped lists. Badge = counts only.
- Style with component props first, then the xstyle prop / StyleX tokens. No raw hex/px.
- THEMES: palettes and custom colors go through the theme, never :root overrides; so does a denser or roomier app (`editor set <name> spacing tight`), never gap and padding changes page by page. A change to one kind of part (the sidebar, its selected item, the gaps in a form) is a theme change too, not props on one page: `editor how "<ask>"` names the `set … --on <part>` line. No app yet: `astryx experimental theme preview app <dir>` makes a starter app that shows the theme. To make or change a theme (colors, fonts, corners, spacing, a look from a picture), prefer the experimental theme editor over hand-written theme files: `astryx experimental theme editor new <name> --like neutral`, then `editor set <name> <thing> <value>` or `editor how "<what you want>"`; wire it with `astryx theme add <name>`; after each change look at it with `astryx experimental theme editor show <name> --png` (takes pictures of real components) and open the PNGs it writes; a theme change is not done until you have looked at the pictures. In code, extend an imported theme to customize it; `theme eject <slug>` only forks source. See `astryx docs theme`.
- SELF-CHECK: re-read the file; replace any className=, style={{…}}, raw <div>/<span>, imported .css/@apply, or hardcoded #hex/px with the component or the xstyle prop + a token.

`astryx help` lists every command. Key ones beyond the workflow:
  search "<query>"   find any component / hook / doc / template
  discover <words>   integrations you could add
  docs <topic>       getting-started, principles, tokens, theme … (`astryx docs` lists all)
  docs cli           commands and API reference
  docs authoring     build an integration package, and every field it holds
  upgrade --from <old version> --apply   run after a dependency bump
To remove this block, run `astryx init --remove-agents`, which removes it from the agent files at the project root and in the folder you run it in; from any other file it leaves, delete everything from ASTRYX:START to ASTRYX:END.
<!-- ASTRYX:END -->

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
