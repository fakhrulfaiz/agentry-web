# Electron runtime and bundle spike (Stage 2, Task 0)

Date: 2026-12-19. Everything was measured on Linux x64 (WSL2) in a scratch directory, with throwaway ports and data. No repo was changed, and none of the live services were touched. The API was built from `git archive feat/local-edition-stage1`, the web app from `git archive develop` (standalone), and the DSH host is `@deepseek-ai/dsh@0.3.0-rc.4` (npm and the built `~/code/dsh-pinned`). The environment was scrubbed with `env -i`, every name in DSH's `.env` was blanked (names only were read), and no channel or model key was configured.

## Decision

Run both children on Electron's own Node with `ELECTRON_RUN_AS_NODE=1`, and pin Electron to exactly `44.11.5` (no caret) while DSH stays at `0.3.0-rc.4`. Do not ship a separate Node binary. It would cost about 121 MB unpacked (about 30 MB compressed) for no gain. Keep it only as the fallback if DSH's Electron fingerprint table later blocks an Electron bump.

## 1. Node bundled in each Electron

Measured with `ELECTRON_RUN_AS_NODE=1 electron -e "console.log(process.versions.node, process.versions.modules)"`:

| Electron | Node | ABI (`modules`) | Meets DSH `^24.22.3 \|\| >=26.13.1` | DSH host boots |
|---|---|---|---|---|
| 43.5.0 (OpenMausBot pins `^43.5.0`) | 24.19.0 | 148 | no | no: "unsupported Electron runtime fingerprint" |
| 44.11.5 (DSH desktop pins `^44.11.5`) | 24.22.3 | 149 | yes, exactly the floor | yes |
| 45.8.2 (npm `latest`; `46.0.0-beta.6` and `alpha.16` also exist) | 24.24.0 | 150 | yes | no: "unsupported Electron runtime fingerprint" |

Under Electron, DSH's app-boot loads Node internals through `node-addon-require-builtin`. That addon matches the exact Electron/V8 fingerprint against a fixed table: `43.0.0, 44.0.0, 44.7.0, 44.11.5, 45.0.0-alpha.6`. Any other Electron fails at host preparation with `node-addon-require-builtin unsupported: Unsupported/no-context`. So the Electron version is decided by DSH's table, not only by the Node floor.

- Electron 45.8.2 has a new enough Node but is rejected by the table (see the error above).
- Electron 43.5.0 is rejected both by the table and by the Node floor.
- The `engines` floor is not enforced at runtime: plain Node 24.19.0 boots the same profile fine, which is what the launcher uses today.

DSH `package.json` `engines.node` is `^24.22.3 || >=26.13.1` (checked in `deepseek-harness` and `dsh-pinned`).

## 2. `node:sqlite`

Works unflagged under all three: open a file DB, `PRAGMA journal_mode=wal` returns `wal`, create, insert and select. SQLite is 3.53.3 (Electron 43) and 3.54.1 (Electron 44 and 45).

## 3. Host and API under `ELECTRON_RUN_AS_NODE`

Electron 44.11.5, the profile `agents` with `profiles/local.patch.yml`, a free loopback port:

- With the `tsx` loader over DSH sources, it boots. `/health` answers 200 and `/v1/agents/features` answers 200 with the key. A wrong key gets 401. `GET /v1/agents` lists the built-in Agentry agent. The SQLite file and `local-key` are created.
- With DSH's built `apps/cli/lib/bin.js`, same result.
- With the published shape (`npm i @deepseek-ai/dsh@0.3.0-rc.4` plus `npm pack` of the API installed beside it), same result once the packaging gaps below are filled.
- The standalone web server (`server.mjs` with `AGENTRY_WEB_STANDALONE_SERVER=1`) runs under Electron-as-Node too and answers `/login` 200, against the API above.
- Plain Node 24.22.3 (a downloaded binary) also boots the published bundle.

Native, worker and sandbox checks (Node 24.19.0, Electron 44.11.5 and 45.8.2 all behaved the same):

- `@deepseek-ai/node-addon-system` `system.node` (glibc build, N-API) loads and exports `tryLock`.
- `bwrap` runs a confined command from the runtime (bubblewrap 0.9.0).
- Worker threads work.
- The only `.node` file mapped by the booted host is `node-addon-require-builtin` (N-API v9). The addon is copied out to `$TMPDIR/node-addon-native-custom-loader-<uid>/native-cache/...` at start, under plain Node too. It is not loaded from inside an asar, so ship it in `resources/` unpacked (as `extraResources`, not inside `app.asar`).

Not exercised: an actual agent turn (no model key, by design), so Landlock/bwrap through a real tool call, the Office render runtime and Playwright were not run. Native prebuilds that exist in the DSH tree but never loaded at boot: `node-pty`, `@img/sharp`, `koffi`, `sherpa-onnx`.

### What broke

1. Electron versions outside DSH's fingerprint table (43.5.0, 45.8.2) fail to boot the host (above).
2. The packed API (`npm pack`, the `files` list in the API's `package.json`) is missing three things the local edition needs. Stage 2 must add them to `files`, or the bundle step must copy them:
   - `lib/sqlite/schema.sql` (the packed API started but `/v1/agents` answered 503 `store_unavailable`: ENOENT on that file),
   - `profiles/local.patch.yml`,
   - `scripts/local-key.ts` (the key and hash bootstrap).
3. `chat` and `@chat-adapter/telegram` (peers at `4.45.0`) must be installed beside the API, or the API fails to import (`Cannot find package 'chat'`). The Dockerfile does this with all channel packages. The local edition needs at least those two, +75 packages, about 8 MB.
4. electron-builder drops a top-level `node_modules` directory from an `extraResources` copy, even with a `filter`. The web standalone's `node_modules` (39 MB) vanished, and `.next` also vanished with the filter `["**/*"]` alone. Working form: a separate `extraResources` entry `{ from: .../web/node_modules, to: web/node_modules }` plus `filter: ["**/*", ".next/**"]` on the main web entry. (DSH's own config does the same for `dsh/node_modules`.)

## 4. Sizes (linux-x64, unpacked)

| Piece | Size |
|---|---|
| Electron runtime 44.11.5 (`dist/`) | 284 MB (289 MB in the packed app, without `resources/`) |
| API `lib/` (built) | 4.9 MB |
| API with its runtime deps (`@agentry/api` published shape, plus `chat` and the Telegram adapter) | 79 MB (of which `exceljs` 23 MB, `es-abstract` 11 MB) |
| DSH `@deepseek-ai/dsh@0.3.0-rc.4` closure, as installed | 841 MB |
| ...without `libreoffice-kit-linux-x64-glibc` (244 MB; host still boots) | 598 MB |
| ...also without the `dsh-client-ui-*` and `dsh-experimental-*` packages | 430 MB, but the profile logs a "failed to import" line for each, so the profile's bundle list would need trimming too (not done) |
| Web standalone (`.next/standalone` 72 MB, `static` 25 MB, `public` 12 MB, `server.mjs`) | 108 MB |
| Separate Node 24.22.3 binary (not chosen) | 121 MB (about 30 MB xz) |

`electron-builder --dir --linux` with a trivial app plus the three bundles as `extraResources` (DSH without libreoffice-kit, API 79 MB, web 108 MB): `linux-unpacked` is 1.1 GB (about 1.15 GB with `web/node_modules`). The estimated installer, from `tar | xz -4` of that folder, is about 200 MB. That is an estimate from compression, not a real installer: an AppImage (squashfs) should be similar, a DMG somewhat larger, and a Windows NSIS installer similar to the xz figure. Windows and macOS builds were not made.

The biggest lever is the DSH closure (598 MB unpacked, about 55 percent of the app). Trimming the client UI packages and `sherpa-onnx` (32 MB), `node-pty`'s other-platform prebuilds, and per-target native packages should bring it near 400 MB. Removing `libreoffice-kit` costs the Office preview and render features: that was not tested.

One sample of resident memory of the API host, 35 s after start and idle: 229 MB under Electron 44.11.5, 364 MB under Node 24.22.3. One sample each, so indicative only.

## 5. Consequences for the plan

- Task 1 and 2: use `process.execPath` with `ELECTRON_RUN_AS_NODE=1` in the child environment allow-list for both children. The environment must be built from an allow-list (the spike used `env -i`, `HOME`, `DSH_HOME`, `DSH_ROOT`, and the blanked `.env` names).
- Pin `electron` to `44.11.5` exactly. Add a startup check that logs a clear error if `process.versions.electron` is not in DSH's table, and re-check the table when the DSH pin moves.
- `DSH_ROOT` can be an empty directory (no `.env`), as used in the published-shape runs.
- Bundle step must install `@deepseek-ai/dsh` at the pin, the packed API, `chat` and `@chat-adapter/telegram`, the three missing API files, and ship `node_modules` through separate `extraResources` entries (see "What broke", item 4).
- Native packages need unpacked placement (not inside `app.asar`); the addon cache goes to the OS temp directory at start.
- Still open for the real build: Windows and macOS runs of the same boot, trimming the DSH closure, and a real agent turn through the sandbox (bwrap and Landlock) under Electron.
