# 2026-12-19: Stage 0 local launcher and channel polling

## Task A: can channels run without a public webhook?

Read-only study of `~/code/dsh-agents-api` (branch `develop`, nothing changed). Correction to `docs/local-desktop-agentry.md` ("no polling mode was found"): **Telegram has long polling, and the API already accepts it.**

### Telegram: yes
- The adapter is `@chat-adapter/telegram` 4.45.0 (`package.json:78`), created with `createTelegramAdapter(options)` from the saved options (`src/channels/catalog.ts:42`, `src/channels/runtime.ts:317-321`). Options pass straight through.
- `mode?: 'auto' | 'webhook' | 'polling'` (`node_modules/@chat-adapter/telegram/dist/index.d.ts:93-98`). `polling` runs `getUpdates` with no webhook and needs no `secretToken` (`dist/index.js:1500-1516`; the secret is checked only in webhook mode). `longPolling` tunes it: `allowedUpdates`, `deleteWebhook` (default true in forced polling, so a webhook registered earlier is removed), `dropPendingUpdates`, `limit`, `retryDelayMs`, `timeout` (default 30 s) (`index.d.ts:132-155`, `index.js:4420-4435`).
- `auto` (the default) picks polling only when Telegram reports no webhook URL and the process is not on a serverless host (`index.js:1686-1712`). Use `polling` explicitly to be certain.
- The API validates it already: `src/gateway/channel-routes.ts:77-81` accepts `mode` in `auto|polling|webhook`, requires only `botToken` for polling, and requires `secretToken` only for webhook mode.
- Config needed, no code change: save the Telegram channel with options `{ "botToken": "...", "mode": "polling" }` (Channels settings page or `POST` of the options object that route takes; saved options are sealed in the store by `ChannelConfigVault`, `src/channels/vault.ts`). Or in `cordis.patch.yml` (`:27-34`) add `mode: polling` under `adapters.telegram`; today that file only sets `botToken`/`secretToken`/`userName`.
- Leftovers that do not block polling: the runtime still registers an anonymous HTTP route `/channels/telegram` (`runtime.ts:365-369`), harmless on loopback; `registerTelegramCommands` (`runtime.ts:243`, called `:364`) calls the Telegram API outbound, fine.
- One caveat: a bot token can poll from only one process. The live server bot and a local one cannot share a token; use a second bot token for the local edition.

### Other channels
Only `@chat-adapter/telegram` and `@chat-adapter/state-pg` are installed in this checkout (the other adapters are optional peers, `package.json:133-220`), so the others could not be read here and are **unverified from code**. The catalog (`src/channels/catalog.ts:23-56`) gives each a webhook path only, and `runtime.ts` mounts only webhooks (`:365-369`, `dispatchWebhook :281`); it never starts a gateway or socket listener. So today a non-Telegram channel is webhook-only in this API even if its adapter has a socket mode. Before relying on any other one, install it and read its options; from general knowledge Discord needs a gateway listener the runtime does not start, Slack has Socket Mode, and Twitch connects out to chat, but treat that as a lead, not a finding.

### What in channels needs Postgres
1. **The Chat SDK state**: `runtime.ts:309` `new Pool({ connectionString: deps.databaseUrl })`, passed to `createPostgresState({ client: pool, keyPrefix: 'agentry-channels', autoCreateSchema: false })` (`:323-325`); pool closed at `:374`/`:377`. The tables `chat_state_subscriptions`, `chat_state_locks`, `chat_state_cache`, `chat_state_lists`, `chat_state_queues` are created by migration `src/store/migrations/0017-channels.sql:27-68`. `startChannelRuntime` receives `databaseUrl` (`:38`, `src/index.ts:699`).
2. **Everything else is already on the `Store`**: `store.channelBindings`, `channelConfigs`, pairing codes (`src/store/store.ts:659`, `:921-927`, `0017-channels.sql`). A SQLite `Store` has to implement these anyway.

### Putting the state on the Store / SQLite
The Chat SDK state is a small interface (`@chat-adapter/state-pg/dist/index.js:127-440`): `connect/disconnect`, `subscribe/unsubscribe/isSubscribed`, `acquireLock/forceReleaseLock/releaseLock/extendLock` (TTL locks), `get/set/setIfNotExists/delete` (TTL key-value), `appendToList/getList`, `enqueue/dequeue/queueDepth`. Options, smallest first:
- **In-memory state** for the local edition: one process, one owner, so locks and the dedupe cache need no durability. Cost: subscriptions (which threads the bot follows) and queued messages are lost on restart; bindings and sessions are not (they are in the Store). Check whether `chat` or a `@chat-adapter/state-memory` package ships one (not installed here). Roughly a day.
- **A SQLite-backed state adapter** implementing the interface above over the Store's database, plus a SQLite copy of the five `chat_state_*` tables. About 250 lines plus tests, 2 to 3 days, and it keeps subscriptions across restarts. Replace `createState` in `runtime.ts:323`, drop the pool and the `databaseUrl` dependency (`:38`, `:309`).
Either way, `startChannelRuntime` loses its Postgres dependency with a change in only that function and `src/index.ts:699`.

## Task B: Stage 0 loopback launcher

Script: `scripts/local-launch.sh` (header comment documents usage and variables). It starts, on free loopback ports with its own throwaway data directory (`AGENTRY_LOCAL_HOME`, default `/tmp/agentry-local.XXXXXX`, removed on exit):
- Postgres 17 in a container `agentry-local-pg-<random>` (tmpfs data, `127.0.0.1` free port, image must already be local);
- the API: `tsx apps/cli/src/bin.ts --profile agents --no-open` from `DSH_ROOT`, with its own `HOME`, its own `DSH_HOME` containing one profile whose bundles are `dsh-base`, `dsh-web-app` and `@agentry/api` (a link to a build of `develop`), launched with `env -i` so no key or URL of the real install leaks in; generated key, secrets key and session secret; no channels; no sandbox URL;
- the web server: `node server.mjs -p <port> -H 127.0.0.1` in production mode, apikey mode.
It prints the web URL and key, and on Ctrl+C, SIGTERM or any exit kills its two process groups, removes only its own container (by name) and deletes the data directory (`AGENTRY_LOCAL_KEEP=1` keeps it).

Builds: the API and web are built from `git archive develop` into `/tmp/agentry-local-build` (cached by the develop commit; `AGENTRY_LOCAL_REBUILD=1` rebuilds), so the owner's `lib/` and `.next` are never touched. The owner's `lib/` was older than the latest commit (mtime 1797675673 against commit time 1797677819), so using it would have been wrong anyway. API build ~10 s with `pnpm install --offline`, web build ~2 min.

### Checks
- Web login with the printed key: `POST /api/auth/apikey` answered 303 (cookie set); a wrong key answered 401 `invalid_key`.
- `GET /api/agentry/agents/features` through the web proxy with that session: 200 `{"bots":{"enabled":true}}`; with `AGENTRY_FEATURES_DISABLE=bots`, `{"bots":{"enabled":false}}` (checked directly on the API).
- Exit: container, processes, ports and data directory gone after SIGTERM, twice. The owner's processes and containers were not touched. No chat round trip (no model key).

### Idle memory (MB, RSS)
Seconds count from "ready" (API answering).

| Part | Bots on, 30 s | Bots on, 2 min | Bots off, 30 s | Bots off, 2 min |
|---|---|---|---|---|
| API host (tsx launcher 57 + node) | 603 | 381 | 598 | 379 |
| Web server (`server.mjs`, production) | 126 | 126 | 126 | 126 |
| Postgres container (cgroup, includes page cache of its tmpfs) | 75 | 82 | 74 | 81 |
| Total | about 804 | about 589 | about 798 | about 586 |

- Bots on or off makes no difference to idle memory (5 MB, inside noise): bots cost nothing while idle.
- The API starts at about 545 MB and settles at about 320 MB (startup garbage collected); the tsx launcher adds 57 MB that a built desktop app would not need (use a compiled entry instead of `tsx`).
- The web figure is idle before any page is served; a served page raises it.
- Postgres per-process RSS could not be read (`docker top` gave none); the cgroup number is used.

### What failed or is rough
- Without `COMPOSIO_API_KEY` the profile's `mcp-composio` row fails validation at startup (empty `headers`, `ValidationError: invalid config`, `api.log`). It is logged and the API keeps running; the local edition should disable that row in its profile patch.
- API apikey mode with a generated `apiKeys` entry was not used: the bundle's patch sets `auth.mode: development` with `devKey` (`cordis.patch.yml:17-21`), so the launcher uses a generated dev key (owner `dev`). One owner either way; switching to a hashed `apiKeys` entry needs a profile patch that replaces the `auth` block.
- `DSH_ROOT` (`~/code/dsh-pinned`) and `~/code/agentry-sandbox` (the API's `@agentry/sandbox` link, needed to build) are read-only dependencies of the script.
