# Model step modes (Generate, Decide, Structured) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the workflow model step (`llm`) a Mode (Generate, Decide, Structured) so it can route to one or several branches from a fixed list, or return validated JSON, with the model picked from the model list.

**Architecture:** The `llm` node keeps its kind and gains scalar fields (`mode`, `choices`, `multiple`, `schema`). The API executor asks for JSON in the prompt, parses tolerantly, validates, retries once. A step record gains `branches: string[]`; an edge is taken when its branch is in that list. The web graph rules mirror the API's.

**Tech Stack:** TypeScript, Vitest; API repo `~/code/dsh-agents-api` (`src/workflows/`, tests in `tests/`), web repo `~/code/agentry-web` (Next.js, astryx, StyleX).

**Spec:** `docs/superpowers/specs/2026-12-16-model-step-modes-design.md` (web repo), including its "Changes found while planning" section.

## Global Constraints

- No `Co-Authored-By`, "Generated with" or any AI attribution in commits, PRs or code comments. Commit as `fakhrulfaiz <fakhrulfaiz2003@gmail.com>`; never a maistorage address.
- Node `fields` are `Record<string, string | number | boolean>`: no arrays or objects in a field.
- `mode` values: `generate` (also when absent), `decide`, `structured`. At most 20 choices. A choice name is not `else` or `error`, and is unique (same rules as `switchCases`).
- `choices` text: one per line, `name: description`. `schema` text: one per line, `name: type: description`, type one of `string`, `number`, `boolean`, `list`.
- Retry once on an invalid reply. Decide: then `else`. Structured: then the step fails with the validation message.
- Old step records with only `branch` must keep working.
- Web: astryx components and tokens, no raw `<div>`, no `className`/`style`; no explanatory copy in the UI (only errors, destructive effects, warnings, formats). Add generic UI to `src/ui/shared/` only if reused.
- Update `CHANGELOG.md` in both repos (dated bullet). Web: work on `develop`. Vitest only while working; no e2e run (user's rule).
- Pnpm: `export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH`.

## Review Focus

- Model replies with prose around the JSON, or a fenced block: still parsed.
- Model names a choice with different case or spacing (`Billing `): matches the configured name.
- Model names a choice twice, or one not in the list: duplicates collapse; any unknown name makes the reply invalid.
- `multiple` off but the model gives two choices: invalid, retried, then `else`.
- Decide step with zero configured choices, or an empty list reply: run goes to `else` (zero choices fails the step with "add at least one choice").
- A choice renamed or removed in the editor: its wires follow the rename or are dropped; saved edges to a vanished choice are rejected by the API.
- An old run's step with only `branch`: its edge is still taken.

---

### Task 1: API types and graph rules

**Files:**
- Modify: `~/code/dsh-agents-api/src/workflows/types.ts`, `~/code/dsh-agents-api/src/workflows/graph.ts`
- Test: `~/code/dsh-agents-api/tests/workflows-graph.spec.ts`

**Interfaces:**
- Produces: `WorkflowStep.branches?: string[]`; `export const MODES = ['generate', 'decide', 'structured'] as const`; `export const nodeMode = (node: WorkflowNode): 'generate' | 'decide' | 'structured'`; `export const decisionChoices = (node: WorkflowNode): Array<{ name: string; description: string }>`; `export const schemaFields = (node: WorkflowNode): Array<{ name: string; type: 'string' | 'number' | 'boolean' | 'list'; description: string }>`. `ways` for an `llm` node in decide mode is the choice names plus `else` (used by the edge check at graph.ts:137).

- [ ] **Step 1: Write failing tests** in `workflows-graph.spec.ts`: `'accepts an edge out of a decide step on one of its choices or else'`; `'rejects an edge out of a decide step on a name that is not a choice'`; `'rejects an unknown mode, more than 20 choices, and a choice called else or error'`; `'reads choices as name: description lines, trimmed and unique'`; `'treats an llm node without a mode as generate and gives its edges no branch'`.
- [ ] **Step 2: Run** `pnpm exec vitest run tests/workflows-graph.spec.ts`; expect the new tests to FAIL.
- [ ] **Step 3: Implement** the exports above in `graph.ts` (parse lines, split on the first `:`; schema lines on the first two `:`; unknown type falls back to `string`), `branches?: string[]` on the step type with a doc comment ("the branches taken; `branch` stays the first for old readers"), mode validation in the node-fields check (`mode must be generate, decide or structured`, `at most 20 choices`, choice-name rule), and decide-mode ways in the edge check (error message for a bad branch out of a decide step mirrors the switch one).
- [ ] **Step 4: Run** the same file; expect PASS. Run `pnpm exec tsc --noEmit` (or the repo's typecheck script) clean.
- [ ] **Step 5: Commit** `git add -- src/workflows/types.ts src/workflows/graph.ts tests/workflows-graph.spec.ts && git commit -m "workflows: model step modes in graph rules"`.

### Task 2: API reply parsing

**Files:**
- Create: `~/code/dsh-agents-api/src/workflows/model-reply.ts`
- Test: `~/code/dsh-agents-api/tests/workflows-model-reply.spec.ts`

**Interfaces:**
- Consumes: `decisionChoices`, `schemaFields`, `nodeMode` (Task 1).
- Produces:
  - `decisionInstruction(choices: Choice[], multiple: boolean): string`, the system text asking for JSON `{"choices": [...]}`, listing each name with its description.
  - `parseDecision(text: string, choices: Choice[], multiple: boolean): { ok: true; names: string[] } | { ok: false; problem: string }`.
  - `structuredInstruction(fields: SchemaField[]): string`.
  - `parseStructured(text: string, fields: SchemaField[]): { ok: true; json: Record<string, unknown> } | { ok: false; problem: string }`.
  Both parsers read the first complete JSON object in the text, tolerating prose and ```json fences (reuse `extractJsonObject` from `src/self-learning/reviewer.ts` by exporting it, rather than copying).

- [ ] **Step 1: Write failing tests** (names): `'reads a decision out of prose and a fenced block'`; `'matches choice names ignoring case and spacing and returns the configured spelling'`; `'collapses a repeated choice'`; `'rejects a name that is not a choice, two choices when several are not allowed, and an empty list'` (problem text names the offending value); `'checks structured fields for presence and type, a list being an array of strings'`; `'says the reply was not JSON when none is found'`.
- [ ] **Step 2: Run** the spec; expect FAIL (module missing).
- [ ] **Step 3: Implement** the four functions in `model-reply.ts`; export `extractJsonObject` from `reviewer.ts` unchanged.
- [ ] **Step 4: Run** the spec; expect PASS.
- [ ] **Step 5: Commit** both source files and the test: `workflows: parse model replies for decide and structured steps`.

### Task 3: API executor modes

**Files:**
- Modify: `~/code/dsh-agents-api/src/workflows/executors.ts`, `~/code/dsh-agents-api/src/workflows/runner.ts` (the `executeLlmStep` dep type, line ~55)
- Test: `~/code/dsh-agents-api/tests/workflows-executors.spec.ts`

**Interfaces:**
- Consumes: Task 2 functions, Task 1 helpers.
- Produces: `runLlmStep(deps, step): Promise<{ output: string; branches?: string[] }>`; `StepContext`-based `executeLlmStep` returns the same type. Decide result: `output` = chosen names joined by newline, `branches` = those names, or `['else']` with `output` = the raw reply when invalid after the retry. Structured result: `output` = the JSON text. Generate: unchanged, no `branches`.

- [ ] **Step 1: Write failing tests** next to the `runLlmStep` ones: `'decide: returns the chosen names as branches'`; `'decide: several names when several are allowed'`; `'decide: retries once with the problem stated, then takes else with the raw reply'` (stream called twice, second call's text includes the problem); `'decide: fails with "add at least one choice" when none are configured'`; `'structured: returns the JSON and retries once, then fails with the validation message'`; `'records usage for each call including the retry'`; `'generate: unchanged output and no branches'`.
- [ ] **Step 2: Run** the file; expect the new tests to FAIL.
- [ ] **Step 3: Implement** mode dispatch in `runLlmStep`: build the system text as the user's `system` followed by the instruction for the mode, call the model (existing stream and usage recording, factored so a retry reuses it), parse, retry once with the previous problem appended to the user message. Widen the `executeLlmStep` dep type in `runner.ts` to the new return type.
- [ ] **Step 4: Run** `tests/workflows-executors.spec.ts`; expect PASS.
- [ ] **Step 5: Commit** `workflows: decide and structured model steps`.

### Task 4: API runner takes several branches

**Files:**
- Modify: `~/code/dsh-agents-api/src/workflows/runner.ts` (patch built at ~line 565; `edgeState` at ~line 595), `~/code/dsh-agents-api/src/workflows/mcp.ts` (edge help text line 23 and step listing line 119)
- Test: `~/code/dsh-agents-api/tests/workflows-runner.spec.ts`

**Interfaces:**
- Consumes: Task 3's `branches`.
- Produces: `export const takenBranches = (step: WorkflowStepRecord): string[]` (the `branches` list, else `[branch]`, else `[]`) used by `edgeState`; a `done` llm step stores `branches` and `branch` = its first.

- [ ] **Step 1: Write failing tests**: `'a decide step with two choices runs both followers and skips the others'`; `'a decide step that took else runs only the else follower'`; `'an old step record with only branch still takes its edge'`; `'condition and switch steps are unchanged'`.
- [ ] **Step 2: Run** `tests/workflows-runner.spec.ts`; expect the new tests to FAIL.
- [ ] **Step 3: Implement**: store `branches` and `branch` from the executor result; `edgeState` returns `taken` when `edge.branch === undefined` or `takenBranches(source)` includes it; update the two mcp strings to mention decide steps.
- [ ] **Step 4: Run** the runner, executors, graph and mcp specs plus typecheck; expect PASS.
- [ ] **Step 5: Commit** `workflows: a step can take several branches`; add the API `CHANGELOG.md` bullet in the same commit.

### Task 5: Web graph rules

**Files:**
- Modify: `~/code/agentry-web/src/workflows/graph.ts`, `~/code/agentry-web/src/api/types.ts` (step record near line 2136 gets `branches?: string[]`)
- Test: `~/code/agentry-web/tests/unit/workflows/graph.spec.ts`

**Interfaces:**
- Produces (mirroring Task 1 names): `nodeMode(node)`, `decisionChoices(node)`, `schemaFields(node)`; `ways` returns choice names plus `'else'` for a decide-mode `llm` node; `newNode('llm', …)` fields `{ mode: 'generate' }`; `edit` keeps wires on a renamed choice and drops wires with no choice left (existing logic, now also for decide).

- [ ] **Step 1: Write failing tests**: `'a decide step has its choices and else as ways'`; `'renaming a choice keeps its wire'`; `'removing a choice drops its wire'`; `'a generate step has the plain way only'`; `'two choices can both be connected from one decide step'`.
- [ ] **Step 2: Run** `pnpm exec vitest run tests/unit/workflows/graph.spec.ts`; expect the new tests to FAIL.
- [ ] **Step 3: Implement** in `graph.ts`; share one line parser with `switchCases`' rules (same exclusions).
- [ ] **Step 4: Run** the spec; expect PASS; `pnpm typecheck` clean.
- [ ] **Step 5: Commit** `workflows: model step modes in the editor graph`.

### Task 6: Step panel, cards and run display

**Files:**
- Modify: `~/code/agentry-web/src/ui/workflows/StepSettings.tsx` (the `llm` block at ~line 343), `~/code/agentry-web/src/ui/workflows/WorkflowNodeCard.tsx` (switch line ~62: show the ways for a decide step too), `~/code/agentry-web/src/ui/workflows/node-look.ts`, `~/code/agentry-web/src/ui/workflows/WorkflowRuns.tsx` and `StepDialog.tsx` (show `branches` joined, falling back to `branch`)
- Test: `~/code/agentry-web/tests/component/workflows-page.spec.tsx`

**Interfaces:**
- Consumes: Task 5 helpers.
- Produces: in the `llm` panel, a Mode `Selector` (Generate, Decide, Structured); Decide shows `PairRows` for choices (label "Choices", add label "Add choice") and a "Allow several" switch (`multiple`); Structured shows `PairRows`-style rows for fields (`name: type: description`, a type per row via a small `Selector` or the existing row pattern); Model is a selector over `api.models()` (subscribe to `announceModelsChanged` as ModelsPage does) that also accepts a typed id, empty meaning "Default model". Read `pnpm exec astryx component Selector` and `Combobox` before choosing the component; reuse the chat composer's model picker if it is generic, otherwise the combobox pattern in `ModelsPage.tsx`.

- [ ] **Step 1: Write failing tests**: `'choosing Decide shows choice rows and the card lists the choices as outputs'`; `'a typed model id that is not in the list is kept'`; `'the model list is offered in the Model field'`; `'a run step that took two branches shows both'`.
- [ ] **Step 2: Run** `pnpm exec vitest run tests/component/workflows-page.spec.tsx`; expect FAIL.
- [ ] **Step 3: Implement** the panel and display changes; no explanatory copy.
- [ ] **Step 4: Run** the spec, then `pnpm typecheck`; expect PASS. Open the editor on the dev server (herdr `agentry-web`), add a model step, switch to Decide, add three choices and check handles appear on the card.
- [ ] **Step 5: Commit** `workflows: model step mode, choices and model list in the step panel`.

### Task 7: Docs, changelog and the example workflow

**Files:**
- Modify: `~/code/agentry-web/CHANGELOG.md`, `~/code/agentry-web/docs/backlog.md` (note as open work: stage 2 attachments; and "generate a workflow from a description, with complex logic as a generated or reused `code` step", to be brainstormed separately; the plain editor stays the main way to build), `AGENTS.md` Status line if it lists step kinds

- [ ] **Step 1:** Add dated CHANGELOG bullets for the model step modes, several branches, and the model list in the Model field.
- [ ] **Step 2:** In the app (new workflow, fresh session), build "Route an incoming message" from the spec's example: Trigger, a model step in Decide mode (model `typesafe/jev-1.13`, allow several; choices `billing: money, invoices, refunds`, `support: something is broken`, `sales: pricing, plans, demos`), an agent step per `billing` and `support`, Approval then Output for `sales`, an Output "needs a human" on `else`. Use whichever saved agents exist.
- [ ] **Step 3:** Test-run the Decide step with "My invoice is wrong and the app crashes"; expect `billing` and `support`. Report the actual result; if `jev-1.13` is not in the model list, add it in Settings, Models first.
- [ ] **Step 4: Commit** `docs: model step modes changelog and backlog`.

## Self-review

- Spec coverage: modes (T1, T3, T6), several branches (T4), fixed list and else (T1, T3), validation and retry (T2, T3), Structured fields via existing `{{step.field}}` (no task needed, stated in spec), model selector with typed id (T6), old workflows (T4), example workflow (T7). Attachments are stage 2 and have no task.
- Names match across tasks: `nodeMode`, `decisionChoices`, `schemaFields`, `takenBranches`, `branches`.
