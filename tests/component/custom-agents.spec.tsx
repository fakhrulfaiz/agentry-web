// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { isAllowed } from '@/server/allowlist'
import { argsFromText, checkLine } from '@/coding/tools'
import { CodingTools } from '@/ui/settings/CodingTools'
import { envOf } from '@/ui/settings/CustomAgentDialog'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const tool = { id: 'claude-code', name: 'Claude Code', signed_in: true, sign_in: 'code', updated_at: 1_795_000_000, model: null, plan: [], plan_seen_at: null }
const saved = { id: 'ab12cd34', name: 'Mine', command: 'my-agent', args: ['--acp'], env_names: ['MY_KEY'], created_at: 1, updated_at: 1, check: null }

interface Call { method: string; path: string; body: Record<string, unknown> | undefined }

function api(options: { agents?: unknown[]; check?: unknown } = {}) {
  const calls: Call[] = []
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const path = new URL(url, 'http://x').pathname.replace('/api/agentry/agents/', '')
    const method = init?.method ?? 'GET'
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) as Record<string, unknown> : undefined
    calls.push({ method, path, body })
    if (path === 'coding-tools') return Response.json({ object: 'list', data: [tool], preferred: null, secrets_enabled: true })
    if (path === 'coding-agents' && method === 'GET') return Response.json({ object: 'list', data: options.agents ?? [], secrets_enabled: true })
    if (path === 'coding-agents/check') return Response.json(options.check ?? { ok: true, models: [{ id: 'fast', label: 'Fast' }, { id: 'smart', label: 'Smart One' }], models_state: 'confirmed' })
    if (path === 'coding-agents' && method === 'POST') return Response.json({ ...saved, name: body?.['name'], command: body?.['command'] })
    if (path === 'coding-agents/ab12cd34' && method === 'DELETE') return Response.json({ id: 'ab12cd34', deleted: true })
    if (path === 'coding-agents/ab12cd34' && method === 'POST') return Response.json({ ...saved, name: body?.['name'] })
    return Response.json({ error: { code: 'nope', message: 'nope' } }, { status: 404 })
  }))
  return calls
}

describe('Add agent', () => {
  it('checks the command, shows the models it found, and saves the row', async () => {
    const user = userEvent.setup()
    const calls = api()
    render(<CodingTools />)
    await user.click(await screen.findByRole('button', { name: 'Add agent' }))
    const dialog = await screen.findByRole('dialog')
    await user.type(within(dialog).getByLabelText('Name'), 'Mine')
    await user.type(within(dialog).getByLabelText('Command'), 'my-agent')
    await user.type(within(dialog).getByLabelText(/Arguments/), '--acp')
    await user.click(within(dialog).getByRole('button', { name: 'Add variable' }))
    await user.type(within(dialog).getByLabelText('Variable name'), 'MY_KEY')
    const value = within(dialog).getByLabelText('Value of MY_KEY')
    expect(value).toHaveAttribute('type', 'password')
    await user.type(value, 's3cret')
    await user.click(within(dialog).getByRole('button', { name: 'Check' }))
    expect(await within(dialog).findByText('Works · 2 models')).toBeInTheDocument()
    expect(within(dialog).getByText('Fast, Smart One')).toBeInTheDocument()
    expect(calls.find((c) => c.path === 'coding-agents/check')?.body).toEqual({ name: 'Mine', command: 'my-agent', args: ['--acp'], env: { MY_KEY: 's3cret' } })
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(await screen.findByText(/my-agent/)).toBeInTheDocument()
    expect(calls.find((c) => c.method === 'POST' && c.path === 'coding-agents')?.body).toEqual({ name: 'Mine', command: 'my-agent', args: ['--acp'], env: { MY_KEY: 's3cret' } })
  })

  it('says when the agent needs a sign-in or fails', async () => {
    const user = userEvent.setup()
    api({ check: { ok: false, needs_sign_in: true, models_state: 'signedOut', error: 'The agent needs you to sign in. Run it in a terminal once.' } })
    render(<CodingTools />)
    await user.click(await screen.findByRole('button', { name: 'Add agent' }))
    const dialog = await screen.findByRole('dialog')
    await user.type(within(dialog).getByLabelText('Command'), 'my-agent')
    await user.click(within(dialog).getByRole('button', { name: 'Check' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('needs you to sign in')
  })

  it('edits a saved agent keeping its secret, and removes it', async () => {
    const user = userEvent.setup()
    const calls = api({ agents: [saved] })
    render(<CodingTools />)
    await user.click(await screen.findByRole('button', { name: 'More for Mine' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Edit' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByLabelText('Value of MY_KEY')).toHaveAttribute('placeholder', 'Unchanged')
    await user.clear(within(dialog).getByLabelText('Name'))
    await user.type(within(dialog).getByLabelText('Name'), 'Renamed')
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(await screen.findByText('Renamed')).toBeInTheDocument()
    expect(calls.find((c) => c.path === 'coding-agents/ab12cd34' && c.method === 'POST')?.body).toEqual({ name: 'Renamed', command: 'my-agent', args: ['--acp'], env: { MY_KEY: null } })
    await user.click(screen.getByRole('button', { name: 'More for Renamed' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Remove' }))
    await vi.waitFor(() => expect(screen.queryByText('Renamed')).toBeNull())
  })
})

describe('helpers', () => {
  it('turns lines into arguments, rows into env, and a check into words', () => {
    expect(argsFromText(' --acp \n\n--x ')).toEqual(['--acp', '--x'])
    expect(envOf([{ key: 1, name: 'A', value: '', saved: true }, { key: 2, name: 'B', value: 'v', saved: true }, { key: 3, name: ' ', value: 'x', saved: false }, { key: 4, name: 'C', value: '', saved: false }])).toEqual({ A: null, B: 'v' })
    expect(checkLine({ ok: true, name: 'Fake', version: '1.2', models: [{ id: 'a', label: 'A' }] })).toBe('Works: Fake 1.2 · 1 model')
    expect(checkLine({ ok: false, error: 'boom' })).toBe('boom')
  })
})

describe('proxy allow-list', () => {
  it.each([
    ['GET', '/agents/harnesses'],
    ['GET', '/agents/coding-agents'],
    ['POST', '/agents/coding-agents'],
    ['POST', '/agents/coding-agents/check'],
    ['POST', '/agents/coding-agents/ab12cd34'],
    ['DELETE', '/agents/coding-agents/ab12cd34'],
    ['POST', '/agents/coding-agents/ab12cd34/check'],
  ])('allows %s %s', (method, path) => { expect(isAllowed(method, path)).toBe(true) })

  it.each([
    ['POST', '/agents/harnesses'],
    ['PUT', '/agents/coding-agents/ab12cd34'],
    ['GET', '/agents/coding-agents/ab12cd34/check'],
    ['DELETE', '/agents/coding-agents'],
  ])('refuses %s %s', (method, path) => { expect(isAllowed(method, path)).toBe(false) })
})
