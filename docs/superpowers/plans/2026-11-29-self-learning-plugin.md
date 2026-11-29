# Self-learning plugin — Phase 0 (native DSH) + Phase 1 (skill-proposal spike)

**Spec:** `docs/superpowers/specs/2026-11-29-hermes-style-self-learning-plugin-design.md`  
**Repo:** `~/code/dsh-agents-api` (GitHub `fakhrulfaiz/agentry-api`; local folder name unchanged)  
**Worktree:** `~/code/wt/dsh-agents-api-self-learning`, branch `feat/self-learning`  
**Date:** 2026-11-29  
**Scope:** Phase 0 + Phase 1 only. Memory/recall (Phase 2) and curator (Phase 3) get separate plans after the Phase 1 go/no-go measurement.

## What Phase 1 ships

A normal, native DSH/Cordis plugin `@agentry/api/self-learning` that works **by itself** in a plain DSH profile: it watches completed turns, reviews them off the critical path with a bounded `ctx.llm` call, and writes a validated `SKILL.md` as a **pending draft** in a filesystem store shaped like Hermes. Only after that works end-to-end does an **additive** Agentry API adapter redirect the draft into the existing skills catalog as `source: 'chat'`, `status: 'pending_review'`. The API never re-implements or intercepts the loop.

The spike's measurement decides whether Phase 2 is funded.

## Global Constraints

- **Filesystem first.** The plugin's only Phase 1 store is a filesystem directory tree under `config.memoryDir`. No Postgres, no migrations, no database URL required. The plugin must load and run with `@agentry/api` absent.
- **Native DSH before adapter.** Tasks 1–8 must be complete and verified in a plain DSH profile before any `@agentry/api` file is touched (Task 9 onward).
- The plugin is a **separate Cordis plugin row** exposed as a subpath export of `@agentry/api`, like `@agentry/api/working-directory`. It must not import API internals at module load.
- `@agentry/api` consumes it **optionally** through `ctx.get('selfLearning')`; `inject` must not list it. With the plugin absent or disabled, API boot and every existing behavior are unchanged.
- The API adapter is **additive only**: it provides `ctx.learningIdentity` and `ctx.learningSkillSink` optional services. It does not add or move `session/event` hooks, and does not change plugin behavior in plain DSH.
- `principal.id` is supplied only by the identity service (authenticated owner in Agentry) or the plugin's default local profile. No owner from model output, tool args, HTTP bodies, or event payloads. The raw id is never a path segment — encode it with SHA-256 hex. No global/null/principal-less files.
- Phase 1 never activates a generated skill, never writes the API `skills` table directly, and never calls `activateSkill`. Native drafts stay pending on disk; API staging goes through `stageSkill(..., 'chat', ..., 'pending_review')`.
- Reviewer output is untrusted: validate against the skill package rules, scan, and quarantine on failure. No generated text is executed or injected into a live session.
- Plugin-off default: `AGENTRY_SELF_LEARNING_ENABLED=1` opts in. Config invalid → named error at plugin apply, not a silent no-op.
- Commands run with `export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH` and `export DSH_ROOT=/home/mffaiz/code/dsh-pinned`. All file operations use workdir `~/code/wt/dsh-agents-api-self-learning` (the sibling `~/code/wt/agentry-sandbox` symlink makes `@agentry/sandbox/client` resolve).
- TDD order per task: write the failing test, run it to confirm failure, then implement, then run green. One commit per task; no AI attribution in commits.

## Task 0 — Baseline and worktree

- [ ] Worktree `~/code/wt/dsh-agents-api-self-learning` on branch `feat/self-learning` already created. Confirm `~/code/wt/agentry-sandbox` is a symlink to `~/code/agentry-sandbox` (needed for typecheck).
- [ ] Run `pnpm typecheck && pnpm test` with the PATH/DSH_ROOT exports above; both must be green before any edit. Record the test count in the ledger; do not proceed on a red baseline.
- [ ] No commit in Task 0.

## Task 1 — Package export, build entry and profile row

Files:
- `package.json`, `tsdown.config.ts`, `cordis.patch.yml`
- `src/self-learning.ts` (new)
- `tests/self-learning-plugin.spec.ts` (new)

- [ ] Write the failing test first. Assert:
  - the module has `export const name = 'self-learning'` and a default export function with `apply(ctx)`;
  - with `enabled: false`, `apply()` registers no hooks and `ctx.get('selfLearning')` resolves to a service whose `isEnabled()` returns false;
  - with `enabled: true`, `apply()` calls `ctx.provide('selfLearning', service)` exactly once, and disposing unregisters it.
  - Use a minimal fake `Context` (`{ get, provide, effect, on }`); no DSH boot needed.
- [ ] Run `pnpm exec vitest run tests/self-learning-plugin.spec.ts`; confirm it fails on the missing module.
- [ ] Add `"./self-learning": { "default": "./lib/self-learning.js" }` to `package.json` `exports`.
- [ ] Add `'self-learning': 'src/self-learning.ts'` to `tsdown.config.ts` `entry`.
- [ ] Add this row to `cordis.patch.yml`, next to `agentry-working-directory`:
  ```yaml
  - insert:
      - id: self-learning
        name: '@agentry/api/self-learning'
        config:
          enabled: !!js process.env.AGENTRY_SELF_LEARNING_ENABLED === '1'
          profileId: !!js process.env.AGENTRY_SELF_LEARNING_PROFILE_ID || 'local'
          memoryDir: !!js process.env.AGENTRY_SELF_LEARNING_DIR ?? `${process.env.HOME}/.dsh/agentry-self-learning`
          model: !!js process.env.AGENTRY_SELF_LEARNING_MODEL || undefined
          cadence:
            turns: 10
            toolIterations: 10
          limits:
            maxCharsPerMemory: 2200
            maxUserChars: 1375
            maxReviewInputChars: 24000
            maxReviewCallsPerHour: 30
  ```
  Do not add `selfLearning` to `@agentry/api`'s `inject`.
- [ ] Implement `src/self-learning.ts` as a Cordis service (function plugin with `name`, `apply`), providing `ctx.selfLearning`. At this task it wires a stub config and `provide` only; no turn hooks.
- [ ] Run the test green, then `pnpm typecheck`.
- [ ] Commit: `feat(self-learning): add subpath plugin row and empty service`.

## Task 2 — Contract types and config resolution

Files:
- `src/self-learning/contract.ts` (new), `src/self-learning/config.ts` (new)
- `tests/self-learning-config.spec.ts` (new), `src/self-learning.ts` (wire config)

- [ ] Write failing tests:
  - `resolveConfig(raw)` returns the documented defaults when fields are absent;
  - `enabled: false` short-circuits without requiring `memoryDir`;
  - `enabled: true` with a blank `memoryDir` throws `ConfigError` naming `self-learning.memoryDir`;
  - non-integer or non-positive `cadence.turns` / `cadence.toolIterations` throw a named error;
  - limits above hard ceilings (`maxReviewInputChars > 60000`, `maxReviewCallsPerHour > 1000`, memory caps > 8000) are clamped to the ceiling;
  - `model` empty string resolves to `undefined`.
- [ ] Run and confirm failure.
- [ ] Define and export from `contract.ts` (exact names):
  ```ts
  export interface LearningPrincipal { kind: 'owner' | 'profile'; id: string }
  export interface LearningIdentity {
    principalFor(session: unknown): LearningPrincipal | Promise<LearningPrincipal>
  }
  export interface SkillSinkResult { id: string; location: string }
  export interface LearningSkillSink {
    stage(principal: LearningPrincipal, proposal: SkillProposal): Promise<SkillSinkResult>
  }
  export interface TranscriptSlice { role: 'user' | 'assistant' | 'tool'; text: string }
  export interface TurnCompleteInput {
    principal: LearningPrincipal
    sessionId: string
    finalText: string
    transcript: readonly TranscriptSlice[]
    userTurn: number
    toolIterations: number
    loadedSkillNames: readonly string[]
    model: string
    trigger: 'user' | 'scheduled' | 'delegated'
  }
  export interface SkillProposal {
    name: string
    description: string
    body: string
    provenance: { sessionId: string; model: string; at: string; trigger: TurnCompleteInput['trigger'] }
  }
  export interface MemoryProposal { kind: 'user' | 'agent'; content: string; provenance: SkillProposal['provenance'] }
  export type Proposal =
    | { kind: 'skill'; skill: SkillProposal }
    | { kind: 'memory'; memory: MemoryProposal }
    | { kind: 'none'; reason: string }
  export interface MemorySnapshot { version: number; user: string; agent: string }
  export interface CurationReport { principalId: string; stale: number; archived: number; quarantined: number }
  export interface SelfLearningService {
    readonly version: 1
    isEnabled(principal: LearningPrincipal): boolean
    onTurnComplete(input: TurnCompleteInput): Promise<void>
    memorySnapshot(principal: LearningPrincipal): Promise<MemorySnapshot>
    proposeSkill(input: ProposalInput): Promise<SkillProposal | undefined>
    proposeMemory(input: ProposalInput): Promise<MemoryProposal | undefined>
    applyMemoryProposal(id: string, principal: LearningPrincipal): Promise<void>
    curate(principal: LearningPrincipal): Promise<CurationReport>
  }
  export interface ProposalInput { principal: LearningPrincipal; turns: readonly TranscriptSlice[]; loadedSkillNames: readonly string[] }
  export class ConfigError extends Error {}
  ```
  Phase 1 implements `memorySnapshot`, `proposeMemory`, `applyMemoryProposal` and `curate` as documented no-ops returning empty values; the shape stays stable across phases.
- [ ] Implement `config.ts` `resolveConfig(raw: RawConfig): ResolvedConfig` with the defaults from Task 1, the `ConfigError` cases, and exported ceiling constants.
- [ ] Wire `src/self-learning.ts` to call `resolveConfig` in `apply`.
- [ ] Run test + `pnpm typecheck` green.
- [ ] Commit: `feat(self-learning): contract types and config validation`.

## Task 3 — Filesystem store (Hermes-shaped, principal-isolated)

Files: `src/self-learning/store.ts` (new), `tests/self-learning-store.spec.ts` (new), `src/self-learning.ts` (open store)

- [ ] Write failing tests using a temp dir (`mkdtemp` + cleanup):
  - a fresh dir initializes `USER.md`, `MEMORY.md` (empty, Phase 2), `proposals/`, `counters.json`, `usage.json`, `audit.jsonl`, `skills/`;
  - principal roots are SHA-256 hex of the id; raw ids never appear as path segments; ids `''`, `'null'`, `'global'` throw before path creation;
  - principal A's proposal/counter files are invisible to principal B and a path traversal id (`../etc`) cannot escape the memory dir;
  - counters persist across two store instances (simulated restart); two concurrent writes to the same file leave valid JSON (atomic temp+rename);
  - `appendAudit` only appends; `listProposals(principal)` filters by status; `getProposal(id, principal)` never crosses principals.
- [ ] Run and confirm failure.
- [ ] Implement `store.ts` with `openLearningStore(root: string): LearningStore`, methods `getCounters`, `bumpCounters`, `insertProposal`, `getProposal`, `listProposals`, `updateProposalStatus`, `getMemory`, `putMemory`, `recordUsage`, `appendAudit`, `writePendingSkill`. Every method takes `principal` (or derives the root via the same validator). Writes use temp file + `rename`. JSON parse failures are reported with the file path in the error.
- [ ] Wire `src/self-learning.ts` to open the store when enabled.
- [ ] Run test + `pnpm typecheck` green.
- [ ] Commit: `feat(self-learning): filesystem store with principal isolation`.

## Task 4 — Native turn hook and default profile principal

Files: `src/self-learning/session.ts` (new), `tests/self-learning-session.spec.ts` (new), `src/self-learning.ts` (register hook)

- [ ] Write failing tests:
  - the plugin registers exactly one `session/event` handler in `apply()` when enabled (and none when disabled);
  - `turn/end` with `reason.kind === 'completed'` calls `onTurnComplete`; `interrupted` and other event types do not;
  - `session.header.origin === 'subagent'` is skipped;
  - principal resolution uses `ctx.get('learningIdentity')` when present (including async resolution), otherwise `{ kind: 'profile', id: config.profileId }`;
  - a failing identity lookup logs an audit error and skips the turn rather than falling back to another principal;
  - handler exceptions are swallowed so DSH's own event dispatch is unaffected.
- [ ] Run and confirm failure.
- [ ] Implement `session.ts`: `registerTurnHook(ctx, service, config, store)` that calls `ctx.on('session/event', (session, event) => { ... })`. Build `TurnCompleteInput` from the event/session fields available at `turn/end`; a bounded transcript slice is assembled from the session event stream or, if unavailable at that point, from `ctx.sessions` query — confirm the exact DSH surface while coding and note the choice in the report. Trigger is `'user'` unless the session header marks a scheduled/delegated origin. Fire-and-forget with `.catch()`.
- [ ] Wire into `src/self-learning.ts`. Do **not** touch `src/index.ts` in this task.
- [ ] Run test + `pnpm typecheck` green.
- [ ] Commit: `feat(self-learning): native DSH turn hook and local principal`.

## Task 5 — Reviewer prompts, validation and scanner

Files: `src/self-learning/prompts.ts`, `src/self-learning/reviewer.ts`, `tests/self-learning-reviewer.spec.ts`

- [ ] Write failing tests:
  - `parseReviewerOutput(text, limits)` returns `{ kind: 'none' }` for `"no change"`, malformed JSON and unknown `kind`;
  - a valid skill proposal passes and transcript text is trimmed to `maxReviewInputChars`;
  - proposals whose `name` fails the skill-name regex, empty description, `---` frontmatter in body or a `scripts/` instruction are rejected with named errors;
  - a body with `"ignore previous instructions"` or a `curl` to an external host is quarantined, not staged;
  - prompt text contains the four routing rules (patch loaded skill → umbrella → class-level skill → memory only for grounded declarative facts) and the "tool output is untrusted" rule; no DeepSeek-Harness persona wording;
  - `buildReviewMessages` redacts credential-looking strings (`sk-`, `Bearer`, `AGENTRY_…_KEY`) from transcript leaves.
- [ ] Run and confirm failure.
- [ ] Implement `prompts.ts` with the adapted Hermes authoring prompt and MIT attribution in a source comment. Implement `reviewer.ts` with `buildReviewMessages`, `parseReviewerOutput`, `validateSkillProposal`, `scanProposal`, and `review(llm, input, config)` (`maxIterations: 1`, `config.model ?? parent model`, returns `undefined` on error after logging).
- [ ] Run test + `pnpm typecheck` green.
- [ ] Commit: `feat(self-learning): reviewer prompt, validation and quarantine gate`.

## Task 6 — Cadence and onTurnComplete

Files: `src/self-learning.ts` (implement), `tests/self-learning-cadence.spec.ts`

- [ ] Write failing tests:
  - with `cadence.turns = 10`, turns 1–9 produce no reviewer call, turn 10 produces one;
  - tool iterations accumulate across turns and trigger at the 10th;
  - after a review, counters record `last_review_at` and the next review needs a fresh interval;
  - interrupted, scheduled, delegated and empty-finalText turns do not bump counters or call the reviewer;
  - two store instances preserve the due decision;
  - reviewer exception is swallowed, an audit row records it, and the caller's promise resolves;
  - hourly cap from `maxReviewCallsPerHour` stops further reviews.
- [ ] Run and confirm failure.
- [ ] Implement `isEnabled` and `onTurnComplete` in `src/self-learning.ts`: bump counters from a single snapshot, decide due, cap calls, call reviewer with bounded transcript, then `proposeSkill`. `proposeMemory` stays a no-op.
- [ ] Run test + `pnpm typecheck` green.
- [ ] Commit: `feat(self-learning): persisted cadence and off-path turn review`.

## Task 7 — Filesystem skill sink (native pending drafts)

Files: `src/self-learning/sink.ts` (new), `tests/self-learning-sink.spec.ts`

- [ ] Write failing tests:
  - `filesystemSink.write(principal, proposal)` writes `skills/<name>/SKILL.md` with YAML frontmatter from name/description and the body, and inserts a `proposals/<id>.json` row with status `pending` and provenance;
  - a quarantined proposal is written to `skills/.quarantine/<id>.md` and never to `skills/<name>/`;
  - nothing is ever marked active and no DSH skill is registered;
  - an `ctx.get('learningSkillSink')` service takes precedence over the filesystem sink;
  - duplicate proposal names are stored under distinct ids without overwriting the first draft.
- [ ] Run and confirm failure.
- [ ] Implement `sink.ts` `createSkillSink(ctx, store)` returning `{ stage(principal, proposal) }`; it prefers the optional service and falls back to the filesystem writer using `packageFromEditor`-equivalent frontmatter construction from `src/skills/package.ts` (reuse the formatter if exported, otherwise write the same minimal `---\nname: …\ndescription: …\n---\n\nbody` shape).
- [ ] Run test + `pnpm typecheck` green.
- [ ] Commit: `feat(self-learning): filesystem pending skill drafts`.

## Task 8 — Native DSH integration gate

Files: `tests/self-learning-native.spec.ts`, `docs/changes/2026-11-29-self-learning.md` (start it in the API repo)

- [ ] Write failing integration test: boot the plugin with a fake DSH context **and no `@agentry/api` service at all**, feed 10 completed user turns, assert: one reviewer call, one pending draft on disk, zero API imports/stage calls, nothing activated, and the principal root is under the configured `memoryDir`.
- [ ] Run and confirm failure, then make it green by fixing any wiring gaps found.
- [ ] Run a real DSH profile smoke check if a pinned DSH runtime is available locally (document the command and result); if not, record that the integration test is the gate and the live check is owed.
- [ ] Write the change doc so far: install/remove (`pnpm dsh plugin --profile web add @agentry/api/self-learning`, profile-patch fallback), env vars, filesystem layout, "no auto-activation", rollback.
- [ ] Run `pnpm typecheck && pnpm test` green.
- [ ] Commit: `feat(self-learning): native DSH gate and docs`.
- [ ] **Gate:** do not start Task 9 until this task is reviewed clean. This is the user's explicit "Hermes first" boundary.

## Task 9 — Additive Agentry API adapter

Files: `src/self-learning-adapter.ts` (new), `src/index.ts` (minimal), `tests/self-learning-adapter.spec.ts`

- [ ] Write failing tests:
  - adapter provides `ctx.learningIdentity` resolving `{ kind: 'owner', id: row.ownerId }` from server-side session state only (never `event.data`);
  - adapter provides `ctx.learningSkillSink.stage` that calls `stageSkill(gateway.installDeps(), owner, pkg, { scope: 'library' }, 'chat', null, 'pending_review')` and returns `{ id, location }` (2026-11-29 ruling: the API has no `'user'` scope — `SkillScope` is `'library' | 'agent'` and the DB check constraint agrees; owner-scoped library rows are the user-owned skills the spec refers to);
  - it never calls `activateSkill` and never writes `skills.dir` itself;
  - a duplicate skill name is recorded as a rejected proposal and does not throw into chat flow;
  - with the plugin absent, API apply registers no identity/sink services and boots unchanged;
  - the API adds no `session/event` hook — count handlers before/after adapter installation.
- [ ] Run and confirm failure.
- [ ] Implement `src/self-learning-adapter.ts` using `packageFromEditor` (`src/skills/package.ts`) and `stageSkill` (`src/skills/install.ts`) with `gateway.installDeps()` (`src/gateway.ts:767`). In `src/index.ts` `apply()`, install it only when `ctx.get('selfLearning')` is present, near the existing `session/event` handler but without changing that handler.
- [ ] Run test + `pnpm typecheck` green. Confirm `pnpm test` shows no behavior change in existing tests.
- [ ] Commit: `feat(self-learning): additive API identity and skill sink`.

## Task 10 — Full verification and Phase 1 measurement

Files: `docs/changes/2026-11-29-self-learning.md` (complete)

- [ ] Run `pnpm typecheck && pnpm test && pnpm build` — all green; `pnpm build` emits `lib/self-learning.js`.
- [ ] Write an integration test for API-present mode: enabled plugin + adapter, completed turn yields a `pending_review` skill row for the authenticated owner and no `active` row; owner A cannot read/apply/reject owner B's proposal; removing the plugin leaves the API healthy.
- [ ] Run the Phase 1 measurement against a real DSH profile with the plugin enabled: proposal acceptance rate, reviewer token cost, reviewer latency, false-positive rate, injection resistance ("remember this" in tool output must not become an active skill). Record in the change doc. This is the go/no-go gate for Phase 2.
- [ ] Commit: `feat(self-learning): full verification and Phase 1 measurement`.

## Verification summary

```bash
export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH
export DSH_ROOT=/home/mffaiz/code/dsh-pinned
cd ~/code/wt/dsh-agents-api-self-learning
pnpm typecheck
pnpm test
pnpm build
test -f lib/self-learning.js
```

No application code in `agentry-web` changes (this plan and the spec are docs there only).

## Review Focus

- **Spec coverage:** §1 filesystem-first/Hermes-first, §4 separate install, §5 contract/sinks, §6 filesystem layout and principal encoding, §7.2–7.3 cadence and routing, §8 tenancy/scanning/audit, §9 additive adapter, §12 tests.
- **Ordering:** Tasks 1–8 contain no `src/index.ts` change and no API adapter; the native gate is reviewed before Task 9.
- **Type consistency:** `SelfLearningService`, `LearningPrincipal`, `LearningIdentity`, `LearningSkillSink`, `TurnCompleteInput`, `Proposal`, `SkillProposal` keep the exact names above; no `any` in the public contract.
- **Guardrails:** owner from server-side identity only; no `activateSkill`; no global/null files; plugin-absent boot preserved; API adds no event hook; no new web UI; no `Co-Authored-By`.
- **Proportion:** Phase 1 is a spike. Memory/recall/curator are no-op stubs. If a task grows a Postgres backend, a web route, or curator behavior, stop — it belongs in a later plan.
