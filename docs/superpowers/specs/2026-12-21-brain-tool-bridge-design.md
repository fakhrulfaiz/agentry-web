# A bot's Tools, Apps and Skills with an agent as its brain

Status: approved by the user. Date: 2026-12-21.

## Intent

A bot's settings should mean the same whether its brain is Agentry's own loop or an agent (Claude Code first). Today the agent gets only the chat's browser, this computer's screen and the bot's notes, and the other rows read "Agentry only".

## Goals

- With Claude Code as the brain, the bot's chosen Tools and Apps can be used by Claude, with the bot's Approvals level and the usual cards.
- The bot's Skills are loaded by Claude.
- Switching a capability off (terminal, file changes, web) also blocks Claude's own tool for it.
- Codex and the ACP agents use the same bridge afterwards.

## Non-goals

- Subagents: the agent keeps its own.
- Instructions and persona: the agent keeps reading its own files (`docs/brain.md`).
- Giving the agent a second copy of what it has itself (files, terminal, search, web, browser, screen, plan, questions, delegation).

## Checked in DSH first

DSH has an MCP client (`packages/mcp/mcp-client`) and MCP servers only for computer use (`packages/computer-use/cua-mcp`) and ACP. Nothing offers a session's tool registry to an outside program. The pieces to reuse are the registry itself (`ctx.tools.getAll(agent)`, `ctx.tools.execute`) and Agentry's own `browser-relay.ts`, `ClaudeControl` and `gatedScreen`.

## Approaches

- **A. One bridge over the chat's tools (chosen by the user).** Settings and approvals carry over, and every agent can use it.
- **B. Connect the agent straight to each app's MCP server.** Quicker for Apps, but approvals and per-bot tool choices would have to be rebuilt, and Agentry's own tools stay out.

## Tried first (throwaway test, 2026-12-21)

With DSH's real tool registry and approval service and no turn open:

- Listing a session's tools works, and a tool that does not ask runs.
- A tool that asks fails: `approval.request() outside an open turn`.
- A `tools/pre-execute` listener added with `prepend`, which takes an inner `ask` and answers `allow` or `deny` itself, works for both answers.

Not tried: a real chat's live agent, where the gates are registered on the agent's own scope, and real app tools.

## Design

**The bridge (API).** A per-run MCP server named `agentry`, built like the screen one:

- Lists the live chat agent's tools (`ensureLive`, then `getAll`), minus those in the non-goals. The list is built from what the bot's settings mounted, so no second filter is needed for Tools and Apps.
- A call runs through `ctx.tools.execute` with that agent, so every existing gate still applies.
- An `ask` from a bridge call goes to the approval path coding runs already use (`codingHost().approve`), which applies the chat's level and "Always allow" and shows the card with no turn open. Bridge calls are told apart by their call id.
- Claude Code gets it over its control channel (`type: "sdk"`), and its own permission prompt is skipped for `mcp__agentry__*` so the person is asked once. Codex and ACP agents get it through the loopback relay.
- Stop ends the run and aborts its calls.

**Skills.** Put the bot's enabled skills in a folder under Agentry's data folder and pass it with `--plugin-dir` (the Claude adapter already describes the layout for sandbox runs). Paths only, so nothing multi-line goes through `claude.cmd`.

**Built-in tools.** A group switched off adds Claude's matching names to `--disallowedTools`: terminal → `Bash`, `PowerShell`; file changes → `Write`, `Edit`, `NotebookEdit`; web → `WebFetch`, `WebSearch`.

**Web app.** Tools, Apps and Skills open when the brain can use them. Subagents reads "Claude Code's own" (the agent's name). For an agent that cannot take the bridge, the rows stay off and name the agent.

## Known limits

- A tool that asks the person directly, rather than through `pre-execute`, fails outside a turn. Such tools are left out of the list, or refused with words the agent can repeat.
- Codex cannot switch off its built-in tools one by one; the Tools page says so.
- Many tools cost the agent context. Apps stay behind their search tool, as in Agentry's loop.

## Stages

1. Bridge for Claude Code, Tools and Apps, approvals. First step: check it on a real chat agent with a real app tool.
2. Skills and built-in switches.
3. Codex and ACP agents.

## Left to the builder

The exact excluded tool names, the bridge's file layout, and how results with images are passed back.

## Tests

API: the list leaves out excluded tools; a read runs; an `ask` shows one card and obeys allow, deny, the chat's level and Stop; no newline or `%` reaches a `.cmd` command line. Web: rows open or off by brain. One live run in the Windows app.
