# Network control and gVisor isolation (design, 2026-12-05)

Agreed 2026-12-05 (backlog "agentry-sandbox upgrades" 5 and 7). Goal: bots that browse and sign in on their own can be
limited to the sites they need, the owner can see what a sandbox reached, and a template can ask for stronger
isolation. Repos: `agentry-sandbox` (most of it), `dsh-agents-api` (pass-through), `agentry-web` (template editor and
the environment page).

## What exists

- Per-template `network: boolean`. On: the guard (`src/backends/network-guard.ts`, iptables in the Docker host's
  namespace through the `agentry-netguard` helper) lets a sandbox reach the public internet but blocks private ranges,
  the host, the LAN and cloud metadata. Off: no new outbound connections. One bridge per owner, inter-container traffic off.
- gVisor already works as ONE global switch: `AGENTRY_SANDBOX_RUNTIME=runsc` (`config.runtime`, used in the Docker
  driver's `HostConfig.Runtime`). There is no per-template choice, no check that `runsc` is installed, and no UI.

## 1. Network: three modes per template

`network` becomes `'open' | 'sites' | 'off'` with `allowed_sites: string[]` for `sites`. Old values map: `true` →
`open`, `false` → `off` (API and stored templates keep working; the wire accepts both forms).

- **Open**: exactly today (direct, guard rules only, no log).
- **Only these sites**: all traffic goes through an egress proxy that allows only the listed hosts; everything else is
  refused and logged. Entries: `github.com`, `*.github.com` (subdomains), `api.example.com:8443` (port; default 80
  and 443). At most 200 entries. Plain IPs are allowed but private ranges stay blocked whatever the list says.
- **Off**: exactly today.

How "Only these sites" works (Docker and Docker-over-SSH places):
- An **egress proxy** container per Docker host (`agentry-egress`, small image built in this repo, like netguard),
  joined to each owner network that has a `sites` sandbox, at a fixed address on that network. It is an HTTP proxy
  that handles `CONNECT host:port` (HTTPS, no decryption: it checks the requested host name) and plain HTTP
  (checks the Host header). It resolves names itself and refuses any target that resolves into a blocked range (no
  DNS rebinding around the guard).
- The guard's rules for a `sites` sandbox: drop every new outbound connection except to the proxy's address and port.
  So a program that ignores proxy settings simply fails; nothing leaks around the list.
- The sandbox gets `HTTP_PROXY`, `HTTPS_PROXY`, `http_proxy`, `https_proxy` and `NO_PROXY=localhost,127.0.0.1` in
  every envd process and the desktop session; the desktop browser scripts pass `--proxy-server` when the variable is
  set (Chrome, Edge, Brave; Firefox through its prefs). npm, pip, git and curl follow the variables.
- The allow-list lives in the proxy's per-sandbox table keyed by the sandbox's address on the owner network; the
  service updates it on start, on template change and on stop. Changing a template's list applies to its running
  sandboxes within seconds, no restart.
- E2B places: E2B has its own network settings; `sites` is not offered there (capability flag, the UI says why).

**What it reached (log)**: the proxy records each request as `{ at, sandbox_id, host, port, allowed, bytes_in,
bytes_out }` (no paths, no bodies, no headers). The service keeps the last 7 days or 5,000 entries per sandbox in its
store and serves `GET /v1/sandboxes/{id}/network-log?limit=&since=` (owner-scoped), grouped by host on request
(`?group=host` → host, count, last_at, allowed). Only `sites` sandboxes are logged; Open stays direct and unlogged, said
plainly in the UI.

## 2. Isolation: standard or strong, per template

- Template field `isolation: 'standard' | 'strong'` (default `standard`). Strong runs the container with `runsc`
  (gVisor); standard with `runc`. The global `AGENTRY_SANDBOX_RUNTIME` stays as the default for templates that don't
  say.
- Each Docker place's probe reports whether `runsc` is installed (`docker info` Runtimes). The place capabilities gain
  `isolation: ['standard', 'strong']` or `['standard']`.
- A `strong` create on a place without `runsc` fails early with a clear error ("This place can't run strong isolation:
  gVisor (runsc) is not installed on it"), never silently falls back.
- GPU templates stay `standard` (gVisor's GPU support is partial); the editor disables Strong when GPUs are set.
- Desktops under gVisor: check that Xvnc, the screen server and Chrome start; if Chrome's own sandbox fails under
  runsc, the desktop scripts add the needed flag only when running under gVisor.
- Installing gVisor on a host is the admin's job (one documented command block in the README); we don't install it.

## 3. API (`dsh-agents-api`)

Pass-through only: template create/update accept and return `network` (new form, old boolean still accepted),
`allowed_sites`, `isolation`; the environments route exposes the network log
(`GET /v1/agents/environments/{id}/network-log`) by calling the service with the owner. OpenAPI and its drift test
updated.

## 4. Web

- **Template editor, Internet section**: three choices (Open · Only these sites · Off) with the list editor under
  "Only these sites" (one host per line or chips; examples shown; a hint that subdomains need `*.`), and an
  **Isolation** row: Standard · Strong (gVisor), disabled with the reason when no place offers it or GPUs are set.
- **Environment page**: a **Network** tab for `sites` sandboxes: hosts reached, grouped (host, requests, last time,
  allowed or blocked), blocked ones first, with "Allow this site" on a blocked host (adds it to the template's list
  after a confirm). For Open sandboxes the tab says "Not logged: this sandbox reaches the internet directly."
- The bot computer (Desktop template) stays Open by default.

## Tests (minimal)

Service: mode mapping from the old boolean; host matching (`*.x` matches `a.x` not `x`; port rules); proxy refuses a
blocked-range resolution; guard rules for `sites` allow only the proxy; a `strong` create on a place without runsc
fails with the message. API: pass-through and old-boolean acceptance. Web: editor renders the three modes and the
disabled Strong reason.

## Out of scope / later

Per-sandbox overrides (template level only for now), path-level rules, TLS inspection, a log for Open sandboxes,
Firecracker or Kata places (separate backlog item).
