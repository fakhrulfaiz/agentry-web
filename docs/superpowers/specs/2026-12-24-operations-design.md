# Storage, auto-delete, logs, tracing and health in Settings

Approved by the user on 2026-12-24. Works on the desktop app (SQLite) and on a server (Postgres).

## Why

- A deleted chat left its working folder and its DSH log on disk. On the user's PC, 58 deleted chats still held about 876 MB.
- Nothing old was ever deleted, Docker logs had no size limit, and there was no place to see what went wrong.
- The user wants all of it in Settings, and wants to learn how monitoring works in production.

## Checked in DSH first

| Need | DSH | Decision |
| --- | --- | --- |
| Delete a stored session | `SessionPersistence` has create, open, stat, list; no delete. `list` gives each session's file (`location`) | Remove the folder it names, after checks |
| Attachments of a session | Content-addressed and shared between sessions, no delete | Left alone; backlog |
| Log | `ctx.logger.exporter({ levels, export })` | Used: our log files are an exporter |
| Tracing | `@deepseek-ai/dsh-otel` sends OTLP *logs* for product analytics and feedback; it makes no spans | Own small OTLP trace sender, the same shape as agent-dock's |
| Retention, disk use, metrics | none | Built here |

DSH's own telemetry sends only after feedback in DSH's page. It was off in the Docker image; it is now also off in the desktop app and `dev.sh`.

## Ideas taken

OpenMausBot (Apache-2.0): days to keep, size limit. OpenBot (PolyForm Noncommercial, so ideas only, no code): size by kind, largest chats, free space, Clear. Neither has tracing.

## Approaches

1. **In the API, shown in the web app's Settings** (chosen): one implementation for desktop and server; other clients get it too.
2. In the desktop shell and Docker scripts: two implementations, and the server would have no page.
3. A separate monitoring service: more to run; people who want one can connect Grafana to what 1 offers.

## Rules

- Auto-delete is off until the person turns it on, and the page shows how many chats would go before saving.
- Auto-delete never takes a chat that is starred, running or waiting for an answer, a bot's or room's, a Kanban card's, or one with a scheduled task.
- Deleting a chat removes only the folder Agentry made for it (`<workspaces>/<owner>/<session id>`), never a folder the person chose.
- Leftovers of chats deleted earlier are only removed by the person pressing Clear.
- Logs, tracing, metrics and health are for admins (on the desktop app, its one person). They hold no keys; masking runs before writing.
- Traces carry names, times, tokens and states. Chat text only when the switch is on. The headers (keys) are sealed and never answered.
- `/metrics` is off (404) until turned on, needs its own token, and has no names of people, chats or agents.

## API

All under `/v1`. Times are unix seconds. Errors have the usual shape.

### Storage (each owner)

`GET /agents/storage[?fresh=1]` (measured at most every 10 minutes unless `fresh`; `measuring: true` with the last or empty values while it still runs, ask again after 2 s):

```json
{ "object": "storage", "measured_at": 1798070400, "measuring": false,
  "parts": [ { "id": "folders", "bytes": 1, "count": 1 } ],
  "largest_chats": [ { "session_id": "sess_…", "title": "…", "bytes": 1 } ],
  "leftovers": { "bytes": 1, "count": 1, "newest_at": 1798000000 },
  "server": { "disk_free_bytes": 1, "disk_total_bytes": 1, "database_bytes": 1, "log_bytes": 1 } }
```

`parts[].id`: `folders` (work folders of chats), `history` (chat logs), `files` (files agents handed over). `largest_chats`: at most 10. `measured_at` and `newest_at` can be null. `server` is null for a person who is not an admin.

`POST /agents/storage/clear` `{ "what": "leftovers" }` → `{ "removed": 1, "freed_bytes": 1, "failed": 0 }`.

`GET /agents/storage/auto-delete[?chat_days=90&run_days=30]` →
`{ "chat_days": null, "run_days": null, "preview": { "chats": 0, "runs": 0 }, "last_run": { "at": 1, "chats": 0, "runs": 0 } }`. `preview` counts for the query's days, or for the saved ones; a missing or `null` day counts 0. `last_run` can be null.

`PUT /agents/storage/auto-delete` `{ "chat_days": 90, "run_days": null }` (a whole number from 1 to 3650, or null for never; a missing field stays) → the same shape. The sweep runs every hour.

### Monitoring (admins; others get 403 `forbidden`)

`GET /agents/me` gains `can_monitor: boolean`.

`GET /agents/monitoring/health`:

```json
{ "object": "health", "version": "0.8.0", "started_at": 1, "status": "ok",
  "checks": [ { "id": "database", "status": "ok", "detail": "Postgres, 3 ms" } ],
  "turns": { "hour": { "total": 1, "failed": 0 }, "day": { "total": 1, "failed": 0 } },
  "turn_seconds": { "p50": 1.2, "p95": 9.1 },
  "errors_day": 0, "running": 0, "waiting": 0, "memory_bytes": 1 }
```

`status` is `ok`, `warning` or `failed`; the whole is the worst of the checks. Check ids: `database`, `disk`, `sandbox:<service id>`, `tracing`. `turn_seconds` values can be null. Turn numbers count since the start, at most a day.

`GET /agents/monitoring/logs?level=warn&q=text&before=<cursor>&limit=100` → `{ "data": [ { "id": "…", "at_ms": 1, "level": "error", "source": "agents-api", "text": "…" } ], "next": "cursor or null" }`, newest first. `level` is the least serious one shown: `error`, `warn`, `info`, `debug`.
`GET /agents/monitoring/logs/download` → a `.jsonl` file of everything kept.
`GET` / `PUT /agents/monitoring/logs/settings` `{ "level": "info", "keep_days": 14, "max_mb": 100, "bytes": 1 }` (`keep_days` 1 to 365, `max_mb` 10 to 5000; `bytes` is read only).
`DELETE /agents/monitoring/logs` → `{ "freed_bytes": 1 }`.

`GET` / `PUT /agents/monitoring/tracing`:
`{ "enabled": false, "url": "", "header_names": ["Authorization"], "include_text": false, "last_sent_at": null, "last_error": null }`. `PUT` also takes `headers: { "Authorization": "Basic …" }`; it replaces all saved headers, a missing `headers` keeps them, `{}` removes them. Changing the address to another host without new `headers` drops the saved ones, so a key never goes to another place.
`POST /agents/monitoring/tracing/test` (same body as `PUT`, nothing is saved) → `{ "ok": true, "status": 200, "error": null }`.

`GET /agents/monitoring/metrics` → `{ "enabled": false, "path": "/metrics" }`. `POST /agents/monitoring/metrics` `{ "enabled": true }` → the same plus `token` (shown once; turning on again makes a new one).

### Outside `/v1`

`GET /metrics` with `Authorization: Bearer <token>`: Prometheus text.

## Settings pages (web)

- **Storage** (everyone): used space by kind as one bar with a legend, free space (admins), largest chats (open, delete), Leftovers with Clear, Auto-delete (two choices: Never, 30, 90, 180, 365 days). Choosing days shows "N chats would be deleted now, with their files" and asks to confirm.
- **Monitoring** (`can_monitor`): tabs Health, Logs, Tracing, Metrics.

## Storage of settings

New table `ops_settings (key, body, sealed, updated_at)` in Postgres (migration `0040`) and SQLite (version 4). Keys: `auto-delete:<owner>`, `logs`, `tracing`, `metrics`.

## Smaller projects

- **Docker logs**: 10 MB, 5 files per container, in every compose file.
- **agent-dock**: `DOCK_KEEP_DAYS` (conversations and their runs; 0 keeps, the default) and `DOCK_TRASH_DAYS` (0 keeps, the default).
- **Agentry Sandbox**: `AGENTRY_SANDBOX_DELETE_STOPPED_DAYS` (0 keeps, the default).
- **Tracepage**: model-call records older than 400 days go.
- **Learning**: `docs/monitoring.md`, a guide in plain words with a Grafana to try (`deploy/monitoring/`).

## Later (backlog)

Backup and restore from Settings, an activity list, attachments of deleted chats, old bot room messages, alerts by rule, trace context passed on to the sandbox service and add-ons, a server-wide limit on how long chats may be kept.
