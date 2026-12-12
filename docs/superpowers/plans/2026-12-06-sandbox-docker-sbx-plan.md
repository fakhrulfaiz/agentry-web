# Docker sbx Sandbox Provider (B1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a `docker-sbx` place kind (local first) that runs each sandbox in a Docker sbx microVM while keeping agentry's envd control plane.

**Architecture:** New `Driver` in `agentry-sandbox/src/places/drivers/docker-sbx.ts`, registered in `src/places/registry.ts` / place factory. The sbx microVM is the machine; envd is installed/started inside it (ssh-machine pattern) so exec/files/PTY/DSH/bootstrap stay unchanged. Auth is non-interactive: optional Docker PAT place secret used for `docker sandbox login --username <id> --password-stdin`. Probe surfaces "not logged in / no access / sbx missing" clearly.

**Tech Stack:** agentry-sandbox (Node/TS, Vitest), Docker Sandboxes `sbx` CLI.

**Spec:** `docs/superpowers/specs/2026-12-06-sandbox-ops-and-docker-sbx-design.md` (Design — B)

## Constraints / open questions to resolve while implementing

- Confirm exact local CLI for mountless detached create and stable name/id (`sbx create --name ...`); record the chosen form.
- envd reachability: prefer an SSH-machine-style local tunnel to envd's loopback port inside the microVM (e.g. `sbx exec <id> -- socat TCP:127.0.0.1:49983 STDIO` bridged to a local TCP listener) or `sbx port` if available. Do NOT rely on an interactive terminal.
- Install envd by uploading the binary via `sbx exec` + stdin (like ssh-machine) unless a baked image is available; record decision.
- Network `sites` parity: only claim `sites` if per-sandbox allowlist updates work at runtime; otherwise expose open/off and document the gap.
- Never log PAT/secret values.

## File Structure

- Create: `agentry-sandbox/src/places/drivers/docker-sbx.ts` — driver.
- Modify: `agentry-sandbox/src/places/registry.ts` (or factory) — register `docker-sbx`.
- Modify: `agentry-sandbox/src/store/types.ts` / place config types — place kind/config/secrets shape.
- Modify: `agentry-sandbox/src/http/server.ts` — admin place create/update accepts kind + validates config.
- Test: `agentry-sandbox/tests/docker-sbx.spec.ts` — probe/login/command mapping with injected runner.
- Modify: `agentry-sandbox/CHANGELOG.md`, `docs/backlog.md` (web) — handoff.

## Tasks (minimum viable B1)

### Task 1: Command runner + probe/login mapping
- [ ] Define a small runner interface `{ run(cmd,args,opts?): Promise<{code,stdout,stderr}> }` (injectable; default spawns child_process).
- [ ] Implement `probe()`: check `docker sandbox version`/`ls`; if PAT configured run non-interactive login first (`--password-stdin`); map "not logged in"/missing CLI to `ok:false` with actionable reason.
- [ ] Unit test probe/login mapping (no real sbx).

### Task 2: Driver lifecycle (create/start/stop/destroy/status/listManaged)
- [ ] `create()`: create mountless sbx microVM, upload/start envd inside, record handle `{id,name,workspace,...}`.
- [ ] `start/stop/destroy/status/listManaged` mapped to sbx CLI; `destroy` removes the sbx sandbox.
- [ ] envdEndpoint returns a local tunnel/proxy to envd inside the microVM (resolve open question).
- [ ] Unit tests for command construction/status parsing.

### Task 3: Register kind + config/secrets
- [ ] Add `docker-sbx` to place kind registry/factory; config accepts mode (local), template/image ref, docker username; secret `docker_pat`.
- [ ] Admin place create/update validates and stores PAT sealed (existing secret sealing).
- [ ] Expose in admin UI kind selector (optional) / API.

### Task 4: Capabilities/network mapping
- [ ] Capabilities: persistent, reset (recreate), gpu false initially, network open/off (sites only if proven), snapshots workspace via envd generic path.
- [ ] Document gaps (sites parity, CPU/mem stats).

### Task 5: Verification + handoff
- [ ] `pnpm typecheck && pnpm test -- --run` in agentry-sandbox.
- [ ] Update agentry-sandbox CHANGELOG and web backlog with what landed / what remains (envd tunnel, sites parity, cloud mode).

## Status

- 2026-12-06: plan written; implementation NOT started in this turn (handoff).
- 2026-12-06: foundation landed in `~/code/agentry-sandbox` commit `2c8b3d6`: `docker-sbx` place kind and factory, probe/login with a sealed `docker_pat` (`--password-stdin`), create/start/stop/rm/ls mapping, admin/API config, `open`/`off` network modes, and tests. Task 1, Task 3 and most of Task 4 are done.
- 2026-12-08: network policy changes now flow through the same place model: sandbox service `PUT /v1/sandboxes/{id}/network` (`f4ac349`) and API `PUT /agents/environments/{id}/network` (`7886856`), plus live policy reporting (`761d457`). This does not add `sites` support to `docker-sbx`; its capabilities still expose `open`/`off` only.
- 2026-12-08: corrected CLI from `docker sandbox` to documented `sbx` in sandbox `f0dca0c` (driver + tests). Task 1 complete with correct CLI.
- **Still open (Task 2 / Task 5):** install and start envd inside the sbx microVM, implement `envdEndpoint()` as a local bridge (over `sbx exec`), confirm the real `sbx create` mountless/detached flags and stable name, add port preview, then run the end-to-end live check. `sites` parity and cloud mode remain open questions from the spec. Commits are local on `develop`; nothing was pushed.
