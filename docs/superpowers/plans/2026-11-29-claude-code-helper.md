# Claude Code as a helper (plan, 2026-11-29)

Turn the working spike (API branch `spike/claude-code`, write-up in `2026-11-26-external-coding-agent-subagents.md` "Spike result 2026-11-29") into a real, deployable feature: any user signs in with their own Claude subscription in Agentry, and their agents can hand coding tasks to Claude Code running inside the chat's sandbox, with a proper helper card.

Repos: `~/code/dsh-agents-api` (most of it), `~/code/agentry-web` (settings + agent editor + card). Another session has uncommitted work in the API's delegation/history files: work in git worktrees on branch `feat/claude-code-helper`, never edit those working copies.

## 1. Sign in to Claude, per user (API + web)

- Flow like OpenMausBot's: Settings (Plugins → a "Coding agents" area or Connectors) shows **Sign in to Claude**. The API starts `claude setup-token` (a long-lived subscription token for unattended use) in a short-lived helper process with a pseudo-terminal, reads the sign-in URL it prints, and returns the URL to the web. The user signs in on Anthropic's page and pastes the code back; the API feeds it to the same process and captures the printed token. Verify the exact command and output against the installed CLI (`claude --help`, `claude setup-token --help`); fall back to `claude /login`-style code paste if setup-token differs.
- Where the helper process runs: inside a sandbox (the CLI is there) or on the API host if `@anthropic-ai/claude-code` is available as a dependency; pick the one that works without leaving login state behind (prefer a throwaway HOME).
- Store the token sealed per owner in `owner_secrets` (like the Composio key, `AGENTRY_SECRETS_KEY`), name `claude-code`; never returned, logged or put in session config; show only "Signed in · <date>" and **Sign out** (deletes it).
- Inject it only for Claude Code runs: the wrapper sets `CLAUDE_CODE_OAUTH_TOKEN` in the spawned process's env (not the sandbox's persistent env, not files). A login the user made inside the sandbox still works when no token is stored.

## 2. CLI in the sandbox

- If `claude` is missing in the sandbox at run time, install it once (`npm install -g @anthropic-ai/claude-code` with a pinned version, as the sandbox user with sudo) and say so in the card; the standard image has Node 24.
- Add the CLI to the built-in "Web and browser"? No: add a small built-in template preset "Coding agents" (standard image + the CLI) for people who want it pre-installed.

## 3. Productionize the spike wrapper (`src/sandbox/claude-code.ts`)

- Configurable executable (sandbox `claude` via login shell), the working-folder check done against the sandbox (not the host), env built for the sandbox side; keep the per-sandbox provider name.
- Timeout (default 20 min, config) and keep the sandbox awake while a run is active (no idle stop mid-run).
- Failures: a readable reason ("Claude Code is not signed in — sign in under Settings", "CLI missing and install failed: …", "timed out after 20 min") instead of stage + exit code only.
- Only in sandbox chats: local chats never get the tool.

## 4. Visible as a helper (API)

- External runs leave no child Session. Record a synthetic subagent per run: id from the `started subagent <uuid>` output, name "Claude Code", status running → completed/failed, started/ended times, the task (prompt), and the final answer as its single assistant item. Serve it from `GET /sessions/{id}/subagents` (and its items/turns) and emit `agent.session.subagent.created/updated/closed` live, so the web's helper card, Flow graph and Tasks list work unchanged.
- Fix the stuck `function_call` (`in_progress` forever): mark it completed when the run is accepted/finished.
- Persist the synthetic record (store table or the session's own log) so it survives an API restart.

## 5. Choose it per agent (API + web)

- "Can delegate to" gets a **Claude Code** entry (built-in, like Agentry) when the feature is on; selected → the agent's sandbox chats mount the Claude Code tool; not selected → no tool. Any mode includes it only when the owner is signed in or the setting says so; keep it simple: Any = includes Claude Code.
- Feature switch stays `AGENTRY_CLAUDE_CODE=1` for the deployment.

## Tests (minimal)

Token sealing/never-returned; env injection only for the run; synthetic subagent record (created → completed, served by /subagents, survives restart); failure messages; the editor option. Live check with the user's existing sandbox login (no setup-token run needed for the live check unless the flow can be tested without spending the user's sign-in: do not complete a real sign-in on the user's behalf).
