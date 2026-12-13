// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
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
    const box = screen.getByRole('textbox', { name: 'Message Ada' })
    fireEvent.change(box, { target: { value: 'send it' } })
    fireEvent.keyDown(box, { key: 'Enter' })

    await waitFor(() => expect(sent).toHaveBeenCalledWith('r1', 'send it'))
    expect(onSent).toHaveBeenCalledWith('send it')
  })

  it('gives a card to this bot', async () => {
    vi.spyOn(api, 'listRoomMessages').mockResolvedValue({ data: [] } as never)
    vi.spyOn(api, 'listSessions').mockResolvedValue({ data: [] } as never)
    const onGiveCard = vi.fn()
    render(<OfficeChat bot={{ id: 'b1', name: 'Ada' } as never} rooms={[]} roomId="r1" onSent={() => {}} onGiveCard={onGiveCard} onClose={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Give a card' }))
    expect(onGiveCard).toHaveBeenCalledWith('b1')
  })
})
