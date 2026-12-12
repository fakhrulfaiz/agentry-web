/**
 * Pure state for one room: the stored transcript, the live turn's streamed
 * lines and the active responder. Live assistant items carry the session id
 * they came from, so a reload can replace them without duplicating a reply the
 * API has already stored.
 */
import type { Bot, Room, RoomMessage } from '@/api/types'
import { isMiniApp, miniAppOf } from '@/chat/mini-app'
import { isPublishSite, publishResultOf } from '@/chat/publish-site'
import type { MessageView } from '@/chat/reducer'

export type RoomLine = RoomMessage & { queued?: boolean }

export interface RoomState {
  room: Room | null
  bots: Bot[]
  lines: RoomLine[]
  live: RoomLine[]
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
  return { room: null, bots: [], lines: [], live: [], approvals: [], error: null }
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
 * Drop live items that a stored transcript line has made authoritative: the stored reply itself and the bot's
 * earlier words in that session (the narration between its steps, never stored), which would otherwise sit
 * after the transcript.
 */
function withoutStored(lines: RoomLine[], stored: RoomLine): RoomLine[] {
  const key = identity(stored)
  if (key === undefined) return lines
  return lines.filter((line) => identity(line) !== key && !(line.role === 'assistant' && line.session_id === stored.session_id))
}

export function roomReducer(state: RoomState, action: RoomAction): RoomState {
  switch (action.type) {
    case 'loaded': {
      const lines = action.messages.reduce<RoomLine[]>((acc, line) => upsert(acc, line), [])
      const live = lines.reduce((current, line) => withoutStored(current, line), state.live)
      return {
        room: action.room,
        bots: action.bots,
        lines,
        live,
        approvals: state.approvals,
        error: null,
      }
    }
    case 'clear-live':
      return { ...state, live: [], approvals: [] }
    case 'room':
      return { ...state, room: action.room }
    case 'message': {
      const line: RoomLine = { ...action.message, ...(action.queued ? { queued: true } : {}) }
      return { ...state, lines: upsert(state.lines, line), live: withoutStored(state.live, line) }
    }
    case 'live': {
      const storedKeys = new Set(state.lines.map(identity).filter((key): key is string => key !== undefined))
      // Only the turn after the last stored reply is live: earlier narration belongs to finished turns.
      let lastStored = -1
      action.views.forEach((view, index) => { if (view.kind === 'assistant' && storedKeys.has(`${action.sessionId}:${view.id}`)) lastStored = index })
      const lines: RoomLine[] = action.views
        .filter((view, index): view is Extract<MessageView, { kind: 'assistant' }> => index > lastStored && view.kind === 'assistant' && view.text !== '')
        .map((view): RoomLine => ({
          id: `live:${action.sessionId}:${view.id}`, object: 'room.message', room_id: state.room?.id ?? '',
          author: { kind: 'bot', bot_id: action.botId }, role: 'assistant', text: view.text,
          session_id: action.sessionId, item_id: view.id, created_at: '',
        }))
        .filter((line) => {
          const key = identity(line)
          return key === undefined || !storedKeys.has(key)
        })
      // A relay to another bot shows as a live-only note; the stored chat keeps only the lead's answer.
      const relays: RoomLine[] = action.views
        .filter((view): view is Extract<MessageView, { kind: 'tool' }> => view.kind === 'tool' && view.name === 'delegate_to_bot')
        .map((view): RoomLine => {
          const target = typeof (view.args as { bot?: unknown } | null)?.bot === 'string' ? String((view.args as { bot: string }).bot).replace(/^@/u, '') : 'a bot'
          const text = view.status === 'running' ? `@${target} is working…` : view.status === 'done' ? `@${target} answered` : `@${target} could not answer`
          return {
            id: `live:${action.sessionId}:${view.callId}`, object: 'room.message', room_id: state.room?.id ?? '',
            author: { kind: 'bot', bot_id: action.botId }, role: 'activity', text,
            session_id: action.sessionId, created_at: '',
          }
        })
      lines.push(...relays)
      // A finished mini app shows as soon as the tool answered; the stored line (same item id) replaces it.
      for (const view of action.views) {
        if (!isMiniApp(view) || view.status !== 'done') continue
        const app = miniAppOf(view)
        if (app?.appId === undefined) continue
        const line: RoomLine = {
          id: `live:${action.sessionId}:${view.id}`, object: 'room.message', room_id: state.room?.id ?? '',
          author: { kind: 'bot', bot_id: action.botId }, role: 'app', text: JSON.stringify({ app_id: app.appId, title: app.title, html: app.html }),
          session_id: action.sessionId, item_id: view.id, created_at: '',
        }
        const key = identity(line)
        if (key === undefined || !storedKeys.has(key)) lines.push(line)
      }
      // A published site is said as a note while the turn is live (the address is in the Published page after).
      for (const view of action.views) {
        if (!isPublishSite(view)) continue
        const site = publishResultOf(view)
        if (site === null) continue
        lines.push({
          id: `live:${action.sessionId}:${view.callId}`, object: 'room.message', room_id: state.room?.id ?? '',
          author: { kind: 'bot', bot_id: action.botId }, role: 'activity', text: `${site.republished ? 'Updated' : 'Published'} ${site.name}: ${site.url}`,
          session_id: action.sessionId, created_at: '',
        })
      }
      const remaining = state.live.filter((line) => line.session_id !== action.sessionId)
      const approvals = action.views.flatMap((view) => (view.kind === 'action' && view.action.type === 'approval' ? [view.action.id] : []))
      return { ...state, live: lines.reduce((acc, line) => upsert(acc, line), remaining), approvals }
    }
    case 'error':
      return { ...state, error: action.message }
  }
}

/** Stored transcript in write order, followed by the current live turn. Queued lines wait for the next turn. */
export function selectLines(state: RoomState): RoomLine[] {
  if (state.live.length === 0) {
    return state.lines
  }
  const nonQueued = state.lines.filter((line) => !line.queued)
  const queued = state.lines.filter((line) => line.queued)
  return [...nonQueued, ...state.live, ...queued]
}

export function activeBot(state: RoomState): Bot | undefined {
  if (state.room === null) return undefined
  const id = state.room.member_bot_ids[0]
  return state.bots.find((bot) => bot.id === id)
}
