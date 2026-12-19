// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(), usePathname: () => '/plugins' }))

import { api } from '@/api/client'
import { ToolsBrowser } from '@/ui/plugins/ToolsBrowser'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

function serve() {
  vi.spyOn(api, 'listToolGroups').mockResolvedValue({ object: 'list', data: [{ name: 'core', title: 'Core', description: '', locked: true, tokens: 400, defaults: { agent: 'loaded' }, tools: [{ name: 'bash', tokens: 400, description: 'Run a shell command.', parameters: null }] }] })
  vi.spyOn(api, 'listAppTools').mockResolvedValue({ object: 'list', data: [{ id: 'at_1', name: 'gmail_send_email', app: 'gmail', slug: 'GMAIL_SEND_EMAIL', description: 'Sends an email.', inputs: ['to'], write: true, created_at: 1, parameters: { type: 'object', properties: { to: { type: 'string' } }, required: ['to'] } }] })
  vi.spyOn(api, 'listMcpServers').mockResolvedValue({ object: 'list', data: [] })
}

describe('ToolsBrowser', () => {
  it('lists every source in one place and opens a tool', async () => {
    serve()
    render(<ToolsBrowser />)
    expect(await screen.findByText('gmail_send_email')).toBeInTheDocument()
    await userEvent.click(screen.getByText('bash'))
    expect(screen.getByText('Run a shell command.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Try it' })).toBeNull()
  })

  it('runs an app tool from its form, only once the required input is filled', async () => {
    serve()
    const run = vi.spyOn(api, 'runAppTool').mockResolvedValue({ ok: true, result: { id: 'm1' } })
    render(<ToolsBrowser />)
    await userEvent.click(await screen.findByText('gmail_send_email'))
    await userEvent.click(screen.getByRole('button', { name: 'Try it' }))
    await userEvent.click(screen.getByRole('button', { name: 'Run' }))
    expect(await screen.findByText('to is required.')).toBeInTheDocument()
    expect(run).not.toHaveBeenCalled()
    await userEvent.type(within(screen.getByRole('form', { name: 'Try it' })).getByRole('textbox'), 'a@example.com')
    await userEvent.click(screen.getByRole('button', { name: 'Run' }))
    await waitFor(() => expect(run).toHaveBeenCalledWith('at_1', { to: 'a@example.com' }))
  })

  it('deletes an app tool only after confirming', async () => {
    serve()
    const del = vi.spyOn(api, 'deleteAppTool').mockResolvedValue({ id: 'at_1', object: 'app_tool.deleted', deleted: true })
    render(<ToolsBrowser />)
    await userEvent.click(await screen.findByText('gmail_send_email'))
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }))
    expect(del).not.toHaveBeenCalled()
    await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(screen.queryByText('gmail_send_email')).not.toBeInTheDocument())
  })
})
