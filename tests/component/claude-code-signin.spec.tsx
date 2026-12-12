// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { isAllowed } from '@/server/allowlist'
import { loadDelegateCatalog } from '@/agents/delegation'
import { ClaudeCodeSignIn } from '@/ui/settings/ClaudeCodeSignIn'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const status = (over: Record<string, unknown> = {}) => ({ object: 'connector.claude_code', enabled: true, secrets_enabled: true, configured: false, updated_at: null, delegate_id: 'claude-code', ...over })

function stubApi(responses: Record<string, unknown>) {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const key = `${init?.method ?? 'GET'} ${new URL(url, 'http://x').pathname.replace('/api/agentry/agents/connectors/claude-code', '')}`
    return key in responses ? Response.json(responses[key]) : Response.json({ error: { code: 'nope', message: 'nope' } }, { status: 404 })
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('Claude Code sign-in card', () => {
  it('says Claude Code is off when the deployment has the helper off', async () => {
    stubApi({ 'GET ': status({ enabled: false }) })
    render(<ClaudeCodeSignIn />)
    expect(await screen.findByText(/turned off on this server/)).toBeInTheDocument()
  })

  it('opens the sign-in page, finishes with the pasted code and then offers Sign out', async () => {
    const user = userEvent.setup()
    const fetchMock = stubApi({
      'GET ': status(),
      'POST /sign-in': { object: 'connector.claude_code.sign_in', id: 'f1', url: 'https://claude.com/cai/oauth/authorize?code=true' },
      'POST /sign-in/complete': status({ configured: true, updated_at: 1_795_000_000 }),
      'DELETE ': status(),
    })
    render(<ClaudeCodeSignIn />)
    await user.click(await screen.findByRole('button', { name: 'Sign in to Claude' }))
    const link = await screen.findByRole('link', { name: /Open sign-in page/ })
    expect(link).toHaveAttribute('href', 'https://claude.com/cai/oauth/authorize?code=true')
    await user.type(screen.getByLabelText('Paste the code it shows'), 'GOODCODE#abc')
    await user.click(screen.getByRole('button', { name: 'Finish sign-in' }))
    expect(await screen.findByText(/^Signed in/)).toBeInTheDocument()
    const complete = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/sign-in/complete'))
    expect(complete?.[1]?.body).toBe(JSON.stringify({ id: 'f1', code: 'GOODCODE#abc' }))
    await user.click(screen.getByRole('button', { name: 'Sign out' }))
    expect(await screen.findByRole('button', { name: 'Sign in to Claude' })).toBeInTheDocument()
  })

  it('shows the API\'s reason when the code is refused', async () => {
    const user = userEvent.setup()
    const refuse = Response.json({ error: { code: 'claude_sign_in_rejected', message: 'Anthropic did not accept that code. Start sign-in again and paste the whole code it shows.' } }, { status: 400 })
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      const path = new URL(url, 'http://x').pathname
      if (path.endsWith('/sign-in/complete')) return refuse
      if (path.endsWith('/sign-in') && init?.method === 'POST') return Response.json({ object: 'x', id: 'f1', url: 'https://claude.com/x' })
      return Response.json(status())
    })
    vi.stubGlobal('fetch', fetchMock)
    render(<ClaudeCodeSignIn />)
    await user.click(await screen.findByRole('button', { name: 'Sign in to Claude' }))
    await user.type(await screen.findByLabelText('Paste the code it shows'), 'WRONGCODE#abc')
    await user.click(screen.getByRole('button', { name: 'Finish sign-in' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Anthropic did not accept that code')
  })
})

describe('Claude Code in the agent editor and proxy', () => {
  it('lists Claude Code as a choosable delegate only when the deployment has it on', async () => {
    const answer = (enabled: boolean) => vi.fn(async (url: string) => {
      const path = new URL(url, 'http://x').pathname
      if (path.endsWith('/connectors/claude-code')) return Response.json(status({ enabled }))
      return Response.json({ object: 'list', data: [] })
    })
    vi.stubGlobal('fetch', answer(true))
    expect((await loadDelegateCatalog()).find((entry) => entry.id === 'claude-code')).toMatchObject({ label: 'Claude Code', selectable: true })
    vi.stubGlobal('fetch', answer(false))
    expect((await loadDelegateCatalog()).some((entry) => entry.id === 'claude-code')).toBe(false)
  })

  it('allows only the sign-in routes through the proxy', () => {
    expect(isAllowed('GET', '/agents/connectors/claude-code')).toBe(true)
    expect(isAllowed('POST', '/agents/connectors/claude-code/sign-in')).toBe(true)
    expect(isAllowed('POST', '/agents/connectors/claude-code/sign-in/complete')).toBe(true)
    expect(isAllowed('DELETE', '/agents/connectors/claude-code/sign-in/abc-123')).toBe(true)
    expect(isAllowed('POST', '/agents/connectors/claude-code')).toBe(false)
    expect(isAllowed('GET', '/agents/connectors/claude-code/sign-in')).toBe(false)
  })
})
