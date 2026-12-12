# Sandbox Ops Visibility (A2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an ops/governance view for sandbox network/log visibility in agentry-web (NetworkPanel + environment cards/detail) and in the agentry-sandbox admin console, reusing the existing egress-log + `allowed_sites` path.

**Architecture:** Read-only data comes from the existing chain `agentry-sandbox GET /v1/sandboxes/{id}/network-log?group=host` -> dsh-agents-api `/agents/environments/{id}/network-log` -> web BFF catch-all -> `api.getEnvironmentNetworkLog`. The only mutation is the existing template `allowed_sites` PATCH (already used by `NetworkPanel`). A2 adds polling/filtering/count surfacing in web and a per-sandbox network-log panel in the admin HTML. No policy-model change, no deny/approval queue.

**Tech Stack:** agentry-web: Next.js/React, astryx + StyleX, Vitest (`// @vitest-environment jsdom` for DOM tests). agentry-sandbox: Node/TS, Vitest, single-file admin `src/admin/index.html`.

**Spec:** `docs/superpowers/specs/2026-12-06-sandbox-ops-and-docker-sbx-design.md`

## Global Constraints

- A2 only: no deny rules, no blocked-request approval queue, no policy-engine rewrite; `sites` stays an allowlist enforced by the egress proxy.
- Never expose secrets, proxy headers, or destination paths/bodies. The log is host/port/allowed/bytes/time only.
- Web UI: astryx components + tokens; StyleX only for layout glue; no raw hex/px; no other CSS framework. Use existing shared components where they fit.
- Web changes: update `CHANGELOG.md` with every behavior change (dated bullet). Keep `docs/backlog.md` current.
- agentry-sandbox changes: follow its own conventions (pnpm test). Update its CHANGELOG if behavior changes.
- BFF is the catch-all `app/api/agentry/[...path]/route.ts`; do not add a one-off route unless required. API data flows via dsh-agents-api (already wired for network-log).
- Continuity: record decisions/progress in `docs/backlog.md` so another agent can continue.

## Review Focus

- `sites` sandbox with zero log rows: panel shows empty state (not an error/spinner forever) and no blocked-count badge.
- Built-in template on a blocked row: “Allow this site” is disabled and the copy-template hint remains (existing behavior must not regress).
- `open` / `off` / local (non-sandbox) environments: Network tab shows the plain note, never a log fetch/error.
- Polling stops when the tab is not visible / component unmounts (no leaked interval, no setState after unmount).
- Admin network-log view handles missing sandbox, non-`sites` log (logged=false) and fetch errors without breaking the rest of the console.

## File Structure

- Modify: `src/ui/sandboxes/NetworkPanel.tsx` — network governance panel (poll, blocked-only filter, blocked count, refresh).
- Test: `tests/component/NetworkPanel.spec.tsx` (create) — renders states + allow action + filter.
- Modify: `src/ui/sandboxes/overview.ts` — helper to count blocked hosts (pure).
- Test: `tests/unit/sandboxes/overview.spec.ts` (extend/create) — blocked-count helper.
- Modify: `src/ui/sandboxes/EnvironmentDetail.tsx` — show network mode / blocked badge summary; wire refresh.
- Modify: `src/ui/sandboxes/EnvironmentCard.tsx` (only if cheap badge fits; otherwise detail-only) — keep minimal.
- Modify: `app/api/agentry/[...path]/route.ts` — no change expected (catch-all already proxies). Verify only.
- Modify (sandbox repo): `~/code/agentry-sandbox/src/http/server.ts` — admin route to read a sandbox's network log (owner-resolved) for the console.
- Modify (sandbox repo): `~/code/agentry-sandbox/src/admin/index.html` — per-sandbox network log panel + overview hint.
- Modify: `docs/backlog.md`, `CHANGELOG.md` (web) — record progress.

---

### Task 1: Blocked-host count helper (web, pure)

**Files:**
- Modify: `src/ui/sandboxes/overview.ts`
- Test: `tests/unit/sandboxes/overview.spec.ts` (create if absent)

**Interfaces:**
- Produces: `export function blockedHostCount(hosts: { allowed: boolean }[]): number` (number of hosts where `allowed === false`).

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from 'vitest'
import { blockedHostCount } from '@/ui/sandboxes/overview'

describe('blockedHostCount', () => {
  it('counts only blocked hosts', () => {
    expect(blockedHostCount([{ allowed: true }, { allowed: false }, { allowed: false }])).toBe(2)
    expect(blockedHostCount([])).toBe(0)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /home/mffaiz/code/agentry-web && pnpm test -- --run tests/unit/sandboxes/overview.spec.ts`
Expected: FAIL (export missing).

- [ ] **Step 3: Implement `blockedHostCount` in `src/ui/sandboxes/overview.ts`**

Add: `export function blockedHostCount(hosts: { allowed: boolean }[]): number { return hosts.filter((h) => !h.allowed).length }`

- [ ] **Step 4: Run test to verify it passes**

Run: `cd /home/mffaiz/code/agentry-web && pnpm test -- --run tests/unit/sandboxes/overview.spec.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
cd /home/mffaiz/code/agentry-web && git add src/ui/sandboxes/overview.ts tests/unit/sandboxes/overview.spec.ts && git commit -m "feat(sandboxes): add blocked host count helper"
```

### Task 2: NetworkPanel governance UX (web)

**Files:**
- Modify: `src/ui/sandboxes/NetworkPanel.tsx`
- Test: `tests/component/NetworkPanel.spec.tsx`

**Interfaces:**
- Consumes: `api.getEnvironmentNetworkLog(environmentId)` -> `NetworkLogList { object, data: NetworkLogHost[] }`; `api.updateSandboxTemplate`; `blockedHostCount` from `overview.ts`.
- Produces: NetworkPanel that (1) polls while visible (10s) + manual Refresh, (2) shows blocked count + “blocked only” filter, (3) keeps existing Allow action and built-in-template hint, (4) handles open/off/empty/error states.

- [ ] **Step 1: Write the failing component test**

Create `tests/component/NetworkPanel.spec.tsx` (jsdom) that mocks `@/api/client` and `@/chat/use-conversation`. Assert:
- `sites` mode renders host rows and a "Blocked only" filter control and a Refresh button; clicking "Blocked only" hides allowed rows.
- clicking "Allow this site" calls `api.updateSandboxTemplate` with allowed_sites containing the host and calls `onTemplateChanged`.
- `open` mode renders the "Not logged" note and does NOT call `getEnvironmentNetworkLog`.
- `off` mode renders "No internet." and does NOT call `getEnvironmentNetworkLog`.

Keep assertions on visible text/role; follow existing component test style (see other `tests/component/*.spec.tsx`).

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /home/mffaiz/code/agentry-web && pnpm test -- --run tests/component/NetworkPanel.spec.tsx`
Expected: FAIL (missing filter/refresh/callback wiring).

- [ ] **Step 3: Implement NetworkPanel changes**

In `src/ui/sandboxes/NetworkPanel.tsx`:
- add `refreshing`/`filter` state (`'all' | 'blocked'`); compute `rows` via `sortHosts` then filter when blocked-only.
- poll: `useEffect` when `mode==='sites'` sets `const id = window.setInterval(() => { if (document.visibilityState === 'visible') void load() }, 10_000);` and clears on cleanup; also refresh on `visibilitychange` to visible. Guard state updates with a mounted flag.
- UI: header row with `Text` summary (`N sites, M blocked` using `blockedHostCount`) + `Button` Refresh (calls load) + a blocked-only toggle (`Button`/`Switch`/`SegmentedControl` — pick the simplest astryx control already in repo; do not invent styles). Keep the existing table, Allow action, built-in hint, error banner.
- keep existing `allow()` behavior unchanged.

- [ ] **Step 4: Run test to verify it passes**

Run: `cd /home/mffaiz/code/agentry-web && pnpm test -- --run tests/component/NetworkPanel.spec.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
cd /home/mffaiz/code/agentry-web && git add src/ui/sandboxes/NetworkPanel.tsx tests/component/NetworkPanel.spec.tsx && git commit -m "feat(sandboxes): add network governance controls to NetworkPanel"
```

### Task 3: Surface network mode/blocked count in environment detail (web)

**Files:**
- Modify: `src/ui/sandboxes/EnvironmentDetail.tsx`
- (Optionally) Modify: `src/ui/sandboxes/EnvironmentCard.tsx` / `overview.ts` — only if a cheap, non-fetch badge is trivial; prefer detail-only to avoid N extra requests on the list.

**Interfaces:**
- Consumes: `template` (already loaded) via `templateNetworkMode` / `templateFacts`; network log fetched inside NetworkPanel (detail already renders it).
- Produces: detail “About/Network” area shows network mode label and (when sites) the blocked count once the panel has loaded — simplest: let NetworkPanel report count via an optional `onCount(count, blocked)` callback prop, or lift the fetch to detail. Prefer lifting fetch to detail only if it stays small; otherwise add an optional `onSummary({ total, blocked })` prop to NetworkPanel.

- [ ] **Step 1: Write the failing test**

Extend or create `tests/component/EnvironmentDetail.spec.tsx` (or a small focused test) to assert the detail renders a network-mode fact/token (e.g. "Only allowed sites" / "Internet on" / "No internet") for a sandbox template. Mock `@/api/client`.

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /home/mffaiz/code/agentry-web && pnpm test -- --run tests/component/EnvironmentDetail.spec.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement**

- In `EnvironmentDetail.tsx`, show the network mode (use `templateNetworkMode`/`internetText`/`templateFacts`) in the About/facts area so it’s visible without opening the Network tab.
- Add optional `onSummary` prop to `NetworkPanel` to emit `{ total, blocked }` after each load; in detail, store it and show a small “N blocked” token next to the Network tab/heading when `blocked > 0`. This avoids a second fetch.
- Keep card list unchanged (no per-card fetch).

- [ ] **Step 4: Run test to verify it passes**

Run the targeted test.

- [ ] **Step 5: Commit**

```bash
cd /home/mffaiz/code/agentry-web && git add src/ui/sandboxes/EnvironmentDetail.tsx src/ui/sandboxes/NetworkPanel.tsx tests/component/EnvironmentDetail.spec.tsx && git commit -m "feat(sandboxes): surface network mode and blocked count in detail"
```

### Task 4: Admin console network-log panel (sandbox-service)

**Files:**
- Modify: `~/code/agentry-sandbox/src/http/server.ts`
- Modify: `~/code/agentry-sandbox/src/admin/index.html`
- Modify/Create tests: `~/code/agentry-sandbox` existing http/server tests (follow repo convention)

**Interfaces:**
- Produces: admin endpoint `GET /v1/admin/sandboxes/{id}/network-log?group=host&limit=` (admin-auth, same as other `/v1/admin/*`) returning the same shape as the owner route (`{ object, logged, data }`) by resolving owner via `service.ownerOf(id)` then calling `service.networkLog(owner, id, ...)`.
- Admin UI: when a sandbox is selected/inspected, fetch and render grouped host rows (host, requests, last, result). Read-only.

- [ ] **Step 1: Write the failing server test**

Add a test asserting an admin-authed GET to `/v1/admin/sandboxes/{id}/network-log?group=host` returns 200 with `logged` and `data` (and 404 for unknown id / 403/401 without admin key) following existing server test patterns.

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /home/mffaiz/code/agentry-sandbox && pnpm test -- --run <test file>`
Expected: FAIL (route missing).

- [ ] **Step 3: Implement route**

In `src/http/server.ts` admin dispatch, add a branch for `a === 'sandboxes' && action === 'network-log' && method === 'GET'` that resolves owner (`service.ownerOf(id)`), parses `limit/since/group=host` like the owner route, and returns `service.networkLog(...)`.

- [ ] **Step 4: Run test to verify it passes**

Run the targeted test. Then `pnpm test` for the sandbox repo if fast/feasible.

- [ ] **Step 5: Update admin HTML**

In `src/admin/index.html`, add a small “Network log” panel/section for the selected sandbox: fetch the admin network-log endpoint and render a table (host, requests, last, allowed/blocked). Read-only; show empty/error states. Keep the existing console style/structure.

- [ ] **Step 6: Commit (sandbox repo)**

```bash
cd /home/mffaiz/code/agentry-sandbox && git add src/http/server.ts src/admin/index.html <tests> && git commit -m "feat(admin): show sandbox network egress log"
```

### Task 5: Docs and handoff

**Files:**
- Modify: `docs/backlog.md`
- Modify: `CHANGELOG.md`

- [ ] **Step 1: Update backlog**

Mark A2 progress (what landed) and keep B as next, with the spec/plan links.

- [ ] **Step 2: Update CHANGELOG**

Add a dated bullet describing the network governance panel (web) and admin network-log view.

- [ ] **Step 3: Run verification**

Run: `cd /home/mffaiz/code/agentry-web && pnpm typecheck && pnpm test -- --run`
Run: `cd /home/mffaiz/code/agentry-sandbox && pnpm typecheck && pnpm test -- --run` (or targeted).

- [ ] **Step 4: Commit**

```bash
cd /home/mffaiz/code/agentry-web && git add docs/backlog.md CHANGELOG.md && git commit -m "docs: record sandbox A2 network ops progress"
```

## Status

- 2026-12-06: Tasks 1–6 committed: web `9926570` (blocked-count helper), `111e710` (poll/filter/refresh/Allow), `ffe06fe` (detail mode and blocked count), `1a65e7c` (handoff docs); sandbox `877156c` (admin network-log endpoint and console panel).
- 2026-12-08: Follow-on runtime policy committed: web `f2f3659` and `29666e3`; sandbox `f4ac349`; API `7886856` and `761d457`. The Network tab now changes this sandbox's own mode and site list, and the detail reads the live policy from `sandbox.network` / `sandbox.allowed_sites`. Also landed around this work: bot-mode page scrolling (`ae9cb92`) and the view-only VNC cursor (`7805b84`).
- A2 is complete. Checkboxes above are not maintained; use git and `CHANGELOG.md`.

## Follow-on (B, separate plan)

`docker-sbx` place kind (local first), approach 1 (envd inside sbx microVM), PAT sealed secret for non-interactive login. See spec section “Design — B”. Write `docs/superpowers/plans/2026-12-06-sandbox-docker-sbx-plan.md` before implementing B.
