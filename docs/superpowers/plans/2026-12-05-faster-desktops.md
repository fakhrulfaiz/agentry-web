# Faster and smoother desktops (plan, 2026-12-05)

User's call 2026-12-05: build all four "Faster and smoother" items from `docs/backlog.md` (agentry-sandbox upgrades 1, 2,
3, 11). The user tests it themselves: no screenshots, no live UI runs; unit tests, typecheck and a local image build only.
Repos: `~/code/agentry-sandbox` (service + desktop image), `~/code/dsh-agents-api` (bot computers), `~/code/agentry-web`
(logos). Never edit `~/code/dsh-pinned`. Do not commit. Dated CHANGELOG bullet (2026-12-05) per behaviour change per repo.
Minimal tests. PATH: `export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH`; API commands need
`DSH_ROOT=$HOME/code/dsh-pinned`; Docker builds use `DOCKER_CONFIG=/tmp/claude-1000/s/544909569881/scratchpad/dockercfg`.

Facts: Docker here has no CRIU and no experimental mode, so real checkpoint/restore is out. A desktop's first start is
slow mostly because `chromium-agentry` downloads and installs the chosen browser (Chrome by default) on first launch,
plus container create and bootstrap. The idle sweep (`src/sandboxes.ts` ~line 672) stops a sandbox after
`AGENTRY_SANDBOX_IDLE_MINUTES` (30). Browser profiles live in `/home/agent/.config/agentry-<browser>` inside the container.

## Shared contract (both tasks rely on it)

- Create body gains an optional `profile_key` (string, `^[A-Za-z0-9_-]{1,64}$`). The Docker drivers mount a named volume
  `agentry-profile-<sha256(owner + ':' + key) first 16 hex>` at **`/home/agent/.agentry-profiles`**, owned by the agent
  user. Same owner + key always gets the same volume; it survives stop, reset, delete and a brand-new sandbox. Other
  drivers ignore the field (and say so in their capabilities if there is such a list). `GET` of a sandbox returns
  `profile_key` when set.
- The desktop scripts keep every browser profile under `/home/agent/.agentry-profiles/<browser>` when that directory
  exists and is writable, else the old `/home/agent/.config/agentry-<browser>` path.

## Task A: sandbox service (`~/code/agentry-sandbox/src`)

1. **Freeze when idle, thaw on use** (the "pause with memory" item, done without CRIU). New config
   `AGENTRY_SANDBOX_PAUSE_MINUTES` (default 5; 0 turns it off). The sweep `docker pause`s a running sandbox idle that long
   (not in use, same rule as the stop), keeping its memory, windows and half-filled forms; it stays `running` in the
   API's eyes (record it internally, e.g. a `paused` flag or a driver status). Anything that uses it thaws it first:
   envd endpoint, port connect (VNC, screen, preview), exec, file calls, touch, snapshot, stop, reset, destroy. After
   `AGENTRY_SANDBOX_IDLE_MINUTES` the sweep stops it as today (thaw first if Docker needs that). Driver methods
   `pause?(handle)` / `resume?(handle)`, implemented for the local Docker and docker-ssh drivers; drivers without them
   skip the freeze. Reconcile at startup: a container found paused is thawed or kept paused consistently. Tests with the
   fake driver: frozen after the pause time, thawed by an envd call, stopped after the idle time.
2. **Warm pool.** New config `AGENTRY_SANDBOX_WARM_POOL`, e.g. `ghcr.io/fakhrulfaiz/agentry-sandbox-desktop:1=1`
   (image=count, comma separated; empty = off), for the default place only. The service keeps that many ready
   sandboxes made from that image with no owner yet (created and bootstrapped, then frozen or stopped), refills after a
   claim, and replaces them when the image changes. A create whose template matches a pooled entry (same image, no
   packages, setup commands, files or GPU that would differ; env and network are applied at claim) claims one instead
   of creating: it moves to the owner (owner network, labels or the store as the source of truth: make reconcile and
   `listManaged` agree after a claim, since Docker labels cannot change), gets the owner's env, profile volume (see
   contract; if the volume can't be attached to an existing container, claim only when no `profile_key` is given, or
   mount profiles at create through a per-pool-slot volume renamed... pick the simplest correct option and say which),
   and is returned running. Pool sandboxes never show in any owner's list and are not counted against limits.
   Tests: a matching create claims, a non-matching one creates, the pool refills.
   Measure first (create a desktop sandbox through the API with the current image, time each phase from the service
   log) and write the numbers in the report, so the gain is known.
3. **Profile volume** per the shared contract (create body, driver mount, GET field). Test the volume name is stable
   for the same owner and key and differs across owners.
4. Docs: `docs/overview.md` sections for the new config and behaviour; CHANGELOG bullets.

## Task B: desktop image, API, web

1. **Bake Chrome into the desktop image** (`images/sandbox-desktop/Dockerfile`, amd64 only; arm64 keeps installing on
   demand) so the default browser never downloads at first launch. `chromium-agentry` skips its install when the
   binary is present. Keep Edge/Brave/Firefox on demand.
2. **Profiles** per the shared contract in `chromium-agentry` and `firefox-agentry` (create the per-browser directory,
   keep the Singleton lock handling working), and `on-start.sh` fixes ownership of `/home/agent/.agentry-profiles` if
   it is mounted.
3. **Tidy leftovers:** Brave sometimes opens extra empty windows on start: launch it so it restores no session and
   opens one window (flags such as `--no-restore-session-state`/`--restore-last-session` off, `--no-first-run`,
   `--disable-session-crashed-bubble`; check what actually causes the empty windows in the script) and close stray
   empty Brave windows once after start if any remain.
4. Build the image locally with the same tag (`ghcr.io/fakhrulfaiz/agentry-sandbox-desktop:1`; see the repo's
   `pnpm images:build` or README) so the dev stack uses it. Do not push.
5. **API** (`~/code/dsh-agents-api`): when it provisions a bot's computer (`src/bot-computer.ts` provision path and the
   sandbox provider's create, `src/sandbox/agentry-sandbox-provider.ts`), pass `profile_key` = the bot id, so a bot's
   sign-ins survive resets and a new desktop. Only for bot computers. Unit test that the create body carries it.
   CHANGELOG bullet.
6. **Web** (`~/code/agentry-web`): replace the simplified Edge and Chromium marks in `public/logos/` with the real
   logos (official SVGs, e.g. from Wikimedia Commons; check the file is a clean SVG with no scripts). CHANGELOG bullet.

## Done when

Typecheck and focused tests pass in each repo touched, the image builds, CHANGELOG bullets exist, backlog items 1, 2
(as "freeze when idle"), 3 and 11 in "agentry-sandbox upgrades" are deleted from `docs/backlog.md` (leave a one-line
note that real CRIU checkpoints stay open, needing a CRIU-enabled Docker). Report files changed, decisions, measured
start times, and what the user should test.
