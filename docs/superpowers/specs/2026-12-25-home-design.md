# Home: one place for everything, and a computer it can use

Status: approved 2026-12-25, all eight steps; built in order on local branches `feat/home`. It continues `2026-12-25-your-computers-design.md` (stage 1 built, not merged).

## Why

A person with a server, a PC and a laptop has a full Agentry on each, and sets up sandboxes, Agent dock and sign-ins more than once. They want one place that does the work, and that place must be able to use the computer they sit at.

**Good when:** from a phone, "take the numbers from Excel on my work PC and make a report" works, with everything set up once, on the server.

**Not good when:** the person has to know what DSH, a service key or an owner id is; an agent runs a command on the PC because of this; work moves silently to another place.

## Words

- **Home**: the Agentry that keeps the chats, bots, sandboxes and dock, and does the work. A server, or This computer. It is a choice, not a mode: both run the same code.
- **Asleep**: the desktop app's own API host (with DSH) is not started. Its data stays.
- **Shared computer**: a PC that lets home use chosen windows, folders or models.

## Rules for every step

1. Services belong to home. Sandboxes, Agent dock and sign-ins are set up there and nowhere else.
2. Everything a PC shares is off until the person turns it on, on that PC.
3. The PC checks every request itself. What the server says is not enough.
4. The first use in each chat asks, also at Full access. Always allow is kept per computer.
5. The tray shows when the PC is used. One Stop ends all of it.
6. PC off: the agent says so. The work never moves somewhere else by itself.
7. The browser never gets a key. A sandbox never gets one either, only a pass that ends with its run.
8. No command runs on the PC through this. A person who wants that makes This computer their home.

## Where things are

| | Home is a server | Home is This computer |
|---|---|---|
| Chats, bots, schedules | server | PC |
| Agentry's own loop, DSH | server | PC |
| Claude Code, Codex | a sandbox, signed in on the server | PC, signed in there |
| Sandboxes, Agent dock | connected to the server | optional, connected to the PC |
| PC's windows, folders, models | shared with the server | used directly |
| Local API on the PC | asleep | runs |

## Approaches

1. **Home as a choice, the local part asleep (chosen).** Small change to what exists: the app already shows a server and restarts only its web part.
2. A separate client mode. OpenMausBot had a mode that restarted its app as a client and retired it (their docs do not say why). It also makes two apps to test.
3. A small client app without a local Agentry. Smallest on the PC, but people without a server lose the product, and there are two installers.

## Checked in DSH first

- `packages/ssh/*` and `packages/experimental/exec-host-ssh` let a DSH host work on another machine over SSH. Not used: they give a shell on that machine, need an SSH server on the PC, and the server must reach the PC. We want the opposite of all three.
- `packages/client/remote-connection` connects a DSH client to a remote host. Our window already does this through our own API, with owners and approvals.
- Used as they are: DSH's approval pipeline, model providers (`llm-pi-ai`) and tool registry.

---

## Step 1. Choose a home

**The person sees**
- First start: *Where is your Agentry?* **My server** (address, then key or code) or **This computer** (today's setup).
- Settings, General: **Home**, with the place and Change.
- With a server as home, This computer stays in the place switcher as *This computer (asleep)*. Choosing it wakes it.
- Changing home from This computer to a server, when there are local bots: **Move my bots to the server** (step 7) or **Leave them here**, where they sleep. Until step 7 is built, only a warning with the names of bots that have schedules or channels.
- Server does not answer: a page saying so, with **Try again** and **Open This computer**.

**How it works**
- `settings.json` gets `home`: `'local'` or a connection id. Missing means `'local'`, so an update changes nothing.
- `startAgentry` gets `asleep`. The web child starts without the API (it can today); `wake()` starts the API child and resolves when it answers; `sleep()` stops it.
- `main.mjs` uses the local API at start for: screen state, sharing over Tailscale, the hand-over of an old sandbox service, hosted sandboxes, the list of brains, its own server id. All of these move into one `onAwake()`.
- The app's own server id is saved, so that adding its own address is still refused while it sleeps.
- When the window leaves This computer it sleeps again after 10 minutes, unless a run is open. It stays awake while it is home, or while *Let my other computers connect* is on.
- `startupConnection` no longer falls back silently when home is a server.

**Lost while asleep:** local bots, schedules and channels, and other computers that use this one.

**Done when:** with a server as home no API process exists on the PC; an update of an older version starts as before; waking shows the old chats; a server that is down never shows local chats by itself.

## Step 2. Keys and owners

**Today (tried 2026-12-25)**

| The same key in two Agentrys | Result |
|---|---|
| Service key | each Agentry names its own owner, so they see different things |
| Access key | the key decides the owner, so both see the same; on a server with more people everyone becomes that owner |

**The person sees**
- Beside each sandbox service: *Belongs to faiz* or *Can act for everyone*.
- A server with more than one person refuses an access key, with the reason. This computer warns about a service key that is not its own.
- On This computer, Connect a sandbox service: **Use my server's**. No key is shown or copied.
- Sandboxes made elsewhere are listed, marked *Made elsewhere*.

**How it works**
- Sandbox service: `GET /v1/me` says which kind of key it is, and the owner of an access key. `POST /v1/keys` lets a service key make an access key for one owner (today only the admin key can). That gives a service key no new power: it can already act for every owner. The admin page lists and revokes these.
- Agentry API: a signed-in person asks for a key for one of their computers; the owner is always theirs. Only the desktop shell calls it, never the page. The key goes to the keychain and to the local API.
- The service's address must be reachable from the PC. If it is not, the app says so and offers nothing else.
- Sandboxes made elsewhere: the API joins the service's list with its own by id. Only the Agentry that made one stops or deletes it automatically.

The person's rule (2026-12-25): only sandboxes and computers have an owner, and people see their own. There are no accounts to manage on the service and nobody needs to be admin to use it. Roles come later, on top of the limits a key can already have. Two additions while building: **Use here** on a sandbox made elsewhere, and removing such a sandbox here never deletes it.

With a server as home, the PC needs no sandbox key at all.

**Done when:** two Agentrys with the same owner see each other's sandboxes; two people on one server never do; no key appears in any page or answer to the browser.

## Step 3. Agentry's tools for agents in a sandbox

**The person sees:** a Claude Code or Codex bot on a server can use their apps, workflows, cards and shared computers, with the same questions as on This computer.

**How it works**
- The tools are the ones of `src/coding/agentry-tools.ts`, through DSH's pipeline, so every gate and question stays.
- **Claude Code:** its run in a sandbox already has open stdin and stdout to the API. On This computer the same two pipes carry the tool server (`claude-control.ts`), so the same way is used.
- **Codex, and the agents of step 8:** they call a tool server by address. A small helper, started by the API in the sandbox, listens on the sandbox's own loopback and passes calls over its pipes. The sandbox needs no network way to Agentry, and Agentry opens no port.
- The helper takes only the run's pass, and ends with the run.

**Try first:** Claude Code with a tool server over the pipe inside a sandbox; Codex with the helper. If the pipe does not work for Claude Code, it uses the helper too.

**Known limit:** other programs in the same sandbox could read the pass while the run lasts. They could then ask for the same tools, with the same questions, and nothing more.

**Done when:** each of the two calls a tool from a sandbox, a refused question stops it, and a call after the run's end is refused.

## Step 4. Share this computer

**The person sees**
- Settings, **Share this computer**: a switch and the list of windows, as in Agentry Link. No code, no second app.
- *My computer* in a chat means the PC the message was typed on. From a phone, or in a schedule: the only one that is on, otherwise the agent asks which.
- The tray shows what is used, and Stop.

**How it works**
- Link's parts move to `link/core/`, without a window of their own. Agentry Link and the desktop app both build from it.
- The app opens one connection to the API it already talks to: `GET /v1/agents/computers/socket`, with its Agentry key. The API knows the person, registers the computer at the sandbox service for that owner, keeps that computer key encrypted, and passes the connection on.
- The desktop app's web child adds the computer's id to each message it sends.
- The page that gives a code gives its own address with it. Agentry gives the address of its API (the one typed in the desktop app under Add a server), so Agentry Link connects there too and the sandbox service can stay private. The sandbox service's own page still gives the sandbox service's address, for use without Agentry.
- The server needs a sandbox service for this. Without one the switch says so.

**Platforms:** Windows and Linux as Link does now, with Link's limits on GNOME 50. macOS: not offered.

**Done when:** a PC is shared without typing a code; another person of the server cannot see it; Stop ends an action within a second; signing the PC out on the server ends the connection.

## Step 5. Local models from your PC

**The person sees**
- Under Share this computer: **Ollama** and **LM Studio**, when they run, each with a switch and its models.
- In the model list on the server: *llama3 (work PC)*, only for that person. PC off: *The model on your work PC is offline*.

**How it works**
- Requests go over the connection of step 4. The PC passes on only to the chosen program on its own loopback, and only its chat and model list addresses.
- On the server the model is a provider whose address is a relay inside the API.
- A bot with such a model says it is offline. It never uses a paid model instead.

**Try first:** providers in DSH are for the whole server. It must be proven that the relay can tell whose chat asks. If it cannot, this is offered only on servers with one person.

**Until then:** a custom provider with the PC's Tailscale address. Not tried between two computers.

**Done when:** a chat on the server is answered by a model on the PC; another person cannot see or use it.

## Step 6. Connected folders

**The person sees**
- Under Share this computer: **Add a folder**, then *Read only* or *Read and write*.
- When work in a sandbox changed files: a list of the changes, with Save to my PC.

**How it works**
- Four tools: list, search, read, write. No delete, no move, no command.
- The PC opens the real path and checks that it is inside the folder, for every request, so a link inside cannot lead out. It refuses a whole drive, the home folder itself and system folders.
- Never sent: `.env*`, private keys, `.ssh`, `.git/config`, browser profiles, and what `.gitignore` leaves out unless the person allows it.
- A write says which version it read. If the file changed since then, it is refused. The old version is kept on the PC for 7 days.
- To run commands, chosen files are copied to a sandbox. At most 200 MB for one copy and 20 MB for one file, to be tuned by use.

**Known limit:** a file that an agent has read has left the PC, and its model has seen it.

**Done when:** `..`, links, Windows junctions, short names and different letter case cannot leave the folder; a file changed in between is not overwritten.

## Step 7. Move my bots here

**The person sees:** it is part of changing home (step 1), and stays in Settings, General for later: what goes, what does not, then progress. Afterwards the bots on the PC are paused and marked *Moved*. Someone who picks a server at first start has nothing to move and never sees this.

- **Goes:** bots, their chats, memory, skills, schedules, saved agents, projects and their files.
- **Does not go:** keys, sign-ins, channel tokens and sandboxes. The page lists what to sign in to again.

**How it works**
- Copy, check, switch. The bots on the PC pause first, so no schedule runs twice. The ones on the server start paused, until the person has seen the list.
- If anything fails before the switch, the server's copy is removed and the PC's bots go on.
- Nothing is deleted on the PC. **Undo** pauses the server's copy and starts the PC's again. Newer chats stay on the server.
- The PC needs to be awake for it (step 1). SQLite to Postgres goes through the API's own records, never through database files.

**Done when:** a move that is broken off at any point leaves exactly one working copy; names that exist on both sides are both kept.

## Step 8. Gemini CLI, OpenCode, Hermes and Pi on a server

**The person sees:** the same choices under Connect agents on a server as on This computer, each with its own sign-in.

- Each runs in a sandbox, as Claude Code and Codex do, with step 3's helper for Agentry's tools.
- Sign-ins are kept per person, encrypted, and given to the one process that runs.
- One at a time, and only where the maker's terms allow a sign-in on a server. That is checked for each before it is built.

**Done when:** each one answers, edits a file and calls one Agentry tool from a sandbox.

---

## Order

| Step | Needs | Size | Risk | Repositories |
|---|---|---|---|---|
| 1 Home | | medium | low | web |
| 2 Keys and owners | | medium | low | sandbox, API, web |
| 3 Tools in a sandbox | | medium | medium | API |
| 4 Share this computer | 1 | large | medium | sandbox, API, web |
| 5 Local models | 4 | medium | medium | sandbox, API, web |
| 6 Folders | 4 | large | high | sandbox, API, web |
| 7 Move bots | 1 | large | medium | API, web |
| 8 Other agents | 3 | medium | low | API, web |

Each step is useful alone and is tried by the owner before the next. Release order stays sandbox, API, web. Each side asks what the other can do and hides what it cannot, so an older server only shows less.

## Tests

Few, for what would hurt: who may see what, paths that leave a folder, a pass after its run, a broken-off move, an update of an older app. Each step is also tried once with a real service and a throwaway Agentry. Windows builds are started over an older version's data. The end-to-end suite runs only before a merge to `main`.

## Not in this plan

Owners in Agent dock (everyone with its token sees everything: fine for one person, not for a team); company sign-in (Keycloak) in the desktop app; a copy of a folder that works while the PC sleeps; sharing from a Mac or a phone; add-ons shared by an admin with everyone.

## As built (2026-12-25)

- Agentry Link's files stay in `link/` of the sandbox repo; the desktop app takes the parts it needs from there.
- Share this computer is offered only while home is a server.
- Agentry's tools inside a sandbox go to runs where the agent is the chat's brain.
- Local models and connected folders use the desktop app's own connection to its home server and need no sandbox service.
- Folders: `folder_copy` brings files to the chat's workspace, `folder_save` puts them back; the approval card is the list of changes.
- Moving bots does not move folders of the computer that chats worked in.
- Gemini CLI, OpenCode, Hermes and Pi take an API key, not a subscription: Google forbids other software with a Gemini CLI login, and the other makers' pages do not say it is allowed. They cannot use a desktop's screen.
