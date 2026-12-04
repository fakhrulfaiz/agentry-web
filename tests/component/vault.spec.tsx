// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { OAIApprovalAction } from '@/api/types'
import { ApprovalCard } from '@/ui/chat/ApprovalCard'
import { VaultPage } from '@/ui/settings/VaultPage'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const secret = (name: string, agents: 'all' | string[] = 'all') => ({ object: 'vault.secret', name, note: 'repo access', agents, last4: 'ab12', created_at: 1, updated_at: 2 })

function api(list: unknown[], enabled = true) {
  return vi.fn(async (url: string, init?: RequestInit) => {
    const u = String(url)
    if (u.endsWith('/agents/vault/secrets') && (init?.method ?? 'GET') === 'GET') return Response.json({ object: 'list', enabled, data: list })
    if (u.includes('/agents/vault/secrets/') && init?.method === 'PUT') {
      const body = JSON.parse(String(init.body)) as { agents?: unknown; note?: string | null }
      return Response.json({ ...secret(u.split('/').pop()!, (body.agents as never) ?? 'all'), note: body.note ?? null })
    }
    if (init?.method === 'DELETE') return Response.json({ object: 'vault.secret.deleted', deleted: true })
    if (u.includes('/agents?')) return Response.json({ object: 'list', data: [{ id: 'agent-1', name: 'Coder' }] })
    if (u.endsWith('/bots')) return Response.json({ object: 'list', data: [] })
    return Response.json({})
  })
}

describe('Vault page', () => {
  it('lists secrets without values and deletes after confirming', async () => {
    const user = userEvent.setup()
    const fetchMock = api([secret('GITHUB_TOKEN')])
    vi.stubGlobal('fetch', fetchMock)
    render(<VaultPage />)
    expect(await screen.findByText('GITHUB_TOKEN')).toBeInTheDocument()
    expect(screen.getByText(/repo access · All agents · •••• ab12/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Delete GITHUB_TOKEN' }))
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(screen.queryByText('GITHUB_TOKEN')).not.toBeInTheDocument())
  })

  it('adds a secret with value, note and chosen agents', async () => {
    const user = userEvent.setup()
    const fetchMock = api([])
    vi.stubGlobal('fetch', fetchMock)
    render(<VaultPage />)
    await user.click(await screen.findByRole('button', { name: 'Add secret' }))
    await user.type(screen.getByLabelText('Name'), 'npm-token')
    expect(screen.getByLabelText('Name')).toHaveValue('NPM_TOKEN')
    await user.type(screen.getByLabelText('Value'), 'npm_secret_1')
    await user.type(screen.getByLabelText(/Note/), 'publish')
    await user.click(screen.getByLabelText('Choose agents'))
    await user.click(await screen.findByLabelText('Coder'))
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'PUT')).toBe(true))
    const put = fetchMock.mock.calls.find(([, init]) => init?.method === 'PUT')!
    expect(String(put[0])).toBe('/api/agentry/agents/vault/secrets/NPM_TOKEN')
    expect(JSON.parse(String(put[1]!.body))).toEqual({ value: 'npm_secret_1', note: 'publish', agents: ['agent-1'] })
  })

  it('editing with an empty value keeps it', async () => {
    const user = userEvent.setup()
    const fetchMock = api([secret('GITHUB_TOKEN')])
    vi.stubGlobal('fetch', fetchMock)
    render(<VaultPage />)
    await user.click(await screen.findByRole('button', { name: 'Edit GITHUB_TOKEN' }))
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'PUT')).toBe(true))
    const put = fetchMock.mock.calls.find(([, init]) => init?.method === 'PUT')!
    expect(JSON.parse(String(put[1]!.body))).not.toHaveProperty('value')
  })

  it('says when the server cannot store secrets', async () => {
    vi.stubGlobal('fetch', api([], false))
    render(<VaultPage />)
    expect(await screen.findByText(/AGENTRY_SECRETS_KEY/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add secret' })).toBeNull()
  })
})

describe('secret request card', () => {
  const action: OAIApprovalAction = { type: 'approval', id: 'act_1', kind: 'tool_approval', prompt: 'Wants a secret named GITHUB_TOKEN: push the branch', options: ['approve', 'deny'], tool_name: 'secret_request' } as OAIApprovalAction

  it('saves the value, then approves without the value', async () => {
    const user = userEvent.setup()
    const fetchMock = api([])
    vi.stubGlobal('fetch', fetchMock)
    const answer = vi.fn(async () => undefined)
    render(<ApprovalCard action={action} answer={answer} />)
    expect(screen.getByText('push the branch')).toBeInTheDocument()
    await user.type(screen.getByLabelText('Value'), 'ghp_secret_9')
    await user.click(screen.getByRole('button', { name: 'Save and allow' }))
    await waitFor(() => expect(answer).toHaveBeenCalledWith('act_1', { decision: 'approve' }))
    const put = fetchMock.mock.calls.find(([, init]) => init?.method === 'PUT')!
    expect(JSON.parse(String(put[1]!.body))).toEqual({ value: 'ghp_secret_9', agents: [] })
    expect(JSON.stringify(answer.mock.calls)).not.toContain('ghp_secret_9')
  })

  it('deny saves nothing; a failed save does not approve', async () => {
    const user = userEvent.setup()
    const fetchMock = vi.fn(async (_u: string, init?: RequestInit) => init?.method === 'PUT' ? Response.json({ error: { message: 'nope' } }, { status: 400 }) : Response.json({ object: 'list', enabled: true, data: [] }))
    vi.stubGlobal('fetch', fetchMock)
    const answer = vi.fn(async () => undefined)
    render(<ApprovalCard action={action} answer={answer} />)
    await user.type(screen.getByLabelText('Value'), 'ghp_secret_9')
    await user.click(screen.getByRole('button', { name: 'Save and allow' }))
    expect((await screen.findAllByRole('alert')).length).toBeGreaterThan(0)
    expect(answer).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Deny' }))
    await waitFor(() => expect(answer).toHaveBeenCalledWith('act_1', { decision: 'deny' }))
  })
})
