// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Room } from '@/api/types'

const apiMock = vi.hoisted(() => ({ listRooms: vi.fn(), deleteRoom: vi.fn(), createRoom: vi.fn(), renameRoom: vi.fn() }))
const nav = vi.hoisted(() => ({ push: vi.fn() }))
vi.mock('@/ui/bots/bot-roster-events', () => ({ announceBotRosterChanged: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: nav.push }) }))
vi.mock('@/api/client', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/api/client')>()
  return { ...original, api: { ...original.api, ...apiMock } }
})
vi.mock('@/chat/use-conversation', () => ({ goToLogin: vi.fn() }))

const { ChatSwitcher } = await import('@/ui/bots/ChatSwitcher')

const at = new Date().toISOString()
const chat = (id: string, name: string): Room => ({
  id, object: 'room', kind: 'dm', name, member_bot_ids: ['bot_a'], busy: false, created_at: at, updated_at: at,
})
const rooms = [chat('r1', 'Alpha'), chat('r2', 'Beta'), chat('r3', 'Gamma')]

describe('ChatSwitcher', () => {
  beforeEach(() => {
    apiMock.listRooms.mockResolvedValue({ object: 'list', data: rooms })
    apiMock.deleteRoom.mockResolvedValue({})
  })
  afterEach(() => { cleanup(); vi.clearAllMocks() })

  async function openPanel(current: Room) {
    const user = userEvent.setup()
    render(<ChatSwitcher botId="bot_a" botName="Ada" room={current} isEmpty={false} onError={vi.fn()} />)
    await user.click(await screen.findByRole('button', { name: /Alpha|Beta|Gamma/ }))
    await screen.findByText('Chats with Ada')
    return user
  }

  it('deletes the selected chats after one confirmation', async () => {
    const user = await openPanel(rooms[2]!)
    await user.click(screen.getByRole('button', { name: 'Select', hidden: true }))
    await user.click(screen.getByRole('checkbox', { name: 'Select Alpha', hidden: true }))
    await user.click(screen.getByRole('checkbox', { name: 'Select Beta', hidden: true }))
    await user.click(screen.getByRole('button', { name: 'Delete 2 chats', hidden: true }))
    await user.click(screen.getAllByRole('button', { name: 'Delete 2 chats', hidden: true }).at(-1)!)
    await waitFor(() => expect(apiMock.deleteRoom).toHaveBeenCalledTimes(2))
    expect(apiMock.deleteRoom).toHaveBeenCalledWith('r1')
    expect(apiMock.deleteRoom).toHaveBeenCalledWith('r2')
    expect(nav.push).not.toHaveBeenCalled()
  })

  it('moves to another chat when the open one is deleted', async () => {
    const user = await openPanel(rooms[0]!)
    await user.click(screen.getByRole('button', { name: 'Select', hidden: true }))
    await user.click(screen.getByRole('checkbox', { name: 'Select Alpha', hidden: true }))
    await user.click(screen.getByRole('button', { name: 'Delete 1 chat', hidden: true }))
    await user.click(screen.getAllByRole('button', { name: 'Delete chat', hidden: true }).at(-1)!)
    await waitFor(() => expect(nav.push).toHaveBeenCalledWith('/bots/bot_a?chat=r2'))
  })
})
