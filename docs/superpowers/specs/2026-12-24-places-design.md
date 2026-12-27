# Locations: where agents work, with sandbox services you add

Status: approved and built 2026-12-24. Differences: the API keeps the services and their keys (sealed) also in the desktop app; on a server with `AGENTRY_SANDBOX_URL` the default stays that service; Set up on this computer shows no download size, and Remove keeps the data in Docker. Repos: `dsh-agents-api`, `agentry-web` (web and `desktop/`), small part in `agentry-sandbox`.

## Why

- Connecting a sandbox service moved bots by itself: a new bot is stored as "Shared computer", which means This computer without a service and a Docker sandbox with one. That is how Wren stopped working on 2026-12-24.
- "Connected" only meant that the address and key were right. Chats could still not start.
- Only one service can be connected. The user wants several (this PC's Docker, a server, another laptop).

## What the user decided (2026-12-24)

- This computer is the default in the desktop app. Agentry Sandbox is served first, then connected; it is optional and decoupled.
- Several sandbox services can be connected, and the UI is redesigned for that.
- There is a screen for connecting. The user asked whether parts of Agentry Sandbox could ship in the app; the answer is under How it is built.

## Words

A **location** is where work runs. There is one built-in location, **This computer** (desktop app) or **This server** (web), and any number of **sandbox services**, each with a name the person gives. A **sandbox** is a folder on the built-in location or a container on a service.

"Place" is not used here: the desktop app already calls each Agentry it can show (This computer, a server) a place.

## The desktop app connected to an Agentry server

Each Agentry has its own list of sandbox services. The window shows one Agentry at a time, and its chats run on that Agentry's locations, also when a person looks at them from the desktop app.

- Connecting a service in the desktop app gives it to the Agentry on This computer only. A server's services are added on that server, by an admin.
- One service can be connected to both. Each sees only its own sandboxes, because the service keeps them per owner (`local` for the desktop app, the person's id for a server); they share the service's machine and its total limits. With a key that belongs to one owner, both count as that owner and also share the per-owner limits.
- An address is read from where the Agentry runs: `127.0.0.1` on a server is the server, not the person's laptop. The dialog says so when a server is given such an address.
- To fix: with the window on a server, the Sandboxes page still has the desktop app's "Sandbox service" button, which connects This computer instead. The new page acts on the Agentry that is shown.

## Rules

1. Connecting, disconnecting or losing a service never changes where a bot or chat works.
2. The default location is a setting. It starts as This computer (desktop) or This server (web, one person). On a web server with several people it is a sandbox service, and This server can be switched off for people who are not admins.
3. When a chat's location is down, the chat says so ("Home server is not reachable", Try again, Change location). It never runs somewhere else instead: that would take the isolation away without asking.
4. A location is Ready only when a chat can start there: right key, service up, and the chat helper present.
5. Removing a service that still has sandboxes says how many. The sandboxes stay on the service; adding it again brings them back.

## Screens

**Sandboxes, tab Runs on** (was Machines):

```
Runs on                                              [ Add sandbox service ]
 This computer            Default                  3 sandboxes
 Home Docker              Ready                    2 sandboxes      ...
   127.0.0.1:3090
 Office server            Not reachable  Try again 5 sandboxes      ...
   sandbox.example.com
```

The menu: Make default, Rename, Change key, Machines (the service's own machines, as today), Remove.

**Add sandbox service**: Name, Address, Key, then a checklist while it tests: Reached, Key accepted, Chat helper ready. A missing helper shows the command that gets it.

In the desktop app the dialog opens with two choices:

```
Add sandbox service
 ( ) Set up on this computer      Docker found, 1.2 GB to download     [ Set up ]
 ( ) Connect one that is running  Address, Key                         [ Connect ]
```

**Set up on this computer** is a checklist: Docker is running, Downloading, Starting, Connected. No terminal and no key to copy. Without Docker it says so, with a link to get it. The size is asked from the registry, not written in the app. Its menu later has Update, Stop and Remove; Remove asks before it deletes sandboxes.

**New sandbox**: first "Where", a list of locations (the default is chosen, one that is down is off with its reason), then name, template and folder as today.

**Bot and agent, Computer**: two questions instead of five mixed choices.

```
Where      [ This computer v ]     This computer / Home Docker / Office server
Computer   ( ) Shared with other bots   ( ) Its own   ( ) A desktop to watch   ( ) One I choose
```

On This computer the second question offers only its own folder or one I choose.

**Sandbox list**: the location is a filter and a word on the card, only when there is more than one location.

The desktop app's own "Sandbox service" window is replaced by the same page.

## How it is built

- API: a `sandbox_services` table (id, name, address, sealed key, created by; Postgres and SQLite). Routes `GET/POST /agents/sandbox-services`, `POST/DELETE /:id`, `POST /:id/test`. An answer never has the key. On a server only admins write.
- `AGENTRY_SANDBOX_URL` and `AGENTRY_SANDBOX_KEY` keep working as a service called "Sandbox service" that the page can show but not change.
- An environment keeps `provider: 'sandbox'` and gets `service_id`; without one it is the first service (all sandboxes from before). This leaves the present checks for `'sandbox'` right (28 in the API, 42 in the web app).
- Every use of the one address and key (`sandboxCredentials()`, the provider, terminals, live view, snapshots, vault, usage) asks for the credentials of the environment's service.
- A bot's `computer` gets `service_id`; `shared` is one computer per service.
- Desktop: the address and key saved today become the first service at the first start; the key stays in the system's secret store and reaches the API on its stdin line, now as a list.
- `agentry-sandbox`: `GET /v1/limits` also says whether the chat helper is there. An older service shows "Ready, helper not checked".

- Set up on this computer: the desktop app ships the compose file (pinned to a service version and its image digests) and runs `docker compose` with it, then reads the key from the container and saves it like a typed one. It never installs Docker itself, and it takes over a service that already runs from the same file.

What the app ships of Agentry Sandbox: the client (already in it), the compose file and these screens. Not the service itself. It sets the network rules of the sandboxes inside Docker's Linux, which a Windows program cannot do; it would also tie the two versions together, and give the app and a server different ways to run the same service.

Bots from before: a bot that has a sandbox keeps it. In the desktop app, a "Shared computer" bot that never had one is stored as This computer.

## Security

- The service holds the Docker socket, which is full control of Docker. "Set up on this computer" says so before it starts, and opens the service to this computer only.
- Keys are never sent to the browser, logged, or put in an address.
- An address must be https, or http on this computer, a private network name or Tailscale (the desktop app's present rule, now also in the API). On a server only admins add one, because the server itself then calls that address.
- One service's key is never sent to another service.
- Rule 3 is a security rule and gets its own test.

## WASM (later, not in this work)

A tool inside a chat, not a location: a small Python or JavaScript calculation without Docker, files only by name, no network. It cannot run git, npm or .exe programs. It needs its own design. A stronger fence for This computer ("Sealed", Microsoft MXC) is another separate item.

## Checked in DSH first

DSH has one sandbox runtime per agent, a remote family over SSH (used by the API's sandbox runtime) and a Node code runner. It has no list of remote services and no WASM runner, so the list is built in the API, and each chat still runs through DSH's remote family.

## Approaches

1. **`service_id` beside the `sandbox` provider (chosen).** Old data and checks stay right.
2. One provider name per service (`sandbox:home`). The registry already allows it, but every check for `'sandbox'` and all stored data change.
3. Only one active service, switched by hand. Least work, but not what was asked, and switching hides sandboxes.

## Stages

1. Decouple with one service: default location, no moving of bots, the "down" message, the helper check. Desktop and web.
2. Several services: table, routes, credentials per environment.
3. The new screens, for web and desktop.
4. "Set up on this computer" in the desktop app.
5. Later: WASM tool, "Sealed".

## Not in this work

Moving a sandbox from one location to another; sandboxes that belong to other owners on the same service (backlog).
