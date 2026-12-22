// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { harnessesMemo } from '@/coding/use-harnesses'
import { isAllowed } from '@/server/allowlist'
import { clearPageCache } from '@/ui/page-cache'
import { AgentsPage } from '@/ui/agents/AgentsPage'

const { apiMock, nav, state } = vi.hoisted(() => ({
  apiMock: { listAgents: vi.fn(async () => ({ data: [] as object[] })) },
  nav: { params: new URLSearchParams() },
  state: { agents: [] as object[], inside: (_url: string): Response => Response.json({}) },
}))
vi.mock('@/api/client', async (orig) => ({ ...(await orig<object>()), api: apiMock }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), useSearchParams: () => nav.params }))

const desk = { id: 'dock/desk', name: 'Desk', kind: 'agent', description: 'Sorts mail', framework: 'langgraph', available: true, where: ['desktop'], models: [], default_model: 'm-1' }
const inside = { id: 'dock/desk', ok: true, packages: null, env: [{ name: 'DESK_KEY', set: false }], warnings: [], graph: { nodes: [{ id: '__start__', kind: 'start' }, { id: 'sort', kind: 'function', source: 'def sort(): pass', prompts: [{ name: '', text: '<b>Sort it</b>' }] }], edges: [{ from: '__start__', to: 'sort', conditional: false, label: '' }] }, page: { url: 'http://127.0.0.1:1/#/a/desk', local: true } }

beforeEach(() => {
  harnessesMemo.clear()
  clearPageCache()
  state.agents = [desk]
  state.inside = () => Response.json(inside)
  vi.stubGlobal('fetch', vi.fn(async (url: string) => (String(url).includes('/inside') ? state.inside(String(url)) : Response.json({ object: 'list', data: state.agents }))))
})
afterEach(() => { cleanup(); nav.params = new URLSearchParams(); vi.unstubAllGlobals() })

describe('external agents on the Agents page', () => {
  it('are listed when there is no saved agent, with the reason of one that is not ready, and follow the search', async () => {
    state.agents = [desk, { ...desk, id: 'dock/bill', name: 'Bill', framework: 'other', available: false, reason: 'Bill needs BILL_KEY' }]
    render(<AgentsPage />)
    const list = await screen.findByRole('list', { name: 'External agents' })
    expect(within(list).getByRole('link', { name: 'Desk' })).toHaveAttribute('href', '/agents?external=dock%2Fdesk')
    expect(within(list).getByText('Bill needs BILL_KEY')).toBeInTheDocument()
    expect(screen.queryByText('No agents yet.')).toBeNull()
    await userEvent.type(screen.getByLabelText('Search agents'), 'langgraph')
    expect(screen.queryByText('Bill')).toBeNull()
    await userEvent.type(screen.getByLabelText('Search agents'), 'zzz')
    expect(screen.getByText('No agents match your search.')).toBeInTheDocument()
  })

  it('add nothing when there are none', async () => {
    state.agents = []
    render(<AgentsPage />)
    expect(await screen.findByText('No agents yet.')).toBeInTheDocument()
    expect(screen.queryByText('External agents')).toBeNull()
  })

  it('open as a picture whose nodes show their details as plain text', async () => {
    nav.params = new URLSearchParams('external=dock/desk')
    render(<AgentsPage />)
    await userEvent.click(await screen.findByRole('button', { name: /^sort, Function/ }))
    expect(screen.getByText('<b>Sort it</b>')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Close details' }))
    expect(screen.getByText('DESK_KEY')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'New chat' })).toHaveAttribute('href', '/?runs_on=dock%2Fdesk')
    expect(screen.getByRole('link', { name: /Edit in Agent dock/ })).toHaveAttribute('href', inside.page.url)
  })

  it('open without a picture when it has none', async () => {
    nav.params = new URLSearchParams('external=dock/desk')
    state.agents = [{ ...desk, framework: 'python' }]
    state.inside = () => Response.json({ ...inside, graph: undefined })
    render(<AgentsPage />)
    expect(await screen.findByText('This agent has no picture.')).toBeInTheDocument()
    expect(screen.getByText('Python · Ready')).toBeInTheDocument()
    expect(screen.getByText('DESK_KEY')).toBeInTheDocument()
    expect(document.querySelector('img[src="/logos/python.svg"]')).toBeNull()
  })

  it('say why one cannot be shown, and look again', async () => {
    nav.params = new URLSearchParams('external=dock/desk')
    state.inside = () => Response.json({ error: { message: 'The service is down' } }, { status: 503 })
    render(<AgentsPage />)
    expect(await screen.findByText('The service is down')).toBeInTheDocument()
    state.inside = (url) => Response.json(url.endsWith('?refresh=1') ? { ...inside, ok: false, problem: 'No module named x', graph: undefined, where: { file: 'graph.py', line: 2 } } : {})
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('No module named x')).toBeInTheDocument()
    expect(screen.getByText('graph.py, line 2')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'New chat' })).toHaveAttribute('aria-disabled', 'true')
  })
})

it('the proxy lets only this one read through', () => {
  expect(isAllowed('GET', '/agents/external/dock/desk/inside')).toBe(true)
  expect(isAllowed('POST', '/agents/external/dock/desk/inside')).toBe(false)
  expect(isAllowed('GET', '/agents/external/dock/desk/files')).toBe(false)
  expect(isAllowed('GET', '/agents/external/dock/..%2Fx/inside')).toBe(false)
})
