# Settings layout and Vault v1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One searchable settings area with a new Vault page, and an API Vault whose keys and tokens agents use in sandbox chats without the values ever reaching the model, chat, logs or Trajectory.

**Architecture:** Secrets are sealed in the existing `owner_secrets` table (rows `vault:<NAME>` plus a `meta` column for note and grants). For a sandbox session, the API writes granted values as files in `/tmp/.agentry-secrets/<session id>/` inside the sandbox, exposes the folder through DSH's `shellEnv` registry as `DSH_SECRETS_DIR`, and masks every granted value in tool results with a `tools/post-execute` listener (and in job output). A `secret_request` tool asks through the existing approval card; the web card saves the typed value to the Vault before approving.

**Tech Stack:** API: TypeScript, Cordis/DSH plugins, Postgres, Vitest (`~/code/dsh-agents-api`). Web: Next.js App Router, astryx 0.7.17, StyleX, Vitest (`~/code/agentry-web`).

**Spec:** `docs/superpowers/specs/2026-12-05-settings-and-vault-design.md`

## Global Constraints

- No secret value in any API response, SSE frame, item, log line, error message, saved config, or browser storage; the browser sends a value only on save and never reads it back.
- Secret names: `^[A-Z][A-Z0-9_]{0,63}$`, unique per owner. Values: 4 bytes to 16 KiB; the value `***` is refused.
- `meta`: `{ note?: string (≤200 chars), agents: 'all' | string[] }`.
- Mask text in tool results: `[secret NAME]`.
- Without `AGENTRY_SECRETS_KEY`: list answers `enabled: false`; writes answer 501 `secrets_disabled`.
- Shared pieces (approval card, settings layout, vault module) contain no bot names and import nothing from `src/ui/bots` or bot modules (AGENTS.md).
- Commits: none during execution. The user commits on request; the existing uncommitted many-chats work stays separate.
- Every behaviour change gets a dated `CHANGELOG.md` bullet in its repo. Toolchain: `export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH`; API tests also need `export DSH_ROOT=$HOME/code/dsh-pinned`. Run only the related test files while working.

## Review Focus

- A value with `'`, `"`, `$`, backslashes or newlines must load unchanged through `. "$DSH_SECRETS_DIR/env"` (Task 3 test `env file round-trips awkward values`).
- A secret replaced or deleted mid-chat: the next command sees the new value or no file, and the **old** value stays masked for the rest of the session (Task 3 test `keeps masking a replaced value`).
- The sandbox restarted (its `/tmp` emptied): files are written again before the next command (Task 3 test `rewrites after the sandbox helper restarts`).
- A validation error on PUT never echoes the value (Task 2 test `errors never contain the value`).
- Another owner with the same secret name sees and gets nothing of the first owner's (Task 2 test `owner scoped`).

---

## API (`~/code/dsh-agents-api`)

### Task 1: Storage with metadata

**Files:**
- Create: `src/store/migrations/0020-vault-meta.sql` (`alter table owner_secrets add column meta jsonb not null default '{}'::jsonb;`)
- Modify: `src/store/store.ts` (`SecretRow`, `SecretCollection`, the guard wrapper near line 809), `src/store/postgres-secrets.ts`, `tests/support/memory-store.ts`, `src/secrets/owner-secrets.ts`
- Test: `tests/owner-secrets.spec.ts`, `tests/store.spec.ts` (migration list and table columns)

**Interfaces:**
- Produces: `SecretRow.meta: Record<string, unknown>`; `SecretCollection.put(owner, name, { sealed, last4, meta? })` (meta omitted keeps the stored one); `SecretCollection.list(owner, prefix: string): Promise<Array<SecretRow & { name: string }>>`; `OwnerSecrets.list(owner, prefix): Promise<Array<{ name: string; last4: string; meta: Record<string, unknown>; created_at: number; updated_at: number }>>` (rows that cannot be opened are skipped with the existing one-time warning); `OwnerSecrets.set(owner, name, value, meta?)`; `OwnerSecrets.setMeta(owner, name, meta): Promise<boolean>` (false when missing).

- [ ] **Step 1:** Tests in `tests/owner-secrets.spec.ts`: `list returns only rows with the prefix, newest update first, without values`; `put without meta keeps earlier meta`; `setMeta on a missing name returns false`. Update `tests/store.spec.ts` for migration `0020-vault-meta`.
- [ ] **Step 2:** Run `pnpm exec vitest run tests/owner-secrets.spec.ts tests/store.spec.ts`; expect the new tests to FAIL.
- [ ] **Step 3:** Implement the migration, Postgres (`where owner_id = $1 and name like $2 || '%'`, escape `%`/`_` in the prefix), memory store and `OwnerSecrets` methods.
- [ ] **Step 4:** Rerun; expect PASS.

### Task 2: Vault module and routes

**Files:**
- Create: `src/secrets/vault.ts`, `src/gateway/vault.ts`, `tests/vault-routes.spec.ts`
- Modify: `src/gateway.ts` (construct `VaultRoutes`, add routes beside the channel routes near line 409; expose `vault` on the host near line 572), `src/gateway/host.ts` (`readonly vault: Vault`), `openapi/agentry.yaml` (three paths + `VaultSecret` schema), `CHANGELOG.md`

**Interfaces:**
- Consumes: Task 1 `OwnerSecrets`.
- Produces, in `src/secrets/vault.ts`:
  - `VAULT_PREFIX = 'vault:'`; `isSecretName(name: string): boolean`; `VaultError extends Error` with `code: 'invalid_name' | 'invalid_value' | 'invalid_note' | 'invalid_agents' | 'not_found' | 'secrets_disabled'` and `status: number`.
  - `interface VaultSecretInfo { name: string; note: string | null; agents: 'all' | string[]; last4: string; created_at: number; updated_at: number }`
  - `class Vault { constructor(secrets: OwnerSecrets, agentExists: (owner, id) => Promise<boolean>); get enabled(): boolean; list(owner): Promise<VaultSecretInfo[]>; put(owner, name, input: { value?: string; note?: string | null; agents?: 'all' | string[] }): Promise<VaultSecretInfo>; remove(owner, name): Promise<boolean>; granted(owner, agentId): Promise<Array<{ name: string; note: string | null; value: string }>>; version(owner): number; onChange(listener: (owner: OwnerId) => void): () => void }`
  - `put` on a new name requires `value` and defaults `agents` to `'all'`; `put` and `remove` bump `version(owner)` and call listeners. `granted` includes `'all'` secrets and those listing `agentId`. `agentExists` accepts saved agents, bots (their agent id) and built-in ids such as `agentry`.
- Produces, routes: `GET /agents/vault/secrets` → `{ object: 'list', data: VaultSecretInfo-with-object 'vault.secret', enabled }`; `PUT /agents/vault/secrets/:name` → record; `DELETE /agents/vault/secrets/:name` → `{ object: 'vault.secret.deleted', name, deleted: true }`. Errors `{ error: { type, code, message } }`; 404 `not_found` for delete of a missing name.

- [ ] **Step 1:** Tests in `tests/vault-routes.spec.ts` (use the gateway harness the other route specs use): `create, list, replace value, change agents, delete`; `a new secret needs a value`; `rejects bad names, short values, *** and unknown agent ids`; `owner scoped` (owner B lists nothing and cannot delete A's name); `errors never contain the value` (send value `sk-THE-VALUE-123` with a bad name and an unknown agent; assert the body string lacks it); `501 secrets_disabled without a key, and list says enabled false`; `granted returns all-agents and listed-agent secrets only` (unit on `Vault`).
- [ ] **Step 2:** Run `pnpm exec vitest run tests/vault-routes.spec.ts`; expect FAIL.
- [ ] **Step 3:** Implement `Vault`, `VaultRoutes`, wiring, openapi, CHANGELOG bullet.
- [ ] **Step 4:** Rerun; expect PASS. Run `pnpm typecheck`.

### Task 3: Secrets inside sandbox sessions

**Files:**
- Create: `src/secrets/vault-session.ts`, `tests/vault-session.spec.ts`
- Modify: `src/agent-setup.ts` (call `mountVaultSession` after `mountSessionPreset`, around line 203), `src/sandbox/presets.ts` (the `agentry.sandbox.prepare` hook also calls `invalidateSandbox(sandboxId)`), `src/jobs.ts` (mask `output` in the job resource and job events through `maskerFor(sessionId)`), `CHANGELOG.md`

**Interfaces:**
- Consumes: Task 2 `Vault.granted`, `Vault.version`, `Vault.onChange`.
- Produces, in `src/secrets/vault-session.ts`:
  - `SECRETS_ROOT = '/tmp/.agentry-secrets'`; `secretsDir(sessionId) => \`${SECRETS_ROOT}/${sessionId}\``.
  - `envFile(secrets: Array<{ name: string; value: string }>): string` — one `export NAME='…'` line each; `'` becomes `'\''`.
  - `class SecretMasker { add(name: string, value: string): void; mask(text: string): string }` — replaces every added value, longest first, with `[secret NAME]`; values are never removed during a session.
  - `maskerFor(sessionId: string): SecretMasker | undefined`; `invalidateSandbox(sandboxId: string): void`.
  - `mountVaultSession(agentCtx: Context, deps: { vault: Vault; owner: OwnerId; agentId: string; sessionId: string | undefined; sandbox: { sandboxId: string; envd: EnvdLike; user: string } | undefined }): Promise<void>` where `EnvdLike = { writeFile(path: string, bytes: Uint8Array, user: string): Promise<void>; run(cmd: string, args: string[], user: string): Promise<{ exitCode: number }> }` (adapt the existing envd client; mode via `chmod 700 dir` / `chmod 600 files`, stale files removed with `find … -delete` or `rm`).
  - Behaviour: with a sandbox and at least one granted secret, registers (once per process) the `shellEnv` contributor `agentry-vault` declaring `DSH_SECRETS_DIR` and resolving it for executions whose session id has a mounted vault; before each tool call of the session (a `tools/pre-execute` listener that awaits and then `next()`), writes the files when the session's last written version ≠ `vault.version(owner)` or its sandbox was invalidated; registers a `tools/post-execute` listener that masks text blocks; adds a system-prompt section listing names and notes with the usage lines from the spec (`set -a; . "$DSH_SECRETS_DIR/env"; set +a`, `"$(cat "$DSH_SECRETS_DIR/NAME")"`, never print a value, `secret_request` when missing). Without a sandbox: only the one-line prompt note that secrets work in sandbox chats.
  - Find the sandbox run-as user where `EnvdSshConfig.user` is set for the session preset; check the shellEnv service name with `ctx.get('shellEnv')` (skip the variable and log once if absent).

- [ ] **Step 1:** Tests in `tests/vault-session.spec.ts` with a fake envd and a fake tools/shellEnv context: `writes files and env before the first tool call`; `env file round-trips awkward values` (run the generated file through `bash -c 'set -a; . file; set +a; printf %s "$X"'` in a temp dir for values with `'`, `"`, `$HOME`, `\n`, `\\`); `masks values in tool results longest first`; `keeps masking a replaced value`; `removes the file of a deleted secret`; `rewrites after the sandbox helper restarts` (call `invalidateSandbox`); `no shellEnv variable and no files without granted secrets`; `local session gets only the prompt note`; `job output is masked` (unit on the jobs projection with `maskerFor`).
- [ ] **Step 2:** Run `pnpm exec vitest run tests/vault-session.spec.ts`; expect FAIL.
- [ ] **Step 3:** Implement and wire.
- [ ] **Step 4:** Rerun; expect PASS. Run `pnpm typecheck`.

### Task 4: `secret_request` tool

**Files:**
- Create: `src/mount-secret-request.ts`, `tests/secret-request.spec.ts`
- Modify: `src/agent-setup.ts` (mount on every session beside `mountRememberTool`), `openapi/agentry.yaml` (document the tool name on `tool_approval` requests), `CHANGELOG.md`

**Interfaces:**
- Consumes: Task 2 `Vault`; Task 3 session state (files rewrite on the next tool call because the version changed).
- Produces: tool `secret_request` with parameters `{ name: string (secret name rules), reason: string (≤300) }`. Pre-execute gate on this tool answers `{ kind: 'ask', reason: \`Wants a secret named ${name}: ${reason}\` }`. On run: secret granted to this agent → `"${name} is ready in $DSH_SECRETS_DIR."` (local session: `"${name} is saved, but secrets work only in sandbox chats."`); otherwise `"The person did not save ${name}."`. Bad name → tool error naming the rule.

- [ ] **Step 1:** Tests: `asks with the name and reason`; `ready when saved and granted after approval`; `not saved`; `local chat message`; `rejects a bad name before asking`.
- [ ] **Step 2:** Run `pnpm exec vitest run tests/secret-request.spec.ts`; expect FAIL.
- [ ] **Step 3:** Implement (follow `src/mount-remember-tool.ts` for registration and `src/mount-agentry-tools.ts:407` for the ask gate).
- [ ] **Step 4:** Rerun; expect PASS. Run `pnpm exec vitest run tests/gateway-approvals.spec.ts` (nothing else changed there).

---

## Web (`~/code/agentry-web`)

### Task 5: Settings layout with search

**Files:**
- Create: `app/(app)/settings/layout.tsx`, `src/ui/settings/settings-index.ts`, `src/ui/settings/SettingsSidebar.tsx`, `tests/unit/settings-index.spec.ts`
- Modify: `app/(app)/settings/page.tsx`, `app/(app)/settings/channels/page.tsx` (drop their `TopBar` and `SettingsNav`), delete `src/ui/settings/SettingsNav.tsx`; `AGENTS.md` reusable list only if a generic piece lands in `src/ui/shared/`; `CHANGELOG.md`

**Interfaces:**
- Produces: `interface SettingsPage { href: string; label: string; synonyms: string[]; external?: boolean }`; `SETTINGS_PAGES: SettingsPage[]` = General `/settings` [theme, appearance, model, name, account, dark, light], Vault `/settings/vault` [password, secret, key, token, credential, api key], Channels `/settings/channels` [telegram, slack, messaging]; external: Connectors & plugins `/plugins` [connector, app, mcp, skill, plugin], Sandboxes `/sandboxes` [sandbox, environment, machine]. `filterSettingsPages(query: string): SettingsPage[]` — case-insensitive match on label or any synonym prefix-or-substring; empty query returns all.
- `SettingsSidebar` (client): search `TextInput` (label "Search settings"), list of links with `aria-current="page"` on the current page, an "Elsewhere" group for external pages; Enter opens the first match; `/` focuses the search when focus is not in an editable field. Narrow (`SECTION_NAV_QUERY`): horizontal row above the page.
- Layout: `TopBar title="Settings"`, then sidebar + page column (`HStack`/`VStack` from astryx; StyleX only for widths).

- [ ] **Step 1:** Unit tests: `empty query lists all`; `"password" finds Vault`; `"tele" finds Channels`; `"mcp" finds Connectors & plugins`; `no match returns empty`.
- [ ] **Step 2:** Run `pnpm vitest run tests/unit/settings-index.spec.ts`; expect FAIL.
- [ ] **Step 3:** Implement index, sidebar, layout; move pages.
- [ ] **Step 4:** Rerun; PASS. Run `pnpm typecheck` and the existing settings component tests (`pnpm vitest run tests/component -t "settings|channels"`).

### Task 6: Vault page

**Files:**
- Create: `app/(app)/settings/vault/page.tsx`, `src/ui/settings/VaultPage.tsx`, `src/ui/settings/VaultSecretDialog.tsx`, `tests/component/vault-page.spec.tsx`
- Modify: `src/api/types.ts` (`VaultSecret`, `VaultSecretList`), `src/api/client.ts` (`listVaultSecrets()`, `saveVaultSecret(name, input: { value?: string; note?: string | null; agents?: 'all' | string[] })`, `deleteVaultSecret(name)`), `src/server/allowlist.ts` (`{ methods: ['GET'], segments: ['agents', 'vault', 'secrets'] }`, `{ methods: ['PUT', 'DELETE'], segments: ['agents', 'vault', 'secrets', SECRET_NAME] }` with a name segment matching the name rule; add `'vault'` to `RESERVED_AGENT_IDS`), `tests/unit/allowlist.spec.ts`, `CHANGELOG.md`

**Interfaces:**
- Consumes: Task 2 routes; the existing agents and bots list calls in `src/api/client.ts` for the "Choose" picker.
- Page: `SettingList` rows (name in `Code`, note, "All agents" or agent names, `•••• last4`, relative updated time) with Edit and Delete icon buttons; "Add secret" button; empty state; off state line "This server can't store secrets yet. Ask the administrator to set AGENTRY_SECRETS_KEY." when `enabled` is false.
- Dialog (`FormDialog`): Name (create only; uppercases as typed; inline error "Use capital letters, digits and _, starting with a letter"), Value (`type="password"`, on edit placeholder "Leave empty to keep the current value", min 4), Note, Who may use it (radio All agents / Choose + multi-select of agents and bots). Delete confirm: "Delete NAME? Agents using it lose access from their next command."

- [ ] **Step 1:** Tests: `lists secrets without values`; `adds a secret and sends value, note and agents`; `edit with empty value omits value`; `deletes after confirm`; `shows the off state`; allow-list tests for the three routes and that `/agents/vault` is not read as an agent id.
- [ ] **Step 2:** Run the two test files; expect FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Rerun; PASS. `pnpm typecheck`.

### Task 7: Secret request card

**Files:**
- Create: `src/ui/chat/SecretRequestCard.tsx`, `tests/component/secret-request-card.spec.tsx`
- Modify: `src/ui/chat/ApprovalCard.tsx` (when `action.tool_name === 'secret_request'`, render `SecretRequestCard`; it serves chat and bot chat because both already render `ApprovalCard`), `CHANGELOG.md`

**Interfaces:**
- Consumes: Task 6 `saveVaultSecret`; the existing `answer(id, decision)` prop of `ApprovalCard`; the action's tool arguments (name, reason) as the card already receives them.
- Card: title "Secret needed", the name in `Code`, the reason, password field (label "Value"), **Save and allow** (saves with `agents: [agentId]` merged into existing grants unless they are `'all'` — read the list first — then `answer(id, 'approve')`) and **Deny** (`answer(id, 'deny')`). On save failure: show the error, do not approve. The value is cleared from state after saving.

- [ ] **Step 1:** Tests: `saves the value then approves`; `deny does not save`; `a failed save shows the error and does not approve`; `the approval answer never contains the value`.
- [ ] **Step 2:** Run; expect FAIL.
- [ ] **Step 3:** Implement. If the action does not carry the agent id, take it from the chat's session (pass through props from `Message.tsx`/`BotRoom.tsx` as a generic `agentId` prop).
- [ ] **Step 4:** Rerun; PASS. `pnpm typecheck`.

### Task 8: Restart, live check, docs

- [ ] **Step 1:** Restart the dev stack: `hc kill agentry-api && hc run --bg --no-parent --outlive-parent --name agentry-api --cwd ~/code/dsh-agents-api scripts/dev.sh` (migration 0020 applies on start); restart `agentry-web` the same way if it does not hot-reload the new layout.
- [ ] **Step 2:** Live check through the API with the dev key: save `TEST_TOKEN` (value `tok-live-check-1234`), start a sandbox chat asking the agent to run `printf %s "$(cat "$DSH_SECRETS_DIR/TEST_TOKEN")"`; expect the tool result and the Trajectory items to show `[secret TEST_TOKEN]` and no `tok-live-check-1234` anywhere in `GET …/items` or the SSE capture. Ask for `MISSING_TOKEN` and answer the card. Delete both secrets afterwards.
- [ ] **Step 3:** Update `docs/backlog.md` (mark the in-progress line DONE with the date and what was checked live) and `AGENTS.md` Status if needed. Report to the user; commit only when asked.
