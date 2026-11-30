/**
 * Pure state for one room: the stored transcript, the live turn's streamed
 * lines and the active responder. Live assistant items carry the session id
 * they came from, so a reload can replace them without duplicating a reply the
 * API has already stored.
 */
import type { Bot, Room, RoomMessage } from '@/api/types'
import type { MessageView } from '@/chat/reducer'

export type RoomLine = RoomMessage & { queued?: boolean }

export interface RoomState {
  room: Room | null
  bots: Bot[]
  lines: RoomLine[]
  live: RoomLine[]
  error: string | null
}

export type RoomAction =
  | { type: 'loaded'; room: Room; messages: RoomMessage[]; bots: Bot[] }
  | { type: 'room'; room: Room }
  | { type: 'message'; message: RoomMessage; queued?: boolean }
  | { type: 'handoff'; botId: string; note?: string }
  | { type: 'live'; sessionId: string; botId: string; views: readonly MessageView[] }
  | { type: 'error'; message: string }

export function initialRoomState(): RoomState {
  return { room: null, bots: [], lines: [], live: [], error: null }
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

/** Drop live items that a stored transcript line has made authoritative. */
function withoutStored(lines: RoomLine[], stored: RoomLine): RoomLine[] {
  const key = identity(stored)
  if (key === undefined) return lines
  return lines.filter((line) => identity(line) !== key)
}

export function roomReducer(state: RoomState, action: RoomAction): RoomState {
  switch (action.type) {
    case 'loaded':
      return {
        room: action.room,
        bots: action.bots,
        lines: action.messages.reduce<RoomLine[]>((acc, line) => upsert(acc, line), []),
        live: [],
        error: null,
      }
    case 'room':
      return { ...state, room: action.room }
    case 'message': {
      const line: RoomLine = { ...action.message, ...(action.queued ? { queued: true } : {}) }
      return { ...state, lines: upsert(state.lines, line), live: withoutStored(state.live, line) }
    }
    case 'handoff': {
      const handle = state.bots.find((bot) => bot.id === action.botId)?.handle ?? action.botId
      const id = `activity:${state.lines.length + state.live.length}`
      const line: RoomLine = {
        id, object: 'room.message', room_id: state.room?.id ?? '', author: { kind: 'you' }, role: 'activity',
        text: `Handed off to @${handle}${action.note ? ` — ${action.note}` : ''}`,
        session_id: null, created_at: new Date().toISOString(),
      }
      return {
        ...state,
        room: state.room === null ? null : { ...state.room, active_bot_id: action.botId },
        // The next responder gets a fresh session; old streamed lines no longer belong here.
        live: [],
        lines: upsert(state.lines, line),
      }
    }
    case 'live': {
      const storedKeys = new Set(state.lines.map(identity).filter((key): key is string => key !== undefined))
      const lines: RoomLine[] = action.views
        .filter((view): view is Extract<MessageView, { kind: 'assistant' }> => view.kind === 'assistant' && view.text !== '')
        .map((view): RoomLine => ({
          id: `live:${action.sessionId}:${view.id}`, object: 'room.message', room_id: state.room?.id ?? '',
          author: { kind: 'bot', bot_id: action.botId }, role: 'assistant', text: view.text,
          session_id: action.sessionId, item_id: view.id, created_at: '',
        }))
        .filter((line) => {
          const key = identity(line)
          return key === undefined || !storedKeys.has(key)
        })
      const remaining = state.live.filter((line) => line.session_id !== action.sessionId)
      return { ...state, live: lines.reduce((acc, line) => upsert(acc, line), remaining) }
    }
    case 'error':
      return { ...state, error: action.message }
  }
}

/** Stored transcript in write order, followed by the current live turn. */
export function selectLines(state: RoomState): RoomLine[] {
  return [...state.lines, ...state.live]
}

export function activeBot(state: RoomState): Bot | undefined {
  if (state.room === null) return undefined
  const id = state.room.active_bot_id ?? state.room.lead_bot_id ?? state.room.member_bot_ids[0]
  return state.bots.find((bot) => bot.id === id)
}

/** Room members the acting bot may hand to: membership is hard, scope narrows it. */
export function handoffTargets(state: RoomState): Bot[] {
  const source = activeBot(state)
  if (source === undefined || state.room === null) return []
  return state.room.member_bot_ids
    .filter((id) => id !== source.id && (source.contact_scope === null || source.contact_scope.includes(id)))
    .map((id) => state.bots.find((bot) => bot.id === id))
    .filter((bot): bot is Bot => bot !== undefined)
}
