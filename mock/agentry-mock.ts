/**
 * Mock Agentry API for local development and the Playwright e2e (Task 8).
 *
 * Run: `pnpm mock:api` (port 4010, or `MOCK_PORT`), then start the web app with
 * `AGENTRY_WEB_AUTH=apikey AGENTRY_API_URL=http://localhost:4010`.
 *
 * In-memory implementation of the routes the web app's allow-list forwards
 * (`/v1/agents`, `/v1/agents/tools`, `/v1/agents/{id}`, `/v1/agents/projects`
 * create/list/get/update/archive/unarchive/delete, sessions create/list/
 * get/update/delete, events post, items, turns, subagents with their items and turns) plus the SSE stream
 * `GET /v1/agents/sessions/{id}/events?stream=true`. Wire shapes follow the
 * backend's `src/history/projector.ts` (frame order, deterministic `evt_<session>_<n>`
 * ids). Any `Authorization: Bearer agk_…` is accepted as owner `mock`; anything
 * else answers 401 `unauthenticated`.
 *
 * SSE replay: `Last-Event-ID: n` writes every frame with id > n, then continues
 * live (a non-numeric id replays everything). Without the header the stream
 * starts with one id-less status snapshot. Approval/question frames are id-less
 * (ephemeral) and never replayed, as in backend Task 6 (provisional).
 *
 * Like the real backend (recorded in `tests/fixtures/live/web-search.json`),
 * the stream carries status, turn, and assistant-message frames only. User
 * messages, reasoning, function calls and their outputs are saved to
 * `GET .../items` only (function calls stay `in_progress`; the output item
 * finishes them), and a saved assistant message repeats its step's reasoning in
 * front of its text. Message ids match between the stream and the items, so
 * the client's items-then-replay load (R14) collapses them.
 *
 * Scripted turns: the reply is chosen by keywords in the user's message
 * (case-insensitive, first match wins):
 *   - "fail" or "error"        → the turn fails: `turn.failed` with
 *                                 `Mock failure: the model is unavailable`, session status `failed`.
 *   - "approve" or "approval"  → a `delete_files` function call, then an approval
 *                                 (`kind: 'tool_approval'`, options approve/deny) and status
 *                                 `requires_action`. `approve` runs the tool and replies
 *                                 "Done. I deleted the files."; `deny` fails the tool and replies
 *                                 "Okay, I left the files alone.".
 *   - "question" or "ask"      → a user question (`kind: 'user_question'`, "Which color do you
 *                                 prefer?", options Red/Blue). `answer` with
 *                                 `{ selected: ['Red'] }` (or `custom`) replies "You picked Red.";
 *                                 `deny` replies "No problem, skipping the question.".
 *   - "slow"                   → streams about 60 words, one every 500 ms (~30 s): use it to
 *                                 test Stop (`agent.session.input.cancel` → `turn.cancelled`,
 *                                 notice "Stopped") and reconnect.
 *   - "web"                    → replays the recorded live turn (`tests/fixtures/live/web-search.json`):
 *                                 reasoning, `web_search` and `web_fetch` calls, and the streamed answer.
 *   - "tool"                   → a `search` function call that completes after 400 ms, then a reply.
 *   - "delegate" or "subagent" → a `subagent` call ("Research the question") that starts a child, and a
 *                                 reply. The child runs on after the turn: about 3 s, with a `glob` call,
 *                                 then a final message, all under `GET .../subagents/{id}/…` only.
 *   - anything else            → a reasoning summary and a short streamed Markdown reply.
 * A message sent while a turn runs is recorded as steering; the running script continues.
 *
 * Test hooks (no auth):
 *   - `POST /__mock/drop`  destroys every open SSE connection (the client must reconnect
 *                          with `Last-Event-ID`). Answers `{ dropped: n }`.
 *   - `POST /__mock/reset` forgets every session and Project, drops streams and clears room busy flags.
 *   - `POST /__mock/room-busy` with `{ id, busy }` holds or releases a room so queued lines can be tested.
 *   - `GET /health`.
 */
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type {
  BotDepartment,
  BotProfile,
  OAIAgent,
  OAIAgentSession,
  OAIApprovalAction,
  OAIEnvironmentConfig,
  OAIProject,
  OAISessionEvent,
  OAIFileContentPart,
  OAIMessageItem,
  OAISessionItem,
  OAISubagent,
  OAITurn,
  Room,
  RoomMessage,
  SessionStatus,
  StoredSessionItem,
} from '../src/api/types'

const PORT = Number(process.env.MOCK_PORT ?? 4010)
const DEFAULT_MODEL = 'mock-model'
const KEEPALIVE_MS = 15_000

type WireBody = OAISessionEvent extends infer E ? (E extends unknown ? Omit<E, 'event_id'> : never) : never
type Decision = { decision: 'approve' | 'deny' | 'answer'; payload?: unknown }

interface Frame {
  id: number
  event: OAISessionEvent
}

interface MockSession {
  id: string
  createdAt: number
  lastActiveAt: number
  status: SessionStatus
  error: string | null
  metadata: Record<string, string>
  agent: OAIAgent
  environment: OAIEnvironmentConfig
  projectId: string | null
  frames: Frame[]
  items: StoredSessionItem[]
  turns: OAITurn[]
  subagents: MockChild[]
  clients: Set<ServerResponse>
  seq: number
  turn?: { turn: OAITurn; abort: AbortController }
  pending?: { action: OAIApprovalAction; resolve: (d: Decision) => void }
}

interface MockChild {
  subagent: OAISubagent
  turns: OAITurn[]
  items: StoredSessionItem[]
}

class HttpError extends Error {
  status: number
  code: string
  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

const now = () => Math.floor(Date.now() / 1000)
const sessions = new Map<string, MockSession>()
const projects = new Map<string, OAIProject>()
let counter = 0
let projectCounter = 0

function agentConfig(id: string, model: string, name: string | null = null): OAIAgent {
  const at = now()
  return { id, object: 'agent', created_at: at, updated_at: at, name, instructions: null, model, metadata: {}, tools: [] }
}

const SAVED_AGENTS: OAIAgent[] = [
  agentConfig('agent_writer', 'mock-large', 'Writer'),
  agentConfig('agent_helper', 'mock-small', 'Helper'),
  agentConfig('agent_ada', 'mock-large', 'Ada'),
]

// ---------- bots and rooms ----------
// Two fixtures evolved from the saved agents and one group room, so the Bots UI can
// render real wire shapes. `/__mock/reset` deliberately keeps these roster fixtures.
const bots = new Map<string, BotProfile>()
const rooms = new Map<string, Room>()
const roomMessages = new Map<string, RoomMessage[]>()
let botCounter = 0
let roomCounter = 0
let messageCounter = 0

const isoNow = () => new Date().toISOString()
function fixtureBot(id: string, source: string | null, name: string, handle: string, greeting: string | null): BotProfile {
  const at = now() - 3600
  return {
    id, bot_id: id, object: 'bot', source_agent_id: source, name, description: null,
    handle, greeting, social_prompt: null, icon: 'sparkles', color: 'blue', presence: 'available', contact_scope: null, created_at: at, updated_at: at,
  }
}
bots.set('bot_ada', fixtureBot('bot_ada', 'agent_writer', 'Ada', 'ada', 'Hi, I’m Ada.'))
bots.set('bot_bob', fixtureBot('bot_bob', 'agent_helper', 'Bob', 'bob', null))
const fixtureRoom: Room = {
  id: 'room_ada', object: 'room', kind: 'dm', name: null,
  member_bot_ids: ['bot_ada'], busy: false, created_at: isoNow(), updated_at: isoNow(),
}
// The crowned Agentry bot and the department folders (departments never limit who a bot can ask).
const departments = new Map<string, BotDepartment>()
let departmentCounter = 0
bots.set('agentry_bot', { ...fixtureBot('agentry_bot', null, 'Agentry', 'agentry', 'Hi, I’m Agentry.'), crowned: true, department_id: null })
rooms.set(fixtureRoom.id, fixtureRoom)
roomMessages.set(fixtureRoom.id, [{
  id: 'msg_mock0', object: 'room.message', room_id: fixtureRoom.id, author: { kind: 'you' }, role: 'user',
  text: 'Hi — what are we working on?', session_id: null, created_at: isoNow(),
}])

/** Self-learning (Phase 2): per saved agent, notes and learned skills; the first saved agent starts with one of each pending. */
interface MockLearning { notes: Array<Record<string, unknown>>; skills: Array<Record<string, unknown>>; archived: Array<Record<string, unknown>>; versions: Map<string, Array<Record<string, unknown>>> }
const learnings = new Map<string, MockLearning>()
let learningCounter = 0
const hex32 = (n: number) => n.toString(16).padStart(32, '0')
function learningOf(agentId: string): MockLearning {
  let l = learnings.get(agentId)
  if (!l) {
    const at = now()
    const first = SAVED_AGENTS[0]?.id === agentId
    l = {
      notes: first ? [{ id: `note_${hex32(++learningCounter)}`, kind: 'user', content: 'You read newsletters on Friday afternoons.', status: 'pending_review', source_session_id: null, created_at: at, updated_at: at }] : [],
      skills: first ? [{ id: `skill_${hex32(++learningCounter)}`, name: 'inbox-triage', description: 'Sort new mail into Reply, Read later and Ignore.', body: '# Inbox triage\n\n1. Search unread mail.\n2. Sort it.', status: 'pending_review', source_session_id: null, used_count: 0, locked: false, pinned: false, lifecycle: 'active', last_used_at: null, created_at: at, updated_at: at }, { id: `skill_${hex32(++learningCounter)}`, name: 'weekly-report', description: 'Write the Friday status report.', body: '# Weekly report\n\n1. Collect the week\'s commits.\n2. Summarise them.\n3. Post it.', status: 'active', source_session_id: null, used_count: 3, pending_patch: { body: '# Weekly report\n\n1. Collect the week\'s commits and merged PRs.\n2. Summarise them.\n3. Post it in the team channel.', reason: 'You asked for merged PRs and the channel.', created_at: at }, locked: false, pinned: false, lifecycle: 'stale', last_used_at: at - 20 * 86400, created_at: at - 30 * 86400, updated_at: at - 3 * 86400 }] : [],
      archived: first ? [{ id: `skill_${hex32(++learningCounter)}`, name: 'old-standup', description: 'Standup notes from last quarter.', body: '# Standup', status: 'active', source_session_id: null, used_count: 1, locked: false, pinned: false, lifecycle: 'archived', last_used_at: at - 60 * 86400, created_at: at - 90 * 86400, updated_at: at - 40 * 86400 }] : [],
      versions: new Map(),
    }
    learnings.set(agentId, l)
  }
  return l
}

// ---------- session state and frames ----------

/** The session resource. Durable frames never carry approvals (they are ephemeral overlays). */
function resource(s: MockSession, withApprovals: boolean): OAIAgentSession {
  return {
    id: s.id,
    object: 'agent.session',
    created_at: s.createdAt,
    last_active_at: s.lastActiveAt,
    status: s.status,
    error: s.error,
    metadata: s.metadata,
    vault_ids: [],
    agent: s.agent,
    environment: s.environment,
    project_id: s.projectId,
    required_actions: withApprovals && s.pending ? [s.pending.action] : [],
    usage: null,
  }
}

function write(res: ServerResponse, frame: { id?: number; event: OAISessionEvent }): void {
  res.write(`${frame.id === undefined ? '' : `id: ${frame.id}\n`}data: ${JSON.stringify(frame.event)}\n\n`)
}

function emit(s: MockSession, body: WireBody): void {
  const id = s.frames.length + 1
  const frame: Frame = { id, event: { ...body, event_id: `evt_${s.id}_${id}` } as OAISessionEvent }
  s.frames.push(frame)
  s.lastActiveAt = now()
  for (const client of s.clients) write(client, frame)
}

/**
 * Saves a reasoning or tool item and streams it as an item frame, as the API does since 2026-11-26
 * (`item.added` for a tool call still waiting for its output, `item.done` otherwise). Assistant
 * messages keep their own delta frames and are saved with `s.items.push`.
 */
function saveItem(s: MockSession, item: OAISessionItem, state: 'added' | 'done' = 'done'): void {
  s.items.push(item)
  emit(s, { type: `agent.session.turn.item.${state}`, session_id: s.id, turn_id: (item as { turn_id?: string | null }).turn_id ?? null, item } as WireBody)
}

function emitEphemeral(s: MockSession, body: WireBody): void {
  const event = { ...body, event_id: `evt_${s.id}_e${Date.now()}` } as OAISessionEvent
  for (const client of s.clients) write(client, { event })
}

function statusFrame(status: SessionStatus): 'agent.session.idle' | 'agent.session.in_progress' | 'agent.session.requires_action' | 'agent.session.failed' {
  return `agent.session.${status}`
}

function setOverlay(s: MockSession): void {
  s.status = s.pending ? 'requires_action' : s.turn ? 'in_progress' : 'idle'
  emitEphemeral(s, { type: statusFrame(s.status), session: resource(s, true) })
}

/** User messages are saved only; the backend stream never carries them. */
function userMessage(s: MockSession, turnId: string, text: string, attached: OAIFileContentPart[] = []): void {
  s.seq += 1
  const content: OAIMessageItem['content'] = [...(text ? [{ type: 'input_text' as const, text }] : []), ...attached]
  s.items.push({ id: `item_msg_${s.seq}`, type: 'message', role: 'user', content, status: 'completed', turn_id: turnId })
}

/** What a rewind to before `itemId` takes: that item and everything after it. */
function takenFrom(s: MockSession, itemId: string): MockSession['items'] {
  const at = s.items.findIndex((item) => item.id === itemId && item.type === 'message' && item.role === 'user')
  if (at === -1) throw new HttpError(404, 'resource_not_found', `No message '${itemId}'`)
  return s.items.slice(at).filter((item) => !item.taken_back)
}

function takeBack(s: MockSession, itemId: string): void {
  if (s.turn) throw new HttpError(409, 'turn_running', 'The chat is still working')
  const taken = takenFrom(s, itemId)
  for (const item of taken) item.taken_back = true
  const turnIds = [...new Set(taken.flatMap((item) => ('turn_id' in item && item.turn_id !== null ? [item.turn_id] : [])))]
  for (const turn of s.turns) if (turnIds.includes(turn.id)) turn.taken_back = true
  emit(s, { type: 'agent.session.rewound', session_id: s.id, item_id: itemId, item_ids: taken.map((item) => item.id), turn_ids: turnIds } as WireBody)
}

// ---------- scripted turns ----------

function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(new Error('aborted'))
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    const onAbort = () => {
      clearTimeout(timer)
      reject(new Error('aborted'))
    }
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

/**
 * Streams an assistant message. Its `reasoning`, if any, is saved with it as
 * `item_reason_N` (items only), and the saved message repeats it in front of
 * the text, as the backend does.
 */
async function streamText(s: MockSession, turnId: string, chunks: string[], everyMs: number, signal: AbortSignal, reasoning?: string): Promise<void> {
  s.seq += 1
  const id = `item_msg_${s.seq}`
  const seq = s.seq
  const base = { session_id: s.id, turn_id: turnId }
  emit(s, { type: 'agent.session.turn.item.added', ...base, item: { id, type: 'message', role: 'assistant', content: [], status: 'in_progress', turn_id: turnId } })
  let text = ''
  try {
    for (const delta of chunks) {
      await wait(everyMs, signal)
      text += delta
      emit(s, { type: 'agent.session.turn.output_text.delta', item_id: id, output_index: 0, content_index: 0, ...base, delta })
    }
  } finally {
    // A cancelled reply is saved with the text streamed so far.
    const item: OAISessionItem = { id, type: 'message', role: 'assistant', content: [{ type: 'output_text', text }], status: 'completed', turn_id: turnId }
    if (reasoning) {
      saveItem(s, { id: `item_reason_${seq}`, type: 'reasoning', summary: [{ type: 'summary_text', text: reasoning }], status: 'completed', turn_id: turnId })
    }
    s.items.push({ ...item, content: [{ type: 'output_text', text: (reasoning ?? '') + text }] })
    emit(s, { type: 'agent.session.turn.output_text.done', item_id: id, output_index: 0, content_index: 0, ...base, text })
    emit(s, { type: 'agent.session.turn.item.done', ...base, item })
  }
}

const words = (text: string) => text.split(/(?<= )/)

async function functionCall(
  s: MockSession,
  turnId: string,
  name: string,
  args: Record<string, unknown>,
  run: () => Promise<{ output: string; failed?: boolean }>,
): Promise<void> {
  s.seq += 1
  const callId = `call_${s.seq}`
  const call: OAISessionItem = { id: `item_fn_${s.seq}`, type: 'function_call', name, call_id: callId, arguments: args, status: 'in_progress', turn_id: turnId }
  saveItem(s, call, 'added') // left `in_progress` in the saved log, as the backend does
  const { output, failed } = await run()
  s.seq += 1
  const out: OAISessionItem = {
    id: `item_fn_out_${s.seq}`,
    type: 'function_call_output',
    call_id: callId,
    output,
    status: failed ? 'failed' : 'completed',
    turn_id: turnId,
    ...(failed ? { error: output } : {}),
  }
  saveItem(s, out)
}

// ---------- the recorded live turn ----------

interface Recording {
  session_id: string
  frames: Array<{ id?: string; data: OAISessionEvent }>
  items: OAISessionItem[]
  turns: OAITurn[]
}

let recording: Recording | undefined
function loadRecording(): Recording {
  recording ??= JSON.parse(readFileSync(new URL('../tests/fixtures/live/web-search.json', import.meta.url), 'utf8')) as Recording
  return recording
}

/**
 * Replays the recorded turn in this session: its items are saved in log order
 * (a call stays running for a moment before its output), and each assistant
 * message's recorded frames are emitted with a short pause per delta. Ids are
 * shifted past this session's sequence; session and turn ids are swapped in.
 */
async function replayRecording(s: MockSession, turnId: string, signal: AbortSignal): Promise<void> {
  const rec = loadRecording()
  const recTurn = rec.turns[0]?.id ?? ''
  const offset = s.seq
  let top = 0
  const rewrite = <T>(value: T): T =>
    JSON.parse(
      JSON.stringify(value)
        .replaceAll(rec.session_id, s.id)
        .replaceAll(`"${recTurn}"`, `"${turnId}"`)
        .replace(/\b(item_(?:msg|reason|fn_out|fn)_)(\d+)\b/g, (_, prefix: string, n: string) => {
          top = Math.max(top, Number(n))
          return `${prefix}${Number(n) + offset}`
        }),
    ) as T
  const framesOf = (itemId: string) =>
    rec.frames.filter(({ data }) => ('item_id' in data && data.item_id === itemId) || ('item' in data && data.item.id === itemId))
  let reasoning: OAISessionItem | undefined
  for (const recorded of rec.items.slice(1)) {
    // The user message is already saved by startTurn.
    const item = rewrite(recorded)
    if (item.type === 'reasoning') {
      reasoning = item
    } else if (item.type === 'message') {
      for (const frame of framesOf(recorded.id)) {
        const { event_id: _id, ...body } = rewrite(frame.data)
        if (body.type === 'agent.session.turn.output_text.delta') await wait(60, signal)
        if (body.type === 'agent.session.turn.item.done') {
          // Saved when the step commits, together with its reasoning.
          if (reasoning) saveItem(s, reasoning)
          reasoning = undefined
          s.items.push(item)
        }
        emit(s, body as WireBody)
      }
    } else {
      saveItem(s, item, item.type === 'function_call' ? 'added' : 'done')
      await wait(item.type === 'function_call' ? 900 : 300, signal)
    }
  }
  s.seq = offset + top
}

function ask(s: MockSession, action: OAIApprovalAction, signal: AbortSignal): Promise<Decision> {
  return new Promise((resolve, reject) => {
    s.pending = {
      action,
      resolve: (d) => {
        s.pending = undefined
        setOverlay(s)
        resolve(d)
      },
    }
    setOverlay(s)
    signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true })
  })
}

async function script(s: MockSession, turnId: string, text: string, signal: AbortSignal): Promise<void> {
  const t = text.toLowerCase()
  if (t.includes('fail') || t.includes('error')) {
    await wait(300, signal)
    throw Object.assign(new Error('Mock failure: the model is unavailable'), { code: 'model_error' })
  }
  if (t.includes('approve') || t.includes('approval')) {
    let decision: Decision = { decision: 'deny' }
    await functionCall(s, turnId, 'delete_files', { path: '/tmp/mock' }, async () => {
      decision = await ask(s, {
        type: 'approval',
        id: `appr_${s.id}_${s.seq}`,
        kind: 'tool_approval',
        prompt: 'Allow delete_files to remove /tmp/mock?',
        options: ['approve', 'deny'],
        tool_name: 'delete_files',
        call_id: `call_${s.seq}`,
      }, signal)
      return decision.decision === 'approve' ? { output: 'Deleted 3 files.' } : { output: 'Denied by the user', failed: true }
    })
    const reply = decision.decision === 'approve' ? 'Done. I deleted the files.' : 'Okay, I left the files alone.'
    return streamText(s, turnId, words(reply), 40, signal)
  }
  if (t.includes('question') || t.includes('ask')) {
    const d = await ask(s, {
      type: 'approval',
      id: `appr_${s.id}_q${s.seq}`,
      kind: 'user_question',
      prompt: 'Which color do you prefer?',
      options: ['Red', 'Blue'],
      questions: [{ id: 'q1', question: 'Which color do you prefer?', options: [{ label: 'Red' }, { label: 'Blue' }] }],
    }, signal)
    const payload = (d.payload ?? {}) as { selected?: string[]; custom?: string; answers?: Array<{ selected?: string[]; custom?: string }> }
    const first = payload.answers?.[0] ?? payload
    const picked = first.custom || first.selected?.join(', ')
    const reply = d.decision === 'answer' && picked ? `You picked ${picked}.` : 'No problem, skipping the question.'
    return streamText(s, turnId, words(reply), 40, signal)
  }
  if (t.includes('slow')) {
    const long = Array.from({ length: 60 }, (_, i) => `word${i + 1} `)
    return streamText(s, turnId, long, 500, signal)
  }
  if (t.includes('web')) return replayRecording(s, turnId, signal)
  if (t.includes('tool')) {
    await functionCall(s, turnId, 'search', { query: text.slice(0, 40) }, async () => {
      await wait(400, signal)
      return { output: '3 results: alpha, beta, gamma' }
    })
    return streamText(s, turnId, words('I searched and found **3 results**: alpha, beta and gamma.'), 40, signal)
  }
  if (t.includes('delegate') || t.includes('subagent')) {
    const childId = randomUUID()
    await functionCall(s, turnId, 'subagent', { description: 'Research the question', prompt: `Research this: ${text}` }, async () => {
      void runChild(s, childId, text)
      return { output: `started subagent ${childId}` }
    })
    return streamText(s, turnId, words('I asked a researcher; it will report back.'), 40, signal)
  }
  const reasoning = 'The user sent a message; reply briefly with a little Markdown.'
  const reply = `Hello from the **mock** Agentry API.\n\nYou said: _${text.replace(/[_*`]/g, '')}_\n\n- streamed\n- in chunks\n\n\`\`\`ts\nconst ok = true\n\`\`\`\n`
  return streamText(s, turnId, words(reply), 40, signal, reasoning)
}

/**
 * A subagent, as the backend shows one: a child with its own turns and items
 * (each item carries `subagent_id`). Its items are not parent frames; like the API
 * (since 2026-11-26) the parent stream carries live-only `agent.session.subagent.*`
 * events for it. It outlives the parent turn that started it.
 */
async function runChild(s: MockSession, childId: string, text: string): Promise<void> {
  const never = new AbortController().signal
  const child: MockChild = {
    subagent: { id: childId, object: 'agent.session.subagent', session_id: childId, parent_session_id: s.id, status: 'active', created_at: now() },
    turns: [],
    items: [],
  }
  s.subagents.push(child)
  const live = (body: Record<string, unknown>) => emitEphemeral(s, body as WireBody)
  live({ type: 'agent.session.subagent.created', subagent: child.subagent })
  const turn: OAITurn = { ...newTurn(s), id: `turn_${randomUUID().replaceAll('-', '')}`, session_id: childId, subagent_id: childId }
  child.turns.push(turn)
  live({ type: 'agent.session.subagent.updated', subagent: child.subagent, turn })
  const add = (item: OAISessionItem) => {
    child.items.push({ ...item, subagent_id: childId })
    live({ type: item.type === 'function_call' && item.status === 'in_progress' ? 'agent.session.subagent.item.added' : 'agent.session.subagent.item.done', subagent_id: childId, item: { ...item, subagent_id: childId } })
  }
  add({ id: 'item_msg_1', type: 'message', role: 'user', content: [{ type: 'input_text', text: `Research this: ${text}` }], status: 'completed', turn_id: turn.id })
  await wait(800, never)
  add({ id: 'item_reason_2', type: 'reasoning', summary: [{ type: 'summary_text', text: 'Look for relevant files first.' }], status: 'completed', turn_id: turn.id })
  add({ id: 'item_msg_2', type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'Look for relevant files first.I will look around.' }], status: 'completed', turn_id: turn.id })
  add({ id: 'item_fn_3', type: 'function_call', name: 'glob', call_id: 'call_child_1', arguments: { pattern: '**/*.md' }, status: 'in_progress', turn_id: turn.id })
  await wait(1_000, never)
  add({ id: 'item_fn_out_4', type: 'function_call_output', call_id: 'call_child_1', output: 'README.md\nCHANGELOG.md', status: 'completed', turn_id: turn.id })
  await wait(1_000, never)
  add({ id: 'item_msg_5', type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'Found **2** Markdown files: README.md and CHANGELOG.md.' }], status: 'completed', turn_id: turn.id })
  turn.status = 'completed'
  turn.completed_at = now()
  child.subagent = { ...child.subagent, status: 'closed', closed_at: now() }
  live({ type: 'agent.session.subagent.updated', subagent: child.subagent, turn })
  live({ type: 'agent.session.subagent.closed', subagent: child.subagent })
}

function newTurn(s: MockSession): OAITurn {
  const at = now()
  s.seq += 1
  return {
    id: `turn_${s.seq}`,
    object: 'agent.session.turn',
    session_id: s.id,
    agent_id: s.agent.id,
    status: 'in_progress',
    created_at: at,
    started_at: at,
    completed_at: null,
    subagent_id: null,
    error: null,
    usage: null,
  }
}

function startTurn(s: MockSession, text: string, attached: OAIFileContentPart[] = []): void {
  const turn = newTurn(s)
  const abort = new AbortController()
  s.turns.push(turn)
  s.turn = { turn, abort }
  s.status = 'in_progress'
  s.error = null
  emit(s, { type: 'agent.session.in_progress', session: resource(s, false) })
  emit(s, { type: 'agent.session.turn.created', session_id: s.id, turn: { ...turn } })
  emit(s, { type: 'agent.session.turn.in_progress', session_id: s.id, turn: { ...turn } })
  userMessage(s, turn.id, text, attached)

  script(s, turn.id, text, abort.signal).then(
    () => endTurn(s, turn, 'completed'),
    (error: Error & { code?: string }) =>
      abort.signal.aborted
        ? endTurn(s, turn, 'cancelled')
        : endTurn(s, turn, 'failed', { code: error.code ?? 'mock_error', message: error.message }),
  )
}

function endTurn(s: MockSession, turn: OAITurn, status: 'completed' | 'failed' | 'cancelled', error: OAITurn['error'] = null): void {
  if (s.turn?.turn !== turn) return
  turn.status = status
  turn.completed_at = now()
  turn.error = error
  s.turn = undefined
  s.pending = undefined
  emit(s, { type: `agent.session.turn.${status}`, session_id: s.id, turn_id: turn.id, turn: { ...turn } })
  s.status = status === 'failed' ? 'failed' : 'idle'
  s.error = error?.message ?? null
  emit(s, { type: 'agent.session.idle', session: resource(s, false) })
}

function cancelTurn(s: MockSession): void {
  if (!s.turn) return
  if (s.pending) {
    s.pending = undefined
    setOverlay(s)
  }
  s.turn.abort.abort()
}

// ---------- HTTP ----------

const PNG_1X1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')
const MOCK_PDF = Buffer.from('%PDF-1.1\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 100]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n')

/** Sample artifacts for the Artifacts page, newest first. */
const ARTIFACTS: Array<{ meta: Record<string, unknown>; body: Buffer }> = [
  ['art_png', 'chart.png', '/workspace/chart.png', 'image/png', PNG_1X1],
  ['art_docx', 'report.docx', '/workspace/report.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', Buffer.from('PK mock docx')],
  ['art_xlsx', 'budget.xlsx', '/workspace/budget.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', Buffer.from('PK mock xlsx')],
  ['art_pdf', 'summary.pdf', '/workspace/summary.pdf', 'application/pdf', MOCK_PDF],
  ['art_md', 'notes.md', '/workspace/notes.md', 'text/markdown', Buffer.from('# Notes\n\n- first\n- second\n')],
].map(([id, name, path, mime, body], i) => ({
  meta: {
    id,
    name,
    path,
    mime_type: mime,
    size: (body as Buffer).length,
    session_id: 'sesn_mock',
    session_title: 'Quarterly planning',
    created_at: new Date(Date.UTC(2026, 10, 10 - i, 9)).toISOString(),
    updated_at: new Date(Date.UTC(2026, 10, 10 - i, 9)).toISOString(),
    content_url: `/v1/agents/artifacts/${id}/content`,
  },
  body: body as Buffer,
}))

function send(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' })
  res.end(JSON.stringify(body))
}

function list<T extends { id: string }>(rows: T[], url: URL): { object: 'list'; data: T[]; first_id: string | null; last_id: string | null; has_more: boolean } {
  const limit = Math.max(1, Math.min(100, Number(url.searchParams.get('limit') ?? 20) || 20))
  const after = url.searchParams.get('after')
  // Sessions filter before paging, as Agentry does: an empty `project_id` means Unfiled.
  const projectId = url.searchParams.get('project_id')
  const metadata = [...url.searchParams.entries()].filter(([key]) => key.startsWith('metadata[') && key.endsWith(']'))
  // As Agentry does: room sessions are listed only when asked for by room or bot.
  if (url.pathname.endsWith('/agents/sessions') && !url.searchParams.has('metadata[room_id]') && !url.searchParams.has('metadata[bot_id]')) {
    rows = rows.filter((row) => (row as T & { metadata?: Record<string, string> }).metadata?.room_id === undefined)
  }
  if (projectId !== null || metadata.length > 0) {
    rows = rows.filter((row) => {
      const r = row as T & { project_id?: string | null; metadata?: Record<string, string> }
      if (projectId !== null && (projectId ? r.project_id !== projectId : r.project_id)) return false
      return metadata.every(([key, value]) => r.metadata?.[key.slice(9, -1)] === value)
    })
  }
  if (url.searchParams.get('order') === 'desc') rows = rows.slice().reverse()
  const start = after ? rows.findIndex((r) => r.id === after) + 1 : 0
  const data = rows.slice(start, start + limit)
  return { object: 'list', data, first_id: data[0]?.id ?? null, last_id: data.at(-1)?.id ?? null, has_more: start + limit < rows.length }
}

/** Computer use settings (desktop app): the apps decided on, and the real mouse and keyboard. */
const screenApps = new Map([
  ['a'.repeat(64), { id: 'a'.repeat(64), name: 'Notepad', state: 'allowed', icon: null }],
  ['b'.repeat(64), { id: 'b'.repeat(64), name: 'Mail', state: 'refused', icon: null }],
])
let screenInput = false

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = []
  for await (const chunk of req) chunks.push(chunk as Buffer)
  if (chunks.length === 0) return {}
  try {
    const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {}
  } catch {
    throw new HttpError(400, 'invalid_json', 'Request body is not valid JSON')
  }
}

function inputText(input: unknown): string {
  if (typeof input === 'string') return input
  if (!Array.isArray(input)) return ''
  return input
    .flatMap((m: { content?: Array<{ text?: string }> }) => (m.content ?? []).map((c) => c.text ?? ''))
    .join('')
}

// ---------- staged files ----------

interface StagedFile {
  meta: { id: string; object: 'file'; bytes: number; created_at: number; filename: string; purpose: 'user_data'; media_type: string; status: 'staged' | 'attached' }
  body: Buffer
}
const files = new Map<string, StagedFile>()
const MOCK_MAX_FILE = 25 * 1024 * 1024

async function readBody(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = []
  for await (const chunk of req) chunks.push(chunk as Buffer)
  return Buffer.concat(chunks)
}

/** Stages the single `file` part of a multipart body (enough of RFC 7578 for the web app's uploads). */
function stageFile(contentType: string, raw: Buffer): StagedFile {
  const boundary = /boundary=(?:"([^"]+)"|([^;]+))/.exec(contentType)
  if (!boundary) throw new HttpError(400, 'invalid_file', 'Not a multipart body')
  const delimiter = Buffer.from(`--${boundary[1] ?? boundary[2]}`)
  for (let at = raw.indexOf(delimiter); at !== -1; at = raw.indexOf(delimiter, at + delimiter.length)) {
    const headEnd = raw.indexOf('\r\n\r\n', at)
    if (headEnd === -1) break
    const name = /filename="([^"]*)"/.exec(raw.subarray(at, headEnd).toString('utf8'))
    if (!name) continue
    const end = raw.indexOf(delimiter, headEnd)
    const body = raw.subarray(headEnd + 4, end === -1 ? raw.length : end - 2)
    if (body.length === 0) throw new HttpError(400, 'invalid_file', 'The file is empty')
    if (body.length > MOCK_MAX_FILE) throw new HttpError(413, 'file_too_large', 'The file is over 25 MiB')
    const filename = name[1].split(/[\\/]/).pop() || 'file'
    const id = `file_mock${files.size + 1}_${randomUUID().slice(0, 6)}`
    const mediaType = contentTypeFor(filename)
    return { meta: { id, object: 'file', bytes: body.length, created_at: now(), filename, purpose: 'user_data', media_type: mediaType, status: 'staged' }, body: Buffer.from(body) }
  }
  throw new HttpError(400, 'invalid_file', 'No file part')
}

function contentTypeFor(filename: string): string {
  const ext = filename.slice(filename.lastIndexOf('.') + 1).toLowerCase()
  return ({ png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', pdf: 'application/pdf', txt: 'text/plain', md: 'text/plain', csv: 'text/csv' } as Record<string, string>)[ext] ?? 'application/octet-stream'
}

/** `input_image` / `input_file` parts of a message input, resolved against the staged files (each used once). */
function attachedParts(input: unknown): OAIFileContentPart[] {
  if (!Array.isArray(input)) return []
  const out: OAIFileContentPart[] = []
  for (const message of input as Array<{ content?: Array<{ type?: string; file_id?: string }> }>) {
    for (const part of message.content ?? []) {
      if (part.type !== 'input_image' && part.type !== 'input_file') continue
      const file = part.file_id ? files.get(part.file_id) : undefined
      if (!file) throw new HttpError(404, 'file_not_found', `No file '${String(part.file_id)}'`)
      if (file.meta.status === 'attached') throw new HttpError(400, 'duplicate_file_id', 'A file may be used once')
      file.meta.status = 'attached'
      out.push({ type: part.type, file_id: file.meta.id, filename: file.meta.filename, bytes: file.meta.bytes, media_type: file.meta.media_type })
    }
  }
  if (out.length > 10) throw new HttpError(400, 'too_many_files', 'At most 10 files per message')
  return out
}

function getSession(id: string): MockSession {
  const s = sessions.get(id)
  if (!s) throw new HttpError(404, 'resource_not_found', `No session found with id '${id}'`)
  return s
}

function openStream(req: IncomingMessage, res: ServerResponse, s: MockSession): void {
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' })
  res.flushHeaders()
  const header = req.headers['last-event-id']
  const last = Array.isArray(header) ? header[0] : header
  if (last === undefined) {
    write(res, { event: { type: statusFrame(s.status), event_id: `evt_${s.id}_snapshot`, session: resource(s, true) } as OAISessionEvent })
  } else {
    const after = /^\d+$/.test(last) ? Number(last) : 0
    for (const frame of s.frames) if (frame.id > after) write(res, frame)
  }
  s.clients.add(res)
  const ping = setInterval(() => res.write(': ping\n\n'), KEEPALIVE_MS)
  res.on('close', () => {
    clearInterval(ping)
    s.clients.delete(res)
  })
}

function createSession(body: Record<string, unknown>): MockSession {
  const project = typeof body.project_id === 'string' ? projects.get(body.project_id) : undefined
  if (typeof body.project_id === 'string' && !project) throw new HttpError(404, 'resource_not_found', `No project found with id '${body.project_id}'`)
  if (project?.status === 'archived') throw new HttpError(409, 'project_archived', 'The project is archived')
  const agentBody = (body.agent ?? {}) as { model?: unknown }
  const agentId = typeof body.agent_id === 'string' ? body.agent_id : project?.agent_id
  // The maker is an internal agent: sessions can start on it, but it is not in the saved-agent roster.
  const maker = agentId === 'maker'
  const saved = maker
    ? agentConfig('maker', typeof agentBody.model === 'string' && agentBody.model ? agentBody.model : 'mock-model', 'Maker')
    : typeof agentId === 'string' ? SAVED_AGENTS.find((a) => a.id === agentId) : undefined
  if (typeof agentId === 'string' && !saved) throw new HttpError(404, 'resource_not_found', `No agent found with id '${agentId}'`)
  const model = typeof agentBody.model === 'string' && agentBody.model ? agentBody.model : saved?.model
  if (!model) throw new HttpError(400, 'invalid_request_error', 'agent.model is required when agent_id is omitted')
  counter += 1
  const id = `sess_mock${counter}`
  const at = now()
  const s: MockSession = {
    id,
    createdAt: at,
    lastActiveAt: at,
    status: 'idle',
    error: null,
    metadata: (body.metadata as Record<string, string> | undefined) ?? {},
    agent: { ...(saved ?? agentConfig(`agent_${id}`, model)), model },
    environment: (body.environment as OAIEnvironmentConfig | undefined) ?? project?.environment ?? { type: 'local' },
    projectId: project?.id ?? null,
    frames: [],
    items: [],
    turns: [],
    subagents: [],
    clients: new Set(),
    seq: 0,
  }
  sessions.set(id, s)
  emit(s, { type: 'agent.session.created', session: resource(s, false) })
  const text = inputText(body.input)
  // The maker's evolution prompt carries the ticked steps; mirror the start-a-chat step in the mock.
  if (maker && text.includes('open its chat')) {
    const evolved = [...bots.values()].at(-1)
    if (evolved !== undefined) {
      const roomId = `room_mock${++roomCounter}`
      const room: Room = {
        id: roomId, object: 'room', kind: 'dm',
        name: null,
        member_bot_ids: [evolved.id],
        busy: false, created_at: isoNow(), updated_at: isoNow(),
      }
      rooms.set(roomId, room)
      roomMessages.set(roomId, [])
    }
  }
  const attached = attachedParts(body.input)
  if (text || attached.length > 0) startTurn(s, text, attached)
  return s
}

function postEvents(s: MockSession, body: Record<string, unknown>): void {
  const events = Array.isArray(body.events) ? (body.events as Array<Record<string, unknown>>) : []
  if (events.length === 0) throw new HttpError(400, 'invalid_request_error', 'events must be a non-empty array')
  for (const event of events) {
    switch (event.type) {
      case 'agent.session.input.message': {
        const text = inputText(event.input)
        const attached = attachedParts(event.input)
        if (!text && attached.length === 0) throw new HttpError(400, 'invalid_request_error', 'message input is empty')
        const rewind = event.rewind as { item_id?: string } | undefined
        if (rewind?.item_id !== undefined) takeBack(s, rewind.item_id)
        if (s.turn) userMessage(s, s.turn.turn.id, text, attached)
        else startTurn(s, text, attached)
        break
      }
      case 'agent.session.input.cancel':
        cancelTurn(s)
        break
      case 'agent.session.input.approval_response': {
        if (!s.pending || s.pending.action.id !== event.id) throw new HttpError(404, 'approval_not_found', `No pending approval '${String(event.id)}'`)
        const decision = event.decision
        if (decision !== 'approve' && decision !== 'deny' && decision !== 'answer') {
          throw new HttpError(400, 'invalid_approval_response', 'decision must be approve, deny or answer')
        }
        const question = s.pending.action.kind === 'user_question'
        if ((decision === 'answer') !== question && !(question && decision === 'deny')) {
          throw new HttpError(400, 'decision_not_applicable', `decision '${decision}' does not apply to this action`)
        }
        s.pending.resolve({ decision, payload: event.payload })
        break
      }
      default:
        throw new HttpError(400, 'invalid_request_error', `Unsupported input event type '${String(event.type)}'`)
    }
  }
}

const MOCK_COMMANDS = [
  { name: 'compact', description: 'Compact the conversation history', accepts_attachments: false },
  { name: 'feedback', description: 'Send feedback about this chat', input_hint: 'what happened', accepts_attachments: false },
  { name: 'goal', description: 'Set or show the session goal', input_hint: 'objective, clear, pause or resume', accepts_attachments: false },
]

/** Runs a scripted slash command: `/compact` and `/goal` succeed, `/feedback` without text is a usage error. */
function runCommand(s: MockSession, name: string, input: string): Record<string, unknown> {
  if (!MOCK_COMMANDS.some((c) => c.name === name)) throw new HttpError(404, 'command_not_found', `Command "${name}" not found`)
  if (s.status === 'in_progress' || s.status === 'requires_action') {
    throw new HttpError(409, 'session_busy', 'The session is busy: wait for the current turn or command to finish')
  }
  const ok = !(name === 'feedback' && !input.trim())
  const text = name === 'compact' ? 'Compacted the conversation.' : name === 'goal' ? (input.trim() ? `Goal set: ${input.trim()}` : 'No goal is set.') : ok ? 'Thanks for the feedback.' : 'Usage: /feedback <text>'
  s.seq += 1
  const item = {
    id: `item_cmd_${s.seq}`,
    type: 'slash_command' as const,
    command_id: `cmd_${s.seq}`,
    name,
    ...(input.trim() ? { args: input.trim() } : {}),
    status: ok ? ('completed' as const) : ('failed' as const),
    text,
    turn_id: null,
  }
  s.items.push(item)
  emit(s, { type: 'agent.session.item.done', session_id: s.id, turn_id: null, item } as WireBody)
  return { command_id: item.command_id, name, status: ok ? 'success' : 'error', text, item }
}

/** Installed skills (library), for the Plugins page journey. Uploads are not unzipped: the name is the file name. */
interface MockSkill { id: string; object: 'agent.skill'; scope: 'library'; agent_id: null; name: string; description: string; source: 'upload' | 'editor'; origin: null; content_hash: string; has_scripts: boolean; status: 'pending_review' | 'active'; created_at: number; updated_at: number; used_by: string[] }
const installedSkills = new Map<string, MockSkill>()
const BUILTIN_SKILLS = [
  { name: 'review', description: 'Review the open diff', source: 'builtin', kind: 'builtin', enabled: true },
  { name: 'plan', description: 'Write a plan before changing code', source: 'builtin', kind: 'builtin', enabled: true },
  { name: 'summarize', description: 'Summarize a long document', source: 'bundled', kind: 'bundled', enabled: true },
]

function mockSkill(name: string, source: MockSkill['source'], status: MockSkill['status']): MockSkill {
  const id = `skill_${randomUUID().replaceAll('-', '')}`
  const now = Math.floor(Date.now() / 1000)
  return { id, object: 'agent.skill', scope: 'library', agent_id: null, name, description: `${name} skill`, source, origin: null, content_hash: 'mock', has_scripts: source === 'upload', status, created_at: now, updated_at: now, used_by: [] }
}

async function routeSkills(req: IncomingMessage, res: ServerResponse, method: string, parts: string[]): Promise<boolean> {
  const [, , c, d] = parts
  if (parts.length === 3 && c === 'installed' && method === 'GET') { send(res, 200, { object: 'list', data: [...installedSkills.values()] }); return true }
  if (parts.length === 2 && method === 'POST') {
    const type = req.headers['content-type'] ?? ''
    if (type.startsWith('multipart/form-data')) {
      const raw = await readBody(req)
      const filename = /filename="([^"]+)"/.exec(raw.toString('latin1'))?.[1] ?? 'skill.zip'
      const skill = mockSkill(filename.replace(/\.zip$/i, '').toLowerCase(), 'upload', 'pending_review')
      installedSkills.set(skill.id, skill)
      send(res, 201, skill)
      return true
    }
    const body = await readJson(req)
    const skill = mockSkill(String(body.name ?? 'skill'), 'editor', 'active')
    installedSkills.set(skill.id, skill)
    send(res, 201, skill)
    return true
  }
  const skill = c ? installedSkills.get(c) : undefined
  if (!skill) return false
  if (parts.length === 3 && method === 'GET') { send(res, 200, { skill, files: [{ path: 'SKILL.md', bytes: 64 }, { path: 'scripts/run.sh', bytes: 12 }], skill_md: `---\nname: ${skill.name}\n---\nDo ${skill.name}.` }); return true }
  if (parts.length === 4 && d === 'activate' && method === 'POST') { skill.status = 'active'; send(res, 200, skill); return true }
  if (parts.length === 3 && method === 'DELETE') { installedSkills.delete(skill.id); send(res, 200, { id: skill.id, object: 'agent.skill.deleted', deleted: true }); return true }
  return false
}

/** A readable handle derived from a bot's name, like the gateway's profile service. */
function handleFrom(name: string, fallback: string): string {
  const base = name.toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '')
  return base === '' ? fallback : base
}

/** Mock bot departments: create, rename, delete (its bots move to none). */
async function routeDepartments(req: IncomingMessage, res: ServerResponse, method: string, parts: string[]): Promise<boolean> {
  if (parts.length === 1 && method === 'GET') {
    return send(res, 200, { object: 'list', data: [...departments.values()].sort((a, b) => a.position - b.position) }), true
  }
  if (parts.length === 1 && method === 'POST') {
    const body = await readJson(req)
    const name = typeof body.name === 'string' ? body.name.trim() : ''
    if (!name) throw new HttpError(400, 'invalid_request_error', 'name must not be empty')
    if ([...departments.values()].some((row) => row.name.toLowerCase() === name.toLowerCase())) throw new HttpError(400, 'invalid_request_error', `a department named "${name}" already exists`)
    const id = `dept_${String(++departmentCounter).padStart(32, '0')}`
    const row: BotDepartment = { id, object: 'bot_department', name, position: departmentCounter, created_at: now(), updated_at: now() }
    departments.set(id, row)
    return send(res, 200, row), true
  }
  const row = parts[1] ? departments.get(parts[1]) : undefined
  if (row === undefined) throw new HttpError(404, 'resource_not_found', `No department with id '${String(parts[1])}'`)
  if (parts.length === 2 && method === 'POST') {
    const body = await readJson(req)
    const name = typeof body.name === 'string' ? body.name.trim() : ''
    if (!name) throw new HttpError(400, 'invalid_request_error', 'name must not be empty')
    const next = { ...row, name, updated_at: now() }
    departments.set(row.id, next)
    return send(res, 200, next), true
  }
  if (parts.length === 2 && method === 'DELETE') {
    let moved = 0
    for (const [botId, bot] of bots) if (bot.department_id === row.id) { bots.set(botId, { ...bot, department_id: null }); moved++ }
    departments.delete(row.id)
    return send(res, 200, { id: row.id, object: 'bot_department.deleted', deleted: true, moved }), true
  }
  return false
}

/** Mock bot CRUD: `POST /bots/{id}/update` is a POST, as on the gateway. */
async function routeBots(req: IncomingMessage, res: ServerResponse, method: string, parts: string[]): Promise<boolean> {
  if (parts.length === 1 && method === 'GET') {
    return send(res, 200, { object: 'list', data: [...bots.values()].sort((a, b) => Number(b.crowned === true) - Number(a.crowned === true)) }), true
  }
  if (parts.length === 1 && method === 'POST') {
    const body = await readJson(req)
    const source = typeof body.source_agent_id === 'string' ? body.source_agent_id : ''
    if (!source) throw new HttpError(400, 'invalid_request_error', 'source_agent_id is required')
    const sourceAgent = SAVED_AGENTS.find((agent) => agent.id === source)
    if (!sourceAgent) throw new HttpError(404, 'resource_not_found', `No agent with id '${source}'`)
    const id = `bot_mock${++botCounter}`
    const at = now()
    const bot: BotProfile = {
      id, bot_id: id, object: 'bot', source_agent_id: source,
      name: typeof body.name === 'string' && body.name ? body.name : (sourceAgent.name ?? source),
      description: null,
      handle: typeof body.handle === 'string' && body.handle
        ? body.handle
        : handleFrom(typeof body.name === 'string' ? body.name : '', id),
      greeting: typeof body.greeting === 'string' ? body.greeting : null,
      social_prompt: typeof body.social_prompt === 'string' ? body.social_prompt : null,
      icon: 'sparkles', color: 'blue', presence: 'available', contact_scope: null, created_at: at, updated_at: at,
    }
    bots.set(id, bot)
    send(res, 200, bot)
    return true
  }
  const id = parts[1]
  const bot = id ? bots.get(id) : undefined
  if (bot === undefined) throw new HttpError(404, 'resource_not_found', `No bot with id '${String(id)}'`)
  if (parts.length === 2 && method === 'GET') {
    send(res, 200, bot)
    return true
  }
  if (parts.length === 2 && method === 'DELETE') {
    if (bot.crowned === true) throw new HttpError(400, 'invalid_request_error', 'Agentry cannot be deleted')
    bots.delete(id)
    send(res, 200, { id, object: 'bot.deleted', deleted: true })
    return true
  }
  if (parts.length === 3 && parts[2] === 'update' && method === 'POST') {
    const body = await readJson(req)
    const next = { ...bot } as unknown as Record<string, unknown>
    if (bot.crowned === true && Object.keys(body).some((key) => key !== 'presence')) throw new HttpError(400, 'invalid_request_error', 'Agentry is managed by Agentry: only its presence can be changed')
    for (const key of ['name', 'handle', 'greeting', 'social_prompt', 'icon', 'color', 'presence', 'contact_scope', 'environment_id', 'department_id', 'mascot_body', 'mascot_face']) {
      if (key in body) next[key] = body[key]
    }
    next['updated_at'] = now()
    const saved = next as unknown as BotProfile
    bots.set(id, saved)
    send(res, 200, saved)
    return true
  }
  return false
}

/** Mock rooms: transcript, mentions, handoff and one short synchronous answer per routed turn. */
async function routeRooms(req: IncomingMessage, res: ServerResponse, method: string, parts: string[]): Promise<boolean> {
  if (parts.length === 1 && method === 'GET') {
    return send(res, 200, { object: 'list', data: [...rooms.values()] }), true
  }
  if (parts.length === 1 && method === 'POST') {
    const body = await readJson(req)
    const members = Array.isArray(body.member_bot_ids) ? body.member_bot_ids.filter((id): id is string => typeof id === 'string') : []
    if (members.length === 0) throw new HttpError(400, 'invalid_request_error', 'member_bot_ids must include at least one bot')
    for (const member of members) {
      if (!bots.has(member)) throw new HttpError(400, 'invalid_request_error', `No bot with id '${member}'`)
    }
    const id = `room_mock${++roomCounter}`
    const at = isoNow()
    const room: Room = {
      id, object: 'room', kind: 'dm',
      name: typeof body.name === 'string' ? body.name : null,
      member_bot_ids: members, busy: false, created_at: at, updated_at: at,
    }
    rooms.set(id, room)
    roomMessages.set(id, [])
    send(res, 200, room)
    return true
  }
  const id = parts[1]
  const room = id ? rooms.get(id) : undefined
  if (room === undefined) throw new HttpError(404, 'resource_not_found', `No room with id '${String(id)}'`)
  if (parts.length === 2 && method === 'GET') {
    send(res, 200, room)
    return true
  }
  if (parts.length === 3 && parts[2] === 'messages' && method === 'GET') {
    send(res, 200, { object: 'list', data: roomMessages.get(id) ?? [] })
    return true
  }
  if (parts.length === 3 && parts[2] === 'messages' && method === 'POST') {
    const body = await readJson(req)
    if (typeof body.text !== 'string') throw new HttpError(400, 'invalid_request_error', 'text is required')
    const message: RoomMessage = {
      id: `msg_mock${++messageCounter}`, object: 'room.message', room_id: id, author: { kind: 'you' },
      role: 'user', text: body.text, session_id: null, created_at: isoNow(), ...(room.busy ? { queued: true } : {}),
    }
    roomMessages.get(id)?.push(message)
    const text = body.text.toLowerCase()
    const responders = room.member_bot_ids.slice(0, 1)
    rooms.set(id, { ...room, updated_at: isoNow() })
    if (!room.busy && responders.length > 0) {
      const name = bots.get(responders[0] ?? '')?.name ?? 'Bot'
      roomMessages.get(id)?.push({
        id: `msg_mock${++messageCounter}`, object: 'room.message', room_id: id,
        author: { kind: 'bot', bot_id: responders[0] ?? '' }, role: 'assistant',
        text: text.includes('summarize') ? `${name} summarized this.` : `${name} took it from here.`,
        session_id: null, created_at: isoNow(),
      })
    }
    send(res, 200, { responders: room.busy ? [] : responders, queued: room.busy, ambiguous: false, message })
    return true
  }
  if (parts.length === 5 && parts[4] === 'send_now' && method === 'POST') {
    roomMessages.set(id, (roomMessages.get(id) ?? []).map((line) => (line.id === parts[3] ? { ...line, queued: false } : line)))
    send(res, 200, { id: parts[3], object: 'room.message.sent', sent: room.busy })
    return true
  }
  if (parts.length === 3 && parts[2] === 'stop' && method === 'POST') {
    const next = { ...room, busy: false, updated_at: isoNow() }
    rooms.set(id, next)
    send(res, 200, { id, object: 'room.stopped', stopped: true, queued: 0, room: next })
    return true
  }
  return false
}

/** Storage and monitoring (Settings): canned numbers, settings held in memory. */
const autoDelete: { chat_days: number | null; run_days: number | null } = { chat_days: null, run_days: null }
let leftovers = { bytes: 876 * 1024 * 1024, count: 58 }
let logSettings = { level: 'info', keep_days: 14, max_mb: 100 }
let tracing = { enabled: false, url: '', header_names: [] as string[], include_text: false, last_sent_at: null as number | null, last_error: null as string | null }
let metricsOn = false
let logLines = [
  { level: 'error', source: 'agents-api', text: 'Turn failed: the model provider answered 529 (overloaded).\n    at runTurn (turns.ts:214)\n    at async dispatch (dispatch.ts:88)\n    at async Server.handle (server.ts:41)\n    at async processTicksAndRejections (task_queues:95)\n    at async retry (retry.ts:12)' },
  { level: 'warn', source: 'sandbox', text: 'Sandbox env_8c1 took 14 s to start' },
  { level: 'info', source: 'agents-api', text: 'Session sesn_mock created' },
  { level: 'info', source: 'sweep', text: 'Auto-delete: nothing to do' },
].map((line, i) => ({ id: `log_${i}`, at_ms: Date.now() - (i + 1) * 90_000, ...line }))

async function routeOperations(req: IncomingMessage, res: ServerResponse, method: string, parts: string[], url: URL): Promise<boolean> {
  const path = parts.slice(1).join('/')
  const seconds = Math.floor(Date.now() / 1000)
  const reply = (body: unknown) => {
    send(res, 200, body)
    return true
  }
  if (path === 'me' && method === 'GET') return reply({ object: 'owner', id: 'owner_mock', is_admin: false, can_manage_machines: false, can_monitor: true })
  if (path === 'storage' && method === 'GET') {
    const chats = [...sessions.values()].slice(0, 6).map((s, i) => ({ session_id: resource(s, true).id, title: resource(s, true).metadata?.title ?? 'New chat', bytes: (420 - i * 60) * 1024 * 1024 }))
    return reply({
      object: 'storage',
      measured_at: seconds - 180,
      measuring: false,
      parts: [
        { id: 'folders', bytes: 2_900_000_000, count: 41 },
        { id: 'history', bytes: 640_000_000, count: 63 },
        { id: 'files', bytes: 210_000_000, count: 27 },
      ],
      largest_chats: chats,
      leftovers: { ...leftovers, newest_at: leftovers.count > 0 ? seconds - 2 * 86_400 : null },
      server: { disk_free_bytes: 118_000_000_000, disk_total_bytes: 250_000_000_000, database_bytes: 96_000_000, log_bytes: 12_000_000 },
    })
  }
  if (path === 'storage/clear' && method === 'POST') {
    const done = { removed: leftovers.count, freed_bytes: leftovers.bytes, failed: 0 }
    leftovers = { bytes: 0, count: 0 }
    return reply(done)
  }
  if (path === 'storage/auto-delete' && (method === 'GET' || method === 'PUT')) {
    if (method === 'PUT') Object.assign(autoDelete, await readJson(req))
    const days = (key: 'chat_days' | 'run_days') => (url.searchParams.size > 0 ? Number(url.searchParams.get(key) ?? 0) : autoDelete[key] ?? 0)
    return reply({ ...autoDelete, preview: { chats: days('chat_days') > 0 ? 12 : 0, runs: days('run_days') > 0 ? 30 : 0 }, last_run: { at: seconds - 1800, chats: 0, runs: 3 } })
  }
  if (path === 'monitoring/health' && method === 'GET') {
    return reply({
      object: 'health',
      version: '0.8.0',
      started_at: seconds - 3 * 86_400,
      status: 'warning',
      checks: [
        { id: 'database', status: 'ok', detail: 'Postgres, 3 ms' },
        { id: 'disk', status: 'ok', detail: '118 GB free' },
        { id: 'answers', status: 'ok', detail: '1 of 14 failed in the last hour' },
        { id: 'sandbox:default', status: 'warning', detail: 'Answered after 4 s' },
        { id: 'tracing', status: 'ok', detail: tracing.enabled ? 'Sending' : 'Off' },
      ],
      turns: { hour: { total: 14, failed: 1 }, day: { total: 212, failed: 6 } },
      turn_seconds: { p50: 4.2, p95: 31.7 },
      errors_day: 6,
      running: 2,
      waiting: 1,
      memory_bytes: 412_000_000,
    })
  }
  if (path === 'monitoring/logs' && method === 'GET') {
    const order = ['error', 'warn', 'info', 'debug']
    const least = order.indexOf(url.searchParams.get('level') ?? 'debug')
    const q = (url.searchParams.get('q') ?? '').toLowerCase()
    return reply({ data: logLines.filter((line) => order.indexOf(line.level) <= least && line.text.toLowerCase().includes(q)), next: null })
  }
  if (path === 'monitoring/logs' && method === 'DELETE') {
    logLines = []
    return reply({ freed_bytes: 12_000_000 })
  }
  if (path === 'monitoring/logs/download' && method === 'GET') {
    res.writeHead(200, { 'content-type': 'application/x-ndjson', 'content-disposition': 'attachment; filename="agentry-logs.jsonl"' })
    res.end(logLines.map((line) => JSON.stringify(line)).join('\n'))
    return true
  }
  if (path === 'monitoring/logs/settings' && (method === 'GET' || method === 'PUT')) {
    if (method === 'PUT') logSettings = { ...logSettings, ...(await readJson(req)) }
    return reply({ ...logSettings, bytes: 12_000_000 })
  }
  if (path === 'monitoring/tracing' && (method === 'GET' || method === 'PUT')) {
    if (method === 'PUT') {
      const { headers, ...rest } = await readJson(req)
      tracing = { ...tracing, ...rest, ...(headers ? { header_names: Object.keys(headers as object) } : {}) }
    }
    return reply(tracing)
  }
  if (path === 'monitoring/tracing/test' && method === 'POST') return reply({ ok: true, status: 200, error: null })
  if (path === 'monitoring/metrics' && method === 'GET') return reply({ enabled: metricsOn, path: '/metrics' })
  if (path === 'monitoring/metrics' && method === 'POST') {
    metricsOn = (await readJson(req))['enabled'] === true
    return reply({ enabled: metricsOn, path: '/metrics', ...(metricsOn ? { token: 'agm_mock_0123456789abcdef' } : {}) })
  }
  return false
}

async function route(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://mock')
  const method = req.method ?? 'GET'
  const path = url.pathname.replace(/\/+$/, '') || '/'

  if (path === '/health') return send(res, 200, { ok: true, service: 'agentry-mock' })
  if (method === 'POST' && path === '/__mock/drop') {
    let dropped = 0
    for (const s of sessions.values()) for (const client of s.clients) {
      client.destroy()
      dropped += 1
    }
    return send(res, 200, { dropped })
  }
  if (method === 'POST' && path === '/__mock/room-busy') {
    const body = await readJson(req)
    const room = typeof body.id === 'string' ? rooms.get(body.id) : undefined
    if (room === undefined) throw new HttpError(404, 'resource_not_found', `No room with id '${String(body.id)}'`)
    const next = { ...room, busy: body.busy === true, updated_at: isoNow() }
    rooms.set(room.id, next)
    return send(res, 200, next)
  }
  if (method === 'POST' && path === '/__mock/reset') {
    for (const s of sessions.values()) {
      s.turn?.abort.abort()
      for (const client of s.clients) client.destroy()
    }
    sessions.clear()
    projects.clear()
    files.clear()
    installedSkills.clear()
    for (const [id, room] of rooms) if (room.busy) rooms.set(id, { ...room, busy: false })
    return send(res, 200, { ok: true })
  }

  if (!path.startsWith('/v1/')) throw new HttpError(404, 'not_found', `No route ${method} ${path}`)
  if (!/^Bearer agk_\S+$/.test(req.headers.authorization ?? '')) {
    res.setHeader('www-authenticate', 'Bearer')
    throw new HttpError(401, 'unauthenticated', 'Missing or invalid credential')
  }

  const parts = path.split('/').slice(2) // after "/v1"
  const [a, b, c, d, e, f] = parts
  if (a === 'bot-departments') {
    if (!await routeDepartments(req, res, method, parts)) throw new HttpError(404, 'not_found', `No route ${method} ${path}`)
    return
  }
  if (a === 'bots') {
    if (!await routeBots(req, res, method, parts)) throw new HttpError(404, 'not_found', `No route ${method} ${path}`)
    return
  }
  if (a === 'rooms') {
    if (!await routeRooms(req, res, method, parts)) throw new HttpError(404, 'not_found', `No route ${method} ${path}`)
    return
  }
  if (a !== 'agents') throw new HttpError(404, 'not_found', `No route ${method} ${path}`)

  if (parts.length === 1 && method === 'GET') return send(res, 200, list(SAVED_AGENTS, url))
  if ((b === 'me' || b === 'storage' || b === 'monitoring') && (await routeOperations(req, res, method, parts, url))) return
  if (b === 'files') {
    if (parts.length === 2 && method === 'POST') {
      const staged = stageFile(req.headers['content-type'] ?? '', await readBody(req))
      files.set(staged.meta.id, staged)
      return send(res, 201, staged.meta)
    }
    const file = c ? files.get(c) : undefined
    if (!file) throw new HttpError(404, 'resource_not_found', `No file found with id '${String(c)}'`)
    if (parts.length === 3 && method === 'DELETE') {
      if (file.meta.status === 'attached') throw new HttpError(409, 'file_attached', 'The file is attached to a message')
      files.delete(file.meta.id)
      return send(res, 200, { id: file.meta.id, object: 'file.deleted', deleted: true })
    }
    if (parts.length === 4 && d === 'content' && method === 'GET') {
      const image = file.meta.media_type.startsWith('image/')
      res.writeHead(200, {
        'content-type': image ? file.meta.media_type : 'application/octet-stream',
        'content-disposition': `${image ? 'inline' : 'attachment'}; filename="${file.meta.filename}"`,
        'content-length': file.body.length,
      })
      return void res.end(file.body)
    }
  }
  if (b === 'environments' && c === 'providers' && parts.length === 3 && method === 'GET') {
    const places = [
      { id: 'local-docker', name: 'This server', kind: 'docker', default: true, available: true, capabilities: { reset: true, isolated: true, gpu: false } },
      { id: 'gpu-box', name: 'GPU box', kind: 'docker-ssh', default: false, available: true, gpus: { count: 2, models: ['NVIDIA A100', 'NVIDIA A100'] }, capabilities: { reset: false, isolated: true, gpu: true } },
      { id: 'lab-pc', name: 'Lab PC', kind: 'ssh-machine', default: false, available: true, capabilities: { reset: false, isolated: false, gpu: false } },
      { id: 'e2b', name: 'E2B', kind: 'e2b', default: false, available: true, capabilities: { reset: true, isolated: true, gpu: false } },
    ]
    const providers = [
      { object: 'sandbox.provider', name: 'local', default: false, available: true, capabilities: { templateFields: ['files'], files: true, exec: true } },
      { object: 'sandbox.provider', name: 'sandbox', default: true, available: true, version: '0.2.0', capabilities: { templateFields: ['image', 'packages', 'setup_commands', 'env', 'network', 'files', 'resources', 'gpus'], files: true, exec: true }, places },
    ]
    return send(res, 200, { object: 'list', data: providers, has_more: false })
  }
  if (b === 'artifacts' && method === 'GET') {
    if (parts.length === 2) {
      const rows = ARTIFACTS.map((x) => x.meta as { id: string })
      const page = list(rows, url)
      return send(res, 200, { object: 'list', data: page.data, has_more: page.has_more, ...(page.last_id ? { last_id: page.last_id } : {}) })
    }
    const found = parts.length === 4 && d === 'content' ? ARTIFACTS.find((x) => x.meta.id === c) : undefined
    if (!found) throw new HttpError(404, 'resource_not_found', `No artifact found at '${path}'`)
    const name = String(found.meta.name)
    res.writeHead(200, {
      'content-type': String(found.meta.mime_type),
      'content-disposition': `${url.searchParams.get('download') === '1' ? 'attachment' : 'inline'}; filename="${name}"`,
      'cache-control': 'no-store',
    })
    return void res.end(found.body)
  }
  if (parts.length === 2 && b === 'skills' && method === 'GET') {
    const library = [...installedSkills.values()].filter((x) => x.status === 'active')
      .map((x) => ({ name: x.name, description: x.description, source: x.source, kind: 'library', id: x.id, has_scripts: x.has_scripts, enabled: true }))
    return send(res, 200, { object: 'list', data: [...BUILTIN_SKILLS, ...library] })
  }
  if (b === 'skills' && (await routeSkills(req, res, method, parts))) return
  if (parts.length === 2 && b === 'commands' && method === 'GET') {
    const id = url.searchParams.get('session_id')
    if (id) getSession(id)
    return send(res, 200, { object: 'list', data: id ? MOCK_COMMANDS : [] })
  }
  if (b === 'screen') {
    if (parts[1] === 'apps' && parts.length === 2 && method === 'GET') {
      return send(res, 200, { object: 'list', available: true, persistent: true, data: [...screenApps.values()] })
    }
    if (parts[1] === 'apps' && parts.length === 3 && method === 'DELETE') {
      screenApps.delete(parts[2])
      return send(res, 200, { id: parts[2], object: 'agent.screen.app', deleted: true })
    }
    if (parts[1] === 'system-input' && parts.length === 2 && method === 'GET') return send(res, 200, { allowed: screenInput, writable: true })
    if (parts[1] === 'system-input' && parts.length === 2 && method === 'POST') {
      screenInput = (await readJson(req))['allowed'] === true
      return send(res, 200, { allowed: screenInput, writable: true })
    }
  }
  if (b === 'model-providers') {
    // One custom endpoint; its check answers like an endpoint that reads images but not tools.
    if (parts.length === 2 && method === 'GET') return send(res, 200, { object: 'list', data: [{ id: 'local', name: 'local', custom: true, has_key: true, base_url: 'http://localhost:1234/v1', api: 'openai-completions', models: [{ id: 'qwen', available: true, images: false }], model_kinds: {}, error: null }], available: [], protocols: ['openai-completions'], can_configure: true })
    if (parts.length === 4 && parts[3] === 'check' && method === 'POST') return send(res, 200, { object: 'model_check', model: String((await readJson(req))['model']), text: { ok: true }, images: { ok: true }, tools: { ok: false, reason: 'It did not call the tool.' } })
    if (parts.length === 3 && method === 'POST') return send(res, 200, { object: 'model_provider', id: parts[2], models: [] })
  }
  if (parts.length === 2 && b === 'features' && method === 'GET') {
    // `MOCK_FEATURES_DISABLE=bots` (comma list) reports those features off, like an API started with bots disabled.
    const off = new Set((process.env.MOCK_FEATURES_DISABLE ?? '').split(',').map((x) => x.trim()).filter(Boolean))
    return send(res, 200, { object: 'agentry.features', data: { bots: { enabled: !off.has('bots') } } })
  }
  if (parts.length === 2 && b === 'tools' && method === 'GET') return send(res, 200, { object: 'list', data: [], first_id: null, last_id: null, has_more: false })
  if (b === 'projects') {
    if (parts.length === 2) {
      if (method === 'GET') {
        const status = url.searchParams.get('status') ?? 'active'
        const rows = [...projects.values()].filter((p) => status === 'all' || p.status === status)
        return send(res, 200, list(rows, url))
      }
      if (method === 'POST') {
        const body = await readJson(req)
        const name = typeof body.name === 'string' ? body.name.trim() : ''
        if (!name) throw new HttpError(400, 'invalid_request_error', 'name is required')
        const at = now()
        const project: OAIProject = {
          id: `proj_mock${++projectCounter}`,
          object: 'project',
          name,
          status: 'active',
          pinned: body.pinned === true,
          agent_id: typeof body.agent_id === 'string' && body.agent_id ? body.agent_id : null,
          environment: (body.environment as OAIEnvironmentConfig | null) ?? null,
          archived_at: null,
          created_at: at,
          updated_at: at,
        }
        projects.set(project.id, project)
        return send(res, 201, project)
      }
    }
    const project = c ? projects.get(c) : undefined
    if (!project) throw new HttpError(404, 'resource_not_found', `No project found with id '${String(c)}'`)
    if (parts.length === 3) {
      if (method === 'GET') return send(res, 200, project)
      if (method === 'POST') {
        const body = await readJson(req)
        if (typeof body.name === 'string') {
          const name = body.name.trim()
          if (!name) throw new HttpError(400, 'invalid_request_error', 'name is required')
          project.name = name
        }
        if ('agent_id' in body) {
          if (body.agent_id !== null && typeof body.agent_id !== 'string') throw new HttpError(400, 'invalid_request_error', 'agent_id must be a string or null')
          project.agent_id = body.agent_id as string | null
        }
        if ('environment' in body) {
          if (body.environment !== null && typeof body.environment !== 'object') throw new HttpError(400, 'invalid_request_error', 'environment must be an object or null')
          project.environment = body.environment as OAIEnvironmentConfig | null
        }
        if (typeof body.pinned === 'boolean') project.pinned = body.pinned
        project.updated_at = now()
        return send(res, 200, project)
      }
      if (method === 'DELETE') {
        const filed = [...sessions.values()].filter((s) => s.projectId === project.id)
        const unfile = url.searchParams.get('chats') === 'unfile'
        if (unfile) for (const s of filed) s.projectId = null
        else if (filed.length > 0) {
          throw new HttpError(409, 'project_has_sessions', 'Move the project chats to Unfiled before deleting it')
        }
        projects.delete(project.id)
        return send(res, 200, { id: project.id, object: 'project.deleted', deleted: true, ...(unfile ? { unfiled: filed.length } : {}) })
      }
    }
    if (parts.length === 4 && method === 'POST' && (d === 'archive' || d === 'unarchive')) {
      project.status = d === 'archive' ? 'archived' : 'active'
      project.archived_at = d === 'archive' ? now() : null
      project.updated_at = now()
      return send(res, 200, project)
    }
  }
  if (parts.length === 2 && b === 'sessions') {
    if (method === 'GET') {
      const rows = [...sessions.values()].reverse().map((s) => resource(s, true))
      return send(res, 200, list(rows, url))
    }
    if (method === 'POST') return send(res, 200, resource(createSession(await readJson(req)), true))
  }
  if (b === 'learning' && parts.length === 2 && method === 'GET') return send(res, 200, { available: true })
  if (b === 'learning' && c === 'usage' && parts.length === 3 && method === 'GET') return send(res, 200, { object: 'agent.learning.usage', month: '2026-11', reviews_today: 4, reviews: 37, tokens: 182000, limits: { reviews_per_day: 20, review_tokens_per_month: 1000000 }, agents: [] })
  if (c === 'learning' && b && SAVED_AGENTS.some((x) => x.id === b)) {
    const l = learningOf(b)
    const settings = { enabled: true, memory: true, auto_approve: false }
    if (parts.length === 3 && method === 'GET') return send(res, 200, { object: 'agent.learning', agent_id: b, settings, notes: l.notes, skills: l.skills, archived: l.archived, curator: { last_run_at: now() - 86400, proposals: l.skills.length > 1 ? 1 : 0 } })
    if (d === 'activity' && parts.length === 4 && method === 'GET') {
      return send(res, 200, { object: 'agent.learning.activity', agent_id: b, data: [
        { at: new Date(Date.now() - 3600_000).toISOString(), session_id: 'sess_mock_1', trigger: 'user', outcome: 'decision', decision: { kind: 'skill' }, proposals: 1, tools: ['learning_list', 'propose_skill'], input_tokens: 4200, output_tokens: 310, duration_ms: 5400 },
        { at: new Date(Date.now() - 86400_000).toISOString(), session_id: 'sess_mock_0', trigger: 'user', outcome: 'decision', decision: { kind: 'none', reason: 'already in the skill' }, proposals: 0, tools: ['learning_list'], input_tokens: 3800, output_tokens: 90, duration_ms: 2100 },
      ] })
    }
    if (d === 'learn' && parts.length === 4 && method === 'POST') {
      const body = await readJson(req)
      if (typeof body.source !== 'string') throw new HttpError(400, 'invalid_request', 'source must be a string')
      return send(res, 202, { object: 'agent.learning.learn', agent_id: b, session_id: createSession({ agent_id: b }).id })
    }
    if (parts.length === 3 && method === 'DELETE') {
      const deleted = { notes: l.notes.length, skills: l.skills.length }
      l.notes = []
      l.skills = []
      l.archived = []
      return send(res, 200, { deleted })
    }
    if (d === 'notes') {
      if (parts.length === 4 && method === 'POST') {
        const body = await readJson(req)
        const at = now()
        const note = { id: `note_${hex32(++learningCounter)}`, kind: body.kind === 'work' ? 'work' : 'user', content: String(body.content ?? ''), status: 'active', source_session_id: null, created_at: at, updated_at: at }
        l.notes.unshift(note)
        return send(res, 201, note)
      }
      const note = l.notes.find((n) => n.id === e)
      if (!note) throw new HttpError(404, 'not_found', 'No note found')
      if (parts.length === 5 && method === 'PATCH') {
        const body = await readJson(req)
        if (typeof body.content === 'string') note.content = body.content
        if (body.status === 'active') note.status = 'active'
        return send(res, 200, note)
      }
      if (parts.length === 5 && method === 'DELETE') {
        l.notes = l.notes.filter((n) => n !== note)
        return send(res, 200, { id: note.id, deleted: true })
      }
    }
    if (d === 'skills') {
      const archivedSkill = l.archived.find((k) => k.id === e)
      if (archivedSkill && parts.length === 6 && f === 'restore' && method === 'POST') {
        l.archived = l.archived.filter((k) => k !== archivedSkill)
        archivedSkill.lifecycle = 'active'
        l.skills.push(archivedSkill)
        return send(res, 200, archivedSkill)
      }
      const skill = l.skills.find((k) => k.id === e)
      if (!skill) throw new HttpError(404, 'not_found', 'No skill found')
      if (parts.length === 6 && f === 'approve' && method === 'POST') {
        const body = await readJson(req)
        if (typeof body.body === 'string') skill.body = body.body
        if (typeof body.description === 'string') skill.description = body.description
        skill.status = 'active'
        return send(res, 200, skill)
      }
      const versionsOf = () => {
        let v = l.versions.get(String(skill.id))
        if (!v) { v = [{ id: `ver_${hex32(1)}`, version: 1, body: skill.body, description: skill.description, source: 'learned', created_at: Number(skill.created_at) }]; l.versions.set(String(skill.id), v) }
        return v
      }
      const locked = () => { if (skill.locked) throw new HttpError(409, 'skill_locked', 'This skill is locked') }
      if (parts.length === 5 && method === 'PATCH') {
        const body = await readJson(req)
        if (typeof body.locked === 'boolean') skill.locked = body.locked
        if (typeof body.pinned === 'boolean') skill.pinned = body.pinned
        return send(res, 200, skill)
      }
      if (parts.length === 7 && f === 'patch' && parts[6] === 'approve' && method === 'POST') {
        locked()
        const patch = skill.pending_patch as { body: string } | undefined
        if (!patch) throw new HttpError(409, 'no_patch_pending', 'No patch is waiting')
        const body = await readJson(req)
        const v = versionsOf()
        skill.body = typeof body.body === 'string' ? body.body : patch.body
        v.push({ id: `ver_${hex32(v.length + 1)}`, version: v.length + 1, body: skill.body, description: skill.description, source: 'edited', created_at: now() })
        delete skill.pending_patch
        return send(res, 200, skill)
      }
      if (parts.length === 6 && f === 'patch' && method === 'DELETE') {
        if (!skill.pending_patch) throw new HttpError(409, 'no_patch_pending', 'No patch is waiting')
        delete skill.pending_patch
        return send(res, 200, { id: skill.id, patch_rejected: true })
      }
      if (parts.length === 6 && f === 'versions' && method === 'GET') return send(res, 200, { object: 'list', data: versionsOf() })
      if (parts.length === 6 && f === 'rollback' && method === 'POST') {
        locked()
        const body = await readJson(req)
        const v = versionsOf()
        const target = v.find((x) => x.version === body.version)
        if (!target) throw new HttpError(400, 'invalid_request', 'Unknown version')
        skill.body = target.body
        v.push({ id: `ver_${hex32(v.length + 1)}`, version: v.length + 1, body: target.body, description: skill.description, source: 'rollback', created_at: now() })
        return send(res, 200, skill)
      }
      if (parts.length === 6 && f === 'move-to-library' && method === 'POST') {
        l.skills = l.skills.filter((k) => k !== skill)
        return send(res, 200, { ...skill, scope: 'library', agent_id: null })
      }
      if (parts.length === 5 && method === 'DELETE') {
        l.skills = l.skills.filter((k) => k !== skill)
        return send(res, 200, { id: skill.id, deleted: true })
      }
    }
  }
  if (parts.length === 2 && method === 'GET') {
    const agent = SAVED_AGENTS.find((x) => x.id === b)
    if (!agent) throw new HttpError(404, 'resource_not_found', `No agent found with id '${b}'`)
    return send(res, 200, agent)
  }
  if (b === 'sessions' && c) {
    const s = getSession(c)
    if (parts.length === 3) {
      if (method === 'GET') return send(res, 200, resource(s, true))
      if (method === 'POST') {
        const body = await readJson(req)
        if (body.metadata && typeof body.metadata === 'object') s.metadata = body.metadata as Record<string, string>
        // Like the API: `metadata_merge` sets keys and removes those given as null (starring uses it).
        if (body.metadata_merge && typeof body.metadata_merge === 'object') {
          const next = { ...s.metadata }
          for (const [key, value] of Object.entries(body.metadata_merge as Record<string, string | null>)) {
            if (value === null) delete next[key]
            else next[key] = value
          }
          s.metadata = next
        }
        if ('project_id' in body) {
          const next = body.project_id
          if (next !== null && typeof next !== 'string') throw new HttpError(400, 'invalid_request_error', 'project_id must be a string or null')
          const target = typeof next === 'string' ? projects.get(next) : undefined
          if (typeof next === 'string' && !target) throw new HttpError(404, 'resource_not_found', `No project found with id '${next}'`)
          if (target?.status === 'archived') throw new HttpError(409, 'project_archived', 'The project is archived')
          s.projectId = target?.id ?? null
        }
        const model = (body.agent as { model?: unknown } | undefined)?.model
        if (typeof model === 'string' && model) s.agent = { ...s.agent, model }
        return send(res, 200, resource(s, true))
      }
      if (method === 'DELETE') {
        s.turn?.abort.abort()
        for (const client of s.clients) client.end()
        sessions.delete(s.id)
        return send(res, 200, { id: s.id, object: 'agent.session.deleted', deleted: true })
      }
    }
    if (parts.length === 4 && d === 'events') {
      if (method === 'GET') return openStream(req, res, s)
      if (method === 'POST') {
        postEvents(s, await readJson(req))
        return send(res, 200, { object: 'list', data: [] })
      }
    }
    if (parts.length === 5 && d === 'commands' && method === 'POST') {
      const body = await readJson(req)
      return send(res, 200, runCommand(s, e, typeof body.input === 'string' ? body.input : ''))
    }
    if (parts.length === 4 && d === 'rewind' && method === 'GET') {
      const itemId = url.searchParams.get('item_id') ?? ''
      const messages = takenFrom(s, itemId).filter((item) => item.type === 'message').length
      return send(res, 200, { object: 'agent.session.rewind', item_id: itemId, messages, files: [], total: 0, can_restore: false, reason: s.turn ? 'turn_running' : null })
    }
    if (parts.length === 4 && d === 'items' && method === 'GET') return send(res, 200, list(s.items, url))
    if (parts.length === 4 && d === 'turns' && method === 'GET') return send(res, 200, list(s.turns, url))
    if (d === 'subagents' && method === 'GET') {
      if (parts.length === 4) return send(res, 200, list(s.subagents.map((x) => x.subagent), url))
      const child = s.subagents.find((x) => x.subagent.id === e)
      if (!child) throw new HttpError(404, 'resource_not_found', 'subagent not found')
      if (parts.length === 5) return send(res, 200, child.subagent)
      if (parts.length === 6 && f === 'items') return send(res, 200, list(child.items, url))
      if (parts.length === 6 && f === 'turns') return send(res, 200, list(child.turns, url))
    }
  }
  throw new HttpError(404, 'not_found', `No route ${method} ${path}`)
}

const server = createServer((req, res) => {
  route(req, res).catch((error: unknown) => {
    if (res.headersSent) {
      res.destroy()
      return
    }
    if (error instanceof HttpError) {
      return send(res, error.status, { error: { type: error.status >= 500 ? 'server_error' : 'invalid_request_error', code: error.code, message: error.message } })
    }
    console.error(error)
    send(res, 500, { error: { type: 'server_error', code: 'internal_error', message: 'Mock server error' } })
  })
})

server.listen(PORT, () => {
  console.log(`Mock Agentry API on http://localhost:${PORT} (any "Bearer agk_..." key)`)
})
