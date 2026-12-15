# Workflows page UI design (Agentry Web)

Date: 2026-12-14. Status: design for review, **build after API Phase 1**
(`~/code/dsh-agents-api/docs/superpowers/specs/2026-12-14-workflows-design.md`,
plan `.../plans/2026-12-14-workflows.md`). Master handoff:
`docs/workflows-handoff.md`. Readiness evidence:
`reports/Workflow API readiness check.md`.

## 1. What this is

A Workflows page in Agentry Web: a visual node-graph canvas for owner-scoped
workflows served by the API, plus run/step views with retry and approval
decisions. Inspired by OpenBot's Workflows page behaviour; **all code is our
own** (React + astryx + StyleX). OpenBot is PolyForm Noncommercial — no code,
CSS, or assets are copied (API spec §12 has the full licence note). Astryx has
no node-graph component, so the canvas is hand-built from astryx tokens;
check `pnpm exec astryx component <Name>` before using any astryx component,
and prefer `src/ui/shared/` reusable pieces (see `AGENTS.md` component list).

## 2. Entry points and layout

- Route: `app/(app)/workflows/page.tsx` (check sibling pages, e.g.
  `app/(app)/scheduled/`, for the current pattern; the shell in
  `app/(app)/layout.tsx` already guards and renders the sidebar).
- Sidebar link: add "Workflows" beside Scheduled tasks (icon: existing
  `src/ui/icons/WorkflowIcon.tsx`).
- Page layout (desktop-first, stacks narrow):
  - Top bar: workflow switcher (title select + New), Save state
    (Saving…/Saved/Conflict), Pause toggle, Run, Stop, Versions, Runs.
  - Canvas (centre): pan/zoom graph of node cards joined by elbow wires.
  - Inspector (right, appears on selection): fields for the selected node.
  - Bottom drawer or right tab: run history + selected run's steps.
- `features` from `GET /agents/workflows/features` gates the add-node menu
  (kinds/triggers/outputs the server accepts). Unsupported kinds are not
  shown; never render a control the API will reject at save... except
  annotations (`text`/`note`/`shape`), which always render.

## 3. Canvas (own component, `src/ui/workflows/`)

Files (keep small, one responsibility each):

- `WorkflowCanvas.tsx` — camera state (pan offset + zoom), pointer handling
  (drag node, drag canvas, click select), SVG edge layer under HTML node
  cards, keyboard delete/undo/redo. Pure view: props are graph + callbacks.
- `WorkflowNodeCard.tsx` — one card per kind (trigger/prompt/agent/llm/
  condition/approval/output/text/note/shape): title row (icon + stepName or
  kind label), 1-2 line body preview, status dot while a run is live
  (reuse the `FlowStatus` words/colours idea from `src/ui/shared/FlowGraph.tsx`
  but do not force-fit its data model), ports as edge anchors.
- `workflow-layout.ts` — pure helpers: `tidy(graph)` layered auto-layout by
  topological level (condition branches offset vertically), edge path points
  (elbow routing), hit-testing helpers. Unit-test these.
- `use-workflow-editor.ts` — editor state machine: graph + revision, undo/redo
  stacks, debounced save (PUT with `baseRevision`), conflict surfacing,
  run polling (2 s while a run is `running|approval`), step actions.
- `WorkflowInspector.tsx` — per-kind field forms built from astryx inputs and
  shared pieces (`SettingList`/`SettingRow`, `FormDialog` where a dialog is
  right). Agent picker lists saved agents from the existing agents API;
  model field is a plain text/select only if the API accepts it (API spec §15).
- `WorkflowRuns.tsx` — run list + step rows (status, output, error, branch),
  Retry (failed/stopped steps), Approve/Decline (approval steps), Cancel run,
  solo-run button per node ("Run this step").
- `WorkflowsPage.tsx` + `NewWorkflowDialog.tsx` (uses `FormDialog`).

Node dragging updates `at`; wires are created by dragging from an out-port to
an in-port (condition out-ports offer yes/no). All mutations go through the
editor hook so undo/redo and autosave stay consistent. Autosave: debounce
800 ms, single in-flight PUT, on 409 show a banner with Reload (fetch detail)
and keep local edits until the user chooses. Never silently overwrite.

## 4. BFF and client (API-first, Phase 1 routes only)

After API Tasks 4+7 land:

- `src/server/allowlist.ts`: add `'workflows'` to `RESERVED_AGENT_IDS`;
  add a `workflow` segment type if ids need pattern checks (follow the
  kanban entries at `src/server/allowlist.ts:230-242`): features, workflows,
  workflow, pause, versions, restore, runs, run, cancel, retry, decision,
  solo-step run. Keep methods tight (GET/POST/PUT/DELETE as in the API spec).
- `src/api/types.ts` + `src/api/client.ts`: typed methods mirroring the API
  spec §6/§8 (features, list, create, get, save, delete, pause, versions,
  restore, startRun, listRuns, getRun, cancelRun, retryStep, decideStep,
  runSoloStep). State-changing calls already go through the CSRF-aware
  client; do not add credential handling.
- Live updates: poll run detail every 2 s while active (visible tab only);
  SSE is a later optimisation (needs a BFF stream route + Last-Event-ID,
  already the house rule for reconnects).

Update `CHANGELOG.md` (dated bullet) and `AGENTS.md`'s reusable-components
list in the same change (house rules).

Canvas implementation choice (**decided by the owner, 2026-12-14**):
OpenBot is behaviour reference only. For the canvas we **vendor and adapt
xyflow's MIT source as much as practical** — we do *not* mount
`<ReactFlow>` as a default-styled drop-in component, and we do *not* import
its CSS. Concretely, at implementation time:

- Clone `xyflow/xyflow` sparsely; snapshot `packages/system/src` and
  `packages/react/src` at a recorded v12 commit (versions seen 2026-12-14:
  `@xyflow/react` 12.12.1, `@xyflow/system` 0.0.84 — re-check latest 12.x
  then, and record the exact commit SHA).
- Vendor into `src/ui/workflows/canvas/`: system core nearly as-is
  (`xypanzoom/`, `xydrag/`, `xyhandle/`, `xyresizer/`, `xyminimap/`,
  `utils/`, `changes/`, `types/` — minus `styles/`); React layer adapted
  (`components/`, `container/`, `store/`, `hooks/`, `contexts/`, `types/`,
  `utils/`, `additional-components/` for MiniMap/Controls, restyled).
- Replace: upstream `styles/*.css` and class-name styling with StyleX +
  astryx tokens; default node/edge components with our `WorkflowNodeCard`
  and edge styling (yes/no branch labels for condition edges); drop
  `classcat` (inline the few uses); keep `zustand` (MIT) as an internal
  dependency of the vendored store, pinned to an exact version.
- Our public surface stays Agentry-shaped: `workflow-layout.ts` maps
  `WorkflowGraph` ⇄ flow nodes/edges and funnels changes into
  `use-workflow-editor.ts` (undo/redo, autosave, revision conflicts).
  The vendored engine is an implementation detail behind that seam.
- Licence hygiene (MIT): add `src/ui/workflows/canvas/LICENSE.xyflow.txt`
  (upstream MIT text + webkid GmbH copyright, copied from the upstream
  LICENSE at vendor time) and `NOTICE.md` (upstream repo, exact commit,
  date, and a list of local modifications). Keep any per-file headers.

Langflow (MIT) and Flowise (Apache-2.0, minus its `enterprise/` carve-out)
remain pattern references only. See `docs/workflows-handoff.md`
"Permissive alternatives".

## 5. Explicit non-goals for the first UI slice

- No AI builder chat, no collaborator presence, no freehand drawing on the
  canvas, no minimap (add only if the canvas proves painful without it).
- No image/asset nodes (API has none yet), no platform trigger/output forms.
- No copying OpenBot's SolidJS canvas behaviour beyond the interaction ideas
  listed in the handoff doc. If an interaction cannot be built cleanly with
  astryx + StyleX, simplify it; do not reach for raw CSS frameworks.

## 6. Spike exception

If the owner wants to *feel* the canvas before the API lands, a throwaway
spike (local state only, clearly labelled, no BFF/API claims) is allowed by
the brainstorming process — but keeping any of it requires coming back
through the API-first order above. Default: skip the spike, build API first.

## 7. Verification

- `pnpm typecheck`, `pnpm test` (unit: `workflow-layout`, editor save/conflict
  logic; component: node card rendering per kind via existing DOM test helpers).
- `pnpm test:e2e` needs the mock API extended or a stubbed workflows fixture —
  follow `tests/e2e` conventions; stop other dev servers first (house rule).
- Manual: `pnpm build` renders the page dynamically without API env vars
  where the pattern requires it (see `AGENTS.md`: pages calling config must
  render dynamically). `pnpm exec astryx doctor --built <dir>` before calling
  the canvas done.
