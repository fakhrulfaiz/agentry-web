// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '@/api/client'
import { OfficeChat } from '@/ui/bots/office/OfficeChat'
import '../helpers/dom'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('office chat', () => {
  it('shows the chat’s lines and sends what you type', async () => {
    vi.spyOn(api, 'listRoomMessages').mockResolvedValue({
      data: [{ id: 'm1', role: 'assistant', text: 'Report is ready', session_id: null }],
    } as never)
    vi.spyOn(api, 'listSessions').mockResolvedValue({ data: [] } as never)
    const sent = vi.spyOn(api, 'sendRoomMessage').mockResolvedValue({} as never)
    const onSent = vi.fn()
    render(<OfficeChat bot={{ id: 'b1', name: 'Ada' } as never} rooms={[]} roomId="r1" onSent={onSent} onClose={() => {}} />)

    expect(await screen.findByText('Report is ready')).toBeTruthy()
    const user = userEvent.setup()
    await user.click(screen.getByLabelText('Message input'))
    await user.keyboard('send it{Enter}')

    await waitFor(() => expect(sent).toHaveBeenCalledWith('r1', 'send it'))
    expect(onSent).toHaveBeenCalledWith('send it')
    // A bot takes words only: nothing to attach a file with.
    expect(screen.queryByRole('button', { name: 'Attach files' })).toBeNull()
  })

  it('gives a card to this bot', async () => {
    vi.spyOn(api, 'listRoomMessages').mockResolvedValue({ data: [] } as never)
    vi.spyOn(api, 'listSessions').mockResolvedValue({ data: [] } as never)
    const onGiveCard = vi.fn()
    render(<OfficeChat bot={{ id: 'b1', name: 'Ada' } as never} rooms={[]} roomId="r1" onSent={() => {}} onGiveCard={onGiveCard} onClose={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Give a card' }))
    expect(onGiveCard).toHaveBeenCalledWith('b1')
  })

  it('shows the question of a Kanban card and starts a new chat', async () => {
    const lines = vi.spyOn(api, 'listRoomMessages').mockResolvedValue({ data: [] } as never)
    vi.spyOn(api, 'listSessions').mockResolvedValue({ data: [] } as never)
    const session = vi.spyOn(api, 'getSession').mockReturnValue(new Promise(() => {}))
    const created = vi.spyOn(api, 'createRoom').mockResolvedValue({ id: 'r2' } as never)
    render(<OfficeChat bot={{ id: 'b1', name: 'Ada' } as never} rooms={[]} roomId="r1" card={{ title: 'Research', sessionId: 'sess_card', status: 'running', summary: null }} onSent={() => {}} onClose={() => {}} />)
    expect(screen.getByText('Kanban card: Research · In progress')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Open card chat' }).getAttribute('href')).toBe('/bots/chat/sess_card')
    await waitFor(() => expect(session).toHaveBeenCalledWith('sess_card'))
    fireEvent.click(screen.getByRole('button', { name: 'New chat' }))
    await waitFor(() => expect(lines).toHaveBeenCalledWith('r2'))
    expect(created).toHaveBeenCalledWith({ member_bot_ids: ['b1'] })
  })
})
