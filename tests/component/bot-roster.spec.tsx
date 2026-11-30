// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Bot, Room, RoomMessage } from '@/api/types'

const apiMock = vi.hoisted(() => ({
  listRooms: vi.fn(),
  listBots: vi.fn(),
  listRoomMessages: vi.fn(),
  getSession: vi.fn(),
  listSchedules: vi.fn(),
  listSessions: vi.fn(),
}))
const login = vi.hoisted(() => ({ goToLogin: vi.fn() }))
vi.mock('@/api/client', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/api/client')>()
  return { ...original, api: { ...original.api, ...apiMock } }
})
vi.mock('@/chat/use-conversation', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/chat/use-conversation')>()
  return { ...original, goToLogin: login.goToLogin }
})

const { useBotRoster } = await import('@/ui/bots/use-bot-roster')
const { ApiError } = await import('@/api/client')

function room(id: string, name: string, busy: boolean): Room {
  return {
    id, object: 'room', kind: 'group', name, responder_mode: 'mentions',
    lead_bot_id: 'bot_ada', member_bot_ids: ['bot_ada'], active_bot_id: 'bot_ada', busy,
    created_at: '2026-11-30T00:00:00Z', updated_at: '2026-11-30T00:00:00Z',
  }
}

const rooms = [room('r-need', 'Needs', true), room('r-queue', 'Queue', true), room('r-work', 'Work', true), room('r-free', 'Free', false)]
const bots: Bot[] = [{
  id: 'bot_ada', bot_id: 'bot_ada', object: 'bot', source_agent_id: null,
  name: 'Ada', description: null, handle: 'ada', greeting: null, social_prompt: null,
  presence: 'available', contact_scope: null, created_at: 1, updated_at: 2,
}]

function message(id: string, roomId: string, role: RoomMessage['role'], text: string, sessionId: string | null = null): RoomMessage {
  return {
    id, object: 'room.message', room_id: roomId,
    author: role === 'user' ? { kind: 'you' } : { kind: 'bot', bot_id: 'bot_ada' },
    role, text, session_id: sessionId, created_at: '2026-11-30T00:00:01Z',
  }
}

const messages = (roomId: string): RoomMessage[] => {
  if (roomId === 'r-need') return [message('m1', roomId, 'approval', 'Allow push? (a1)', 'sess_1')]
  if (roomId === 'r-queue') return [message('m2', roomId, 'user', 'and then deploy')]
  if (roomId === 'r-work') return [message('m3', roomId, 'assistant', 'On it')]
  return []
}

beforeEach(() => {
  for (const fn of Object.values(apiMock)) fn.mockReset()
  login.goToLogin.mockReset()
  apiMock.listRooms.mockResolvedValue({ object: 'list', data: rooms })
  apiMock.listBots.mockResolvedValue({ object: 'list', data: bots })
  apiMock.listRoomMessages.mockImplementation(async (id: string) => ({ object: 'list', data: messages(id) }))
  apiMock.getSession.mockImplementation(async (id: string) => ({
    id, status: 'requires_action', required_actions: [{
      type: 'approval', id: 'a1', kind: 'tool_approval', prompt: 'Allow push?', options: ['approve', 'deny'],
    }],
  }))
  apiMock.listSchedules.mockResolvedValue({ object: 'list', data: [] })
  apiMock.listSessions.mockResolvedValue({ object: 'list', data: [] })
})
afterEach(() => cleanup())

describe('useBotRoster', () => {
  it('derives every room status from the same stored and live state', async () => {
    const { result } = renderHook(() => useBotRoster())
    await waitFor(() => expect(result.current.loaded).toBe(true))
    expect(result.current.statusByRoomId).toEqual({
      'r-need': 'needs you', 'r-queue': 'queued', 'r-work': 'working', 'r-free': 'available',
    })
    expect(result.current.queuedByRoomId['r-queue']).toBe(1)
    expect(result.current.bots).toEqual(bots)
    expect(result.current.rooms).toEqual(rooms)
    expect(result.current.error).toBeNull()
  })

  it('reads an active routine into the roster', async () => {
    apiMock.listSchedules.mockResolvedValue({ object: 'list', data: [{
      id: 'sched_1', object: 'agent.schedule', title: 'Weekly report', prompt: 'Report',
      timing: { kind: 'weekly', weekly: { time: '07:30:00', time_zone: 'UTC', weekdays: [1, 2, 3, 4, 5] } },
      status: 'active', next_run_at: '2026-12-01T07:30:00Z', created_at: '2026-11-01T00:00:00Z',
      updated_at: '2026-11-01T00:00:00Z', revision: 'r1', session_id: 'sess_routine',
      running: false, last_run: null,
    }] })
    apiMock.listSessions.mockResolvedValue({ object: 'list', data: [{ id: 'sess_routine' }] })
    const { result } = renderHook(() => useBotRoster())
    await waitFor(() => expect(result.current.loaded).toBe(true))
    expect(result.current.routineByBotId).toEqual({ bot_ada: 'Weekdays at 7:30 AM' })
    expect(result.current.error).toBeNull()
  })

  it('leaves the roster intact when routine lookup fails', async () => {
    apiMock.listSchedules.mockRejectedValue(new ApiError(500, 'error', 'no schedules'))
    const { result } = renderHook(() => useBotRoster())
    await waitFor(() => expect(result.current.loaded).toBe(true))
    expect(result.current.error).toBeNull()
    expect(result.current.bots).toEqual(bots)
    expect(result.current.routineByBotId).toEqual({})
  })

  it('reports a load failure inline', async () => {
    apiMock.listRooms.mockRejectedValue(new ApiError(500, 'error', 'nope'))
    const { result } = renderHook(() => useBotRoster())
    await waitFor(() => expect(result.current.loaded).toBe(true))
    expect(result.current.error).toBe('nope')
    expect(login.goToLogin).not.toHaveBeenCalled()
  })

  it('sends a signed-out owner to login', async () => {
    apiMock.listRooms.mockRejectedValue(new ApiError(401, 'unauthorized', 'bye'))
    renderHook(() => useBotRoster())
    await waitFor(() => expect(login.goToLogin).toHaveBeenCalled())
  })

  it('shares one load across mounted consumers', async () => {
    const first = renderHook(() => useBotRoster())
    const second = renderHook(() => useBotRoster())
    await waitFor(() => expect(first.result.current.loaded).toBe(true))
    await waitFor(() => expect(second.result.current.loaded).toBe(true))
    expect(apiMock.listRooms).toHaveBeenCalledTimes(1)
  })

  it('refreshes every consumer when a roster change is announced', async () => {
    const first = renderHook(() => useBotRoster())
    const second = renderHook(() => useBotRoster())
    await waitFor(() => expect(first.result.current.loaded).toBe(true))
    await waitFor(() => expect(second.result.current.loaded).toBe(true))
    apiMock.listRooms.mockResolvedValue({ object: 'list', data: [...rooms, room('r-new', 'New', false)] })
    act(() => { window.dispatchEvent(new Event('agentry:bot-roster-changed')) })
    await waitFor(() => expect(first.result.current.rooms).toHaveLength(5))
    await waitFor(() => expect(second.result.current.rooms).toHaveLength(5))
    expect(apiMock.listRooms).toHaveBeenCalledTimes(2)
  })

  it('replaces the roster when refreshed', async () => {
    const { result } = renderHook(() => useBotRoster())
    await waitFor(() => expect(result.current.loaded).toBe(true))
    await act(async () => { await result.current.refresh() })
    expect(apiMock.listRooms).toHaveBeenCalledTimes(2)
  })
})
