# Agentry backlog

What is still open in the web app, the desktop app, the API (`~/code/dsh-agents-api`) and the sandbox service with Agentry Link (`~/code/agentry-sandbox`). Agent dock and Tracepage have their own lists (`docs/backlog.md` in each); only what ties them to Agentry is here.

Rules:
- Delete an item when it is finished; `CHANGELOG.md` and git keep the history, so there are no DONE entries. Cut an item down when a part is finished.
- What is built first is only the start: whatever is left out "for now" goes in this list in the same change (user, 2026-12-24).
- Judge what is built from the code and the changelog, not from the checkboxes in `docs/superpowers/plans/`.
- Size: S under half a day, M about a day, L several days, XL a week or more.

Checked line by line against the code on 2026-12-26. The older, longer text of an item is in git before that date.

## Pages in the chat: left out (2026-12-28)

- S: A page that an agent brain makes with a shell command, not its file tools, is not noticed (`src/coding/pages.ts` in the API).
- S: A page that asks for files from its own script (`fetch`, `import` of a file beside it) does not get them in the locked preview.
- S: In a bot's chat, a page the bot wrote but did not hand over is not shown.

## Live chats: left out (2026-12-28)

- How full the model's memory is, in the About panel: the API does not know each model's window (S).
- DSH's goals (`packages/goal`): a chat that works until a goal is met. Not loaded in Agentry (M).
- Tried with a stand-in for Claude Code only; not yet with a real one, a real Codex, or a laptop that slept.
- Pictures an outside agent looked at before 2026-12-28 were not kept.

## Undo for files: left out (2026-12-28)

- A sandbox chat's changes are still lost when the API restarts (chats without a sandbox keep theirs).
- Not tried on a real sandbox, on Windows or macOS, with a Claude Code or Codex brain, or in a bot chat.
- A turn does not list files outside Git's view (gitignored) that DSH's own summary would have shown.
- A file a person or another program changed while the answer ran counts as the answer's.
- A restored deleted file gets default permissions; owners, hard links and extended attributes are not kept.

## Buttons in notifications: left out (2026-12-28)

- Not tried with a real system notification: whether Android asks to unlock the phone first, and how much of the text a device shows above Approve.
- A notification of a question answered elsewhere stays; pressing it then says it is no longer waiting.
- A question to leave the sandbox does not name the command (DSH's text), so it has only Deny; the same for a text that was shortened.

## Rewind: left out (2026-12-28)

- On a very busy computer the copy of the files before an answer can take more than 3 seconds. That answer's files are then not recorded and cannot be put back; nothing says so. Nobody's file is overwritten. `tests/rewind.spec.ts` in the API fails for the same reason under load.
- Bringing a taken-back part back.
- Picking single files to put back.
- Rewinding from the Trajectory view.
- An app or a slide deck that was there before and was edited in the taken-back answers keeps those edits.
- Files of a message sent while the answer ran are not counted on their own.
- The agent's to-do list is not wound back.
- A bot chat with several sessions puts its files back one session at a time: a refusal at the second leaves the first put back.
- Tried with Claude Code as brain on a sandbox (files too) and in a bot chat without files. Not tried: Codex, a real DeepSeek chat, Windows, a real phone, a bot chat with files.

## Next, in this order

Agreed with the user 2026-12-27. Each one is described in its section below.

First, before release 0.14 (agreed 2026-12-28; the user wants development first, 0.14 later on their word):

- [ ] **Agentry Link: WebRTC**, not now: measured 2026-12-28, not faster. A Windows laptop's window (1600 wide) to an iPhone on 4G, both over Tailscale, two rounds of 12 s each, the same H.264 settings as Link: today's way 129 and 121 ms (slowest 5% from 230 and 188 ms), WebRTC 150 and 155 ms (179 and 188 ms), no packet lost. Not measured: Wi-Fi, a bad mobile connection (where WebRTC should do better), a direct way outside Tailscale, a whole screen. Look again if a real screen stutters. Only ideas from `LewisOrton/tailremote`: it is AGPL. L.
- [ ] Kanban, left out of labels and due days (2026-12-28): a notification when a card is late, renaming a label on all cards, more than one label in the filter. S.

Agreed 2026-12-27:

1. Agentry Link: the whole screen on a real Fedora laptop (built 2026-12-27, tried only in a container).

## 1. To try

Built and tested, but not yet tried for real.

- [ ] A project's instructions for an agent on another server (LangGraph, CrewAI): it does not get them, and the project page does not say so.

**Needs the user**
- [ ] The microphone in the Windows app, and ten sentences with names and numbers. S.
- [ ] Ctrl+Shift+Space in Excel, a browser and a program on a second monitor (Windows). S.
- [ ] Esc twice on a real keyboard while an agent works in a shared window (Windows). S.
- [ ] Ctrl+Super+Esc, and bots' own display, on the user's own Fedora with a real monitor. S.
- [ ] A real laptop with Agentry Link, through Agentry, with a real model. S.
- [ ] Notifications on the user's iPhone: Add to Home Screen, sign in there once, turn them on, a test, a tap. S.
- [ ] A shared window in Agentry on a real iPhone: the video, a tap, scrolling, the keyboard, zooming with two fingers. S.
- [ ] Shared windows on a second monitor, also with another scale. S.
- [ ] Agentry and a bot in Telegram with a real account. S.
- [ ] The Windows installers themselves (only the unpacked apps were run): SmartScreen, update over an old version, uninstall, a user name with spaces or other letters, the keychain, Start at login. S.
- [ ] E2B, Daytona and Docker Sandboxes with a real key (so far stand-ins). S each.
- [ ] Vault: Bitwarden with a real account; a command in a sandbox chat that uses a secret (card and Trajectory must show `[secret NAME]`). S.
- [ ] Gemini CLI, OpenCode, Hermes and Pi with a real key, with their questions for permission. S.

**An agent can do it**
- [ ] The desktop score once more, after the tool texts changed on 2026-12-26. S.
- [ ] A real model: creates an agent with its tools, uses two sources of skills, and picks tools from a big MCP server. S.
- [ ] A chat with each agent of the Library. S.
- [ ] Learning: a correction changes a skill, recall in a later chat, `/learn`. S.
- [ ] Going on by itself after a real Connect of an app; Gmail and Calendar write tools (`GMAIL_REPLY_TO_THREAD`, `GOOGLECALENDAR_UPDATE_EVENT` and their argument names were never checked against the live service). S.
- [ ] Files kept in S3 after their sandbox is deleted. S.
- [ ] Browser recording and background jobs in a live chat, on this computer and in a sandbox. S.
- [ ] Whether Auto effort (`reasoning.effort: null`) really falls back to the agent's default. S.
- [ ] Word, PowerPoint and Outlook in a shared window; menus that open as windows of their own; a covered Chrome window keeps moving. S.
- [ ] Control of a window by hand on a real Windows desktop: pictures a second with the screen on, time from click to picture (at most 150 ms on the same network, 250 ms over Tailscale). S.
- [ ] Windows: the check for an unavailable fence always says that it is available; OpenCode and Gemini may not reach their own state folders inside the fence. Linux: a chat folder under `/tmp` loses what is written. S.

## 2. Before other people use it

- [ ] **Release.** The last releases are web and desktop 0.13.0, API 0.10.0 and sandbox 0.8.0 (2026-12-27); everything since is only on `develop`. Order: sandbox, API, web. S.
- [ ] Publish the images of Tracepage (`0.2.0`) and Agent dock (`0.1.0`): Install in the desktop app works only then. S.
- [ ] **Switch off the stored Claude sign-in** where anyone but the owner uses a deployment: Anthropic does not allow developers to store or pass on other people's Claude credentials. Each person signs in in their own sandbox's Terminal, or uses an API key. S.
- [ ] **A separate user for coding agents in a sandbox**, so that they can work beside Vault secrets without reading them (today they do not start there, unless Run beside Vault secrets is on). M.
- [ ] **Test an MCP server that is a command inside a sandbox** from Plugins. Since 2026-12-26 such a server runs in the chat's sandbox, and on the API's machine only for an admin; so for others Test is refused and its tools are not listed on the page. S.
- [ ] **Agent dock has no owners**: everyone with its token sees all agents and chats. M.
- [ ] **Admin** (`2026-11-26-agentry-admin-design.md`, 18 tasks, 8 open questions). XL.
- [ ] Named roles for keys of the sandbox service instead of one admin key. Only sandboxes and computers have an owner; people see their own. M.
- [ ] An API key that reaches one agent or bot only. S to M.
- [ ] A signing certificate in the owner's name (Azure's is not for Malaysia), then updates that install themselves, for the desktop app and Agentry Link. M.
- [ ] Company sign-in (Keycloak) in the desktop app. M.
- [ ] Finish `.github/workflows/desktop.yml`: it cannot check out the API, the sandbox service and DSH yet. S.
- [ ] The fence on This computer (built 2026-12-27), what is left: on **Windows** a command of a bot, Claude Code or Codex can still read keys and Agentry's data (DSH's Windows sandbox and Landlock limit writing only); a question instead of a refusal when a file tool wants a private file; `HostComputerProvider.confinement()` from the real probe; an allow-list for the network; work that is not trusted in a container with a copy of the folder. macOS is written and not tried. M to L.
- [ ] Reading and drafting only, for mail and calendar work that runs without a person. M.

## 3. Next, by area

**Your computers and Agentry Link** (designs: `2026-12-25-your-computers-design.md`; in agentry-sandbox `2026-12-24-agentry-link-design.md`, `2026-12-24-agentry-link-control-design.md`, `2026-12-25-agentry-link-linux-design.md`)
- [ ] Live video and control by hand of a shared window of a Linux computer. M.
- [ ] Tell the agent which window the person looks at in a chat that is not a bot's (a bot gets it as `screen` with each message). S.
- [ ] The plugin with which Claude Code and Codex answer a chat (repo `dsh-cli-agents`; both on its page Settings > CLI agents since 2026-12-28, words live and pictures): OpenCode, Gemini, Hermes and Pi through ACP (then most ACP agents work); a real answer of Codex with a real sign-in, and a sign-in from another computer; DSH's own tools and MCP servers for them; a try on Windows and macOS. M.
- [ ] Claude Code as brain in Agentry: its words live as it writes (the plugin tells them by `out.words` since 2026-12-28, the API's `src/coding/chat-brain.ts` does not pass them on), and pictures given to it directly (today it gets them as files). S to M.
- [ ] The rest of the brain plugin in Agentry: the desktop app (This computer), Codex, the ACP agents and own agents; in the desktop app a bot asked by another bot still answers with its Agentry model; then remove `BrainReply`, `isBrainRun` and the bots' direct path. L.
- [ ] The locked room can reach services on the server's own localhost, and has no memory limit. M.
- [ ] Pick a screen for a chat that Claude Code or Codex runs: they get the note, but only Claude Code on This computer has the tools for your computers. S.
- [ ] Codex and the other agents as brain get the computer tools; today Agentry's own loop, and Claude Code on This computer. M.
- [ ] Share this computer with a server that is not home, and from the browser. M.
- [ ] Control from far away: always allow a browser, but with a passkey each time; keep the laptop awake. M.
- [ ] Copy and paste between computers by a button, 30 pictures a second, phone, WebRTC if needed. M.
- [ ] Agentry Link, whole screen: on the page of the sandbox service itself, and a name for each allowed browser with Remove. Windows and GNOME are done (2026-12-27); try both on a real screen, with two displays and a scale over 100%. M. On GNOME: letters that are not on that computer's keyboard are lost (é on a US one; GNOME's clipboard portal could paste them), and the desktop app on Linux has no whole screen yet, only Link in the terminal. M.
- [ ] Agentry Link, programs on request: Calculator and other programs of its kind cannot be asked for, because their windows all belong to `ApplicationFrameHost`; the window inside (`Windows.UI.Core.CoreWindow`) names the real program. Needs a real desktop to try. Settings stays refused on purpose. S.
- [ ] A display for agents on Windows: needs a display driver installed once by an administrator, such as Virtual Display Driver (MIT, signed). Offered, never installed silently, tried only with the user's yes. L.
- [ ] Their own display on Linux: live beside the chat, typing in the background into the text editor, the same in Link. M.
- [ ] GNOME 50 and newer: no pictures, keys or mouse, because the CUA driver's extension ends whole sessions there (trycua/cua 3985). Wait for them, or take the picture through GNOME's own question (portal ScreenCast). M.
- [ ] Link for Linux: live video M, dialogs that come with their window S, LibreOffice by cell names M, control by hand of one window L (the whole screen has it), KDE M, and text typed in front can land in the window the person clicks (2 of 8 tries before Link waited for the person; measure again) S.
- [ ] Link for Windows: dialogs of old programs are slow and tell no parts M; charts and dragging in Excel M; the app forgets its actions when closed S; an agent can still paste what the person copied through a menu or by position S.

**DeepSeek Harness 0.4**
- [ ] Side jobs (`/agents/side-model`): workflows' "Ask AI" default and the summary of a long chat still use the chat's or the server's model. S.
- [ ] Keys in tool output: learning covers and refuses them, but a chat still shows and keeps what a tool prints. DSH's web page covers them on screen (`ui-secret-mask`). M.
- [ ] In a normal chat the window or computer picked beside it is not told to the agent, as it is for a bot (`screen` of a room message). S.
- [ ] Search in chats: accents count in messages (cafe does not find café; in titles it does), and what tools gave back and the thinking are not searched. S to M.
- [ ] Bots say what they found while they work: DSH's `progress-updates` guidance, left out of our preset for now. Try it with one bot first. S.
- [ ] At the next release: `desktop/sandbox-setup/compose.yaml` to the new helper image together with `SERVICE_TAG`. S.
- [ ] Very long chats on OpenRouter or a custom endpoint can get answers of one token (DSH discussion 16720): a lower `thresholdRatio` for those models, tried with a long chat. S.

**Agents and brains** (`docs/brain.md`)
- [ ] The locked room of a chat without a sandbox (API `src/coding/room.ts`): in Docker (its defaults do not allow bubblewrap; such a chat gets a sandbox today), Codex and the other agents in it, no way to services on the server itself, and a limit on memory. M.
- [ ] Change the brain in the middle of a chat, with what was said so far. L.
- [ ] A backup model or brain when the main one is down, and a line that says who answered. S to M.
- [ ] Cheaper models for side jobs: titles, summaries, finding tools, learning. S to M.
- [ ] **Coding work:** a branch and a copy of the repo per card, so that several runs go on at once; a bot plans the board, the owner approves; another agent reviews first; one bot runs several agents in different repos. L.
- [ ] Gemini CLI, OpenCode, Hermes and Pi on a server: their list of models, a desktop's screen (they cannot hide typed secrets), and subscriptions if a maker allows it. M. Pi on This computer does not get Agentry's tools. S.
- [ ] Plan usage for more agents than Claude Code and Codex; install agents from the ACP registry; a brain for each routine. M.
- [ ] Learned notes for the brain of a plain chat (only bots hand theirs over); an Add agent card in the desktop setup. S.
- [ ] A small tool set for local models: tools and rules alone take about 21,000 tokens. M.
- [ ] Prompt size: log the real tools of one saved agent and what each costs, before deciding what to cut. S.
- [ ] Big MCP servers: load on demand also for servers a chat brings itself and for Composio; the Tools tab says "6 of 94 tools". M.
- [ ] Longer chains of agents that hand work on, and one way of working for every hand-over (delegation, room queue, schedules). L.
- [ ] A helper cannot ask the person a question (DSH refuses it); its live steps are not replayed. M.

**Agentry and bots**
- [ ] Bot looks: see the furry and metal bots in the real Office on a computer with a graphics card, how smooth many of them are on a phone, and the furry ones on the light theme (tried so far: a page with all 23 in 3D, dark). Hats and other things to wear. S.
- [ ] Agentry in new chats and workflow steps has no memory: let it read the bot's notes. S to M.
- [ ] Telegram and other channels: files and pictures both ways, the answer as it is written, and the later result of work handed to a helper. M.
- [ ] In Bot mode and Telegram, Agentry points to the button for setup work: let it hand that work over. Decide whether it may run workflows and cards there. M.
- [ ] One tool per family for the big groups that still load in full: Manage Agentry (about 3,700 tokens), sandboxes, routines, apps. M.
- [ ] Agentry and the `agent_*` tools know nothing about learning: turn it on for an agent; list, approve and forget its notes and skills. M.
- [ ] Goals and long work with many helpers (DSH's goals and `workflow` tool). M.
- [ ] The page a message comes from: also with bots off, and with the open dialog or drawer. S.
- [ ] Only the 200 newest bot chats of a person are listed; "Only some bots" has no search. S.
- [ ] Move bots: Kanban cards, workflows, tool presets and add-ons stay behind; moving again after Undo makes a second copy. M.
- [ ] Pause for agents (bots have it); Retry in bot chats and with attachments; the raw error behind Details on a problem. S to M.
- [ ] Your own pictures as icons for bots and agents, with size limits, no outside addresses. M.

**Add-ons and workflows** (`2026-12-24-add-ons-design.md`; API `docs/add-ons.md`)
- [ ] Steps: Split a file, Classify a document, Wait for a review in Tracepage, Write to a sheet or a database. M.
- [ ] agentry-sandbox as steps: run a command, take a screenshot. M.
- [ ] Files a step makes go on to the next step; files in the Model and Code steps; files from Telegram and e-mail. M.
- [ ] An add-on brings skills too; a card or a routine runs an add-on's step directly. M.
- [ ] Add-ons an admin shares with everyone on the server. M.
- [ ] Auto-delete removes old finished runs; check that their files go too, and add a limit by size. S.
- [ ] Code steps on WASM, without a sandbox or Docker, and the same for small calculations in chats. M.
- [ ] Triggers from connected apps, by asking them now and then instead of a public address. M to L.
- [ ] **Tracepage:** choose the vector database (built in, then Qdrant and pgvector) with a checked move between them; readers, sources and rerankers the same way. XL. Others (Milvus, Weaviate, Chroma, LanceDB, OpenSearch) S to M each after that. Ideas from Dify, ideas only because of its licence: question-and-answer chunks, a search setting per knowledge base.
- [ ] Emptying Agent dock's trash from its page (now only `DOCK_TRASH_DAYS`). S.

**Chats, documents and files**
- [ ] Rules for each kind of canvas, sent by the API (sheet: formulas over columns, summary beside the data; document: write straight, no drafts in files). S.
- [ ] Mini apps: a switch between versions on the card, and pointing at a part to change it. S to M.
- [ ] Word files open in the document editor and save back (loses some layout) M; PowerPoint files in the slide editor, not researched L.
- [ ] Office previews in the desktop app: LibreOffice as a download at first use (190 to 250 MB); fonts such as Arial in the Docker image. M.
- [ ] Changed files and background jobs are forgotten when the API restarts. M.
- [ ] Pictures in the result of a shell command (needs a change in the API's contract and DSH). M.
- [ ] A notification when something snoozed in the Inbox is back; a problem cannot be snoozed yet. S.
- [ ] In the Ask Agentry button, a click on a helper's bar does nothing: there is no panel to open there. S.
- [ ] Attach files and pictures to the answer of an agent's question. S to M.
- [ ] Pick an element: click a part of a website, slide or preview and say what to change; the agent gets that part. Together with pointing at a part of a mini app. M.
- [ ] `@` for files, folders, addresses and changes; Copy link on a chat's row. S to M.
- [ ] Preview of a sandbox's port: an address of its own, live reload, E2B, opening by itself. M.
- [ ] Browser of an agent: copying out of the page, file uploads and dialogs during Take control, a switch for one chat, `file:` pages, and staying signed in between chats. M.
- [ ] Opening a chat still reads every session header in DSH; check our override with each new DSH version, or fix it there. S.
- [ ] Speed of starting a chat was never measured after MCP servers started side by side; keep the tool lists of all MCP servers, not only Composio's. S to M.
- [ ] Fewer Composio searches: remember the actions that worked, per person, and name the ten most used in the prompt. M.

**Sandboxes** (`2026-11-26-sandbox-next-design.md` in agentry-sandbox)
- [ ] **Catch up in Agentry with the service:** full virtual machines, Keep running, "not reachable", and adding Kubernetes, Podman, Proxmox, Daytona and Docker Sandboxes places (Add a machine knows Docker, SSH and E2B). M to L.
- [ ] Cards of work name the sandbox, as those of a computer name the computer. S.
- [ ] The place picker says that agents on This computer can read other files and use the network. S.
- [ ] CPU and memory over time. M. Activity says which chat of Agentry did something (all use one key) S; an access key for some sandboxes only M.
- [ ] Desktop over MCP: parts of a page that come from another site M; a link only for watching S; a Claude Code plugin S.
- [ ] Copy a disk snapshot to another place. M. Shared templates. S.
- [ ] Set up on this computer: show the size of the download, delete its Docker data, Update in the menu. S.
- [ ] Use E2B or Daytona in the app: choose the template, region, image and time until they pause. S.
- [ ] A command line tool, and SDKs for Python and TypeScript, maybe an API like E2B's. M each.
- [ ] A warm pool for bots' desktops, only if their start is still slow (about 11 s, 2 s when kept). M.

**Learning**
- [ ] The Memory page could show each lesson's proof: the quote and its chat (`dsh-self-learning` keeps both). S.
- [ ] A bot with Claude Code as its brain cannot learn while Side jobs is on "Same model as the chat": the brain answers chat messages only, so each review fails. Say so beside the Learning switch, or offer to pick a model there. S.
- [ ] In a chat of an agent that learns, `skill_create` still saves to the library; it should become one of that agent's learned skills. S.
- [ ] Model calls for learning and helpers are missing in Usage and in the limits; chats from before 29 November are not searched; a correction cannot change a skill's extra files. M.
- [ ] Later: a cheap model asks first whether a review is worth it; a new skill is tried in a sandbox before it is trusted; skills are scored by their results; good ones are proposed to the team.

**Vault and settings**
- [ ] Secrets in chats that run on the server, not only in sandboxes. S to M.
- [ ] A key pasted into a chat is masked, also for the model, with Save to Vault. S to M.
- [ ] Infisical and Bitwarden Secrets Manager as sources. M each.
- [ ] Uploads and published sites can be kept in S3 too, and the Docker image gets the S3 client. M.
- [ ] Publish to Cloudflare Pages M, and full apps through Coolify L.
- [ ] Delete `src/server/connectors-store.ts` once no old Composio keys are left in files. S.
- [ ] Backup and restore from Settings, with schedules paused after a restore. M.
- [ ] Export and import several agents or bots at once, with skills and schedules, never chats or secrets. M. More formats on import (CrewAI `agents.yaml`, browser tools of Claude Code). M.
- [ ] Monitoring: a warning in the Inbox when the disk is nearly full, alerts by rule, an activity list, traces that go on into the sandbox service and add-ons, a limit for how long a server keeps chats, attachments of deleted chats and old bot messages. M.

**Desktop app**
- [ ] macOS: sharing windows and folders, the build, signing. Configured only, never built. L.
- [ ] The computer stays awake while bots work, with a rule for the battery. S. Schedules missed during sleep run once afterwards (check DSH first). S to M.
- [ ] A copy of a connected folder that works while the PC sleeps. L.
- [ ] Capture a window into a chat (Ctrl+Shift+Space, Windows, built 2026-12-27): also the text the window offers, with a switch to leave it out; a box around a part of the screen; your own keys; then Linux, where Wayland asks before each picture and the keys must go through GNOME. M.
- [ ] Undo for bots that change real folders, through a hidden git copy. For any file, also documents and sheets, and folders that are no git project. In a sandbox the same button could use a workspace snapshot made before the work. T3 Code (MIT) does it for git projects: read `apps/server/src/checkpointing` and `apps/server/src/vcs` there for the difficult cases, and write our own small version. M to L.
- [ ] A fence that also stops reading and the network on Windows, with Microsoft MXC (recent Windows 11 only, sends telemetry). Try it first. M.
- [ ] Bot rooms and replays are not in the shared tests for SQLite; Settings still offers channels that cannot work there. S.
- [ ] `agentry://` links to chats, a check of itself, and a word when an agent goes silent or repeats the same call. M.
- [ ] When the DSH version changes: check the list of parts the build leaves out (`scripts/desktop-assemble.sh`). S.
- [ ] Code and comments still say "coding tool" for an agent; rename them. S.

**Voice** (`2026-12-25-voice-design.md`)
- [ ] A pause to think becomes a full stop. S.
- [ ] Reading aloud in the Linux desktop app (`enable-speech-dispatcher`). S.

**Phone**
- [ ] Notifications of the desktop app itself; its window has no push service, so the shell must show them. S.


**Who did what** (design: `2026-12-26-branches-design.md`)
- [ ] Kanban cards and published sites on the bots Board. A card belongs to a saved agent, so first decide which bot it counts for. M.
- [ ] How full each agent's memory is, as a bar: the model's limit is not known for every model. S once it is.

## 4. Big or later

- [ ] Several people edit one sheet at the same time. XL.
- [ ] MCP Apps: a connected tool shows its own buttons, forms and charts in the chat, for example Tracepage's review. Needs a design for security first, because it shows other people's pages inside Agentry. L.
- [ ] A guest link: somebody without an account reads one chat, until the owner closes the link. T3 Code has it (`docs/user/guest-links.md` there). Needs a design. M to L.
- [ ] Codex through `codex app-server` instead of `codex exec`, so that it can ask before it acts, with our approval cards. Today it runs with its own approvals and sandbox off. M.
- [ ] Agentry Sandbox for people who use T3 Code: try its MCP address with an agent there, then a page in the sandbox docs. Later perhaps T3 Code itself inside a sandbox, as a template. S, then M.
- [ ] Add-ons made by others: a review, permissions, a catalog, Install with one click from any address. L.
- [ ] Trace inspector (`2026-11-26-f4-trace-inspector.md`, 5 open questions); check first what Trajectory and Tracing already give. L.
- [ ] Checkpoints of a chat: go back to a point and try again. The API has no such call yet. L.
- [ ] Checkpoints of a sandbox that survive a restart (CRIU). L. Firecracker or Modal as places. L each.
- [ ] Ideas for the sandbox service, each needs a design: images built from a Dockerfile with versions and logs, events of setup and failures, big files that go on after a break, limits for disk space, several copies of the service, signed images with a list of their parts.
- [ ] Built-in agents for a kind of work: Research, Personal tasks (morning summary, inbox, meetings) and Data first; then Writing, Browser, Planning.
- [ ] Making pictures; one "how to talk to me" for all agents; an MCP server through which other programs drive all of Agentry (today only workflows); a check every few minutes inside a chat. M each.
- [ ] More parts that can be switched off like bots (Kanban, workflows, connectors, publishing), only where they separate cleanly; measure each first. Loading and unloading one while the API runs. Features fall back to all on when the page's token has expired. M.
- [ ] An `agentry` command: start, stop, update, health. M.
- [ ] Talk mode, then a realtime model. L. Malay, a wake word, a voice for each bot, a mark on the screen where the agent will click.

## 5. Needs a decision

- [ ] Should the Ask box of a page (canvas, document) be Agentry instead of that chat's agent? S.
- [ ] Desktop setup: is the model key skipped when an agent is chosen first? S.
- [ ] Advanced mode in Settings, once there are enough technical pages to hide. S.

## 6. Decided: not now

- A spoken message that gets a spoken answer by itself (2026-12-25). Reading aloud stays a tap. Ask again before Talk mode.
- A model route for pictures, for models that cannot see (2026-11-28; `2026-11-26-vision-model-route-design.md`).
- Publishing a running sandbox app to everyone (2026-11-28). Preview and Published cover it for now.
- A live check of schedule tools with two owners (2026-11-28).
- Learned memory as one text file in Hermes' format, with export and import (2026-11-30, optional).
- Group chat with several bots (2026-11-30).
- Remote control: sound, files, administrator programs, signing in to Windows after a restart. RustDesk and AnyDesk do that.
- `desktop_*` (a sandbox) and `computer_*` (a real computer) stay separate tools (2026-12-25).
- Bots are always part of the desktop app; switching them off is for servers (2026-12-19).
- No rewrite of the sandbox service in Go: passing on a picture takes 0.8 ms (2026-12-24).
