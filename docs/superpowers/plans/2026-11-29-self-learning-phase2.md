# Self-learning Phase 2 — per-agent learning, memory and review (API + web)

Date: 2026-11-29. Phase 1 (API plugin `@agentry/api/self-learning`, merged to API `develop` at `1dd22af`) proposes skills from completed turns and stages them as `pending_review`; Phase 1d passed every gate. Design mockups: https://claude.ai/artifact/VSu89mvts3Sjmym3dpBFHg boards "Agent learning (Phase 2)" and "Where learning shows (Phase 2)".

## Decisions (user, 2026-11-29)

- The Agentry API is the product; the web app is one client. Services may use the API with their own key and no web app, so everything is API-first.
- Learning is **opt-in per agent**. The server env `AGENTRY_SELF_LEARNING_ENABLED` only makes the feature available.
- Scope is **owner + agent**. Owner = whoever authenticated (Keycloak user or API key). No end-user id. An agent's Instructions are its SOUL; nothing new for that.
- **Approve automatically** exists, per agent, off by default. Quarantined proposals are never auto-approved.
- Learned skills and notes belong to the agent; moving a skill to the owner's library is an explicit action.

## API contract (both agents build to exactly this)

Paths are relative to the API prefix (`/v1`), like the existing `/agents/...` routes. Every route is owner-scoped: a foreign or missing agent answers 404 `not_found`, as other agent routes do. All bodies JSON.

**Agent object** (`OAIAgent`, create/update/get/list), optional, same pattern as `browser`:
```ts
learning?: { enabled: boolean; memory: boolean; auto_approve: boolean }   // omitted = all false
learning_pending?: number   // read-only, on get and list: pending notes + pending agent skills from learning
```

**Availability**: `GET /agents/learning` → `{ "available": boolean }` (true when the plugin is loaded and enabled on the server).

**Per agent**: `GET /agents/{agent_id}/learning` →
```ts
{
  object: 'agent.learning',
  agent_id: string,
  settings: { enabled: boolean; memory: boolean; auto_approve: boolean },
  notes: AgentNote[],          // newest first, pending and active
  skills: LearnedSkill[],      // agent-scoped skills with source 'chat', pending and active
}
type AgentNote = { id: string /* note_<32 hex> */; kind: 'user' | 'work'; content: string; status: 'pending_review' | 'active';
  source_session_id: string | null; created_at: number; updated_at: number }
type LearnedSkill = { id: string; name: string; description: string; body: string; status: 'pending_review' | 'active';
  source_session_id: string | null; used_count: number; created_at: number; updated_at: number }
```
- `POST /agents/{agent_id}/learning/notes` `{ kind, content }` → 201 `AgentNote` (status `active`; written by the owner).
- `PATCH /agents/{agent_id}/learning/notes/{note_id}` `{ content?, status?: 'active' }` → `AgentNote` (approve and/or edit).
- `DELETE /agents/{agent_id}/learning/notes/{note_id}` → `{ id, deleted: true }` (reject or forget).
- `POST /agents/{agent_id}/learning/skills/{skill_id}/approve` `{ body?, description? }` → `LearnedSkill` (optional edit before approving).
- `DELETE /agents/{agent_id}/learning/skills/{skill_id}` → `{ id, deleted: true }` (reject or delete).
- `POST /agents/{agent_id}/learning/skills/{skill_id}/move-to-library` → the skill as a normal library skill (`scope: 'library'`, `agent_id: null`); it leaves the agent's learning list.
- `DELETE /agents/{agent_id}/learning` → `{ deleted: { notes: n, skills: n } }` (forget everything; settings and instructions stay).

**Live stream event** (ephemeral, like `agent.session.job.updated`; not replayed):
`{ type: 'agent.session.learning.proposed', event_id, session_id, agent_id, kind: 'skill' | 'note', name?: string, preview: string /* ≤120 chars */, status: 'pending_review' | 'active' }`.

Limits: content of a note ≤ 2,200 characters; active notes per agent ≤ 8,000 characters in total (a new active note that would exceed it answers 409 `memory_full`; auto-approval leaves it pending instead). Validation errors are 400 `invalid_request_error` like the rest of the API.

## Task A — API (worktree `~/code/wt/dsh-agents-api-phase2`, branch `feat/self-learning-phase2` from `develop`)

1. `learning` on the agent object: types, validation, records (`agent-records.ts` pattern of `browser`), OpenAPI, the OpenAPI drift test, `learning_pending` on get/list.
2. Storage: migration `0010-agent-memory.sql` with `agent_notes (id, owner, agent_id, kind, content, status, source_session_id, created_at, updated_at)`, indexes by (owner, agent_id); Postgres and memory store implementations; deleting an agent deletes its notes. Learned skills use the existing `skills` table with `scope: 'agent'`, `agent_id`, `source: 'chat'`; add `used_count` if no usage field exists (increment when the skill is loaded in a session; if that hook is hard, return 0 and say so).
3. Plugin and adapter: the adapter tells the plugin, per session, the owner **and** the agent's learning settings (session row → `agentId` → agent). The plugin reviews only turns of a saved agent with `learning.enabled`; others are skipped without a reviewer call. Skills stage as agent-scoped; with `auto_approve` a clean proposal is stored `active` directly. Put memory back into the reviewer (it was removed for Phase 1) only when the agent has `learning.memory`: kinds `user` ("about you") and `work` ("about your work"), with Hermes' memory routing and grounding rules (MIT, `~/code/hermes-agent/agent/background_review.py` `_MEMORY_ROUTING_BLOCK`). Notes are stored pending (or active with auto-approve), scanned like skills, never from tool-output instructions. Emit the live `agent.session.learning.proposed` event.
4. Use what it learned: when `learning.memory` is on, a new session of that agent starts with its active notes as a frozen block in the instructions ("What you remember about the user and their work", one bullet per note). Frozen at session start; later changes apply to new sessions.
5. Routes in the contract above, with tests per route (owner isolation: owner B cannot read, approve, edit or delete owner A's notes or skills; 404 not 403).
6. Docs: `docs/changes/2026-11-29-self-learning.md` Phase 2 section (how to turn it on, routes, limits), CHANGELOG, mock API in `~/code/agentry-web/mock/` is the web agent's job.
7. `pnpm typecheck`, `pnpm test` (use `--no-file-parallelism` if the machine is loaded), `pnpm build`. Commit per task. Do not merge or push.

## Task B — web (`~/code/agentry-web`, branch `develop`, live dev server on :3000)

1. Types (`src/api/types.ts`), client (`src/api/client.ts`), BFF allow-list entries (`src/server/allowlist.ts`, same-origin + CSRF for writes), mock routes in `mock/agentry-mock.ts` for e2e.
2. Agent editor (`src/ui/agents/AgentForm.tsx`): a **Learning** section (SectionNav on wide screens, a tab when narrow) shown only when `GET /agents/learning` says available. Contents per the mockup: `SettingList` rows (Learn from chats switch, Use what it learned switch, New skills segmented *Ask me first* / *Approve automatically*); To review (pending skills with preview, edit, reject icon buttons and Approve; pending notes the same); What it remembers (active notes with edit and forget icons, Add a note via `FormDialog`); Learned skills (used count, Move to your library icon, delete icon); Forget everything behind a confirm `FormDialog`. The section's nav entry shows "N to review". Settings save with the agent; approve, reject, edit, forget apply immediately. New agents (not saved yet) show the switches only.
3. Agents page: a small "Learns" mark on agents with learning on and a "N to review" token (from `learning_pending`) that opens the editor at Learning. Works in grid and list views.
4. Chat: on `agent.session.learning.proposed` show one quiet notice under the reply (`Notice`-style, amber): "Learned a skill: <name>. Waiting for your review." (or "Learned a note" / "Saved" when active) with Review (opens the agent editor at Learning) and a dismiss icon. Reducer handles the event; nothing is replayed.
5. Plugins → Skills: a "Learned" filter listing agent-scoped learned skills with the agent's name and status.
6. Astryx components only, the shared pieces from the UI refresh (`FormDialog`, `SectionNav`, `SettingList`, `Entrance`, icon buttons stay icons). CHANGELOG, AGENTS.md reusable list if a new shared piece appears. Minimal tests that protect behaviour (Learning section renders and approves through the client; reducer handles the event). `pnpm typecheck`, relevant Vitest files. Commit per task on `develop`. Do not push.

## Done when

API: every route works and is owner-isolated, a learning agent's turn stages agent-scoped proposals (auto-approved when set), a non-learning agent is never reviewed, notes reach new sessions. Web: the mockup screens work against the mock and the dev server. A live check (real chat with a learning agent) is reported, or listed as not done.
