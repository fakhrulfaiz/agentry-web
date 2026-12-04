# Agentry Web — agent guide

Read this first in every session. `CLAUDE.md` is a symlink to this file; edit `AGENTS.md`.

## What this is

**Agentry Web**: the claude.ai-style frontend for Agentry. Next.js (App Router) + astryx design system + StyleX, with a backend-for-frontend (BFF) that keeps every Agentry credential out of the browser. Backend: Agentry API in `~/code/dsh-agents-api` (`@agentry/api`, OpenAI Agents API–compatible; see its `AGENTS.md`).

## Status

- F1 (shell + sign-in + chat): **implemented** on `feat/f1` (all 8 plan tasks). The final whole-branch review is done and its fixes are in (Markdown images, Keycloak refresh/logout hardening, stream snapshot ordering, security headers). Keycloak live check DONE 2026-11-28 (P0 below). **Pending:** the live check against a real Agentry (`docs/live-check.md` has no recorded result).
  - Spec: `docs/superpowers/specs/2026-11-08-agentry-web-f1-design.md`
  - Plan: `docs/superpowers/plans/2026-11-08-agentry-web-f1.md` (8 tasks)
- F1.1 (chat fidelity): **implemented** on `feat/f1-1` and through its final review fix wave. Live reasoning and tool cards from the real backend's item log, expandable subagent cards, the Trajectory view (ledger, overview, Event details), the full-featured composer (model and effort for new chats and mid-chat, slash-command slot), chat title menu with starred chats, and less rounded inputs. Pinned by fixtures recorded from the live backend (`tests/fixtures/live/`).
  - Plan: `docs/superpowers/plans/2026-11-09-f1-1-chat-fidelity.md`
- Agentry Sandbox (2026-11-24, backend only): separate service `~/code/agentry-sandbox` (Docker, E2B envd, egress guard, configurable limits) is the API's `sandbox` environment provider; chats on a sandbox environment run every tool inside it (plan `docs/superpowers/plans/2026-11-25-agentry-sandbox-integration.md`, spec `docs/superpowers/specs/2026-11-25-agentry-sandbox-design.md`). Plan 3 (web, 2026-11-24, complete): named environments with live sandbox state, Start/Stop/Reset and New chat here on the detail page, the two-pane template editor (software, startup, variables, internet and CPU/memory limits), "Runs on" choices in plain words with availability, the Providers tab with the standard image's software, and provider and state in the composer's environment menu. Dev: start `agentry-sandbox` before the API and set `AGENTRY_SANDBOX_URL`/`AGENTRY_SANDBOX_KEY` for it. User guide (setup, tutorial, limits, API, troubleshooting): `docs/sandboxes.md`.
- Agents page (2026-11-10): saved agents CRUD at `/agents`, bundled starters, agent menu in new chats, per-agent app grants enforced by the API (spec `docs/superpowers/specs/2026-11-10-agents-page-design.md`). Done 2026-11-28 (spec `2026-11-26-agents-import-and-owner-connectors-design.md`): import from a GitHub/gist link or pasted text, Export (JSON/Markdown), Save as agent on a subagent card, connector keys in the API (every session, scheduled runs included), BFF soft app note removed. Delegating to a saved agent by name DONE 2026-11-29 (API CHANGELOG: accepts a unique name or id). Still to do: deleting `src/server/connectors-store.ts` once no file entries are left (it only migrates old keys now).
- Later specs: F2 admin, F3 artifacts/files, F4 trace inspector + subagent views (F4 also: keyboard access for the trajectory overview). Drafts 2026-11-26 (not built, open questions inside): F3 remainder `docs/superpowers/specs/2026-11-26-f3-workspace-panel-design.md` + plan `docs/superpowers/plans/2026-11-26-f3-workspace-panel.md`; F4 `docs/superpowers/specs/2026-11-26-f4-trace-inspector-design.md` + plan `docs/superpowers/plans/2026-11-26-f4-trace-inspector.md`.

## Working-tree provenance (2026-11-10)

Parts of the current uncommitted work under `main` were authored by a different agent session (skills/commands `/` menu, the Artifacts page, the scheduled-list restyle and wire-type updates, fonts, the thinking row and single-scrollbar fixes — see their CHANGELOG entries). Commits per the user's call come later; until then:

- Scheduled tasks detail page (`/scheduled/{id}`, `src/ui/scheduled/ScheduleDetail.tsx` + route + `tests/component/schedule-detail.spec.tsx`): authored 2026-11-10 in a separate session (mockups: claude.ai detail + DeepSeek automation panel).
- `tests/component/slash-menu.spec.tsx` mock typing was fixed by the detail-page session so `pnpm typecheck` passes.
- Artifacts rewiring (2026-11-10, this session): the other agent's Artifacts page was built against the F3 cowork spec (`GET /v1/agents/artifacts`), which the backend never implemented; `src/api/client.ts` (`listSessionArtifacts`), `src/api/types.ts` (`SessionArtifactEntry/List`, slimmed `Artifact`), `src/artifacts/{artifact.ts,kind.ts}`, `src/ui/artifacts/*`, `src/ui/chat/SessionArtifacts.tsx`, `src/server/{allowlist.ts,artifact-bytes.ts}` and `app/api/agentry/agents/sessions/[id]/artifacts/[...path]/route.ts` (the old `agents/artifacts/[id]/content` route is deleted) now speak the backend's per-session endpoints. Suite flakiness (reveal, schedule-detail, agent-form, sandboxes hitting the 5s timeout) was CPU contention from one worker per core on heavy jsdom renders; `vitest.config.ts` now sets `maxWorkers: 3` (2026-11-26). If a full run still times out on a loaded machine, use `--no-file-parallelism`.
- The cards 403 test and the trajectory draft test listed here earlier pass (checked 2026-11-26; the 403 test's dynamic import is now static).

## Resume / start the F1 plan

In a Claude Code session opened in `~/code/agentry-web`, say:

> Execute docs/superpowers/plans/2026-11-08-agentry-web-f1.md with subagent-driven-development (implementers on Opus, reviewers on Sonnet).

Progress is tracked in the plan's ledger under `.superpowers/sdd/` (git-ignored); if one exists, resume from it instead of restarting.

## Rules

- Never add `Co-Authored-By` or any AI attribution to commits or PRs. Commit as `fakhrulfaiz <fakhrulfaiz2003@gmail.com>`.
- Follow the plan's Global Constraints (below).
- Update `CHANGELOG.md` with every behavior change (dated bullet).

## Agents and bots stay loosely coupled (user's decision 2026-12-04)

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
- Exact dependency versions (no `^`/`~`) for astryx (`0.7.17`) and StyleX (`0.19.1`, including the `@stylexswc/*` compiler packages).

## Toolchain and commands

- The `pnpm` on the default WSL PATH is a Windows binary. Prefix shells with `export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH` (Node 24, pnpm 11).
- Launchers (README "Running it"): `scripts/dev.sh` (`next dev`), `scripts/dev.sh image` (Docker image → `dist/agentry-web-<tag>.tar`), `scripts/start.sh` (deploys the newest tar as container `agentry-web`; `--no-docker` for `next start`). All check that the Agentry API is up first.
- Branches: work on `develop`; `main` only via a `develop` → `main` PR. CI (`.github/workflows/ci.yml`) runs typecheck + Vitest on pushes to `develop`, plus e2e and a Docker build on PRs to `main`; `publish.yml` releases on merge to `main`: image to GHCR, tag `v<version>`, GitHub Release. A release needs a new `package.json` version (the PR fails otherwise) and a `## <version>` CHANGELOG section for its notes.
- `pnpm dev` · `pnpm build` · `pnpm start` · `pnpm typecheck` · `pnpm test` (Vitest) · `pnpm test:e2e` (Playwright).
- pnpm 11 blocks dependency build scripts; decisions live in `pnpm-workspace.yaml` (`allowBuilds`).

## Project conventions

- Layout: routes in `app/` (repo root); all other code in `src/` (`src/config`, `src/server`, `src/api`, `src/chat`, `src/ui`). The `@/*` alias maps to `src/*` (tsconfig and Vitest).
- Configuration: read it only through `getConfig()` from `@/config/env` (server-only, memoized). `instrumentation.ts` validates it when the Node server starts and exits on a `ConfigError`. Pages and routes that call `getConfig()` must render dynamically so `pnpm build` works without env vars.
- Server-only modules import `server-only`; Vitest aliases it to `tests/stubs/server-only.ts`.
- Tests: `tests/unit/**/*.spec.ts` and `tests/component/**/*.spec.tsx` (Vitest, `node` environment by default; DOM tests start with `// @vitest-environment jsdom`), `tests/e2e/` (Playwright). Vitest does not compile StyleX: `tests/stubs/stylex-setup.ts` (a setup file) makes our `stylex.create()` return empty styles. `pnpm test:e2e` starts the mock API (port 4019) and `next dev` (port 3019, apikey mode) itself, so stop other dev servers first; Chromium needs its system libraries (`sudo pnpm exec playwright install-deps chromium` once).
- Styling: astryx ships prebuilt CSS (`app/globals.css` imports `reset.css` + `astryx.css`; the theme CSS is the prebuilt Agentry theme, see Theme). Our own `stylex.create()` code compiles with `@stylexswc/nextjs-plugin/turbopack`, and `@stylexswc/postcss-plugin` extracts it into the `@stylex;` directive in `app/globals.css`. The compiler only scans `app/` and `src/`, never `node_modules/@astryxdesign`.
- Theme: `src/ui/theme/brand.ts` defines the Agentry theme (`theme-neutral` re-coloured to a shadcn-style palette: blue accent `#3b82f6`, flat neutral greys, small radii, Inter for text and headings, JetBrains Mono for code); `pnpm exec astryx theme build src/ui/theme/brand.ts --out src/ui/theme/agentry.css` writes the generated `agentry.{css,js,d.ts}` (do not edit; rebuild after changing `brand.ts` or upgrading astryx). `src/ui/theme/AppTheme.tsx` applies it in the mode from the `agentry_theme` cookie (`system` | `light` | `dark`, helpers in `src/ui/theme/theme-cookie.ts`), read by `app/layout.tsx`. `src/astryx-themes.ts` is the CLI's theme registry and is not imported by the app.
- Shell: `app/(app)/layout.tsx` guards every signed-in page (`requirePageSession()`), renders `<meta name="agentry-csrf">`, and wraps pages in `src/ui/shell/Shell.tsx` (astryx `AppShell` + `Sidebar`). DOM tests import `tests/helpers/dom.ts` for jsdom's missing `<dialog>` methods.

## Reusable components (check here before building new UI; keep this list current)

Generic, reused pieces. New generic UI goes in `src/ui/shared/` with a one-line doc comment saying what it is; add it here.

- `src/ui/shared/IconTile.tsx`: coloured icon tile (agents, environments, cards).
- `src/ui/shared/FolderPicker.tsx`: Finder-style column folder browser (breadcrumb, lazy columns, new folder); takes any `listFolders(path)` loader (2026-11-28, used by the project dialog).
- `src/ui/shared/AppLogo.tsx`: a connected app's or agent's logo (Composio logo host) with a letter-avatar fallback (2026-11-29, Connect cards, Connect agents).
- `src/ui/shared/PromptChips.tsx`: wrapping row of small clickable suggestion chips (starter prompts) (2026-11-28, Ask Agentry on the new-chat page).
- `src/ui/shared/DefinitionRow.tsx`: label/value rows for About panels; `src/ui/shared/CopyButton.tsx`: copy-to-clipboard icon button (2026-11-28, Sandboxes detail).
- `src/ui/shared/FlowGraph.tsx`: root card joined by elbow lines to a column of status node cards; stacks when narrow (2026-11-29, Tasks tab Flow view).
- `src/ui/cards/EntityCard.tsx`: `EntityCard`, `CardGrid` (`layout="grid"`, `"rows"` or `"compact"` for long lists), `Fact` for card grids and bordered lists (Agents, Sandboxes, Scheduled, Skills).
- `src/ui/shared/FormDialog.tsx`: the one dialog layout (title with close, fields, footer note + Cancel + action); use it for every form or confirm dialog that needs fields (2026-11-29).
- `src/ui/shared/SectionNav.tsx`: side menu of sections for a wide editor dialog (`SECTION_NAV_QUERY` picks the width) (2026-11-29).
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
