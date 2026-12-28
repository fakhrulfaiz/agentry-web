/**
 * Pure state for one room: the stored transcript and the open session's items. The room stores only
 * each turn's answer; the bot's progress lines and steps come from the session and are laid in when
 * the chat is drawn, so a reload never wipes them and they stay once the answer arrives.
 */
import type { Bot, Room, RoomMessage } from '@/api/types'
import { splitTaken, type TakenGroup } from '@/chat/taken'
import { relayedBot } from '@/chat/delegation'
import { isMiniApp, miniAppOf } from '@/chat/mini-app'
import { isPublishSite, publishResultOf } from '@/chat/publish-site'
import type { MessageView } from '@/chat/reducer'
import { currentStepLabel } from '@/ui/chat/TurnGroup'

/** `steps` marks an `activity` line that stands for a run of the bot's tool steps. */
export type RoomLine = RoomMessage & { queued?: boolean; steps?: string[] }

export interface RoomState {
  room: Room | null
  bots: Bot[]
  lines: RoomLine[]
  /** The stretches of lines a rewind took back; they are in no other list. */
  taken: TakenGroup<RoomLine>[]
  /** The open chat session's items, as its stream reports them. */
  session: { sessionId: string; botId: string; views: readonly MessageView[] } | null
  /** Approval action ids the open session still lists; a stored approval line alone may be answered. */
  approvals: string[]
  error: string | null
}

export type RoomAction =
  | { type: 'loaded'; room: Room; messages: RoomMessage[]; bots: Bot[] }
  | { type: 'clear-live' }
  | { type: 'room'; room: Room }
  | { type: 'message'; message: RoomMessage; queued?: boolean }
  | { type: 'live'; sessionId: string; botId: string; views: readonly MessageView[] }
  | { type: 'error'; message: string }

export function initialRoomState(): RoomState {
  return { room: null, bots: [], lines: [], taken: [], session: null, approvals: [], error: null }
}

/** The turn-level identity shared by a stored reply and its live stream item. */
function identity(line: RoomLine): string | undefined {
  if (line.session_id === null || line.item_id === undefined || line.item_id === '') return undefined
  return `${line.session_id}:${line.item_id}`
}

/** Append or replace by id, preferring the latest form of the same turn item. */
function upsert(lines: RoomLine[], line: RoomLine): RoomLine[] {
  const key = identity(line)
  const index = lines.findIndex((current) => current.id === line.id || (key !== undefined && identity(current) === key))
  if (index === -1) return [...lines, line]
  const next = [...lines]
  next[index] = line
  return next
}

/**
 * The rows of a stretch of session items: what the bot said (blank messages left out, which models
 * write before tool calls), its steps folded into one line between them, and the live-only notes.
 */
function rowsOf(views: readonly MessageView[], sessionId: string, botId: string, roomId: string, showSteps: boolean): RoomLine[] {
  const rows: RoomLine[] = []
  const row = (id: string, partial: Pick<RoomLine, 'role' | 'text'> & Partial<RoomLine>): RoomLine => ({
    id: `live:${sessionId}:${id}`, object: 'room.message', room_id: roomId,
    author: { kind: 'bot', bot_id: botId }, session_id: sessionId, created_at: '', ...partial,
  })
  let steps: Array<{ id: string; label: string }> = []
  const fold = () => {
    if (steps.length === 0) return
    // Hidden unless asked for, as in production assistants: the person sees what the bot says, not its tool calls.
    if (!showSteps) { steps = []; return }
    const labels = steps.map((step) => step.label)
    rows.push(row(`steps:${steps[0]!.id}`, { role: 'activity', text: labels.length === 1 ? labels[0]! : `${labels.length} steps`, steps: labels }))
    steps = []
  }
  for (const view of views) {
    if (view.kind === 'assistant') {
      if (view.text.trim() === '') continue
      fold()
      rows.push(row(view.id, { role: 'assistant', text: view.text.trim(), item_id: view.id }))
      continue
    }
    if (view.kind !== 'tool') continue
    // A relay to another bot is a note; the stored chat keeps only the lead's answer.
    const target = relayedBot(view.name, view.args)
    if (target !== null) {
      fold()
      rows.push(row(view.callId, { role: 'activity', text: view.status === 'running' ? `@${target} is working…` : view.status === 'done' ? `@${target} answered` : `@${target} could not answer` }))
      continue
    }
    // A finished mini app shows as soon as the tool answered; the stored line (same item id) replaces it.
    const app = isMiniApp(view) && view.status === 'done' ? miniAppOf(view) : null
    if (app?.appId !== undefined) {
      fold()
      rows.push(row(view.id, { role: 'app', text: JSON.stringify({ app_id: app.appId, title: app.title, kind: app.kind, html: app.html }), item_id: view.id }))
      continue
    }
    // A published site is said as a note while the turn is live (the address is in the Published page after).
    const site = isPublishSite(view) ? publishResultOf(view) : null
    if (site !== null) {
      fold()
      rows.push(row(view.callId, { role: 'activity', text: `${site.republished ? 'Updated' : 'Published'} ${site.name}: ${site.url}` }))
      continue
    }
    // The step in progress is what the working row says.
    if (view.status === 'running') continue
    steps.push({ id: view.callId, label: currentStepLabel(view) })
  }
  fold()
  return rows
}

export function roomReducer(state: RoomState, action: RoomAction): RoomState {
  switch (action.type) {
    case 'loaded': {
      const { live, taken } = splitTaken<RoomLine>(action.messages)
      const lines = live.reduce<RoomLine[]>((acc, line) => upsert(acc, line), [])
      return { ...state, room: action.room, bots: action.bots, lines, taken, error: null }
    }
    case 'clear-live':
      return { ...state, session: null, approvals: [] }
    case 'room':
      return { ...state, room: action.room }
    case 'message': {
      const line: RoomLine = { ...action.message, ...(action.queued ? { queued: true } : {}) }
      return { ...state, lines: upsert(state.lines, line) }
    }
    case 'live': {
      const approvals = action.views.flatMap((view) => (view.kind === 'action' && view.action.type === 'approval' ? [view.action.id] : []))
      return { ...state, session: { sessionId: action.sessionId, botId: action.botId, views: action.views }, approvals }
    }
    case 'error':
      return { ...state, error: action.message }
  }
}

/** A note you caused (Stop): it ends the turn it stopped. */
function isYourNote(line: RoomLine): boolean {
  return line.role === 'activity' && line.author.kind === 'you'
}

/** Splits a stretch of session items into turns: each line the room sent (not a direct `@tool` run) starts one. */
function turnsOf(views: readonly MessageView[]): { lead: MessageView[]; turns: Array<{ prompt: string; views: MessageView[] }> } {
  const lead: MessageView[] = []
  const turns: Array<{ prompt: string; views: MessageView[] }> = []
  for (const view of views) {
    if (view.kind === 'user' && !view.id.startsWith('direct:')) turns.push({ prompt: view.text, views: [] })
    const current = turns.at(-1)
    if (current === undefined) lead.push(view)
    else current.views.push(view)
  }
  return { lead, turns }
}

/** Whether a turn's prompt ends with this line. A line of files alone left no words, at most the note about its page. */
function endsPrompt(prompt: string, line: RoomLine): boolean {
  const text = line.text.trim()
  return text === '' ? prompt === '' || prompt.endsWith(']') : prompt.endsWith(text)
}

/**
 * Where each unsaved turn's lines go among the settled lines: after the line that started it, above
 * the Stop note that ended it, the next line you sent, or the failure line it left. The running turn
 * goes last; work that cannot be matched to a line goes above a closing Stop note.
 */
function placeTurns(settled: readonly RoomLine[], lead: RoomLine[], turns: Array<{ prompt: string; rows: RoomLine[] }>, isLive: boolean): Map<number, RoomLine[]> {
  const at = new Map<number, RoomLine[]>()
  const add = (index: number, rows: RoomLine[]) => { if (rows.length > 0) at.set(index, [...(at.get(index) ?? []), ...rows]) }
  let end = settled.length
  while (end > 0 && isYourNote(settled[end - 1]!)) end--
  // Lines you sent that no stored reply answers. A turn's prompt ends with the newest line it took
  // (several queued lines run as one turn), so each turn is matched, newest first, to such a line.
  const replied = new Set(settled.flatMap((line) => ('bot_id' in line.author && line.role !== 'activity' && line.reply_to !== undefined ? [line.reply_to] : [])))
  const open = settled.flatMap((line, index) => (line.role === 'user' && !replied.has(line.id) ? [index] : []))
  const triggers: Array<number | undefined> = []
  let next = open.length - 1
  for (let k = turns.length - 1; k >= 0; k--) {
    const prompt = turns[k]!.prompt.trim()
    let j = next
    while (j >= 0 && !endsPrompt(prompt, settled[open[j]!]!)) j--
    triggers[k] = j >= 0 ? open[j] : undefined
    if (j >= 0) next = j - 1
  }
  const claimed = new Set<number>()
  const orphans: RoomLine[] = [...lead]
  let live: RoomLine[] = []
  turns.forEach(({ rows }, k) => {
    const trigger = triggers[k]
    // The running turn started after everything settled, a Stop note included.
    if (isLive && k === turns.length - 1) { live = rows; return }
    if (trigger === undefined) { orphans.push(...rows); return }
    const triggerId = settled[trigger]!.id
    let stop = settled.length
    for (let i = trigger + 1; i < settled.length; i++) {
      const line = settled[i]!
      // A failed turn says so in a line of its own; it was not stopped.
      if (line.reply_to === triggerId && 'bot_id' in line.author) { stop = Math.min(stop, i); break }
      if (isYourNote(line) && !claimed.has(i)) { claimed.add(i); stop = Math.min(stop, i); break }
      if (line.role === 'user') stop = Math.min(stop, i)
    }
    add(stop, rows)
  })
  add(end, orphans)
  add(settled.length, live)
  return at
}

/**
 * The stored transcript, each answer of the open session preceded by what the bot said and did on the
 * way to it, each unsaved turn under the line that started it, then the queued lines. `showSteps` adds
 * the tool steps between what the bot said (off by default).
 */
export function selectLines(state: RoomState, { showSteps = false }: { showSteps?: boolean } = {}): RoomLine[] {
  const before = new Map<string, RoomLine[]>()
  const settled = state.lines.filter((l) => !l.queued)
  let placed = new Map<number, RoomLine[]>()
  if (state.session !== null) {
    const { sessionId, botId, views } = state.session
    const stored = new Set(state.lines.map(identity))
    const roomId = state.room?.id ?? ''
    const rows = (stretch: readonly MessageView[]) => rowsOf(stretch, sessionId, botId, roomId, showSteps)
    let pending: MessageView[] = []
    for (const view of views) {
      const key = `${sessionId}:${view.id}`
      // A stored answer or app closes the stretch that led to it.
      if ((view.kind === 'assistant' || view.kind === 'tool') && stored.has(key)) {
        before.set(key, rows(pending))
        pending = []
      } else pending.push(view)
    }
    const { lead, turns } = turnsOf(pending)
    placed = placeTurns(settled, rows(lead), turns.map((turn) => ({ prompt: turn.prompt, rows: rows(turn.views) })), state.room?.busy === true)
  }
  const ordered: RoomLine[] = []
  settled.forEach((line, index) => { ordered.push(...(placed.get(index) ?? []), line) })
  ordered.push(...(placed.get(settled.length) ?? []), ...state.lines.filter((l) => l.queued))
  const lines: RoomLine[] = []
  for (const line of ordered) {
    const key = identity(line)
    if (key !== undefined) lines.push(...(before.get(key) ?? []))
    // Stopping twice says it once.
    const last = lines.at(-1)
    if (line.role === 'activity' && last?.role === 'activity' && last.text === line.text && !line.steps) continue
    lines.push(line)
  }
  return lines
}

export function activeBot(state: RoomState): Bot | undefined {
  if (state.room === null) return undefined
  const id = state.room.member_bot_ids[0]
  return state.bots.find((bot) => bot.id === id)
}
