// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SandboxEnvironment, SandboxProvider, SandboxService, SandboxServiceList } from '@/api/types'
import { isAllowed } from '@/server/allowlist'

const apiMock = vi.hoisted(() => ({
  testSandboxService: vi.fn(), addSandboxService: vi.fn(), updateSandboxService: vi.fn(), removeSandboxService: vi.fn(), checkSandboxService: vi.fn(), setSandboxDefault: vi.fn(), listSandboxServices: vi.fn(),
}))
vi.mock('@/api/client', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/api/client')>()), api: apiMock }))
vi.mock('@/chat/use-conversation', () => ({ goToLogin: vi.fn() }))

const { RunsOnTab } = await import('@/ui/sandboxes/RunsOnTab')
const { locationsOf } = await import('@/sandboxes/services')

const HOME = `sbs_${'a'.repeat(32)}`
const service = (more: Partial<SandboxService> = {}): SandboxService => ({ id: HOME, object: 'agent.sandbox_service', name: 'Home Docker', managed: false, is_default: false, state: 'ready', address: 'http://127.0.0.1:3090', sandboxes: 2, ...more })
const list = (data: SandboxService[], more: Partial<SandboxServiceList> = {}): SandboxServiceList => ({ object: 'list', here: 'computer', default_id: null, can_manage: true, data, ...more })
const providers = [{ object: 'sandbox.provider', name: 'host', default: true, capabilities: { templateFields: [], files: true, exec: true } }] as unknown as SandboxProvider[]

const onServices = vi.fn()
function show(services: SandboxServiceList, environments: SandboxEnvironment[] = []) {
  render(<RunsOnTab locations={locationsOf(providers, services, true)} services={services} environments={environments} places={[]} me={null} onServices={onServices} onChanged={() => {}} />)
}
beforeEach(() => { for (const fn of [...Object.values(apiMock), onServices]) fn.mockReset() })
afterEach(() => { cleanup(); delete (window as unknown as { agentryHost?: unknown }).agentryHost })

describe('sandbox services', () => {
  it('connects one only after it answered: a refused key is shown at its step and nothing is saved', async () => {
    const user = userEvent.setup()
    show(list([]))
    expect(within(screen.getByRole('group', { name: 'Sandbox services' })).getByText('This computer')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Connect a sandbox service' }))
    await user.type(await screen.findByLabelText(/^Name/), 'Home Docker')
    await user.type(screen.getByLabelText(/^Address/), 'http://127.0.0.1:3090')
    await user.type(screen.getByLabelText(/^Key/, { selector: 'input' }), 'wrong')
    apiMock.testSandboxService.mockResolvedValue({ ok: false, code: 'key-rejected', message: 'The sandbox service rejected the key' })
    await user.click(screen.getByRole('button', { name: 'Connect' }))
    expect(await screen.findByRole('listitem', { name: 'Key accepted: Failed' })).toHaveTextContent('The sandbox service rejected the key')
    expect(screen.getByRole('listitem', { name: 'Reached: Done' })).toBeInTheDocument()
    expect(apiMock.addSandboxService).not.toHaveBeenCalled()
    // Its own computer: 127.0.0.1 is right there.
    expect(screen.queryByText(/the Agentry server itself/)).toBeNull()

    apiMock.testSandboxService.mockResolvedValue({ ok: true, chat_helper: 'ready' })
    apiMock.addSandboxService.mockResolvedValue(list([service()]))
    await user.type(screen.getByLabelText(/^Key/, { selector: 'input' }), '-now-right')
    await user.click(screen.getByRole('button', { name: 'Connect' }))
    await waitFor(() => expect(apiMock.addSandboxService).toHaveBeenCalledWith({ name: 'Home Docker', address: 'http://127.0.0.1:3090', key: 'wrong-now-right' }))
    expect(onServices).toHaveBeenCalledWith(list([service()]))
  })

  it('one without the chat helper asks first; on a server a loopback address warns', async () => {
    const user = userEvent.setup()
    show(list([], { here: 'server' }))
    await user.click(screen.getByRole('button', { name: 'Connect a sandbox service' }))
    await user.type(await screen.findByLabelText(/^Name/), 'A')
    await user.type(screen.getByLabelText(/^Address/), 'http://localhost:3090')
    await user.type(screen.getByLabelText(/^Key/, { selector: 'input' }), 'k')
    expect(screen.getByText('This address is the Agentry server itself, not your computer.')).toBeInTheDocument()
    apiMock.testSandboxService.mockResolvedValue({ ok: true, chat_helper: 'missing' })
    await user.click(screen.getByRole('button', { name: 'Connect' }))
    expect(await screen.findByRole('button', { name: 'Connect anyway' })).toBeInTheDocument()
    expect(apiMock.addSandboxService).not.toHaveBeenCalled()
    apiMock.addSandboxService.mockResolvedValue(list([]))
    await user.click(screen.getByRole('button', { name: 'Connect anyway' }))
    await waitFor(() => expect(apiMock.addSandboxService).toHaveBeenCalledTimes(1))
  })

  it('one that is down says why and is tried again; removing says how many sandboxes stop working', async () => {
    const user = userEvent.setup()
    show(list([service({ state: 'down', message: 'The sandbox service is not reachable' })]))
    expect(screen.getByText('The sandbox service is not reachable')).toBeInTheDocument()
    apiMock.checkSandboxService.mockResolvedValue(list([service()]))
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(onServices).toHaveBeenCalledWith(list([service()])))
    await user.click(screen.getByRole('button', { name: 'More for Home Docker' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Remove' }))
    expect(await screen.findByText('2 sandboxes on it cannot be used until you connect it again. Nothing on the service is deleted.')).toBeInTheDocument()
    apiMock.removeSandboxService.mockResolvedValue(list([]))
    await user.click(screen.getByRole('button', { name: 'Remove' }))
    await waitFor(() => expect(apiMock.removeSandboxService).toHaveBeenCalledWith(HOME))
  })

  it('someone who is not an admin sees the list and can change nothing; the one set on the server cannot be removed', async () => {
    const user = userEvent.setup()
    show(list([{ ...service(), address: undefined, sandboxes: undefined } as SandboxService], { can_manage: false }))
    expect(screen.queryByRole('button', { name: 'Connect a sandbox service' })).toBeNull()
    expect(screen.queryByRole('button', { name: /^More for/ })).toBeNull()
    cleanup()
    show(list([service({ id: 'default', name: 'Sandbox service', managed: true })], { here: 'server' }))
    await user.click(screen.getByRole('button', { name: 'More for Sandbox service' }))
    expect((await screen.findAllByRole('menuitem')).map((item) => item.textContent)).toEqual(['Make default'])
  })

  it('the desktop app sets one up in this computer\'s Docker, step by step, and says why a step failed', async () => {
    const user = userEvent.setup()
    let answer: object = { docker: 'found' }
    const call = vi.fn(async (_name: string, input: { action: string }) => (input.action === 'state' ? answer : { ok: true }))
    Object.assign(window, { agentryHost: { chooseFolder: vi.fn(), call } })
    show(list([]))
    await user.click(screen.getByRole('button', { name: 'Connect a sandbox service' }))
    expect(await screen.findByText(/full control of Docker/)).toBeInTheDocument()
    expect(call).not.toHaveBeenCalledWith('sandbox-setup', { action: 'start' })
    answer = { docker: 'found', progress: { step: 'download', error: 'The disk is full.' } }
    await user.click(screen.getByRole('button', { name: 'Set up' }))
    expect(call).toHaveBeenCalledWith('sandbox-setup', { action: 'start' })
    expect(await screen.findByRole('listitem', { name: 'Downloading: Failed' }, { timeout: 3000 })).toHaveTextContent('The disk is full.')
    answer = { docker: 'found', address: 'http://127.0.0.1:3090', progress: { step: 'done' } }
    apiMock.listSandboxServices.mockResolvedValue(list([service()]))
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(onServices).toHaveBeenCalledWith(list([service()])), { timeout: 3000 })
    expect(screen.queryByRole('button', { name: 'Set up' })).not.toBeInTheDocument()
    await user.click(await screen.findByRole('button', { name: 'Done' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument())
  })

  it('the desktop app connects E2B or Daytona with a key, and says why one is refused', async () => {
    const user = userEvent.setup()
    let answer: unknown = { error: 'Daytona refused the API key.' }
    const call = vi.fn(async (_name: string, input: { action: string }) => (input.action === 'hosted' ? answer : { docker: 'missing', hosted: true }))
    ;(window as unknown as { agentryHost?: unknown }).agentryHost = { call }
    apiMock.listSandboxServices.mockResolvedValue(list([service()]))
    show(list([]))
    await user.click(screen.getByRole('button', { name: 'Connect a sandbox service' }))
    await user.click(await screen.findByLabelText('Use E2B or Daytona'))
    await user.click(screen.getByRole('radio', { name: 'Daytona' }))
    // No Docker is needed for these.
    expect(screen.queryByText(/Docker was not found/)).toBeNull()
    await user.type(screen.getByLabelText(/^Daytona API key/, { selector: 'input' }), 'dtn_1')
    await user.click(screen.getByRole('button', { name: 'Connect' }))
    expect(await screen.findByText('Daytona refused the API key.')).toBeInTheDocument()
    answer = { ok: true }
    await user.click(screen.getByRole('button', { name: 'Connect' }))
    await waitFor(() => expect(onServices).toHaveBeenCalledWith(list([service()])))
    expect(call).toHaveBeenCalledWith('sandbox-setup', { action: 'hosted', kind: 'daytona', key: 'dtn_1' })
  })

  it('the desktop app takes the service of a saved server without showing a key, and says whose keys are', async () => {
    const user = userEvent.setup()
    let answer: unknown = { error: 'Office is not answering.' }
    const call = vi.fn(async (name: string, input?: unknown) => (name === 'sandbox-setup' ? { docker: 'missing' } : input === undefined ? [{ id: 'c1', name: 'Office' }] : answer))
    Object.assign(window, { agentryHost: { chooseFolder: vi.fn(), call } })
    apiMock.listSandboxServices.mockResolvedValue(list([service()]))
    show(list([service({ name: 'Office sandboxes', address: 'http://office.ts.net:3090', key: { kind: 'access', owner: 'faiz' } }), service({ id: `sbs_${'b'.repeat(32)}`, name: 'Lab', address: 'http://lab.ts.net:3090', key: { kind: 'service' } })]))
    expect(screen.getByText(/Belongs to faiz/)).toBeInTheDocument()
    expect(screen.getByText(/Can act for everyone/)).toBeInTheDocument()
    expect(screen.getAllByText(/Use an access key of your own/)).toHaveLength(1)
    await user.click(screen.getByRole('button', { name: 'Connect a sandbox service' }))
    await user.click(await screen.findByLabelText("Use my server's"))
    await user.click(screen.getByRole('button', { name: 'Connect' }))
    expect(await screen.findByText('Office is not answering.')).toBeInTheDocument()
    answer = { ok: true }
    await user.click(screen.getByRole('button', { name: 'Connect' }))
    await waitFor(() => expect(onServices).toHaveBeenCalledWith(list([service()])))
    expect(call).toHaveBeenCalledWith('server-sandboxes', 'c1')
    // A page can never ask for the key itself.
    expect(isAllowed('POST', '/agents/sandbox-services/keys')).toBe(false)
  })

  it('a window that shows a server offers only an address and a key, never this computer\'s Docker', async () => {
    const user = userEvent.setup()
    const call = vi.fn(async () => ({}))
    Object.assign(window, { agentryHost: { chooseFolder: vi.fn(), call } })
    show(list([], { here: 'server' }))
    await user.click(screen.getByRole('button', { name: 'Connect a sandbox service' }))
    expect(await screen.findByLabelText(/^Address/)).toBeInTheDocument()
    expect(call).not.toHaveBeenCalled()
  })

  it('the proxy lets the service routes through, and nothing beside them', () => {
    for (const [method, path] of [['GET', '/agents/sandbox-services'], ['POST', '/agents/sandbox-services'], ['POST', '/agents/sandbox-services/test'], ['POST', `/agents/sandbox-services/${HOME}`], ['DELETE', `/agents/sandbox-services/${HOME}`], ['POST', `/agents/sandbox-services/${HOME}/check`], ['POST', '/agents/sandbox-services/default/check'], ['POST', '/agents/sandbox-default']] as const) expect(isAllowed(method, path)).toBe(true)
    for (const [method, path] of [['GET', `/agents/sandbox-services/${HOME}`], ['DELETE', '/agents/sandbox-services'], ['GET', '/agents/sandbox-default'], ['POST', '/agents/sandbox-services/other'], ['POST', '/agents/sandbox-services/x/key']] as const) expect(isAllowed(method, path)).toBe(false)
  })
})
