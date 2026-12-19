# Modular features (web): bots optional Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The web app hides Bot mode, `/bots` pages and every bot entry when the API reports `bots` off, and behaves as today when it is on or the API cannot say.

**Architecture:** The app layout fetches `GET /agents/features` per request (it already renders dynamically), passes the answer to the Shell through a small context (`useFeature(id)`), and shared components read that instead of importing bot modules. Bot pages call `notFound()` when the feature is off. No build-time exclusion in this plan.

**Tech Stack:** Next.js App Router (installed version: read `node_modules/next/dist/docs/` before relying on API details), astryx, StyleX, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-19-modular-features-design.md`. The API plan (`~/code/dsh-agents-api/docs/superpowers/plans/2026-12-19-modular-features-api.md`) Tasks 2 and 3 provide `GET /agents/features`; until they land use the mock API.

## Global Constraints

- Default is all features on: an older API without `/agents/features`, a network error or a malformed body all mean "everything enabled".
- The capabilities answer holds booleans only; nothing credential-like reaches the browser.
- Shared code must not import `@/ui/bots` (AGENTS.md, 2026-12-04): this plan removes the five existing violations by reading the feature context instead.
- UI from astryx components and tokens; StyleX only for layout glue (AGENTS.md); no new copy beyond what a state needs.
- Vitest only while working; one e2e run before merging to `main`. Commit by explicit path as `fakhrulfaiz <fakhrulfaiz2003@gmail.com>`, no AI attribution, work on `develop`, no push.
- `CHANGELOG.md` dated bullet; update `AGENTS.md` (reusable components list and the loose-coupling note).

## Review Focus

- Deep link to `/bots/...` with bots off: a 404 page, never a blank shell or a redirect loop.
- Bots on or unknown: the sidebar, Bot mode switch and every page look exactly as before (existing `tests/component/sidebar.spec.tsx` passes unchanged).
- Settings pages that list bots (Vault, Usage limits, Memory, Published) with bots off must not call `listBots` and must not show a bot picker.
- A stale tab: features changing between renders (an operator flips the flag and restarts the API) shows the new state on the next navigation, not a half state.
- Kanban chat view and the Agents page's evolution dialog with bots off: the page renders without them.

---

### Task 0: Release gate (before any other task; the user's condition 2026-12-19)

Nothing in this plan starts until everything already built is on `develop`, pushed, and released as a new version on GitHub. Ask the user before each push and each merge; none is pre-approved.

- [ ] **Step 1: `develop` holds all finished work** (the live canvas, Univer editors and the connector catalog are committed; `git status --short` is empty) and is green: `pnpm typecheck && pnpm exec vitest run` pass (known flake: `tests/component/reveal.spec.tsx` under load).
- [ ] **Step 2: The API release is out first** (API plan Task 0), because this web version talks to that API.
- [ ] **Step 3: Version and notes:** set `package.json` `version` to `0.7.0`, turn the CHANGELOG `## Unreleased` content into `## 0.7.0 - <date>` with a new empty `## Unreleased` above it (the PR fails on an unchanged version and the release notes come from the `## <version>` section; see `.github/workflows/publish.yml`).
- [ ] **Step 4: Run the one e2e pass** (`pnpm test:e2e`, stop other dev servers first), push `develop`, open the `develop` → `main` pull request, wait for CI, and hand the merge to the user. After the merge, confirm the tag `v0.7.0`, the GHCR image and the GitHub Release (`gh release view v0.7.0`).
- [ ] **Step 5: Continue the work on `develop`.**

### Task 1: Features client, context and layout wiring

**Files:**
- Create: `src/ui/shell/features.tsx`
- Modify: `src/api/client.ts` (`getFeatures()`), `src/api/types.ts` (`Features` type), `src/server/allowlist.ts` (allow `GET agents/features`; add `'features'` to the reserved agent ids at line 5), `app/(app)/layout.tsx`, `src/ui/shell/Shell.tsx`
- Test: `tests/unit/features.spec.ts`, `tests/unit/allowlist-features.spec.ts`

**Interfaces:**
- Produces: `type FeatureId = 'bots'`; `interface Features { bots: boolean }`; `export const ALL_FEATURES_ON: Features`; `export function parseFeatures(body: unknown): Features` (anything unusable → `ALL_FEATURES_ON`; a feature is off only when the body says `enabled: false`); `export function FeaturesProvider({ features, children })`; `export function useFeature(id: FeatureId): boolean`; `api.getFeatures(): Promise<Features>` (never throws, returns `ALL_FEATURES_ON` on failure).
- Wire it consumes: `{ object: 'agentry.features', data: { bots: { enabled: boolean } } }`.

- [ ] **Step 1: Write failing tests:** `parseFeatures reads enabled false as off`, `parseFeatures treats a missing key, null, a string and an HTML body as all on`, `the allow-list lets GET agents/features through and refuses POST`, `an agent id "features" is not routed as an agent`.
- [ ] **Step 2: Run** `pnpm exec vitest run tests/unit/features.spec.ts tests/unit/allowlist-features.spec.ts` → FAIL.
- [ ] **Step 3: Implement** the types, client method, allow-list entry, provider, and layout fetch (server side, in `app/(app)/layout.tsx`, passed to `Shell`).
- [ ] **Step 4: Run tests → PASS;** `pnpm typecheck`. **Step 5: Commit:** `feat: read the API's feature list in the shell`.

### Task 2: Shell and bot pages follow the feature

**Files:**
- Modify: `src/ui/shell/Sidebar.tsx` (lines about 37, 152, 579-591, 618-674: `isBots` and the Bot mode switch and `BotSidebarRoster` only when `useFeature('bots')`), `src/ui/shell/SidebarDock.tsx` if it carries bot links, `app/(app)/bots/layout.tsx` (new: `notFound()` when off; keep the existing pages), `app/(app)/overview/page.tsx`
- Test: `tests/component/sidebar.spec.tsx` (extend), `tests/component/bots-gate.spec.tsx`

**Interfaces:**
- Consumes: `FeaturesProvider`, `useFeature` from Task 1.

- [ ] **Step 1: Write failing tests:** `sidebar with bots off has no Bot mode switch, no roster and no /bots links`, `sidebar with bots on is unchanged` (existing expectations), `the bots layout renders notFound when off` (call the layout with a features value of off and assert it throws Next's not-found signal; read the installed docs for how `notFound` is detected in tests).
- [ ] **Step 2: Run → FAIL.** **Step 3: Implement.** **Step 4: Run the sidebar and gate specs → PASS.** **Step 5: Commit:** `feat: hide Bot mode and bot pages when bots is off`.

### Task 3: Remove bot imports from shared pages

**Files:**
- Modify: `src/ui/agents/AgentsPage.tsx` (line about 41: `EvolutionDialog` import from `@/ui/bots`), `app/(app)/kanban/page.tsx` and `ChatKanban` placement (move `ChatKanban` out of `src/ui/bots` to `src/ui/kanban/` if it has no bot dependency; otherwise pass it in through the page), `src/ui/overview/*` (Overview is a bot page: move under `src/ui/bots/overview` or redirect), `src/ui/settings/VaultPage.tsx` (line about 33), `UsageLimitsPage.tsx` (about 79), `MemoryPage` (about 47), `PublishedPage.tsx` (about 79): call `api.listBots()` only when `useFeature('bots')`
- Test: `tests/component/shared-without-bots.spec.tsx`, `tests/unit/no-bot-imports.spec.ts`

**Interfaces:**
- Produces: a unit test that fails when any file outside `src/ui/bots` and `app/(app)/bots` imports `@/ui/bots` (allow-list kept in the test for the few legitimate route files, each with a comment).

- [ ] **Step 1: Write failing tests:** `no-bot-imports` (reads every `src/**/*.ts(x)` outside the bot folders, asserts no `@/ui/bots` import except the allow-listed files), `Vault, UsageLimits, Memory and Published do not call listBots when bots is off` (spy on the api mock), `the Agents page renders without the evolution dialog when off`, `the Kanban page renders without the chat view when off`.
- [ ] **Step 2: Run → FAIL.** **Step 3: Implement** the moves and gates. **Step 4: Run** the new specs and `pnpm exec vitest run tests/component` → PASS, `pnpm typecheck`. **Step 5: Commit:** `refactor: shared pages no longer import bot modules`.

### Task 4: Run the web tests per edition and document

**Files:**
- Modify: `tests/helpers/` (add `withFeatures(features)` render helper), the component specs that assume bots, `AGENTS.md` (loose-coupling note now enforced by `tests/unit/no-bot-imports.spec.ts`; new feature context in the reusable list), `CHANGELOG.md`, `docs/backlog.md`

**Interfaces:**
- Produces: `withFeatures(features: Partial<Features>): (ui: ReactElement) => ReactElement` in `tests/helpers/features.tsx`.

- [ ] **Step 1: Add the helper and a script** `test:no-bots` in `package.json` that runs the component and unit specs with the mock API reporting `bots` off (the mock lives in `mock/agentry-mock.ts`: add `GET /agents/features` driven by an env var `MOCK_FEATURES_DISABLE`).
- [ ] **Step 2: Run** `pnpm test:no-bots` and mark bot-specific specs with `describe.skipIf` on the helper's flag; list each in the commit message.
- [ ] **Step 3: Docs.** **Step 4: Run** `pnpm typecheck && pnpm exec vitest run && pnpm test:no-bots`. **Step 5: Commit:** `test: web specs run with and without bots`.
