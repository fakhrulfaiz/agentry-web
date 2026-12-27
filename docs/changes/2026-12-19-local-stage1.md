# Local edition Stage 1: live findings (2026-12-19)

API branch `feat/local-edition-stage1` (not pushed, not merged), web `develop` (launcher). Details of the API change: `~/code/dsh-agents-api/docs/changes/2026-12-19-local-edition-stage1.md`.

## Live run (`scripts/local-launch.sh --sqlite`, own ports, own data dir, API built from the branch in a scratch copy)

- No Docker used. API and web start in about 100 s the first time (builds), about 45 s afterwards.
- Idle RSS about 2 min after start: API 385 MB (tsx parent 58 MB + worker 328 MB), web 167 MB. After a restart the API shows about 600 MB for the first minute, then settles to about 380 MB.
- API login: good key 200, wrong key 401, no key 401. Web `/api/auth/apikey`: wrong key 401, good key 303 and a session; agent created and a session created through the web proxy (CSRF header), both listed.
- `GET /v1/agents/features` answers bots enabled. Channel catalog: Telegram has no `available` field, Slack `available: false`; saving Slack answers 400, saving Telegram with a fake token fails in the adapter's identity check (so nothing is saved) and the API stays up.
- Restart persistence: the API process group was killed with SIGKILL, the launcher stopped, started again on the same data dir (`AGENTRY_LOCAL_KEEP=1`): same key, same agent and session, WAL recovered. File mode 0600 (`-wal` too), directory 0700. A second reader of the live file got "database is locked".
- No real channel token anywhere; the Telegram bot, owner's API/web/sandbox/Postgres were not touched.

## Findings

1. **DSH reads `~/code/dsh-pinned/.env`** for every variable the environment does not define: the real `AGENTRY_DATABASE_URL`, `AGENTRY_DEV_KEY`, `AGENTRY_WORKSPACES`, `DEEPSEEK_API_KEY`. A throwaway API started with `env -i` still got them (my first run saw the real Postgres URL; it failed config validation before connecting). The Stage 0 launcher overrode the first three but leaked `DEEPSEEK_API_KEY` into throwaway APIs. The launcher now defines every name in that `.env` as empty. Any desktop app must start DSH with `DSH_ROOT` pointing at a directory with no `.env`, or do the same.
2. **An id-targeted patch replaces the whole `config`** of a row (`- id: agents-api config: {auth: ...}` loses `database`, `workspaces` ...). `profiles/local.patch.yml` therefore repeats the base config; a test checks the key lists match.
3. `mcp-composio` fails validation without `COMPOSIO_API_KEY`; the local patch disables the row.
4. The launcher builds from a git ref, default `develop`; until this branch merges use `AGENTRY_API_REF=feat/local-edition-stage1`.

## Not covered

- Telegram polling against the real service (no token allowed); covered by mocked-runtime tests and the log line showing the adapter ran in polling mode and failed its identity check without crashing the API.
- Bot rooms and replays on SQLite are in the shared contract suite only as far as it goes; the web UI does not use `available: false` yet.
