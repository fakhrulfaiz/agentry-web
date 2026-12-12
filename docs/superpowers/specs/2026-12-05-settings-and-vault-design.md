# Settings layout and Vault v1 — design

Date: 2026-12-05. Repos: web (`agentry-web`) and API (`~/code/dsh-agents-api`). Research:
`docs/research/2026-12-05-openmausbot-compare.md` §2.1–2.2. Backlog: `docs/backlog.md`, "From the OpenMausBot comparison".

## Why

The user wants Agentry's settings to grow like OpenMausBot's (many pages, findable) and wants a password/key vault so
agents can use secrets without the value ever entering the chat, the prompt, the model provider, the logs or the
Trajectory. Today people would paste keys into chat, where they stay forever.

## Goals

1. Settings become one area: a side list of pages with a search box; current pages move in; Vault is a new page.
2. Vault v1 for **keys and tokens** (user's pick by default: "keys and tokens first", "built-in storage"):
   save, list, replace, delete; choose which agents (and bots, which are agents) may use each one.
3. An agent in a **sandbox chat** can use a granted secret in its shell commands. The value never appears in tool
   results, items, SSE, logs or the Trajectory: it is masked wherever a command prints it.
4. An agent that needs a secret not yet saved asks with a card; the person types it there; it is saved to the Vault.

## Non-goals (backlog)

Website login fill and one-time codes; Vaultwarden/Bitwarden/Infisical sources; secrets in chats that run on the API
server; usage page; Advanced mode. All in `docs/backlog.md`.

## Anti-goals (a failure even if it works)

- A secret value in any API response, SSE frame, item, log line, error message, saved config, or browser storage.
- A secret value reaching the model (prompt or tool result).
- A secret visible to another owner, or to an agent the owner did not grant it to (by Agentry's own paths).
- Bot-specific code in the shared pieces (AGENTS.md: agents and bots stay loosely coupled).

## Threat model (be honest about it)

Inside a sandbox the agent's commands run as a user with sudo, so a command *can* read a secret file. The guarantee
is about where the value travels: it is available to commands, never shown to the model or kept in chat. A
determined command could still send it somewhere (e.g. `curl` it out); that is the same trust you give any program
you hand a key. The person grants per agent. Agents sharing one sandbox can read each other's session folders on disk
(same owner); grants are enforced on what Agentry writes and says, not as hard isolation between one owner's agents.
Disk-level snapshots of a sandbox may contain the files (they live outside the workspace, so workspace snapshots,
downloads, the file tree and the shadow-git change recorder never see them).

## Checked in DSH first (`~/code/dsh-pinned`, packages and `apps/web`)

- **No agent vault in DSH.** `credentials/*` stores the harness's own provider keys (its README says the local store
  "cannot isolate secrets from the agent"); `credentials/authorization` gets those keys through a human sign-in or code
  entry on DSH's own client surface. Neither gives agents secrets they can use without seeing them, and our API answers
  approvals through its own bridge, not DSH's client.
- **Reused from DSH:** the `shellEnv` registry (`shell/shell-env`) for `DSH_SECRETS_DIR`; the `tools/post-execute` hook
  for masking (our API already rewrites results with it for Composio); DSH's rule that credential-shaped inherited
  variables never reach commands (why approach A fails).
- **DSH web `client/ui-secret-mask`** only *draws* pasted credentials masked in sent user messages; the model still
  gets them. Not this feature; noted in the backlog as a small follow-up (mask pasted keys in our chat and offer
  "Save to Vault").
- **DSH settings UI** (`client/ui-settings*`, `settings/redact.ts` with write-only `role('secret')` fields) runs in DSH's
  own client framework, so we cannot mount it in Next.js; we follow the same write-only rule.

## Approaches considered

| Approach | Trade-off | Verdict |
|---|---|---|
| A. Values in the environment of the sandbox helper process | DSH strips credential-shaped names (`*_TOKEN`, `*_KEY`…) from inherited environment before spawning commands; values fixed at helper start | No |
| B. Rewrite the command (prefix `export …`) in a pre-execute hook | DSH freezes tool arguments; the hook can only allow/deny/ask | Not possible |
| **C. Files outside the workspace + one managed variable `DSH_SECRETS_DIR`** | DSH's `shellEnv` registry lets a plugin add declared `DSH_*` variables to every shell call, resolved per execution (sync) with the calling session; we write the values as files the agent's commands read | **Chosen** |
| D. A tool that runs a command with secrets | Duplicates the shell tool, jobs, terminals; agents use bash anyway | No |

Storage: our existing sealed per-owner store (`owner_secrets`, AES-256-GCM, `AGENTRY_SECRETS_KEY`) — no new service.
Open-source managers come later as optional sources (backlog).

## Design

### Settings layout (web only)

- `app/(app)/settings/layout.tsx` renders the TopBar, then two columns: a vertical page list on the left with a search
  box on top, the page on the right. Narrow screens: the list becomes a horizontal row above the page.
- Pages: **General** (`/settings`), **Vault** (`/settings/vault`, new), **Channels** (`/settings/channels`). Under a
  small "Elsewhere" label: **Connectors & plugins** (`/plugins`) and **Sandboxes** (`/sandboxes`), as links.
- Search filters the list by label and synonyms (Vault: password, secret, key, token, credential, API key;
  General: theme, appearance, model, name, account; Channels: Telegram, Slack, messaging). Enter opens the first match;
  `/` focuses the box when focus is not in a field. A pure `settings-index.ts` holds pages and synonyms.
- Each page drops its own TopBar/`SettingsNav` (the layout owns them). The old horizontal `SettingsNav` is replaced.

### Vault storage and routes (API)

- Names are environment-variable style: `^[A-Z][A-Z0-9_]{0,63}$`, unique per owner. Value 1 byte–16 KiB; the mask text
  `***` is refused as a value.
- Stored in `owner_secrets` under the row name `vault:<NAME>` (connector keys keep their own names). Migration `0020`
  adds `meta jsonb not null default '{}'` holding `{ note?: string (≤200), agents: 'all' | string[] }`.
  `SecretCollection` gains `list(owner, prefix)` returning rows with name and meta, never sealed data outside
  `OwnerSecrets`.
- `OwnerSecrets` gains `list`, and `set` accepts meta; a new small `Vault` module (`src/secrets/vault.ts`) owns name
  rules, grants and the in-memory per-owner **version counter** (bumped on every change) used to refresh sandboxes.
- Routes (owner-scoped, documented in `openapi/agentry.yaml`):
  - `GET /v1/agents/vault/secrets` → `{ object: 'list', data: [{ object: 'vault.secret', name, note, agents, last4, created_at, updated_at }], enabled }`.
  - `PUT /v1/agents/vault/secrets/{name}` body `{ value?, note?, agents? }`: creates (value required) or updates (value
    optional: omitted keeps it). Answers the record (no value).
  - `DELETE /v1/agents/vault/secrets/{name}` → `{ deleted: true }`.
  - Without `AGENTRY_SECRETS_KEY`: list answers `enabled: false`, writes answer 501 `secrets_disabled` (as connector keys do).
- `agents` entries are agent ids the owner can read (saved agents, bots by their agent id, `agentry` for Ask Agentry);
  unknown ids answer 400. Deleting an agent leaves stale ids harmlessly (filtered on read).

### Using secrets in a sandbox chat (API)

- **Which secrets a session gets:** those with `agents: 'all'` or listing the session's agent id. Resolved when the
  session mounts and again whenever the owner's vault version changes.
- **Files:** in the sandbox, as the sandbox's run-as user, in `/tmp/.agentry-secrets/<session id>/` (directory 0700,
  files 0600; my call: a fixed path needs no home lookup on SSH machines, and a sandbox restart that empties `/tmp` is
  caught by the helper-start hook, which marks the session's files for rewriting): one file per secret named by its NAME holding the raw value, plus `env` with `export NAME='…'` lines
  (single-quote escaped). Written before the session's first tool call that reaches the sandbox, and rewritten (stale
  files removed) when the vault version changed since the last write. Writing goes through the existing envd client
  (`api.envd(sandboxId).writeFile(path, bytes, user)`); mode is set with a short envd process (`chmod`) if `writeFile`
  cannot set it.
- **Variable:** a `shellEnv` contributor `agentry-vault` declares `DSH_SECRETS_DIR` and resolves it, for executions of a
  sandbox session that has at least one granted secret, to that folder. Nothing for other sessions.
- **Prompt:** a system-prompt section lists the granted names with their notes and says how to use them:
  `set -a; . "$DSH_SECRETS_DIR/env"; set +a` or `"$(cat "$DSH_SECRETS_DIR/GITHUB_TOKEN")"`; never print a value; ask
  with `secret_request` when one is missing. Local (server) chats get one line instead: secrets work in sandbox chats.
- **Masking:** a `tools/post-execute` listener on sessions with granted secrets replaces every occurrence of every granted
  value (values shorter than 4 characters are not masked, and are refused at save time for that reason: minimum
  length 4) in text result blocks with `[secret NAME]`, longest first. Because it runs before the result is stored, the
  model, the items, SSE and the Trajectory only ever see the mask. The same masker is applied to job output in the jobs
  routes and job stream events. The person's own Terminal tab is not masked (documented).

### Asking for a missing secret (API + web)

- Tool `secret_request({ name, reason })` on every session (agents and bots alike). Its pre-execute gate always
  answers `ask` with the reason "Wants a secret named NAME: <reason>", so it reaches the existing approval card path
  (`tool_approval`, tool name `secret_request`, arguments name/reason only).
- The shared approval card (generic component, used by chat and bot chat) recognises tool `secret_request` and shows
  the name, the reason, a password field and **Save and allow** / **Deny**. Save PUTs the value to the Vault through
  the BFF (adding this agent to the secret's `agents` unless it is `'all'`), then approves the action. The value never
  goes into the approval answer.
- After approval the tool reads the Vault: saved and granted → bumps the version (files are rewritten before the next
  command) and returns "NAME is ready in $DSH_SECRETS_DIR"; not saved → "The person did not save NAME." In a local chat
  it returns that the secret was saved but works only in sandbox chats.

### Vault page (web)

- List rows (`SettingList`): name (mono), note, who may use it ("All agents" or agent names), `•••• last4`, updated
  time; row actions Edit and Delete. Empty state with "Add secret".
- **Add secret** / **Edit** (`FormDialog`): Name (create only, uppercased as typed, validated live), Value (password
  input; on Edit, empty keeps the current value), Note, Who may use it: **All agents** or **Choose** (multi-select of
  the owner's agents and bots). Delete asks to confirm.
- Off state when the API reports `enabled: false`: one line saying the server needs `AGENTRY_SECRETS_KEY`.
- BFF allow-list: `agents/vault/secrets` GET; `agents/vault/secrets/{name}` PUT, DELETE. The browser only ever sends a
  value on save; it is never read back.

## Calls left to the builder (marked as my calls)

- Exact file layout inside the secret folder and the `env` quoting helper.
- Whether mode is set by `writeFile` or a follow-up `chmod`, after checking the envd client.
- Where the per-session "last written version" lives (in memory on the session's mount is fine: a restart rewrites).
- Copy and spacing of the Vault page within the existing components.

## Verification

- API unit tests: name rules and grants; routes never return a value and are owner-scoped; masker; env-file quoting;
  `secret_request` approved/denied/local.
- Web: settings search (pure function), Vault page create/edit/delete with a mocked client, allow-list entries.
- Live check after build: save `TEST_TOKEN`, sandbox chat runs `echo "$(cat "$DSH_SECRETS_DIR/TEST_TOKEN")"`, the tool
  card and Trajectory show `[secret TEST_TOKEN]`; ask for a missing one through the card.
