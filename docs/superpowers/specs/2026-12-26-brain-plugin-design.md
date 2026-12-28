# Brains as a plugin

Status: approved 2026-12-26, with the plugin in a repo of its own. Repos: `agentry-brains` (the plugin), `dsh-agents-api`,
`agentry-web`.

## Why

A chat's brain can be Agentry's own loop, or an agent such as Claude Code. Today such an agent is started through DSH's
subagent plugin and its answer is a run beside the chat: the chat's own list of messages stays empty (checked 2026-12-26).
Search, export, memory and the next brain do not see it, and the web and bots need special code to make it look like a reply.

A brain and a subagent are different things (the user's rule):

| | Brain | Subagent |
|---|---|---|
| Who starts it | The person's plain message | `@Claude Code …`, or the brain hands work over |
| What it is | The chat's own reply | A helper doing one job |
| Where it is saved | In the chat | As a run, shown as a card |

## Goals

- Every brain's messages, steps and answers are saved in the chat's own DSH session.
- One generic plugin; one small connector per agent.
- Change the brain in the middle of a chat and nothing is lost.
- Stop, approvals, steps and send now look the same with every brain.
- Works on a server and in the desktop app.

## Not goals

- Turning Claude Code's private session into DSH's format, or back.
- Giving a brain DSH's file and terminal tools.
- Changing subagents, or the agents of agent dock (they have their own plugin already).

If a person has to know which plugin answers, this has failed.

## Checked in DSH first (pinned `dsh-v0.3.0-rc.4`)

- DSH ships Claude Code, Codex and ACP agents as subagents only (`packages/subagent/*`). There is no brain version to use.
- `LlmAdapter` (`packages/llm/llm`): a plugin answers as a "model". It gets the conversation, the session id and the Stop
  signal, and DSH saves the reply. Agent dock's plugin works this way.
- A tool call in such a reply would be run by DSH. Steps that already happened must not be sent as tool calls.
- A session takes entries of other plugins when they are marked `ignorable`; a build without the plugin skips them.
- Changing the model of a live chat is a normal entry (`model/selection`).
- The whole loop can be replaced too (`ctx.agents.setFactory`), but there is one for all chats.

## Approaches

1. **A brain is a "model" (chosen).** Known to work from agent dock; DSH keeps the history, the queue, Stop and resume. The
   steps need entries of our own.
2. Replace DSH's loop. Full control, but we would own the queue, resume, compaction and every DSH update.
3. Keep subagents and copy the answer into the chat. Smallest, but two records of one reply that can disagree.

## Design

### The plugin

`~/code/agentry-brains` (`@agentry/brains`): a DSH plugin that registers one provider, `brain`, with one model per agent
(`brain/claude-code`, `brain/claude-code@<model>`). It knows no agent: others register one on `ctx.brains` with one function,
`answer`. The API registers Claude Code, Codex and the rest, because it knows sandboxes, sign-ins, approvals and the chat's
tools. Any other DSH plugin can register an agent too.

`brain: { tool, model }` stays the public setting of agents, bots and chats. Only its inside changes.

One message is one model call:

1. Take the person's new messages (never Agentry's own prompt or notes).
2. Continue the agent's private session, or start one.
3. Stream the answer; save each step as it happens.
4. Finish. DSH saves the answer as a normal assistant message.

DSH must never retry the call: the agent may already have changed files. Compaction is off for a brain; it shortens its own
history. A chat's title comes from the first message.

### The connector

Today's adapters (`CodingAdapter` for Claude Code and Codex, the ACP agents, custom agents) stay the connectors and serve both
a brain and a subagent. They get three additions:

- `ownTools`: what the agent has itself (files, terminal, web search…). Agentry offers the rest. Today this list is the same
  for every agent.
- `toolWords`: its tool names in ours (`Bash` is a command), so the chat says "Ran a command" for every brain.
- `clean`: the arguments that leave its extras out.

### Tools

**Own tools first, Agentry fills the gaps.** Agentry's tools reach the brain over MCP and still run inside Agentry, so
approvals hold.

For Claude Code, `clean` is `--tools <list>` and `--strict-mcp-config`, and `--setting-sources` after a test. Not `--bare`: it
takes only an API key, not a subscription. Not `--safe-mode`: it turns MCP off, and Agentry's tools with it.

| Where | Default |
|---|---|
| Sandbox | Clean |
| This computer | Clean, with a setting **Use my own Claude Code setup** |

The options of Codex and the ACP agents are not checked yet; an agent that cannot be cleaned runs as it is.

### Where a brain works (decided 2026-12-27)

Who thinks and where the work happens are two choices. A brain is on the level of Agentry's own loop, so it does not need a
sandbox. The person picks "Claude Code" as they pick "Agentry"; Agentry decides where it runs:

| Chat | Agentry's loop | Claude Code |
|---|---|---|
| No sandbox | on the server | on the server, in a locked room of the chat's own |
| Sandbox | on the server, its hands in the sandbox | in the sandbox |
| This computer (desktop app) | in the folder, asks | in the folder, asks |

- **It keeps all its own tools everywhere** (the user's decision). The room makes that safe: bubblewrap shows system programs
  (read-only), the chat's folder and the agent's own home; not the server's files, environment, processes or other chats.
- The runner is the same in a room and in a sandbox (`src/coding/room.ts` in the API gives the room as a subprocess service).
- Where the room cannot be made (no bubblewrap, Docker's defaults, not Linux) the chat gets a sandbox, as before.
- The network is the server's own. Services on the server that ask for no password are in reach, as for a chat's shell today.

**The brain runtime.** Claude Code is not ours to publish, so there is no image of ours: a server downloads it once at first
use, and each Docker machine once for all its sandboxes, into a volume they see read-only. Not copied in like the DSH helper,
because it is about 400 MB. Hosted places and full VMs still install it in the sandbox.

### What is saved in the session

- The answer: DSH's own `assistant/message`.
- `plugin:brains/step`, a DSH plugin record (always ignorable): one finished or started step (name, input, bounded output, status, times, its helper).
- `plugin:brains/session`, the same: the agent, its private session id, and the last message it has seen.

The API turns a step into the same items as DSH's tool calls (`function_call`, `function_call_output`), marked with the brain.
Cards, Trajectory and export then need no second path.

### Changing the brain

The DSH session is the one record. When a brain gets a message:

- **It was here before:** its private session continues, with the messages it missed put first.
- **It is new here, or its session is gone:** a new session starts with the conversation as text, newest part first up to a
  limit (20,000 characters to begin with, as agent dock).
- **The chat was forked or cut back:** a new session, because the old one remembers removed messages.

Agentry's own loop reads the session as always. It sees the other brain's answers, not each step; the files are there to look at.

Private sessions live in the sandbox or on the computer where the agent ran. A sandbox that was deleted is the "gone" case.

### Asking, Stop, send now

- Approvals use the chat's cards, as now. In a sandbox the agent's own tools do not ask; on this computer they ask unless Full
  access. Agentry's tools ask by their own rules.
- Stop ends the agent's process. The text so far stays, marked as stopped.
- Send now: the message goes in after the running answer, as today. Giving it to Claude Code while it works is later work.

### When something goes wrong

- Not signed in, not installed, no place to work, plan limit reached: the turn fails with the reason and what to do, as a notice
  in the chat. Nothing falls back to Agentry's own model by itself; that would spend another key.
- The API restarts during a run: the turn is closed as interrupted, the steps so far stay, and the next message continues the
  private session.
- Usage from a subscription is shown but never counts toward Agentry's spending limits.
- Vault: as built on 2026-12-26 (no secrets in a sandbox made for such a chat, unless "Run beside Vault secrets").

### Old chats

Runs already saved with `brain: true` stay and are shown as now. The first message after the update starts from the saved
session id of the last run, so the agent still knows the chat.

## Order of work

1. **Claude Code in a sandbox:** answers in the real session, Stop, approvals. Starts with the three things nobody has tried:
   saving a step while it answers and Stop (both work on DSH's real loop, 2026-12-26), and an answer that takes over 30
   minutes (31 minutes, asked once, all saved, 2026-12-27). If DSH blocks one, stop and come back with approach 3.
2. **Steps:** live and saved, Trajectory, clean start of Claude Code.
3. **Changing brain midway,** and this computer in the desktop app.
4. **Codex, ACP and custom agents, then bots.** Remove the special code (`BrainReply`, `isBrainRun`, bots' direct path).

Each step works by itself, sits behind the same `brain` setting, and is shown in pictures before it is merged.

## Tests

- Plugin: picks the right messages; never retried; missed messages; lost session; fork starts fresh; Stop.
- A session with our entries opens in a DSH without the plugin.
- API: a brain chat's item list has the message, steps and answer; old runs still show.
- Live, in new chats: Claude Code on Sonnet → Agentry (fake model) → Claude Code again, each asked what was said before.

## My calls, to check while reading

- The plugin has a repo of its own (the user's decision), without a page on GitHub until they say so.
- Clean by default on this computer too.
- No automatic fallback to another brain.
- Project instructions and files come after step 2; they reach every brain as text and files.

## Others who have this (looked up 2026-12-26)

- DSH plugins that make Claude Code a model of DSH: `lcestou/dsh-oh-my-claude` (MIT, the most complete, 1.8.2 of
  2026-12-24), `shaneconner/dsh-claude-bridge`, `katsos/dsh-claude-cli`, `clioo/dsh-claude-agent`,
  `zhangjunjesse/dsh-claude-driver`. Outside DSH, `OrchestratorInc/agent-orchestrator` changes agents in the middle of a chat.
- Why not use `dsh-oh-my-claude`: it is for Claude Code only, runs it on DSH's own computer or over SSH (not in our
  sandboxes, with our sign-ins, Vault rules and owners), and much of it is panels for DSH's own web page.
- It saves the agent's steps as DSH's own `tool/call` and `tool/result`. That broke saved chats three times (its
  "Failed to load history" part and repair tool), because DSH checks those events strictly. Plugin records avoid it: keep them.
- Ideas to take: one agent process stays alive between messages, so later answers start in about a second; the tool calls of
  another brain go along as short text (2,000 characters each); DSH's own subagents and tools reach Claude over MCP.

## Progress

- 2026-12-27: Claude Code in a sandbox answers in the real session (new chats, web and API): steps, helpers on cards, Trajectory, Stop, and changing the brain midway were tried with the real Claude Code. 
- 2026-12-27: chats without a sandbox (the locked room) and the shared copy for sandboxes are built.

- 2026-12-27: bots too (server): asking another bot and telling its answer, a desktop with pictures, an approval, Stop, and changing the brain away and back were tried with the real Claude Code.

- 2026-12-27: **the plugin works in any DeepSeek Harness**, without Agentry: a Claude Code connector (`@agentry/brains/claude-code`, (Called `dsh-cli-agents` since 2026-12-28.)
  this computer's program and sign-in) and a web part that draws the steps with DSH's own rows. Tried with the real Claude Code in
  a plain profile: web page (model menu, steps, helper, approval, question, Stop, reopening), terminal (all three access modes,
  going on in a chat) and the TypeScript SDK with an approval. GitHub: `fakhrulfaiz/agentry-brains`, private for now.
- Agentry loads the core only, by the row `{ id: brains, name: '@agentry/brains' }` in the profile's patch, never as a bundle: the
  built-in Claude Code has one sign-in for everybody. If it is there anyway, it steps aside for the one Agentry registers.

Still to try live: a restart of the API during an answer. Still to build: the clean start, the plugin in Docker and the desktop app, this computer, the other agents.
