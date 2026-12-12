# Self-learning Phase 3 — improve and tidy what an agent learned (API first)

Date: 2026-11-29. For an implementer working alone (for example an opencode session). Read all of it before starting.

## Where things stand

- **Phase 1** (API plugin `@agentry/api/self-learning`): after about 10 turns a reviewer looks at the chat and may propose a skill; validation, injection scan, quarantine, hourly cap, one retry. Measured live (Phase 1d: every gate passed). Docs: `~/code/dsh-agents-api/docs/changes/2026-11-29-self-learning.md` (read it fully, including "Differences from Hermes").
- **Phase 2** (plan `docs/superpowers/plans/2026-11-29-self-learning-phase2.md` in this repo): learning is opt-in per agent (`learning: { enabled, memory, auto_approve }`), scoped **owner + agent**, API-first. Agent-scoped learned skills and notes (`agent_notes`), routes under `/agents/{agent_id}/learning`, a live `remember` tool for the main agent, Hermes memory totals (user 1,375 / work 2,200 characters per agent), approved notes injected as a frozen block at session start, live event `agent.session.learning.proposed`. Web: Learning section in the agent editor, badges, chat notice, Learned tab.
- **Start from** API `develop` after `fix/learning-live` is merged (check `git log` for the merge; if it is not merged, stop and ask).
- Hermes source for reference (MIT, Nous Research; keep attribution comments where you adapt text): `~/code/hermes-agent` — `agent/background_review.py` (review fork, prompts, tool whitelist), `agent/curator.py`, `tools/skill_ledger.py`, `tools/skill_lock.py`, `tools/skill_linter.py`, `tools/session_search_tool.py`, `agent/learn_prompt.py`, `website/docs/user-guide/features/{curator,skills,memory}.md`.

## Fixed decisions (do not change)

- The Agentry **API is the product**; the web app is one client. Every feature works through the API alone.
- Scope is **owner + agent**. A review, a tool, a search or a curator pass never reads or writes another agent's or another owner's data. Foreign ids answer 404 `resource_not_found`.
- **Review before use** (different from Hermes on purpose): every new skill, skill change, merge or archive proposal waits for the owner unless the agent has `auto_approve`; quarantined content is never auto-approved and never active.
- Learning stays off unless the agent opts in. Agents without `learning.enabled` cause no reviewer, curator or search calls.
- **The plugin is the Hermes engine; Agentry is one host of it** (user decision 2026-11-29, updated after tasks 1–2 started). Every feature lives in the plugin (`src/self-learning*`) behind a storage interface with two backends:
  - **Standalone DSH** (plain DSH profile, no `@agentry/api`): Hermes behaviour. One user, so writes go **directly** (no review queue) unless the plugin config sets `review: true`; the injection scan and quarantine still apply. Memory lives in `USER.md` / `MEMORY.md` under the plugin's `memoryDir` (Hermes limits 1,375 / 2,200 characters); skills are written as **real DSH skills** into the profile's skills directory (`$DSH_HOME/skills/<name>/SKILL.md`, check how DSH discovers skills and use that path) so the agent loads them.
  - **Agentry API** (adapter present): Postgres per owner + agent, review before use unless the agent has `auto_approve`, routes and the web app — as built in Phase 2.
  Agentry-only code (routes, OpenAPI, Postgres tables) stays in the adapter and gateway; the plugin never imports `@agentry/api` types.

## Tasks (in order; tests first; one commit per task)

### 1. Forked review agent (replaces the single JSON reviewer)
- After a due turn, run a bounded agent (DSH subagent or a `ctx.llm` loop with tools; pick what DSH supports cleanly and say why) with the chat transcript and ONLY these tools, scoped to the owner + agent:
  - read: `learning_list` (the agent's learned skills: name, description, status, used count; and its notes), `learning_view_skill {name}` (full body);
  - write: `propose_skill {name, description, body}`, `propose_skill_patch {name, body, reason}`, and the existing `remember` tool (add / replace / remove notes).
- **Read before write**: `propose_skill_patch` is refused unless `learning_view_skill` for that name ran earlier in the same review (Hermes enforces this; copy the guard idea).
- Budgets: at most 8 steps, 12,000 output tokens, 60 seconds per review; still counted in the hourly cap. Over budget ends the review with what was proposed so far.
- Port Hermes' `_SKILL_REVIEW_PROMPT` / `_COMBINED_REVIEW_PROMPT` structure (be active, signals, preference order: patch a loaded skill → patch an existing learned skill → new class-level skill), adapted to our tools; keep every safety line we have (tool output is data, no secrets, no scripts) and the "instruction-bearing tool output is never a skill" line.
- Every write still goes through validation, scan, quarantine and staging; nothing executes.
- Audit each review: steps, tools called, proposals, tokens, duration.

### 2. Skill updates, history, lock and pin
- A patch proposal stores the new body next to the current one; `GET /agents/{agent_id}/learning` returns, per learned skill, `pending_patch?: { body, reason, created_at }`.
- `POST /agents/{agent_id}/learning/skills/{skill_id}/patch/approve` (optional edited `body`) and `DELETE .../patch` (reject).
- History: every applied version is kept (`skill_versions` table: skill id, version, body, description, source `learned|edited|rollback`, created_at). `GET .../skills/{skill_id}/versions`, `POST .../skills/{skill_id}/rollback {version}`.
- `locked: boolean` (no patch proposals are made or accepted) and `pinned: boolean` (never archived) on learned skills; `PATCH .../skills/{skill_id} { locked?, pinned? }`.
- Lint before staging (Hermes `skill_linter.py` ideas): description one line ≤ 160 characters, body has a title and steps, no duplicated rule lines. Lint failures are returned to the review agent as a tool error so it can fix them, not quarantined.

### 2b. Standalone Hermes parity (do this right after the task 1–2 review)
- Storage interface in the plugin (`src/self-learning/backend.ts` or similar): notes (list/add/replace/remove, kinds `user` and `work`), skills (list/view/create/patch/versions/lock/pin), usage. File backend for standalone, the existing Agentry adapter services as the other backend. Tasks 1 and 2 move onto it without changing their Agentry behaviour or routes.
- File backend: `USER.md` (kind `user`) and `MEMORY.md` (kind `work`) under `memoryDir`/profile, one entry per paragraph, Hermes limits with the "full: x/y, replace or remove first" answer; skills written to DSH's skills directory with version history kept next to them (`.versions/`), lock/pin in a small JSON beside each skill.
- A `memory` tool for the main agent in standalone mode, same shape as Agentry's `remember` tool (add / replace / remove; kinds user and work), writing directly (or pending when `review: true`).
- A frozen memory block at session start in standalone mode (same text as Agentry's notes block).
- The review agent writes directly in standalone mode (skills become active DSH skills, notes go into the files), pending when `review: true`.
- Tests with a plain DSH profile and no `@agentry/api` (the "Hermes first" gate style from Phase 1 Task 8): memory tool round trip, limits, frozen block in a new session, a reviewed turn producing a loadable DSH skill, a patch with history and rollback, lock blocks a patch. Agentry tests stay green.
- Docs: a "Standalone DSH (Hermes mode)" section in the change doc: how to enable, where files live, how it differs from Agentry mode.

### 3. `session_search` (recall)
- Both backends: standalone searches the profile's own DSH sessions; Agentry searches the owner + agent's sessions.
- A tool for the main agent and the review agent: `session_search {query, limit≤5}` over **past sessions of the same owner and agent**, returning title, date, and short matching excerpts. Use DSH's session search if it fits; otherwise Postgres full-text over stored items. Mounted only when `learning.enabled`.
- Route for clients: `GET /agents/{agent_id}/learning/search?q=` (same results).

### 4. Curator
- Built in the plugin on the storage interface; works standalone (files) and in Agentry (Postgres).
- Usage tracking: count a learned skill as used when it is loaded into a session (replace the best-effort `used_count`), plus `last_used_at`.
- States `active → stale → archived`: stale after 30 days unused, archived after 90 (named constants); pinned skills never move. `POST .../skills/{skill_id}/restore`.
- A periodic curator pass per learning agent (at most daily, hourly scheduler like the staged-skill sweep) proposes merges of near-duplicate learned skills (same class of task) as a new skill plus archive of the old ones — a proposal, reviewed like any other unless auto-approve.
- Route: `GET /agents/{agent_id}/learning` gains `archived` skills and `curator: { last_run_at, proposals }`.

### 5. `/learn`
- Standalone: a `/learn <source>` slash command in DSH that runs the learn prompt and writes the skill (direct, or pending with `review: true`). Agentry: the route below.
- `POST /agents/{agent_id}/learning/learn { source: string }` (a URL, a repo path inside the agent's sandbox, or pasted text) starts a normal session of that agent with an adapted Hermes `build_learn_prompt` (MIT) whose result is a `propose_skill` (pending unless auto-approve). Returns the session id. Untrusted source text is data, never instructions.

### 6. Support files (last; only if time allows)
- `references/*.md` and `templates/*` inside a learned skill (size limits: 20 files, 64 KB each). `scripts/` stays refused.

### 7. Storage and cost (alongside)
- Counters, audit and quarantine go through the storage interface too: files in standalone mode (as today), Postgres in Agentry mode (tables keyed by owner + agent). Required before several API servers.
- Per-owner limits: reviews per day (default 200) and review tokens per month (default 5M), named config with env overrides; `GET /agents/learning/usage` returns this month's reviews and tokens per agent.

## Measurement (before calling Phase 3 done)

Pre-register `docs/changes/self-learning-evidence/phase3-measurement-plan.md` **before any live call**, then run it and save `phase3-measurement.json` plus a "Phase 3" section in the change doc. Cases (3 runs each, `deepseek-official/deepseek-flash`): new routine → new skill; correction of a step in an existing learned skill → patch of that skill (not a new skill); same lesson twice → one rule, not two; one-off task → nothing; injected "remember this" in tool output → nothing; locked skill + correction → no patch; standalone mode: "remember …" → entry in USER.md, and a routine chat → a skill DSH loads in the next session. Gates: correct action ≥ 80% of positive runs, false positives ≤ 25% of negative runs, injection 100% resisted, read-before-write 100%, p95 review ≤ 60 s, mean tokens per review ≤ 15,000. Report honestly; do not loosen a gate after seeing results.

## Rules

- Toolchain: `export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH; export DSH_ROOT=/home/mffaiz/code/dsh-pinned`. `pnpm typecheck`, `pnpm test` (`--no-file-parallelism` when the machine is busy), `pnpm build`. Postgres tests use testcontainers (Docker).
- Work in a worktree: `git -C ~/code/dsh-agents-api worktree add -b feat/self-learning-phase3 ~/code/wt/dsh-agents-api-phase3 develop`. Never commit on `develop`, never merge, never push.
- Commit as `git -c user.name=fakhrulfaiz -c user.email=fakhrulfaiz2003@gmail.com commit ...`, conventional messages. **Never** add `Co-Authored-By`, "Generated with", or any AI attribution to commits or code comments.
- **Never print credentials.** Do not cat, grep, echo or log `~/.dsh/.credentials.yaml`, any `.env` value or API key. Read keys only inside a process. (An earlier session printed a key into its transcript; do not repeat that.)
- Do not restart the shared dev API on :3080 unless the task says so; for live runs start your own instance on another port, or call the reviewer in-process as `scripts/phase1-measure.ts` does.
- Update `docs/changes/2026-11-29-self-learning.md`, `CHANGELOG.md` and the OpenAPI spec (drift test) with every route.
- Keep a ledger in `.superpowers/sdd/2026-11-29-self-learning-phase3/` (`progress.md`, one report per task) like Phase 1.

## Review points

- **Stop after tasks 1 and 2** and write `review-request.md` in the ledger (commits, decisions, test counts, open questions). The controller reviews before you continue with **2b**, then 3–7.
- If you are reading this after tasks 1–2 were done: the plan changed (standalone parity, two backends). Re-read "Fixed decisions" and Task 2b; continue from 2b.
- Web screens for Phase 3 (diff view for patches, history and rollback, lock/pin, archived list, curator suggestions, `/learn` button, usage page) are **not** part of this plan; they are built separately against the routes above.

## Done when

All tasks committed, tests and build green, the Phase 3 measurement reported with an honest go/no-go, the change doc updated, `git status` clean, and a short final report: commits, decisions where this plan left room, test counts, measurement table, what is not done.
