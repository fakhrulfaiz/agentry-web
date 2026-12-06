# Add an MCP server by pasting, and Bitwarden in the Vault (2026-12-06)

Backlog "From the OpenMausBot comparison" items 4 (Vault: open-source managers, Bitwarden/Vaultwarden first) and 9
(Add an MCP server by pasting). User: "do 3 and 8, just prepare it, later I will test". Ideas from OpenMausBot
(`src/lib/mcp-paste.ts`, `docs/bitwarden.md`); no copied code. DSH has neither piece.

## Part A: Add an MCP server by pasting

### Where

Agents only (bots get it later through their agent; loosely coupled). Agent editor → **Tools** tab → a new
**MCP servers** section above the host-tool list: one row per `type: "mcp"` tool on the agent (label, where it
connects: host of the URL or the command, "Uses Vault: NAME" for references), **Remove** per row, and
**Add MCP server**. Saved agents only (a new agent: "Save the agent first, then add servers").

### Vault references (API)

A header or env value may contain `{{vault.NAME}}` (NAME = Vault secret name), alone or inside text
(`Bearer {{vault.GITHUB_TOKEN}}`). It is stored as written and resolved when the server is mounted (`agent-setup.ts`,
before `mountMcpTools`) from the secrets **granted to that agent** (`Vault.granted`). A missing or not-granted secret:
`required` server → setup fails with "MCP server <label>: Vault secret NAME is missing or not shared with this
agent"; not required → the server is skipped with the same words logged. Responses keep masking literal values as
`***`, but a value whose only secret part is references (text outside `{{…}}` has no secret look: we mask any value
unless it matches `^[^{}]*(\{\{vault\.[A-Z][A-Z0-9_]{0,63}\}\}[^{}]*)+$`) is returned as written, so the web can show it.
Resolved values never reach the model or logs (the masker already covers granted values).

### Endpoints (API, all owner-scoped, in openapi + BFF allow-list)

- `POST /v1/agents/{agent_id}/mcp_servers` body `{ server_label, transport, allowed_tools?, required? }` (same
  validation as `validateMcpTool`; label must be unique on the agent) → `200` the updated agent. Built-in agents and
  bots: `400`.
- `DELETE /v1/agents/{agent_id}/mcp_servers/{server_label}` → `200` the updated agent; unknown label `404`.
- `POST /v1/agents/mcp_servers/test` body `{ transport, agent_id? }` → connects with a 15 s timeout, lists tools,
  disconnects. `{ ok: true, tools: [{ name, description? }] }` or `{ ok: false, error: { code, message, header? } }`
  with code `unauthorized` (401/403; `header` names the header to fix, `Authorization` if none was sent),
  `not_found`, `unreachable`, `timeout`, `command_failed` (stdio exited; first 300 chars of stderr, masked),
  `invalid`. `{{vault.X}}` references resolve from secrets granted to `agent_id` (or all the owner's if absent).
  Plain values in the body are allowed (the person is testing before saving); never logged.
- Stdio servers run on the Agentry server (as today). The add dialog says so for a command.

### Paste parser (web, pure: `src/mcp/paste.ts`)

`parseMcpPaste(text) → { ok: true, servers: PastedServer[] } | { ok: false, error: 'not_recognized' | 'bad_json' | 'incomplete' }`.
Recognises:
- a bare `http(s)://` URL (name from the host: `mcp.linear.app` → `linear`);
- `claude mcp add [--transport http|sse|stdio] [-s/--scope x] [-e K=V]… [-H "K: V"]… <name> <url>` and
  `claude mcp add <name> [-e K=V]… -- <command> <args…>`; `claude mcp add-json <name> '<json>'`; several lines = several servers;
- `npx [-y] pkg args`, `uvx pkg args`, `bunx`, `pnpm dlx`, `docker run … image args` (name from the package/image);
- JSON: `{ "mcpServers": { name: {…} } }`, `{ name: {…} }`, or one server object (`url`/`serverUrl`/`httpUrl` + `headers`,
  or `command` + `args` + `env`; `type`/`transport` honoured).
Every header and env value is a `PastedSecret { name, value, gap? }`. A gap is a value the paste could not give:
`$VAR`, `${VAR}`, `<…>`, `YOUR_…`/`your-…`/`xxx…`/`…here`, empty; `before`/`after` keep surrounding text
(`Bearer $TOKEN` → before `Bearer `). sse transport is saved as http (`streamable-http` only in the API) with a note.

### Add dialog (web, `FormDialog`)

1. **Paste**: one textarea ("Paste a URL, a `claude mcp add` line, an npx/uvx/docker command or JSON"), placeholder
   examples with obviously fake values. Parse on change; error words under it.
2. **Review** (several servers: one block each): Name (editable, `[a-z0-9_-]`), Connects to (URL or command, read-only,
   "Runs on the Agentry server" for a command). Each header/env value: a row with its name and a password field.
   - A gap, or a name that looks secret (`/key|token|secret|password|auth|bearer|cookie/i`, every header): **saved to the
     Vault**. Field: "Value for API_KEY", Vault name defaulting to `<SERVER>_<NAME>` upper-snake (editable), or a select
     "Use saved: <existing Vault names>". Never saves `$VAR`/placeholders.
   - Other env values (e.g. `NODE_ENV=production`) stay plain.
3. **Test connection** (enabled once every gap is filled): calls the test endpoint with plain values →
   "Connected: 12 tools" (expandable names) or the error words ("Sign-in refused: check the Authorization header").
4. **Add**: creates each new Vault secret (`PUT /agents/vault/secrets/{name}` with `agents: [agentId]`; an existing
   one picked from the list gets this agent added to its `agents` unless it is `'all'`), then `POST mcp_servers` with
   values replaced by `{{vault.NAME}}` (keeping `before`/`after`). Errors stay in the dialog.

## Part B: Bitwarden / Vaultwarden as a Vault source

### Model

One connection per owner: a Bitwarden **Password Manager** account (bitwarden.com, bitwarden.eu, or self-hosted
Bitwarden/Vaultwarden at any `https://` URL; `http://` only for localhost/LAN with a warning). The person pastes the
account's personal API key (`client_id` `user.…`, `client_secret`) and master password. Advice shown: "Use a dedicated
account that only sees what your agents should."

A Vault secret may be **linked** instead of storing a value: meta `source: { kind: 'bitwarden', ref }` where ref is
`<item id>` + field (`password` | `username` | `notes` | `totp` | a custom field name). Value secrets and logins both
can be linked (a linked login copies site and username when linked; its password is read on use). Everything else
(name, note, agents, granting, env files, masker, MCP references, publish) works unchanged, because `Vault.granted`
resolves linked values when they are used. A linked secret has no `last4`; list shows `source: 'bitwarden'`.

### How it runs (API, `src/secrets/bitwarden.ts`)

- The Bitwarden CLI (`bw`): the npm package `@bitwarden/cli` at an exact version if it installs cleanly under pnpm 11
  (else `bw` on PATH, `AGENTRY_BW_BIN` overrides). Missing → connect answers 501 "Bitwarden CLI not installed".
- Per owner: `BITWARDENCLI_APPDATA_DIR=<data dir>/bitwarden/<owner hash>`. `bw config server <url>`, `bw login --apikey`
  (BW_CLIENTID/BW_CLIENTSECRET in env), `bw unlock --passwordenv BW_PASSWORD --raw` → session key kept in memory only.
  Secrets only ever in the child's env, never argv; child env = PATH + those vars. Timeout 60 s per call. On "locked"
  or "not logged in": unlock/login once more, retry once.
- `bw sync` before listing (at most every 10 min, or on Refresh) and before reading a value (at most once a minute).
- `bw list items` → names only (`{ id, name, type: 'login'|'note'|'card'|'identity', site?, username?, fields: string[] }`),
  values dropped at once. `bw get item <id>` on use; resolved values cached in memory 60 s.
- Credentials sealed in `owner_secrets` row `source:bitwarden` (value = JSON of client_id, client_secret, password;
  meta = `{ server }`). Never returned.
- Connect checks all three before keeping anything; errors in plain words: wrong master password, API key refused,
  server unreachable, timed out.
- A linked secret whose item is gone or field missing: `granted` leaves it out and records `last_error` on the source;
  the chat's existing "secret missing" path applies.

### Endpoints (API)

- `GET /v1/agents/vault/sources` → `{ data: [{ kind: 'bitwarden', connected, server: string|null, items: number|null,
  refreshed_at: number|null, last_error: string|null, cli: boolean }] }`.
- `PUT /v1/agents/vault/sources/bitwarden` `{ server_url, client_id, client_secret, master_password }` → the source
  row; `400 { code: 'bitwarden_password' | 'bitwarden_api_key' | 'bitwarden_unreachable' | 'bitwarden_timeout' }`.
- `POST /v1/agents/vault/sources/bitwarden/refresh` → the source row.
- `DELETE /v1/agents/vault/sources/bitwarden` → `bw logout`, delete the folder and the sealed row; linked secrets stay
  but resolve to nothing (listed with `source: 'bitwarden'`, source disconnected).
- `GET /v1/agents/vault/sources/bitwarden/items?q=` → `{ data: [ item summaries above ] }` (max 500, names only).
- `PUT /v1/agents/vault/secrets/{name}` accepts `source: { kind: 'bitwarden', item_id, field }` instead of `value` /
  `password`; checked against the item list (unknown item or field → 400). Secret info gains
  `source: 'bitwarden' | null`.

### Web

- Settings → Vault: a **Sources** block under the secrets list. Bitwarden row (logo from `public/logos/` if we have
  one, else IconTile): not connected → **Connect**; connected → server host, "N items · refreshed 3 min ago",
  **Refresh**, **Disconnect** (confirm: "Secrets linked to Bitwarden stop working until you connect again"), `last_error`
  as a warning line. CLI missing → row says so, no Connect.
- Connect dialog (`FormDialog`): Server (Bitwarden.com / Bitwarden.eu / Self-hosted + URL), Client ID, Client secret,
  Master password (password fields), the dedicated-account advice, where to find the API key
  ("Account settings → Security → Keys → View API key"). Errors in the dialog.
- Add secret dialog: when connected, a choice **Type a value / From Bitwarden**. From Bitwarden: searchable item
  select (name · site · username), field select (Password / Username / Notes / One-time code / custom fields), then
  name, note, agents as today. Logins: same choice; picks a login item, fills site and username.
- Secret rows linked to Bitwarden say "From Bitwarden" instead of `••••last4`.

## Tests (minimal)

- Web: `tests/unit/mcp-paste.spec.ts` (URL, claude mcp add http + stdio, add-json, npx, docker run, mcpServers JSON,
  gaps `$VAR`/`<KEY>`/`YOUR_KEY`, Bearer before); one component test for the add dialog (paste → fill gap → Add calls
  Vault put then mcp_servers with `{{vault.X}}`); allow-list entries.
- API: references resolve / missing secret errors / masking keeps references; mcp_servers add/remove; test endpoint
  with a stub server (ok + 401 header hint); Bitwarden with a fake `bw` script (connect ok, wrong password, list drops
  values, linked secret resolves through `granted`, disconnect).

## Not now

Bitwarden Secrets Manager (machine accounts), Infisical, OAuth sign-in for MCP servers, MCP servers on bots directly,
stdio servers inside the sandbox.
