# Workflows — handoff for the next agent session

Date: 2026-12-14. Repo: `agentry-web` (+ API work in `~/code/dsh-agents-api`).
Status: **design + plan written, no feature code written yet.** Start here,
read in order, then implement. Do not re-run the research unless a citation
below fails to check out.

## Read first (in order)

1. This file.
2. `reports/Workflow API readiness check.md` — the verdict: API is **not**
   ready today; what exists (experimental DSH GitHub webhook, schedules,
   in-memory jobs, session approvals) vs what is absent (workflow store,
   runs/steps, generic triggers). Evidence is file+line cited.
3. `~/code/dsh-agents-api/docs/superpowers/specs/2026-12-14-workflows-design.md`
   — the design (data model, routes, runner semantics, validation, limits,
   deferred phases, licence boundary).
4. `~/code/dsh-agents-api/docs/superpowers/plans/2026-12-14-workflows.md`
   — task-by-task implementation plan with tests per task. Execute it in order.
5. `docs/superpowers/specs/2026-12-14-workflows-ui-design.md` (this repo) —
   web canvas/page/BFF plan, only after API Tasks 4+7 land.
6. Recon detail if a design claim is questioned:
   `research_notes/Workflow API readiness check/` (4 notes) and
   `research_notes/Workflow API design recon/` (`api_conventions.md`,
   `execution_substrate.md`). Unconfirmed items are listed in
   `execution_substrate.md` §9 — verify those specific seams before coding on them.

Also obey both repos' `AGENTS.md` (web: this repo; API:
`~/code/dsh-agents-api/AGENTS.md`). Repo rules that bite here: API-first
(no web-only capability), owner-foreign = 404, changelog trio per behaviour
commit (API), dated `CHANGELOG.md` bullet (web), no AI attribution in
commits (commit as `fakhrulfaiz <fakhrulfaiz2003@gmail.com>` in web; follow
the API repo's existing convention there), exact astryx/StyleX pins (web),
`pnpm` on the Node 24 path (web: see `AGENTS.md` Toolchain).

## The one-paragraph answer to "can we port OpenBot's workflow?"

OpenBot (`~/code/openbot`, v0.89.0, Electron/SolidJS) has a persisted visual
graph builder: node kinds trigger/prompt/agent/llm/image/condition/approval/
output + text/note/shape annotations, typed wires (text/image/file, yes/no
branches), triggers (manual/schedule/webhook/message/GitHub/Discord/Telegram/
Slack/email), outputs (notify/channel/file/platforms), durable runs with
steps/versions/retry/pause-for-approval, and an AI graph builder chat — core
files: `packages/contracts/src/ipc-workflows.ts` (model + validation),
`packages/ui/src/features/workflows/WorkflowCanvas.tsx` (~4.5k lines),
`src/renderer/src/features/workflows/workflows-controller.ts` (state),
`WorkflowsCanvas.tsx` (host wiring). Agentry has **no equivalent resource**:
DSH's `workflow` tool is an ephemeral model-written JS script (no saved
graph, no resume/retry/approval), its webhook stack is opt-in experimental
GitHub-only and **not enabled** in `dsh-agents-api`, and Agentry's real
webhooks are paired-chat channel adapters. So the port is: build the API
resources first (spec + plan), then rebuild the canvas in our own
React/astryx components. Later phases: webhook ingress, platform
triggers/outputs, image/asset nodes, loops, AI builder.

## Licence — read before touching OpenBot code

OpenBot is **PolyForm Noncommercial 1.0.0** (`~/code/openbot/LICENSE`):
source-available for noncommercial use; commercial use needs a licence from
`licenses@openbot.run`; distribution must carry the licence text and the
`Required Notice:` lines (Copyright 2026 Synthetify Labs sp. z o.o.). It is
**not** MIT/Apache/permissive. Plan of record: **clean-room reimplementation**
— build to the observed behaviour and contract shapes in the recon notes,
write all code/CSS ourselves, copy nothing. If the owner ever chooses a
personal-use adaptation instead, that is a deliberate decision to accept
PolyForm terms (with notices) for the adapted files; do not drift into it
accidentally. DSH is MIT — keep DeepSeek's notice in files with substantial
copied DSH code.

## Order of work

### API repo (`~/code/dsh-agents-api`) — do this first

Execute `docs/superpowers/plans/2026-12-14-workflows.md` Tasks 1-9 in order:
migration 0029 + store, graph validation, gateway CRUD + versions, runner
with fake executors, real agent/llm seams, run lifecycle routes + notify
kind, schedules + recovery, config + docs. Each task has its tests and the
changelog-trio commit rule. Key seams to verify before relying on them
(recon `execution_substrate.md` §9): in-process idle session creation
signature (`src/gateway/session-create.ts`), whether session-create accepts
a model override for a saved agent, `ctx.llm.stream` collection pattern
(`src/self-learning/reviewer.ts`), Notifier construction
(`src/notify/service.ts` — `notify(owner, item)`, kinds in
`src/notify/types.ts`). Commands: `pnpm typecheck`, `pnpm test` (both run
the DSH pin check; see API `AGENTS.md` working rules).

### Web repo (this repo) — only after API Tasks 4+7

Follow `docs/superpowers/specs/2026-12-14-workflows-ui-design.md`: BFF
allow-list (`src/server/allowlist.ts` — add `workflows` to
`RESERVED_AGENT_IDS`, kanban-style entries), typed client
(`src/api/client.ts`, `src/api/types.ts`), page at
`app/(app)/workflows/page.tsx`, canvas components in `src/ui/workflows/`,
sidebar link (reuse `src/ui/icons/WorkflowIcon.tsx`). Poll run detail 2 s
while active; no SSE in slice 1. Update `CHANGELOG.md` + the
reusable-components list in `AGENTS.md`.

## Acceptance checks for "API ready"

- OpenAPI drift + contract suites green with the new routes; foreign-owner
  ids 404 everywhere; stale-revision PUT 409s with `current`.
- One end-to-end run (trigger→prompt→condition→agent→approval→notify)
  completes via API only, survives an API restart mid-approval, and an
  interrupted running step is `failed` + retryable (never re-posted blindly).
- Schedule trigger fires once after downtime; paused workflow never fires
  and refuses manual start with 409 `workflow_paused`.

## Permissive alternatives (verified 2026-12-14, from each project's LICENSE)

OpenBot is the awkward one (PolyForm Noncommercial). Real MIT/Apache options:

| Project | Licence (verified) | Use for us |
|---|---|---|
| `@xyflow/react` (React Flow v12) | MIT (`packages/react`, repo LICENSE + package.json `license`; unpkg 12.12.1) | **DECIDED 2026-12-14 by owner: vendor/adapt xyflow source (take as much as practical), do not use it as a default-styled `<ReactFlow>` drop-in.** Sparse-clone `packages/system/src` + `packages/react/src` at a recorded v12 commit into `src/ui/workflows/canvas/`; replace its CSS/classnames with StyleX + astryx tokens; keep zustand (MIT) internal, exact-pinned; ship `LICENSE.xyflow.txt` + `NOTICE.md` (upstream commit + modification list). Detail: UI spec §3 decision note. |
| Langflow (`langflow-ai/langflow`) | MIT (repo LICENSE, © 2024 Langflow) | Reference app for a visual AI-flow builder; full Python backend, not drop-in for Next/astryx. Adapt patterns, keep MIT notice if code is reused. |
| Flowise (`FlowiseAI/Flowise`) | Apache-2.0 for the main tree; `packages/server/src/enterprise` + marked files are under a separate Commercial License (LICENSE.md) | Reference app (Node/React LLM builder). Reuse only outside the enterprise carve-out; Apache obligations: keep LICENSE/NOTICE, mark changes. |
| Rete.js (`retejs/rete`) | MIT (repo LICENSE, © 2018 Vitaliy Stoliarov) | Framework-agnostic node-editor engine; no first-class React binding in core. Heavier lift than xyflow for React. |
| Node-RED (`node-red/node-red`) | Apache-2.0 (OpenJS Foundation) | Mature flow editor/runtime reference; older UI paradigm, not React. |

Not permissive — do not treat as "open source" for copying: n8n
(Sustainable Use License — internal/noncommercial use only), Windmill
(AGPLv3 frontend/backend + proprietary enterprise/CE terms), ComfyUI
(GPLv3 copyleft), OpenBot (PolyForm Noncommercial).

## What not to do

- Do not build the web canvas against a mock and call it the feature
  (API-first rule). A labelled throwaway spike is the only exception.
- Do not copy OpenBot source/CSS/assets (see Licence above).
- Do not reuse DSH's `workflow` script engine as the runner (spec §3B), and
  do not edit the pinned DSH checkout — upstream seams go through PRs.
- Do not store model prompts/history in Postgres; the Session log stays truth.
- Do not claim a live check you did not run; write "not run" in the changes doc.

## Backlog pointer

What is still open for workflows: `docs/backlog.md` (this repo), Add-ons and workflows
(search "Workflows (OpenBot port)"). Update it as slices land; delete the
entry when the Phase-1 API + UI slice is done.
