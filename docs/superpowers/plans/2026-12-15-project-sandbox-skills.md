# Project skills and sandbox skills Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A project can own skills used by every chat in it, and a sandbox's `.agents/skills` folders are listed, viewed on the skill page and used by chats that run in that sandbox.

**Architecture:** API first (`~/code/dsh-agents-api`): a new skill scope `project` in the store and the resolver; read-only routes that list and read a sandbox's `.agents/skills` through the environment file provider; the chat's skill catalog gets those sandbox skills. Web second (`~/code/agentry-web`): types and client, a Skills section on the project, a Skills list on the sandbox page, labels on the existing skill page.

**Tech Stack:** TypeScript, Postgres migrations (`migrations/`, next free number after `0034-app-edit-sheet.sql`), the DSH skill provider, Vitest on both sides, astryx + StyleX in the web.

**Spec:** `docs/superpowers/specs/2026-12-15-project-sandbox-skills-design.md` (also `2026-12-15-skill-page-design.md`)

## Global Constraints

- Never add `Co-Authored-By` or any AI attribution to commits, PRs or code comments; commit as `fakhrulfaiz <fakhrulfaiz2003@gmail.com>`; commit only your own files by path; never push.
- API: run tests and typecheck with `DSH_ROOT=$HOME/code/dsh-pinned`; full tests `pnpm exec vitest run --testTimeout=30000`; the prompt-size budget (`tests/prompt-size.spec.ts`, `plain: 4700`) must still pass and is never raised. No new tool is added.
- Agents and bots stay loosely coupled: generic code, no bot imports.
- Every new route checks the owner (a foreign project or environment answers 404). Browser JavaScript never holds an Agentry credential; new web calls go through the BFF allow-list (`src/server/allowlist.ts`).
- Web: astryx components and tokens, StyleX layout glue only, no explanatory copy, exact dependency versions. Update `CHANGELOG.md` in each repo with a dated (2026-12-15) bullet.
- Do not restart `agentry-api` (the coordinator does, after the API commits); do not create or delete user data in live checks except what a task names.
- A sandbox skill's files are read as text only; nothing from a sandbox skill runs on the server.

## Review Focus

1. A project skill must never appear in another project's chats, nor in chats outside any project.
2. Two skills with the same name (library and project, or project and sandbox): the narrower scope wins, the list shows both labelled, no crash.
3. A sandbox with no `.agents/skills` folder, a folder with no `SKILL.md`, or a broken frontmatter: skipped quietly, never an error for the whole list.
4. A stopped or unreachable sandbox: the Skills list says so inline and the chat still starts without its sandbox skills.
5. Archiving or deleting a project: its skills are archived with it (restorable), and never leak into the library.

---

## Part A: API (`~/code/dsh-agents-api`)

### Task 1: The `project` scope

**Files:**
- Create: `migrations/0035-skill-project-scope.sql`
- Modify: `src/store/store.ts` (`SkillScope`, `SkillRow`, `skills.list` filter), the Postgres and in-memory skill stores, `src/skills/resolve.ts`, `src/skills/install.ts`, `src/skills/routes.ts`, `src/gateway/session-setup.ts`, `src/coding/skill-folders.ts`, the project delete/archive handler in `src/gateway/projects.ts`
- Test: `tests/skills-project-scope.spec.ts` (and the existing store/resolve specs that the type change touches)

**Interfaces:**
- Produces:
  - `SkillScope = 'library' | 'agent' | 'project'`; `SkillRow.project_id: string | null` (set only when `scope` is `project`).
  - `store.skills.list(owner, { scope?, agentId?, projectId?, status? })`.
  - `resolveAgentSkills({ agent, owner, store, builtins, projectId?: string | null })` adds the owner's active `project` rows of `projectId` to `installed`, for every agent and for the default chat; a project skill with the same name as a library skill replaces it in the result.
  - Create/upload/import routes accept `scope: 'project'` with `project_id` (404 if the project is not the owner's); `GET /v1/agents/skills/installed?scope=project&project_id=` lists them; the view route's `kind` is `'project'` for them (extend the kind union at `routes.ts:115`).
  - Deleting or archiving a project archives its skills (`lifecycle = 'archived'`) and restoring the project restores them.

- [ ] **Step 1: Write failing tests**: `resolveAgentSkills` with `projectId: 'proj_a'` returns the `proj_a` skill and not the `proj_b` one, and with `projectId` null returns neither; a same-named library skill is replaced by the project one; creating a project skill for a project of another owner is 404; archiving the project archives its skills (they no longer resolve) and restoring brings them back.
- [ ] **Step 2: Run** `DSH_ROOT=$HOME/code/dsh-pinned pnpm exec vitest run skills-project-scope`; expect FAIL.
- [ ] **Step 3: Implement** the migration (add `project_id text null` to the skills table, widen the scope check, index on `(owner, project_id)`), then the type, store, resolver, routes and project archive/restore changes. Pass the session's `project_id` at each `resolveAgentSkills` call site (`session-setup.ts:117`, `coding/skill-folders.ts:24`, `gateway.ts:710` stays `null`).
- [ ] **Step 4: Run** the new spec, then `pnpm exec vitest run skills resolve store` and `pnpm exec tsc --noEmit -p tsconfig.typecheck.json` (with `DSH_ROOT`); expect PASS and clean.
- [ ] **Step 5: Commit** the files by path as `feat: project skills (scope project)`.

### Task 2: Sandbox skills (read) and the spike

**Files:**
- Create: `src/skills/sandbox-skills.ts`
- Modify: `src/gateway/environment-files.ts` (two read-only routes), `src/gateway.ts` (route table lines)
- Test: `tests/sandbox-skills.spec.ts`

**Interfaces:**
- Produces:
  - `listSandboxSkills(provider: EnvironmentProvider, record: EnvironmentRecord): Promise<SandboxSkill[]>` where `SandboxSkill = { name: string; description: string; files: { path: string; bytes: number }[]; skill_md: string }`. It lists `.agents/skills/<name>/` folders through `provider.listFiles`/`readFile`, keeps folders with a `SKILL.md` whose frontmatter has `name` and `description` (same rule as `loadBuiltins`), skips the rest quietly, reads at most 200 files and 1 MB per file, ignores `node_modules` and `.git`.
  - `GET /v1/agents/environments/{environment_id}/skills` → `{ object:'list', data: { name, description, has_scripts, files: number }[] }` (owner-checked, 404 foreign; a provider that is unreachable answers 200 with `data: []` and `unavailable: true`).
  - `GET /v1/agents/environments/{environment_id}/skills/{name}` → `SkillView`-shaped `{ name, description, kind: 'sandbox', files, skill_md }`; `…/skills/{name}/files/{path}` → `{ path, bytes, content }` (text only, 413-style refusal above the size cap).

- [ ] **Step 1: Write the failing tests** with a fake provider holding `.agents/skills/a/SKILL.md` (valid), `.agents/skills/b/notes.md` (no SKILL.md) and `.agents/skills/c/SKILL.md` (broken frontmatter): the list is exactly `a`; its `files` and `skill_md` are read; a foreign environment id is 404; a provider that throws gives `data: []` with `unavailable: true`.
- [ ] **Step 2: Run** `DSH_ROOT=$HOME/code/dsh-pinned pnpm exec vitest run sandbox-skills`; expect FAIL.
- [ ] **Step 3: Implement** the module and the routes (allow the new paths in the route table; owner check as in `listEnvironmentFiles`).
- [ ] **Step 4: Spike on a real sandbox** (the sandbox service runs as herdr `agentry-sandbox`): make a throwaway environment through the API, write `.agents/skills/spike/SKILL.md` into it through the existing file route, call the new list route and read it back; delete the throwaway environment. Record in the commit message whether it worked. **If listing or reading through the real sandbox provider does not work, stop and report; do not start Task 3.**
- [ ] **Step 5: Run** the spec and typecheck; expect PASS. **Commit** as `feat: list and read a sandbox's own skills`.

### Task 3: A chat in a sandbox uses its sandbox skills

**Files:**
- Modify: `src/gateway/session-setup.ts` (the skill provider's `resolve`/load for a session with an environment), `src/skills.ts` (catalog entries for the `/` picker), `src/skills/resolve.ts` (a `sandbox` list on `ResolvedSkills`)
- Test: `tests/sandbox-skills-chat.spec.ts`

**Interfaces:**
- Consumes: `listSandboxSkills` (Task 2).
- Produces: `ResolvedSkills.sandbox: SandboxSkill[]` (empty unless the session runs in an environment); the chat catalog entry for a sandbox skill has `kind: 'sandbox'` and loads its text from the sandbox files; a sandbox skill with the same name as a project, agent or library skill replaces it (narrowest scope wins: sandbox, then project, then agent, then library).

- [ ] **Step 1: Write failing tests**: a session with an environment holding skill `a` lists it in the catalog with `kind: 'sandbox'` and loading it returns its `SKILL.md`; the same session without an environment, and a session in another environment, do not see it; the name-collision order above; a sandbox that throws still starts the chat with the other skills.
- [ ] **Step 2: Run** `DSH_ROOT=$HOME/code/dsh-pinned pnpm exec vitest run sandbox-skills-chat`; expect FAIL.
- [ ] **Step 3: Implement** by extending the existing skill provider so one more source is read per session (cached for the session's lifetime, refreshed when the session starts a turn); keep the prompt-size test passing.
- [ ] **Step 4: Run** the new spec, then the full API suite once (`pnpm exec vitest run --testTimeout=30000`) and typecheck; expect all pass (prompt-size included).
- [ ] **Step 5: Commit** as `feat: chats in a sandbox use its skills`, then add the API `CHANGELOG.md` bullet and `AGENTS.md` mention in the same commit.

---

## Part B: Web (`~/code/agentry-web`), after the API is restarted by the coordinator

### Task 4: Types, client and allow-list

**Files:**
- Modify: `src/api/types.ts` (`InstalledSkill.scope` adds `'project'` and `project_id: string | null`; `SkillView.kind` adds `'project' | 'sandbox'`; `EnvironmentSkill = { name: string; description: string; has_scripts: boolean; files: number }`), `src/api/client.ts` (`listEnvironmentSkills(envId)`, `viewEnvironmentSkill(envId, name)`, `readEnvironmentSkillFile(envId, name, path)`; `listInstalledSkills` takes `{ scope: 'project'; projectId }`; `createSkill`, `uploadSkill`, `importSkill` accept `scope: 'project'` with `projectId`), `src/server/allowlist.ts` (the three new GET routes; scope `project` on the existing create/upload/import), `app/api/agentry/agents/environments/[id]/skills/[name]/files/[...path]/route.ts` (like the existing skill file route)
- Test: `tests/unit/allowlist.spec.ts`, `tests/unit/skills-client.spec.ts`

- [ ] **Step 1: Write failing tests**: the allow-list accepts the three new GET paths and refuses a path with `..`; the client builds `…/environments/env_1/skills/my%20skill/files/scripts/a.py`; `listInstalledSkills({ scope: 'project', projectId: 'proj_1' })` sends `scope=project&project_id=proj_1`.
- [ ] **Step 2: Run** them; expect FAIL. **Step 3: Implement**. **Step 4: Run** them and `pnpm typecheck`; expect PASS. **Step 5: Commit** as `feat: client for project and sandbox skills`.

### Task 5: Project Skills section and labels

**Files:**
- Create: `src/ui/projects/ProjectSkills.tsx` (find where the project dialog/page lives with `grep -rn "FolderPicker\|project" src/ui` and mount it there)
- Modify: `src/ui/plugins/SkillsTab.tsx` (a Project group/label), `src/ui/plugins/SkillOverview.tsx` (Kind row reads **Project: <name>** or **Sandbox: <name>**), `src/ui/plugins/SkillPage.tsx` (header token), `src/ui/plugins/AddSkillMenu.tsx` (takes a `scope` target so it can add to a project)
- Test: `tests/component/project-skills.spec.tsx`

**Interfaces:**
- Produces: `ProjectSkills({ projectId, projectName }: { projectId: string; projectName: string })`: list of the project's skills as `EntityCard` rows linking to `/plugins/skills/<name>`, an Add menu (write, upload, import) that creates them with `scope: 'project'`, Delete per skill with a confirm `FormDialog`; empty state is one short line.

- [ ] **Step 1: Write failing tests**: the list shows the project's skills and an Add menu; adding a written skill calls `createSkill` with `scope: 'project'` and `projectId`; a skill row opens `/plugins/skills/<name>`; the Overview Kind row for a project skill reads "Project: Website work".
- [ ] **Step 2: Run** `pnpm exec vitest run project-skills`; expect FAIL. **Step 3: Implement**. **Step 4: Run** it, the existing `skills-tab`, `skill-page` specs and `pnpm typecheck`; expect PASS. **Step 5: Commit** as `feat: skills on a project`.

### Task 6: Sandbox Skills list and the skill page for them

**Files:**
- Create: `src/ui/sandboxes/SandboxSkills.tsx`
- Modify: the environment detail page (find with `grep -rn "Snapshots" src/ui/sandboxes`; add a **Skills** tab or section next to Files), `src/ui/plugins/SkillPage.tsx` (an optional `environmentId` prop: reads through `viewEnvironmentSkill` / `readEnvironmentSkillFile`, Download uses the same zip), `app/(app)/plugins/skills/[name]/page.tsx` (passes `?environment=` through)
- Test: `tests/component/sandbox-skills.spec.tsx`

**Interfaces:**
- Produces: `SandboxSkills({ environmentId, environmentName }: { environmentId: string; environmentName: string })`: rows linking to `/plugins/skills/<name>?environment=<id>`; inline notice when the API says `unavailable`; empty state one short line. `SkillPage` accepts `environmentId?: string` and labels the skill **Sandbox: <name>**.

- [ ] **Step 1: Write failing tests**: the list shows two skills and links carry `?environment=`; `unavailable: true` shows the inline notice; `SkillPage` with `environmentId` calls `viewEnvironmentSkill` and never `viewSkill`; the zip download reads through `readEnvironmentSkillFile`.
- [ ] **Step 2: Run** `pnpm exec vitest run sandbox-skills`; expect FAIL. **Step 3: Implement**. **Step 4: Run** it and the skill-page specs; typecheck. **Step 5: Commit** as `feat: a sandbox's skills on its page`.

### Task 7: Finish and live check

**Files:** Modify `CHANGELOG.md`, `AGENTS.md` (Status line), `docs/sandboxes.md` (the "Skills" line near 175: sandbox skills), the project docs if any.

- [ ] **Step 1: Run** `pnpm typecheck && pnpm test` once; expect all pass (rerun a lone timing-out file alone).
- [ ] **Step 2: Live check** (the coordinator has restarted the API; web dev on :3000; one login; Playwright at 1500x900): in a throwaway project create a written project skill, open a new chat in that project and ask the agent to list its skills (the new one is there); a chat outside the project does not have it; in a throwaway sandbox write `.agents/skills/hello/SKILL.md` through the Files tab, see it under the sandbox's Skills, open it on the skill page, and run a chat in that sandbox that uses it. Delete only the throwaway project, sandbox and chats you made. Look at the screenshots before reporting.
- [ ] **Step 3: Add the changelog and docs lines** dated 2026-12-15; **commit** as `docs: project and sandbox skills`.
