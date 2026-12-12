# Sandbox ops visibility (A2) + Docker sbx provider (B) — design

Status: **A2 implemented; B foundation landed, not end-to-end** (2026-12-08).

Owner handoff: this doc + `docs/backlog.md` are the source of truth if work continues in a new session.

## Implementation status (2026-12-08)

- **A2 (done):** web Network tab polls the egress log while visible, sorts blocked first, filters blocked-only, shows the blocked count in detail, and keeps the template allow action. The sandbox-service admin console has the read-only per-sandbox network log. Web commits `9926570`, `111e710`, `ffe06fe`, `1a65e7c`; sandbox commit `877156c`.
- **Runtime network policy (done):** the Network tab changes this sandbox's own mode (`open` / `sites` / `off`) and replaces its own `allowed_sites`; the API and sandbox service apply it to a running sandbox immediately. Environment reads now report the live `sandbox.network` / `sandbox.allowed_sites`, not the template. “Allow this site” is still a template change for every sandbox made from it. Web `f2f3659`, `29666e3`; sandbox `f4ac349`; API `7886856`, `761d457`.
- **B (foundation + CLI corrected):** `docker-sbx` place kind, probe/login, lifecycle mapping and config landed in sandbox `2c8b3d6`; CLI corrected from `docker sandbox` to `sbx` in sandbox `f0dca0c`. Not end-to-end: envd is not installed/started inside the microVM, `envdEndpoint()` still throws, and no local tunnel exists. `sites` parity and cloud mode are still unproven/unimplemented.
- All commits are local on `develop`; nothing was pushed.

## Context

Agentry-sandbox (`~/code/agentry-sandbox`, the sandbox orchestrator) runs agent sandboxes behind the Agentry API. It exposes a `Driver`/place model (`src/places/driver.ts`, `src/places/registry.ts`) with place kinds `docker` (container on a Docker daemon, envd injected), `docker-ssh`, `ssh-machine` (envd on a real machine over SSH, no isolation), and `e2b` (hosted, envd already there). Lifecycle/bootstrap/exec/files/PTY/MCP all speak **envd** over the service relay (`src/sandboxes.ts`, `src/places/bootstrap.ts`, `src/http/server.ts`). Network for docker places: per-owner bridge + iptables netguard; modes `open | sites | off` (`src/backends/network-mode.ts`, `network-guard.ts`, `egress-proxy.ts`). `sites` = allowlist enforced by an egress CONNECT proxy, with a per-host egress log (`GET /v1/sandboxes/{id}/network-log`, grouped by host; stored 7 days / 5000 rows per sandbox).

Agentry-web (`~/code/agentry-web`) shows Sandboxes (`src/ui/sandboxes/`: `SandboxesPage`, `EnvironmentCard/Detail`, `NetworkPanel.tsx`, `overview.ts`, `format.ts`). `NetworkPanel` already renders the host-grouped egress log and an “Allow this site” action that PATCHes the template `allowed_sites` (blocked rows only; built-in templates cannot change). Admin is a single-file console (`agentry-sandbox/src/admin/index.html`, served by the service) with overview/sandboxes/limits/places/keys/snapshots.

Docker Sandboxes (`sbx`, https://docs.docker.com/ai/sandboxes/) is a different product: a **microVM per sandbox** with its **own Docker daemon inside**, managed by the `sbx` CLI (local hypervisor) or Docker cloud (API/SDK). Its TUI shows sandbox cards (status/CPU/mem), attach/shell actions, and a **network governance panel** (connection log, allow/block hosts, rules) over deny-by-default policy with approval prompts. Detach/attach = persistent sandbox + reattach to an agent session (`Ctrl+\` / `sbx run --name`).

## Goals

1. **A (first):** “TUI-style” ops/governance visibility for existing sandboxes in **admin console** and **Agentry web** — surface what sbx surfaces: health/resources, network mode, live-ish egress log, and an obvious allow-from-blocked path (security + logs).
2. **B (second):** add **Docker sbx** as a supported sandbox place kind (microVM + own Docker engine), integrated as a normal agentry-sandbox place.

## Non-goals (now)

- Rewriting agentry to be sbx-only or replacing envd globally.
- Full deny-rule / interactive approval-queue policy engine (A3) — A2 stays within the existing allowlist model.
- Cloud sbx in the first B slice (design for it, implement local first).
- Changing the “sites” enforcement mechanism (keep egress proxy) except where needed to expose data.

## Approaches considered

### A (visibility)
- **A1 (small polish):** refresh log, blocked filter, ports/resources on cards, admin log view. Minimal but thin.
- **A2 (recommended, chosen):** ops/governance view in web + admin — live-ish polled log (grouped-by-host + recent), blocked-first with one-click Allow (and clear blocked/wants-access signal + counts), network-mode preset label, health/CPU/mem/ports on cards/detail where available. Reuses existing egress-log + `allowed_sites` path; no policy-model rewrite.
- **A3 (full parity):** A2 + blocked-request approval queue, deny rules, presets. Bigger (proxy/policy model change).

**Chosen: A2.** “TUI-style” = dense ops/governance layout (not a literal terminal theme).

### B (docker sbx provider)
- **B1 (recommended, chosen): sbx microVM as host, keep envd.** New place kind (`docker-sbx`, local first). Driver provisions a mountless sbx microVM, installs/starts envd inside it (ssh-machine pattern), returns envd endpoint. agentry keeps envd/relay/bootstrap/DSH/snapshots/MCP unchanged. Maps lifecycle to sbx (create/run, stop, rm; pause/resume best-effort per sbx semantics) and network to sbx policy aligned with `open|off|sites`.
- **B2 (native sbx, no envd):** drive via `sbx exec/cp/port` or cloud API/SDK; make execution backend pluggable. Cleaner if sbx-only long-term, but a refactor of the control plane.
- **B3 (cloud sbx API/SDK only):** hosted driver like `e2b`. Cloud-only.

**Chosen: B1** (local first). B3-style cloud variant later; B2 only if agentry goes sbx-only.

## Design — A2 (ops/governance visibility)

### Data/behaviour (agentry-sandbox)
- Reuse existing egress collection (`NetworkGuard.collectLog` -> `collectNetworkLog` -> store) and `GET /v1/sandboxes/{id}/network-log?group=host&limit=` (already used by web, `src/http/server.ts` ~651, `src/sandboxes.ts` `networkLog`). Confirm/extend response to support:
  - grouped-by-host (current) with `host, count, allowed, last_at/lastAt, bytes` fields as web expects (`NetworkLogList`).
  - optional recent-request view (non-grouped) for the “feed” (if cheap from store; otherwise poll grouped + show last-seen/blocked-first — acceptable for A2).
- Add **admin** read access to a sandbox’s network log (admin route, owner-resolved like other admin sandbox routes) so the admin console can render it.
- Expose sandbox **resource/health** where available: docker driver can report CPU/mem (docker stats / cgroup) and running processes/ports are already envd concerns; for A2 keep it honest: show what the place/driver knows (state, image, started/last_used, progress, place availability/reason, template network mode/resources). CPU/mem live stats are a stretch goal behind driver capability; do not fake them.
- No change to enforcement: `sites` remains allowlist via egress proxy; `open/off` unchanged.

### Web (agentry-web)
- `NetworkPanel.tsx`: keep Allow-this-site (existing). Add (a) manual refresh + periodic poll while tab visible (e.g. 10–15s) and a “blocked only” filter; (b) blocked-first ordering (already), clearer “blocked / wants access” count; (c) show mode explanation per `open|sites|off` (existing) plus the template’s allowed-sites summary; (d) handle “built-in template can’t change” (existing) with copy-template hint. Do NOT add deny rules or an approval queue.
- `EnvironmentCard.tsx` / `EnvironmentDetail.tsx` / `overview.ts`: surface network mode + “N blocked hosts” badge/count (from network log fetch on detail; cheap count) and ports/health facts already available; make Open terminal / screen / New chat primary actions (already present) consistent.
- `src/api/client.ts` already has `getEnvironmentNetworkLog`; add any small variant only if needed (e.g. since/limit). BFF route already proxies.

### Admin console (agentry-sandbox `src/admin/index.html`)
- Add a per-sandbox network log panel (select a sandbox -> see grouped host log, blocked-first, allowed/blocked, last seen, counts). Read-only in A2 (admin has no template-edit path); link/copy the host and show “allowed by list / blocked”. (Allow-from-admin is optional follow-up; web is the primary edit surface.)
- Add overview counters: sandboxes by state + count with blocked-egress events in window (if available from store) / at least surface “network mode” in sandbox table.
- Keep the existing console visual language (dense, flat, no new build).

### Security/UX notes
- Never expose secrets, proxy headers, or destination paths/bodies (log is host/port/allowed/bytes/time only — already true).
- Allow action edits the template’s `allowed_sites` (existing semantics: applies to sandboxes made from template; running ones pick up on next rule apply — confirm current behaviour and state it in UI copy, which NetworkPanel already does).

## Design — B (docker-sbx place kind)

### Goal
A new place kind `docker-sbx` (name TBD, e.g. `docker-sandbox`/`sbx`) that runs each sandbox in a Docker sbx **microVM** (own Docker engine) but keeps agentry’s envd control plane.

### Driver contract (maps to `Driver`)
- **probe()**: verify `sbx` CLI present + daemon reachable + authenticated (non-interactive). Report version; `hostKeyChanged` n/a. Surface “not logged in / no access” clearly.
- **create()**: `sbx create/run --detach` a mountless sandbox (no host workspace mount; agentry manages workspace via envd volume/dir like today). Ensure envd is installed+running inside (bake into template image OR upload/start like ssh-machine) and reachable; return handle {sbx id/name, endpoint info}. Not provisioned.
- **start/stop/destroy/status/listManaged**: map to sbx start/stop/rm/ls/inspect; `listManaged` by label/name convention.
- **envdEndpoint()**: tunnel or direct address to envd inside the sbx microVM (local: `sbx exec`/port publish or loopback; detail to confirm during implementation). Must satisfy “envd reachable”.
- **capabilities**: persistent, reset (via recreate), network open/off/sites (mapped), no gvisor toggle (microVM already), resources per sbx sizes, snapshots — start with workspace snapshot via envd (generic) only; native disk/memory = stretch.
- **portConnect()**: via `sbx port publish` / exec tunnel.
- **maintain/releaseOwner**: no-op or policy reapply as needed.

### Auth / secrets
- Place config: { kind: 'docker-sbx', mode: 'local'|'cloud', ... }.
- Local: relies on host pre-login OR a stored Docker PAT (sealed secret) used for `sbx login --username <id> --password-stdin` non-interactively before operations/probe. Never log the PAT.
- Cloud: store API/PAT credential sealed (E2B pattern); use Docker Sandboxes cloud API/SDK where practical.
- Probe fails with actionable message when unauthenticated.

### Network mapping
- `off` -> deny-all policy for the sandbox.
- `open` -> allow-all (or balanced+wide) but preserve agentry’s “no LAN/metadata” guarantee as far as sbx allows; document any gap.
- `sites` -> per-sandbox allow rules for the allowlist hosts; our egress-log/allowlist UX (A2) continues to drive `allowed_sites`. Confirm how sbx policy is applied per sandbox locally (kit/policy rules / `--allow-network`) and that we can update running sandboxes.
- If exact `sites` parity (DNS-rebind-safe CONNECT proxy) is not available natively in sbx, keep approach 1 but enforce via our own proxy inside the microVM OR restrict to open/off until sites parity is proven (decision at impl time; record in backlog).

### Lifecycle / detach-attach
- agentry keeps using envd PTY/exec for “terminal/attach” (approach 1). sbx agent-session attach (`Ctrl+\`) is not exposed.
- idle stop/pause: map to `sbx stop` (preserves state); cloud TTL/timeout-action is cloud-only config.

### Files / images
- Mountless sbx sandbox; workspace path managed by agentry/envd as today. DSH runtime injected via bootstrap (envd) as today.
- Template image: use an sbx-compatible base that can run envd + our tooling; or install envd on first boot.

## Testing / verification (when implemented)

- agentry-sandbox: unit tests for the new driver (mocked CLI/API), config parsing, network-mode mapping, probe/login failure messages; existing driver tests unchanged.
- agentry-sandbox: integration/smoke against a host with `sbx` available (gated) for create/start/stop/destroy + envd exec.
- agentry-web: component tests for NetworkPanel (poll/refresh/blocked filter/count/allow action) and card/detail badges; typecheck.
- Admin: manual smoke (single-file console) + route unit test for admin network-log.
- Per AGENTS: `pnpm test` (vitest), `pnpm typecheck`; sandbox repo its own tests. Update CHANGELOG.md + backlog.

## Rollout / order

1. Land A2 (web NetworkPanel + card/detail surfacing + admin network-log panel) with tests/docs. 
2. Land B1 driver (`docker-sbx`, local, PAT secret, envd inside) behind a place kind; document setup.
3. Follow-ups (backlog): CPU/mem live stats, admin allow action, A3 approval queue, sbx cloud variant, sites-parity hardening on sbx, native-sbx evaluation.

## Open questions (resolve at implementation)

- Exact `sbx` CLI invocation/flags for mountless detached create and how to get a stable envd-reachable address/port (local loopback vs port publish vs `sbx exec` tunnel).
- Whether `sbx` local supports per-sandbox network allowlist updates at runtime (needed for `sites` live update); fallback = open/off only for sbx until proven.
- How to run envd inside sbx (baked image vs bootstrap upload) — prefer baked image for reliability, fall back to ssh-machine-style upload.
- CPU/mem stats source for docker driver (cgroup/docker stats) and whether to add to the service API now or later.
