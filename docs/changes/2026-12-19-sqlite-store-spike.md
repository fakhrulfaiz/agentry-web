# SQLite Store spike (2026-12-19)

Branch `spike/sqlite-store` in `~/code/dsh-agents-api` (one commit, not pushed). Question: can the API's `Store` run on `node:sqlite` instead of Postgres for a single-user local edition?

## Result in one paragraph

Yes. A SQLite `Store` passes the whole shared contract suite: 54 of 54 cases that run per store (18 contract, 5 projects, 5 workflows, 1 secrets, 8 skills, 5 notes, 3 recall, 1 ledger, 3 usage/problems, 1 model kinds, 4 notifications/sites/replays), the same as the in-memory and Postgres stores in the same run (full file run with a temporary Testcontainers Postgres: 113 of 113 pass). Three extra SQLite checks pass (channels, external runs, file persistence and close). It took one sitting because the Postgres store files were reused unchanged through a small `pg.Pool` look-alike, not rewritten. That is also the caveat: the approach is a dialect translator, and its risk is in what the tests do not exercise.

## What was built

| File | Lines | Role |
|---|---|---|
| `src/store/sqlite-store.ts` | 30 | `openSqliteStore(file)`: opens, applies schema, builds the Store |
| `src/store/sqlite/pg-compat.ts` | 212 | Pool look-alike: SQL rewrite, parameter and result conversion by declared column type, one-connection lock, error-code mapping, 5 custom SQL functions |
| `src/store/sqlite/learning.ts` | 70 | Hand-written SQLite versions of 3 recall queries (FTS5) and `usage.models` |
| `src/store/sqlite/schema.sql` | 536 | The end state of migrations 0001-0037 as one file (the 649 Postgres lines, with comments) |
| `src/store/postgres.ts` | +12 | Builder split out as `storeOverPool(pool, end)` so both stores share it |
| `tests/store.spec.ts` | +6 | Third harness `sqlite` (fresh in-memory db per test); `SPIKE_SKIP_PG=1` skips Docker |
| `tests/sqlite-store-extra.spec.ts` | 70 | Channels (concurrent pair-code redeem), external runs, file reopen, close |

About 320 new lines of TypeScript plus the schema, against 1,716 lines of Postgres store code that were reused as they are. The `node:sqlite` module is stable enough here: Node 24.19.0 (the toolchain), no flag, no native add-on, no experimental warning printed, SQLite 3.53.3 with FTS5, `->>`, window functions and `returning`.

## Audit: what in the Postgres store is Postgres-specific

Counts are occurrences in `src/store/postgres*.ts` (13 files) unless noted. "Handled" says how the spike dealt with it.

| Feature | Count | Where | SQLite |
|---|---|---|---|
| `$n` placeholders | every query | all | regex to `?n` |
| `::type` casts (`::text`, `::jsonb`, `::timestamptz`, `::text[]`, `::boolean`, `::bigint`) | 47 in 10 files | everywhere | stripped |
| `= any($n::text[])` array params | 12 | files, sessions (`listResumable`, `ownersOf`), model kinds, problems, workflows runs and steps, recall headers | rewritten to `in (select value from json_each(?))`, arrays bound as JSON |
| `jsonb` columns | 31 in DDL, 16 in queries | `body` of ~15 tables, sessions, skills, usage, ledger | text + `JSON.parse` by declared type |
| jsonb operators and functions | `->>` 5, `@>` 1, `?` 1, `jsonb_set`+`jsonb_strip_nulls` 1, `\|\|` 2, `jsonb_build_object` 1 | sessions list and `mergeMetadata`, workflow step `transition`, external runs `interruptRunning`, kanban/room/bot filters | `->>` works as is; the other 6 rewritten to 4 custom SQL functions (`agentry_contains`, `agentry_has_key`, `agentry_concat`, `agentry_merge_metadata`) |
| `on conflict ... do update/nothing` | 17 | 10 files | works as is (including the partial-index target in `workflow_runs`) |
| `returning` | 19 | 7 files | works as is |
| `now()` / `clock_timestamp()` | 13 / 8 | channels, secrets, ledger, workflows, owned collections | custom monotonic clock function |
| `to_timestamp`, `extract(epoch ...)` | 1 each | external runs | rewritten |
| `for update` | 3 (2 real statements) | channel code `consume`, learning `mutateState` | stripped; one connection plus a lock makes the transaction exclusive |
| `skip locked`, advisory locks (queries), `gen_random_uuid`, `listen`/`notify`, `ilike`, `unnest`, `interval` | 0 | none | n/a (ids come from JS) |
| `pg_advisory_xact_lock` | 1 | `migrate.ts` only | not needed (single process) |
| Full-text search (`tsvector`, `plainto_tsquery`, `to_tsquery`, `ts_rank`, `@@`, generated column, GIN) | 3 methods + migration 0013 | learning recall: `searchSessions`, `searchWithin` | hand-written with FTS5 (`bm25`, porter tokenizer, external-content table and triggers). Ranking and stemming differ from Postgres `english` |
| `distinct on` | 3 | `usage.models`, recall `searchSessions`, `headers` | hand-written with `row_number()` |
| `filter (where ...)` aggregate | 1 | learning review totals | works as is |
| `is not distinct from` | 1 | channel pairing | rewritten to `is` |
| `like` with backslash escape | 1 | vault secret list | `escape '\'` added; SQLite `like` is ASCII case-insensitive, Postgres is case-sensitive (small behaviour difference) |
| `offset` without `limit` | 1 | workflow version prune | `limit -1` added |
| `pool.connect()` transactions | 3 | channel consume, ledger mutate, file claim | client holds a lock until release |
| `bigserial` | 3 tables (+5 in chat_state tables) | admin_audit, learning_audit, learning_reviews, learning_session_docs | `integer primary key autoincrement` |
| `timestamptz` | 78 in DDL | all | ISO-8601 UTC text, ms precision; converted back to `Date` |
| `bigint` | 7 | bytes, token counts | integer (JS number; same as `Number()` the code already does) |
| partial and expression indexes | 2 partial, 3 expression | problems, workflow runs; bot handle, room messages and queue | work as is |
| `alter table ... drop/add constraint` | 6 migrations (27, 30, 33, 34, 35, 37) | check constraints widened over time | cannot be done in SQLite; fine for a one-file schema, but every future change of this kind needs a table rebuild |
| Postgres error codes (`23505` + constraint name) | 1 | skill name conflict | mapped from SQLite messages |
| `pg` Pool outside the Store | 1 | `src/channels/runtime.ts:309` | not covered, see below |

Totals: about 14 distinct Postgres features appear in the store; 9 work as is or by a one-line rewrite, 4 needed a custom SQL function (jsonb merge, contain, has-key, concat), and 2 needed a hand-written query (FTS recall, `distinct on`).

## Contract test results per area (SQLite harness)

All pass: owner scoping, paging, sessions index and cursor, metadata merge and filter, files claim/release/expire, projects, workflows (versions, runs, idempotent insert, step transition), owner secrets, skills (unique name -> `SkillNameTakenError`, lifecycle, staged expiry), agent notes, learning recall (ranked, per owner and agent), curator, ledger (`mutateState` serialization), usage and problems (upsert, resolve, prune), model kinds, notifications, published sites, replays. Two failures appeared on the first run and were fixed in the spike:

1. Row order: Postgres `clock_timestamp()` has microseconds; millisecond text ties broke insertion order in `list`. Fixed with a clock that never repeats.
2. `bm25()` cannot sit inside a window query. Fixed by selecting ranks in a CTE first.

Not run on SQLite because they test Postgres itself: the 4 "Postgres migrations" cases and `guardStore` (which uses the memory store).

Not covered by the contract at all (tested only by my 3 extra cases or not at all): kanban, rooms, bots, presets, MCP servers, app tools, library sources, app edits, external runs beyond the case above, channel configs beyond put/get. These share the same generic owned-collection code that the contract does cover, so risk is low but unproven.

## Measurements

- Node: 24.19.0, `import 'node:sqlite'` works with no flag and prints no warning. No native add-on to package.
- Idle cost of opening the store (file db, WAL): about +3.7 MB RSS, 16 ms to open and apply the 45-table schema; 2,000 sequential inserts took 98 ms and added about 2 MB. A bare Node process is 44 MB; the process measured was 95 MB before opening because of the TypeScript loader and imported store code. Postgres comparison (the container) was not measured; it is a separate server process, typically far more.
- Easy: dialect rewrites, because the Postgres code is plain SQL with `body` jsonb plus copied columns. Most of the store is generic owned collections.
- Hard: full-text recall (different engine and ranking), the jsonb functions, and DDL history that uses `alter ... constraint`.
- Build: `tsdown.config.ts` now also copies `schema.sql` to `lib/sqlite`; the packaged build was not run.

## Direct Postgres users that bypass the Store

- `src/channels/runtime.ts:309` opens `new Pool({ connectionString: deps.databaseUrl })` and hands it to `@chat-adapter/state-pg`, which runs its own SQL against the `chat_state_*` tables (created by migration 0017, not by the Store). A SQLite edition has no pool for it. Channels (Telegram) also need a public webhook, so for the local edition they stay off behind the feature switch; nothing else needs to change.
- `src/index.ts:964-965` calls `migrate(url)` and `openPostgresStore(url)`; a local profile would call `openSqliteStore(path)` instead and the config schema (`database.url` required, `src/index.ts:402-404`) needs a `database.file` alternative.
- `migrate.ts` uses `pg_advisory_xact_lock`; tests (`tests/loader-composition.spec.ts`, `tests/support/postgres.ts`) import `pg` directly. No other production code imports `pg`.
- The SQLite store still imports `postgres.ts` (for `storeOverPool`), so `pg` is loaded as a module even though it is never connected. A real version would move the shared builder to its own file.

## PGlite (third option, from public docs only)

PGlite (ElectricSQL) is a WASM build of Postgres. Licence: dual Apache-2.0 and the PostgreSQL licence, so no licence problem. Size: stated as under 3 MB gzipped. It persists to a directory on Node, Bun and Deno. Its own README lists one formal limitation, "single user/connection", and carries an Alpha status badge; it describes itself as for local development, in-browser apps, tests and sandboxes. I did not measure memory, speed or the pg-compat work needed (the API uses `pg.Pool` with `connect()` transactions; PGlite has its own client, so a thin adapter is needed there too, and the store's several concurrent calls would queue on one connection, which also suits a single-user app). The 37 Postgres migrations, `jsonb`, `tsvector` and `for update` would run unchanged.

## Verdict

Recommend SQLite on `node:sqlite` for the local edition, keeping Postgres for the server edition, and keep the adapter approach.

Reasons:
- Proven cheaply: the full contract suite passes with about 320 lines of adapter code reusing all 1,716 lines of Postgres store code; no native add-on, about 4 MB idle, a single file the user can copy as a backup.
- Packaging is the lowest of the three: nothing to bundle (a bundled Postgres binary is tens of MB per platform with process supervision; PGlite is about 3 MB of WASM but Alpha and single-connection).
- Same driver and engine as DSH and the peers (OpenMausBot, OpenBot) that were studied.

Costs and risks to accept:
- Two schema files. The SQLite one is a flat translation of 37 migrations; each new Postgres migration needs the same change in `schema.sql` plus a SQLite upgrade step (the spike has only a first-install file). Mitigation: run the contract suite against both stores in CI (the harness already does), and write future migrations so they are plain `create table` / `add column` / `create index`. Constraint changes need table rebuilds in SQLite.
- The translator is regex based. It is guarded by the contract tests, but a new Postgres-only feature in a query (a new jsonb operator, `distinct on`, an array function) fails on SQLite until a rewrite is added. A rule for the Store files ("no new Postgres-only syntax without a SQLite twin") keeps this contained.
- Recall ranking differs (FTS5 bm25 with porter stemming against Postgres `english`); same results are not guaranteed.
- One connection, one process: fine for a single-user app, not for the server edition.

Choose embedded Postgres or PGlite only if the owner wants one dialect and one migration set above everything else: PGlite has the lowest maintenance cost (no second schema) but is Alpha and single-connection; a bundled Postgres binary has no dialect risk but the highest packaging and memory cost.

## Not done

- No live API run on SQLite (only the Store contract); no sessions-recovery, schedule or workflow-tick check against it.
- No upgrade path from a Postgres database to a SQLite file (import/export).
- `database.file` config, edition switch and removal of the `pg` import from the SQLite path.
- Kanban, rooms, bots and the other collections have no SQLite-specific tests beyond the shared code path.
