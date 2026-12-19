# Model kinds (Chat, Decision, Embedding) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use checkbox syntax.

**Goal:** A model has a kind set when it is added (Chat default, Decision, Embedding reserved). Pickers for chats offer Chat models only; a Decide step also offers Decision models and calls OpenRouter's `/api/v1/decisions` for them.

**Architecture:** Kinds live in Agentry's own table (DSH's provider profile is strictly validated, so no extra field there), keyed by model id. Provider routes read and write them. The model-list BFF filters by kind. `runLlmStep` sends a Decision model through a new decisions executor, using the provider's base URL and stored key.

**Spec:** the approved design in this conversation (2026-12-16); related: `docs/superpowers/specs/2026-12-16-model-step-modes-design.md`.

## Global Constraints

- No AI attribution in commits; commit as `fakhrulfaiz <fakhrulfaiz2003@gmail.com>`. Work on `develop` in both repos.
- Kinds: `chat` (default, stored as no row), `decision`, `embedding` (reserved: storable, used nowhere yet).
- Existing models stay Chat. A Decision model never appears in a chat, agent or bot model picker.
- Decide with a Decision model: choices become the question's options plus a hidden catch-all that goes to `else`; `minProbability` (default 0.5): one choice normally, every choice at or above it when "Allow several".
- A Decision model reaching a chat call fails with "<model> is a decision model; use it in a Decide step".
- Provider keys are never sent to the browser. No explanatory UI copy. Update both CHANGELOGs.

## Review Focus

- A model removed from a provider loses its kind row; re-adding it starts as Chat.
- Same model id on two providers: kind is per model id (one kind for both).
- Decisions reply with a refusal or a missing answer: the step goes to `else`, not an error.
- Provider with no key / unreachable: the step fails with the provider's message, not a crash.
- `choice` winner is the hidden catch-all: `else`.

### Task 1: API kind store
**Files:** Create `src/store/migrations/0036-model-kinds.sql`; Modify `src/store/store.ts`, `src/store/postgres.ts` (or postgres-features.ts), `tests/support/memory-store.ts`, `tests/store.spec.ts` (migration and table lists, truncate list).
**Produces:** `export type ModelKind = 'chat' | 'decision' | 'embedding'`; `store.modelKinds.all(): Promise<Record<string, ModelKind>>` (non-chat only); `store.modelKinds.set(kinds: Record<string, ModelKind>): Promise<void>` (chat deletes the row); `store.modelKinds.forget(models: string[]): Promise<void>`.
- [ ] Test (memory store + postgres store spec): set decision, all() returns it; set chat clears; forget removes.
- [ ] Implement; run `pnpm exec vitest run tests/store.spec.ts`; commit.

### Task 2: API provider routes carry kinds
**Files:** Modify `src/model-providers/routes.ts`, `openapi/agentry.yaml`, its tests.
**Produces:** list answer per provider gains `model_kinds: Record<string, 'decision'|'embedding'>` (chat omitted); `POST /agents/model-providers/{id}` takes `kinds` (object model→kind, each model must be in `models`, kind one of the three, else 400); after saving, `set(kinds for models)` and `forget` the models removed from this provider.
- [ ] Tests: save with a decision kind then list shows it; unknown kind 400; removing a model forgets its kind.
- [ ] Implement; contract test; commit.

### Task 3: API guards
**Files:** Modify `src/gateway/session-create.ts` (agent model), `src/workflows/executors.ts`, tests.
- [ ] Tests: creating a chat whose agent model is a decision model answers 400 `model_not_for_chat`; a Generate or Structured step on a decision model fails with the plain message.
- [ ] Implement via `store.modelKinds.all()`; commit.

### Task 4: API decisions executor
**Files:** Create `src/workflows/decisions.ts`; Modify `src/workflows/executors.ts`, `src/gateway.ts`, `src/model-providers/routes.ts` (export a `providerConnection(id): Promise<{ baseUrl: string; apiKey: string } | undefined>` reading the profile and `credentials.resolve`), tests `tests/workflows-decisions.spec.ts`.
**Produces:** `runDecision(deps: { fetch; connection(provider): Promise<...> }, args: { provider: string; model: string; state: string; choices: Choice[]; multiple: boolean; minProbability: number; signal: AbortSignal }): Promise<{ output: string; branches: string[]; usage?: {...} }>`. Body: `{ model, state, questions: { pick: { type: 'choice', instructions, criteria: { <name>: <description>, other: 'None of the above.' } } } }`. Answer `answers.pick`: refusal or missing: `['else']`; winner `other` or below minimum: `['else']`; multiple: every non-`other` key with probability >= minProbability, else winner.
- [ ] Tests (fetch mocked): one winner; several above threshold; winner `other` goes to else; refusal goes to else; HTTP error text becomes the step's error; Authorization header uses the provider key.
- [ ] Implement; in `runLlmStep` Decide mode, when the model's kind is `decision`, call `runDecision` (deps gain `kind?(model)` and `decisions?`); record usage cost-free (token counts from `usage`); commit.

### Task 5: Web Settings kind per model
**Files:** Modify `src/api/types.ts`, `src/api/client.ts` (`saveModelProvider` takes `kinds`), `src/ui/settings/ModelProviderDialog.tsx`, test `tests/component/model-provider-dialog.spec.tsx` (create or extend).
- [ ] Test: choosing Decision for a chosen model sends `kinds: { <model>: 'decision' }`; a Chat model sends none.
- [ ] Implement: each chosen model row gets a small Kind selector (Chat, Decision, Embedding) defaulting from `provider.model_kinds`; commit.

### Task 6: Web pickers by kind
**Files:** Modify `app/api/models/route.ts` (`?kinds=chat,decision`, default chat; filter provider models by `model_kinds`), `src/api/client.ts` (`models(kinds?)`), `src/ui/workflows/ModelField.tsx` (prop `kinds`), `src/ui/workflows/StepSettings.tsx` (Decide passes `['chat','decision']`, other modes `['chat']`), tests.
- [ ] Tests: the route leaves a decision model out of the default list and includes it for `kinds=chat,decision`; ModelField asks for the kinds it is given.
- [ ] Implement; commit.

### Task 7: Min probability, docs, live check
- [ ] Decide panel: number field "Minimum probability" (`minProbability`, 0 to 1, default 0.5) shown when "Allow several" is on or the model is a Decision model; API graph rule accepts the field (number 0..1).
- [ ] CHANGELOGs, backlog note (embedding kind reserved).
- [ ] Live check: Settings, mark `typesafe/jev-1.13` Decision; set it on the example workflow's Route step; run the three sample messages; report the real branches.
