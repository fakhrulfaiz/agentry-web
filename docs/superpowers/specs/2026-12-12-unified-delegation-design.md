# One way to delegate, with any coding subscription

Status: approved 2026-12-12; usage, Agentry skills, screen control and the UI layout were added and approved the same day. Work is in both repos: `dsh-agents-api` (most of it) and `agentry-web`.
"My call" marks a choice made by the writer, not by the user.

## Why

Agentry runs on DeepSeek through OpenRouter. Having it write code burns paid tokens on work that the user's coding
subscriptions already cover. Bots and chats should plan, write the prompt and check the result; Claude Code, Codex
or another signed-in coding tool should do the coding. Handing over must be as ordinary as starting a subagent,
from any chat or bot, with no special agent to set up, and not tied to Claude Code.

## Goals

- One delegation tool for the model, whoever does the work.
- Coding tools are ordinary targets: available to chats, bots, helpers and saved agents.
- Follow-ups continue the same coding session.
- The user can send work to a coding tool directly with `@`.
- Adding another coding tool means adding one adapter, not another model-facing tool.

## Non-goals

- Coding tools in chats without a sandbox, or on the user's own folders (`~/code` on the PC).
- Using a subscription as the model of a normal subagent. The coding tool itself does the work.
- Coding tools that delegate back to Agentry.
- Git credentials in sandboxes; cloning and pushing work as they do today.

## Anti-goals

- DeepSeek quietly doing the coding after a coding tool fails.
- Long coding transcripts entering the parent's context.
- Old chats or saved agents breaking because a tool name went away.

## Today

| The model sees | What it does |
|---|---|
| `subagent` | fresh helper |
| `subagent_fork` | helper that starts with this conversation |
| `delegate_to_agent`, `find_agent` | a saved agent |
| `delegate_to_bot`, `find_bot` | another bot, waits for the answer |
| `subagent_claude_code` | Claude Code, one task, no follow-up |
| `send_message`, `interrupt_agent` | follow-up to, or stop, a running helper (not Claude Code) |

Claude Code appears only when the agent's subagents switch is on. It is off for new agents and bots, and the main
Agentry bot's tool list omits it. Delegated children never get it.

## Approaches

- **A. One `delegate` tool (picked by the user).** Fewer choices for the model, and every new coding tool is one more
  name. Cost: replaces tools in use, so old names need translating.
- **B. Keep the separate tools and improve Claude Code only.** Faster, but leaves overlapping tools, plus one more per
  coding tool.
- **Rejected: a subagent whose model is the subscription.** The subscription sign-in belongs to the coding tool.

## The tool

```
delegate {
  to:        "helper" | "fork" | "<saved agent>" | "@<bot>" | "claude-code" | "codex" | ...
  task:      string        // complete and self-contained, except when continuing
  continue?: string        // id of an earlier delegation; `to` may then be omitted
  model?:    string        // helpers and coding tools only
}
delegations { stop?: string }   // lists this chat's delegations and their state, or stops one
```

- The description lists only targets that work right now in this chat. Above 20 targets it lists helpers and coding
  tools, and `delegations` takes a `find` query for the rest (my call; replaces `find_agent` and `find_bot`).
- `delegate` returns an id at once and the result arrives when the work ends. A bot target still waits for the answer,
  as it does today.
- A name that matches nothing, or more than one target, is refused with the valid names.

### What happens to each old tool

| Old | New |
|---|---|
| `subagent` | `delegate(to: "helper")` |
| `subagent_fork` | `delegate(to: "fork")` |
| `delegate_to_agent` | `delegate(to: "<saved agent>")` |
| `delegate_to_bot` | `delegate(to: "@<bot>")` |
| `subagent_claude_code` | `delegate(to: "claude-code")` |
| `send_message` | `delegate(continue: "<id>")` |
| `interrupt_agent`, `find_agent`, `find_bot` | `delegations` |
| `workflow`, goals, `list_subagent_models` | unchanged |

This replaces only the layer the model sees. Runs still start through DSH's `subagents.startActivation()`, as
`delegate_to_agent` does now, so helper cards, approvals, limits and history keep working and DSH is not changed. The
DSH tools are hidden through the existing tool mask; their providers stay mounted.

Compatibility:
- **Old chats**: the web app keeps recognising old tool names, so past cards look the same. The next turn gets
  `delegate`.
- **Saved agents and presets** that name old tools in `host_tools.allow` or `deny` are translated when read. Any
  allowed old name allows `delegate` for that kind of target; a denied one removes that kind. This is required: DSH
  refuses a mask with an unknown name and the whole chat fails.
- **Prompts** that name old tools (the Agentry bot, bot contacts, room turns, skills) change with it, and
  `AGENTRY_BOT_REVISION` goes up.

### Agents and bots stay separate

The tool is generic and takes targets from registered sources: helpers, saved agents, coding tools. The bot module
registers bots as its own source. The generic code contains no bot names or imports.

## Who may delegate to what

| Caller | Targets |
|---|---|
| Chat, agent, bot, Kanban card | everything its "Can delegate to" setting allows |
| Helper, saved agent or bot that was itself delegated to | coding tools only |
| Coding tool | nothing |

- "Can delegate to" keeps Any / Choose / Off. Unset now counts as Any; an explicit Off stays off.
- A coding tool is listed only in a sandbox chat and only when signed in.
- One coding run at a time per sandbox, because they edit the same files; a second is refused with "still running"
  (my call). Helpers keep their current limits.

## Coding tools

One adapter interface, one implementation per tool: `id`, name, check or install the CLI, sign-in state, start, continue,
stop, parse output into steps, explain a failure. The existing run record, steps card and `external_runs` table
become generic (`provider` is the tool id).

| Tool | Sign-in | Run and continue |
|---|---|---|
| Claude Code | existing flow under Plugins | existing runner; continue with `--resume <session>` |
| Codex | `codex login --device-auth` run by the API; shows a link and a code | `codex exec --json`; continue with `codex exec resume <id>` |
| OpenCode, Gemini CLI | the user signs in once in the sandbox's Terminal | Agent Client Protocol; continue where the tool supports loading a session |

- Codex does not use DSH's provider, which is one-shot and cannot continue (my call). Spike first: confirm the JSON
  output, resume and device sign-in with the user's ChatGPT plan.
- Codex refreshes its sign-in file while running. The sealed copy is written to a private folder in the sandbox for the
  run, read back and resealed if it changed, then removed. Processes of the same sandbox user could read it during
  the run, the same limit the Claude token has now. It is never sent to the browser or logged.
- Runs bypass the tools' own permission prompts, as Claude Code does now: the sandbox is the boundary.

### Runs

- **Continue**: each chat remembers its runs. The description tells the model to continue for follow-ups and start
  fresh for unrelated work. If the sandbox was reset and the session is gone, the run starts fresh and says so.
- **Result to the parent**: the final answer, capped at about 4,000 characters, plus the changed files with line counts.
  The full answer and steps stay on the card.
- **Model**: each tool has a default set under Plugins; the call may override it.
- **Time limit**: 60 minutes by default instead of 20, set by the deployment.
- **API restart**: a run in progress is marked interrupted and can be continued. Today it stays "running" forever.
- **Failure**: the reason is plain (not signed in, plan limit reached with the reset time if given, timed out, stopped).
  The parent is told to report it and offer another signed-in coding tool, not to do the coding itself.

### Which one gets coding work

Plugins has "Use for coding": one of the signed-in tools, the first one signed in by default. When it is set, the
`delegate` description tells the model to give coding work to it rather than write code, except for tiny edits.

## Optional switch: hand over all coding

Agents and bots get "Hand over all coding", off by default. On: file-writing and command tools are removed from that
agent; reading, searching and viewing changes stay, so it can check the work. It needs a sandbox and a signed-in coding
tool; without them the chat says what is missing.

## Sending work directly

In a sandbox chat or bot chat, `@` in the composer also lists the signed-in coding tools. A message that starts with
one goes straight to it, unchanged, without a DeepSeek turn. It continues that tool's last run in the chat; the menu
also offers "New session".

The result appears as the card with the answer open. DeepSeek is not woken; it gets the short result with the user's
next ordinary message (my call, to save tokens).

```
You          @Codex the login test fails on Safari, fix it
┌ Codex · Working · 1m 12s ─────────────────── Stop ┐
│ Read  src/login.ts                                │
│ Edit  src/login.ts                                │
│ Run   pnpm test login                             │
└───────────────────────────────────────────────────┘
```

## Usage (added 2026-12-12)

- Each run keeps its tokens and the tool's own cost estimate. They are shown on the card's details and never count
  toward OpenRouter spending or limits, because the subscription covers them.
- The plan windows a tool reports (5-hour, weekly: share used, reset time) are kept per owner and tool with the time
  they were seen. They change only when a run happens, so the UI says "as of the last run" with the time.
- From 80% used, the card shows a warning and the parent's result says so, so the bot can suggest another tool. A window
  whose reset time has passed is not shown as used.
- A tool that reports nothing shows nothing. No guessed numbers.

## Agentry skills (added 2026-12-12)

Before a run, the skills enabled for the calling agent or bot are placed where that tool finds them, outside the repo
and outside the user's own `~/.claude`. They are refreshed on every run, so a removed skill is gone. Skills already in
the repo or the sandbox keep working.

## Screen control (added 2026-12-12)

On a Desktop computer, a coding run gets the same screen tools as the bot (`desktop-mcp`), except `type_secret`: no Vault
value reaches a coding tool. The task note says to use the screen only to see or test something. While a run is active,
the bot's own screen actions are refused with the tool's name; looking (`screenshot`) stays allowed. Take control pauses
the coding tool as it does the bot. Not on other sandboxes, not on the user's PC.

## UI (approved 2026-12-12)

Mode: Operate. The existing Agentry look, astryx components, Signal Blue only, no explanatory copy. Every state has words,
not only colour. On phones, counts and buttons wrap under the title and Stop keeps a 44px tap area.

**Card, closed.** Line 1: tool logo (the generic icon for helpers), name, task title (first line of the task, one line,
cut with an ellipsis), elapsed time, Stop while running. Line 2 by state:

| State | Line 2 | Action |
|---|---|---|
| Running | current step in plain words ("Editing src/login.ts") | Stop |
| Done | "3 files +42 −8", opens the changes in the panel; nothing when no file changed | Resume in terminal, Open in panel |
| Plan limit | "Plan limit reached. Resets 15:40" | Try with <another signed-in tool> |
| Signed out | "Not signed in" | Sign in |
| Failed, interrupted, timed out | the reason | Continue |
| Stopped | "Stopped" | Continue |

A running card shows a spinner and the time, not also a "Working" label. Near the plan limit, line 2 adds
"5-hour 86% used". A direct `@` run shows its answer under the card without opening it; other answers stay folded.

**Bot chats.** The same card while running. Afterwards one line above the bot's reply, "Claude Code · 3 files · 4m", which
opens the steps in the panel. It survives a reload. Generic card code has no bot imports.

**`@` menu.** Bots first, then "Coding tools". Each tool offers "Continue last session" (only when there is one) and "New
session". A tool that cannot be used is listed but disabled with its reason: "Sign in first", "Needs a sandbox" or
"Busy". While a coding tool leads the message, the model button shows that tool's model.

**Plugins, Connect agents.** One bordered list. Row: logo, name, sign-in state, plan usage ("5-hour 62% · resets 15:40 ·
as of 14:05"), default model, Sign in or a menu with Sign out. "Use for coding" is above it, only with two or more
signed-in tools. Sign-in opens inside the row as numbered steps. Codex shows its code in mono with Copy and "Waiting",
and finishes by itself; an expired code offers "Get a new code".

**Agent editor and bot settings.** "Hand over all coding" sits under "Can delegate to". Disabled with "Sign in to a coding
tool first", or "Turn on delegation first". While on, the tools it removes show as off in the tools list, marked
"Handed over".

## Web changes

- Plugins > Connect agents: a card each for Claude Code, Codex, OpenCode and Gemini CLI (sign-in state, default model),
  and "Use for coding". They leave the "Coming later" list.
- Agent editor and bot settings: coding tools in "Can delegate to", and the "Hand over all coding" switch.
- Chat: one card for every delegation, showing who is working, with Stop and Resume in terminal where supported.
- Composer: coding tools in the `@` menu. No explanatory copy beyond errors and warnings.

## Order of work

1. `delegate` and `delegations`, translation of old names, Claude Code as a target everywhere, continue, restart fix.
2. Codex (after its spike).
3. `@` in the composer, "Use for coding", "Hand over all coding".
4. OpenCode and Gemini CLI. This step may move to the next release without affecting the others.

## Checks

Automated: name translation (including saved agents with old names), who may delegate to what, continue and lost
session, one run per sandbox, output parsing, and no credential in responses, items or logs.

Live, in new chats: a bot hands a fix to Claude Code and then follows up; the same with Codex; a helper uses a coding
tool; `@Codex` directly; an old chat that used the old tools still opens and continues.

## Left to the builder

File layout, how per-run options reach the provider, the adapter's exact types, and card details within the existing
components.
