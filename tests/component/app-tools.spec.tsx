// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AppTools } from '@/ui/settings/AppTools'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const tool = (id: string, name: string, write = false) => ({
  id, name, app: 'gmail', slug: 'GMAIL_LIST_LABELS', description: 'List labels', inputs: ['query', 'limit'], write, created_at: 1,
})

describe('AppTools', () => {
  it('lists tools and deletes one after confirming', async () => {
    const user = userEvent.setup()
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) =>
      init?.method === 'DELETE'
        ? Response.json({ id: 'at_1', object: 'app_tool.deleted', deleted: true })
        : Response.json({ object: 'list', data: [tool('at_1', 'gmail_list_labels', true), tool('at_2', 'gmail_find_mail')] }))
    vi.stubGlobal('fetch', fetchMock)
    render(<AppTools />)
    expect(await screen.findByText('gmail_list_labels')).toBeInTheDocument()
    expect(screen.getByText(/runs GMAIL_LIST_LABELS · inputs: query, limit · Writes, asks first/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Delete gmail_list_labels' }))
    const dialog = await screen.findByRole('alertdialog')
    expect(within(dialog).getByText(/Agents stop seeing it in new chats/)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(screen.queryByText('gmail_list_labels')).not.toBeInTheDocument())
    expect(screen.getByText('gmail_find_mail')).toBeInTheDocument()
    const del = fetchMock.mock.calls.find(([, init]) => init?.method === 'DELETE')
    expect(String(del?.[0])).toBe('/api/agentry/agents/app-tools/at_1')
  })

  it('shows one line when there are none', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ object: 'list', data: [] })))
    render(<AppTools />)
    expect(await screen.findByText(/No app tools yet/)).toBeInTheDocument()
  })
})
