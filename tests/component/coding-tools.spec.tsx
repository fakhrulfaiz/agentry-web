// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { isAllowed } from '@/server/allowlist'
import { planLine } from '@/coding/tools'
import { Composer } from '@/ui/chat/Composer'
import { leadingCodingMention, type CodingMentionTool } from '@/ui/chat/coding-mention'
import { CodingTools } from '@/ui/settings/CodingTools'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const tool = (over: Record<string, unknown> = {}) => ({ id: 'codex', name: 'Codex', signed_in: false, sign_in: 'device', updated_at: null, model: null, plan: [], plan_seen_at: null, ...over })
const list = (data: unknown[]) => ({ object: 'list', data, preferred: null, secrets_enabled: true })

describe('an agent that takes a key', () => {
  it('asks whose key, the key and the model, and shows the key as saved', async () => {
    const user = userEvent.setup()
    const opencode = (over: Record<string, unknown> = {}) => tool({ id: 'opencode', name: 'OpenCode', sign_in: 'key', needs_model: true, keys: [{ env: 'OPENROUTER_API_KEY', label: 'OpenRouter' }, { env: 'OPENAI_API_KEY', label: 'OpenAI' }], ...over })
    let sent: unknown
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      const path = new URL(url, 'http://x').pathname.replace('/api/agentry/agents/coding-tools', '')
      if (path === '' && (init?.method ?? 'GET') === 'GET') return Response.json(list([sent === undefined ? opencode() : opencode({ signed_in: true, updated_at: 1_795_000_000, model: 'a/b' })]))
      if (path === '/opencode/key') {
        sent = JSON.parse(String(init?.body))
        return Response.json(opencode({ signed_in: true, updated_at: 1_795_000_000, model: 'a/b' }))
      }
      return Response.json({ error: { code: 'nope', message: 'nope' } }, { status: 404 })
    }))
    render(<CodingTools />)
    await user.click(await screen.findByRole('button', { name: 'Add a key for OpenCode' }))
    await user.type(screen.getByLabelText('API key'), 'sk-1234567890')
    expect(screen.getByRole('button', { name: 'Save' })).toHaveAttribute('aria-disabled', 'true')
    await user.type(screen.getByLabelText('Model'), 'a/b')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByText(/^Key saved/)).toBeInTheDocument()
    expect(sent).toEqual({ name: 'OPENROUTER_API_KEY', key: 'sk-1234567890', model: 'a/b' })
    expect(isAllowed('POST', '/agents/coding-tools/opencode/key')).toBe(true)
    expect(screen.queryByDisplayValue('sk-1234567890')).toBeNull()
  })
})

describe('Claude Code on a server', () => {
  it('is installed first, then signed in to or given a key', async () => {
    const user = userEvent.setup()
    let state = 'absent'
    let hasKey = false
    let asked = 0
    const claude = () => tool({ id: 'claude-code', name: 'Claude Code', sign_in: 'code', keys: [{ env: 'ANTHROPIC_API_KEY', label: 'Anthropic' }], server_program: { state, can_install: true }, ...(hasKey ? { signed_in: true, has_key: true, updated_at: 1_795_000_000 } : {}) })
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      const path = new URL(url, 'http://x').pathname.replace('/api/agentry/agents/coding-tools', '')
      if (path === '' && (init?.method ?? 'GET') === 'GET') {
        if (state === 'installing' && (asked += 1) > 1) state = 'installed'
        return Response.json(list([claude()]))
      }
      if (path === '/claude-code/install') state = init?.method === 'DELETE' ? 'absent' : 'installing'
      else if (path === '/claude-code/key') hasKey = true
      else return Response.json({ error: { code: 'nope', message: 'nope' } }, { status: 404 })
      return Response.json(claude())
    }))
    render(<CodingTools />)
    await user.click(await screen.findByRole('button', { name: 'Install Claude Code' }))
    expect(screen.getByText('Installing')).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'Sign in to Claude Code' }, { timeout: 8000 })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'More for Claude Code' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Use an API key' }))
    await user.type(screen.getByLabelText('Anthropic API key'), 'sk-ant-1234567890')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByText(/^Key saved/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'More for Claude Code' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Uninstall' }))
    expect(await screen.findByRole('button', { name: 'Install Claude Code' })).toBeInTheDocument()
    for (const method of ['POST', 'DELETE']) expect(isAllowed(method, '/agents/coding-tools/claude-code/install')).toBe(true)
  }, 15_000)
})

describe('Updating an agent', () => {
  it('is offered for the server\'s program when a newer one is out, and says when it is done', async () => {
    const user = userEvent.setup()
    let program: Record<string, unknown> = { state: 'installed', can_install: true, version: '2.1.353', latest: '2.1.358' }
    let asked = 0
    const changed = vi.fn()
    window.addEventListener('agentry:host-agents-changed', changed)
    const claude = () => tool({ id: 'claude-code', name: 'Claude Code', sign_in: 'code', signed_in: true, updated_at: 1_795_000_000, server_program: program })
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      const path = new URL(url, 'http://x').pathname.replace('/api/agentry/agents/coding-tools', '')
      if (path === '/claude-code/install' && init?.method === 'POST') { program = { ...program, updating: true }; return Response.json(claude()) }
      if (path !== '') return Response.json({ error: { code: 'nope', message: 'nope' } }, { status: 404 })
      if (program['updating'] === true && (asked += 1) > 1) program = { state: 'installed', can_install: true, version: '2.1.358' }
      return Response.json(list([claude()]))
    }))
    render(<CodingTools />)
    expect(await screen.findByText(/2\.1\.353 → 2\.1\.358/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Update Claude Code' }))
    expect(await screen.findByText(/^Updating/)).toBeInTheDocument()
    expect(await screen.findByText(/· 2\.1\.358/, {}, { timeout: 8000 })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Update Claude Code' })).toBeNull()
    expect(changed).toHaveBeenCalled()
    window.removeEventListener('agentry:host-agents-changed', changed)
  }, 15_000)

  it('is offered above the message box for the one on this computer, and "Not now" lasts for that version', async () => {
    const { AgentUpdateBanner } = await import('@/ui/shared/AgentUpdateBanner')
    localStorage.clear()
    const user = userEvent.setup()
    const calls: string[] = []
    let doing: string | undefined
    vi.stubGlobal('agentryHost', { chooseFolder: async () => ({}), call: async (_name: string, input: { action: string }) => {
      calls.push(input.action)
      if (input.action === 'versions') return { 'claude-code': { version: '2.1.353', latest: '2.1.358', canUpdate: true } }
      if (input.action === 'update') doing = 'updating'
      return input.action === 'state' ? { 'claude-code': { installed: true, signIn: 'here', ...(doing === undefined ? {} : { doing }) } } : { ok: true }
    } })
    const line = () => <AgentUpdateBanner id="claude-code" name="Claude Code" isHere />
    const first = render(line())
    expect(await screen.findByText('Claude Code 2.1.358 is out')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /dismiss|close/i }))
    expect(screen.queryByText(/is out/)).toBeNull()
    first.unmount()
    render(line())
    await act(async () => { await new Promise((done) => setTimeout(done, 50)) })
    expect(screen.queryByText(/is out/)).toBeNull()
    cleanup(); localStorage.clear(); render(line())
    await user.click(await screen.findByRole('button', { name: 'Update Claude Code' }))
    expect(await screen.findByText('Updating Claude Code')).toBeInTheDocument()
    expect(calls).toContain('update')
    // The versions are kept for a while: the next test starts without them.
    vi.stubGlobal('agentryHost', { call: async () => undefined })
    await act(async () => { window.dispatchEvent(new Event('agentry:host-agents-changed')); await Promise.resolve() })
    vi.unstubAllGlobals()
  })
})

describe('Codex sign-in', () => {
  it('shows the code to type and finishes by itself', async () => {
    const user = userEvent.setup()
    let polls = 0
    const calls: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      const path = new URL(url, 'http://x').pathname.replace('/api/agentry/agents/coding-tools', '')
      calls.push(`${init?.method ?? 'GET'} ${path}`)
      if (path === '' && (init?.method ?? 'GET') === 'GET') return Response.json(list([tool({ signed_in: polls >= 2, updated_at: polls >= 2 ? 1_795_000_000 : null })]))
      if (path === '/codex/sign-in') return Response.json({ id: 'f1', url: 'https://auth.example/device', user_code: 'ABCD-EFGH' })
      if (path === '/codex/sign-in/complete') {
        polls += 1
        return polls < 2 ? Response.json({ pending: true }, { status: 202 }) : Response.json(tool({ signed_in: true, updated_at: 1_795_000_000 }))
      }
      return Response.json({ error: { code: 'nope', message: 'nope' } }, { status: 404 })
    }))
    render(<CodingTools />)
    await user.click(await screen.findByRole('button', { name: 'Sign in to Codex' }))
    expect(await screen.findByTestId('device-code')).toHaveTextContent('ABCD-EFGH')
    expect(screen.getByRole('link', { name: /Open sign-in page/ })).toHaveAttribute('href', 'https://auth.example/device')
    expect(screen.getByText('Waiting')).toBeInTheDocument()
    // No pasted code is asked for, and it ends on its own.
    expect(screen.queryByLabelText('Paste the code it shows')).toBeNull()
    await waitFor(() => expect(screen.queryByTestId('device-code')).toBeNull(), { timeout: 8000 })
    expect(await screen.findByText(/^Signed in/)).toBeInTheDocument()
    const complete = calls.filter((c) => c === 'POST /codex/sign-in/complete')
    expect(complete.length).toBeGreaterThanOrEqual(2)
  }, 15000)

  it('offers a new code when the flow is no longer known', async () => {
    const user = userEvent.setup()
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      const path = new URL(url, 'http://x').pathname.replace('/api/agentry/agents/coding-tools', '')
      if (path === '' && (init?.method ?? 'GET') === 'GET') return Response.json(list([tool()]))
      if (path === '/codex/sign-in') return Response.json({ id: 'f1', url: 'https://auth.example/device', user_code: 'ABCD-EFGH' })
      return Response.json({ error: { code: 'sign_in_unknown_flow', message: 'That sign-in is not open any more.' } }, { status: 409 })
    }))
    render(<CodingTools />)
    await user.click(await screen.findByRole('button', { name: 'Sign in to Codex' }))
    expect(await screen.findByRole('button', { name: 'Get a new code' }, { timeout: 6000 })).toBeInTheDocument()
    expect(screen.getByText(/not open any more/)).toHaveAttribute('role', 'alert')
  }, 12000)
})

describe('plan usage', () => {
  it('shows no percentage for a window without a share used, and nothing without plan data', () => {
    expect(planLine([], null)).toBeNull()
    expect(planLine([{ window: 'weekly', label: 'Weekly', used: null, resets_at: null, status: 'ok' }], 1_795_000_000)).toBeNull()
    expect(planLine([{ window: 'five_hour', label: '5-hour', used: 0.62, resets_at: null, status: 'ok' }], null)).toBe('5-hour 62%')
  })
})

describe('proxy', () => {
  it('allows the coding-tool routes and no longer the old Claude Code ones', () => {
    expect(isAllowed('GET', '/agents/coding-tools')).toBe(true)
    expect(isAllowed('POST', '/agents/coding-tools/codex/sign-in/complete')).toBe(true)
    expect(isAllowed('DELETE', '/agents/coding-tools/codex/sign-in/abc')).toBe(true)
    expect(isAllowed('POST', '/agents/sessions/s1/delegations')).toBe(true)
    expect(isAllowed('POST', '/agents/sessions/s1/subagents/k1/stop')).toBe(true)
    expect(isAllowed('GET', '/agents/connectors/claude-code')).toBe(false)
  })
})

describe('a leading @tool in the composer', () => {
  const tools: CodingMentionTool[] = [
    { id: 'codex', name: 'Codex', hasSession: true, model: null },
    { id: 'claude-code', name: 'Claude Code', hasSession: false, model: 'opus', reason: 'Sign in first' },
  ]
  it('only a mention at the very start followed by a task counts, and a bot with the same handle wins', () => {
    expect(leadingCodingMention('@codex fix the login test', tools)?.task).toBe('fix the login test')
    expect(leadingCodingMention('@Claude Code fix', tools)).toBeUndefined()
    expect(leadingCodingMention('please ask @codex to fix it', tools)).toBeUndefined()
    expect(leadingCodingMention('@codex', tools)).toBeUndefined()
    expect(leadingCodingMention('@codex fix it', tools, ['@codex'])).toBeUndefined()
  })

  const input = () => screen.getByRole('combobox', { name: 'Message input' })
  it('sends it to the delegations call, not as a message, and clears only once it was accepted', async () => {
    const user = userEvent.setup()
    const onSend = vi.fn(async () => {})
    const run = vi.fn(async () => {})
    render(<Composer onSend={onSend} coding={{ tools, run }} />)
    await user.click(input())
    await user.paste('@codex fix the login test')
    await user.keyboard('{Enter}')
    await waitFor(() => expect(run).toHaveBeenCalledWith('codex', 'fix the login test', false, false))
    expect(onSend).not.toHaveBeenCalled()
    await waitFor(() => expect(input()).toHaveTextContent(''))
  })

  it('keeps the text and says why when the API refuses', async () => {
    const user = userEvent.setup()
    const { ApiError } = await import('@/api/client')
    const run = vi.fn(async () => { throw new ApiError(409, 'sandbox_busy', 'busy') })
    render(<Composer onSend={vi.fn(async () => {})} coding={{ tools, run }} />)
    await user.click(input())
    await user.paste('@codex fix it')
    await user.keyboard('{Enter}')
    await waitFor(() => expect(run).toHaveBeenCalled())
    expect((await screen.findAllByText(/still going in this sandbox/)).length).toBeGreaterThan(0)
    expect(input()).toHaveTextContent('@codex fix it')
  })

  it('does not send to a tool that cannot be used', async () => {
    const user = userEvent.setup()
    const run = vi.fn(async () => {})
    render(<Composer onSend={vi.fn(async () => {})} coding={{ tools, run }} />)
    await user.click(input())
    await user.paste('@claude-code fix it')
    await user.keyboard('{Enter}')
    expect((await screen.findAllByText(/Claude Code: Sign in first/)).length).toBeGreaterThan(0)
    expect(run).not.toHaveBeenCalled()
  })
})

describe('Git name and email', () => {
  const two = [tool({ id: 'codex', signed_in: true, updated_at: 1 }), tool({ id: 'claude-code', name: 'Claude Code', sign_in: 'code', signed_in: true, updated_at: 1 })]

  it('shows Not set with a warning (a missing field counts as null), and saves a name and email', async () => {
    const user = userEvent.setup()
    const posts: unknown[] = []
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === 'POST') { posts.push(JSON.parse(String(init.body))); return Response.json({ ...list(two), git: { name: 'Ada', email: 'ada@example.com' } }) }
      return Response.json(list(two))
    }))
    render(<CodingTools />)
    expect(await screen.findByText('Not set')).toBeInTheDocument()
    expect(screen.getByText(/Commits may carry a tool/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Set' }))
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Ada')
    await user.type(screen.getByRole('textbox', { name: 'Email' }), 'ada@example.com')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByText('Ada <ada@example.com>')).toBeInTheDocument()
    expect(posts).toEqual([{ git: { name: 'Ada', email: 'ada@example.com' } }])
    expect(screen.getByRole('button', { name: 'Edit' })).toBeInTheDocument()
  })

  it('keeps the dialog and shows the reason when the identity is refused', async () => {
    const user = userEvent.setup()
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) =>
      init?.method === 'POST' ? Response.json({ error: { code: 'bad_git_identity', message: 'That email is not valid.' } }, { status: 400 }) : Response.json(list(two))))
    render(<CodingTools />)
    await user.click(await screen.findByRole('button', { name: 'Set' }))
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Ada')
    await user.type(screen.getByRole('textbox', { name: 'Email' }), 'nope')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByText('That email is not valid.')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Email' })).toHaveValue('nope')
  })

  it('is shown with one signed-in tool, and before any sign-in, but "Use for coding" waits for two', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json(list([two[0]]))))
    const one = render(<CodingTools />)
    await screen.findByText('Codex')
    expect(screen.getByRole('button', { name: 'Set' })).toBeInTheDocument()
    expect(screen.queryByText('Use for coding')).toBeNull()
    one.unmount()
    vi.stubGlobal('fetch', vi.fn(async () => Response.json(list([tool()]))))
    render(<CodingTools />)
    await screen.findByText('Codex')
    expect(screen.getByRole('button', { name: 'Set' })).toBeInTheDocument()
  })
})

describe('ACP tools', () => {
  it('the models route is allowed for a coding tool, POST only', () => {
    expect(isAllowed('POST', '/agents/coding-tools/opencode/models')).toBe(true)
    expect(isAllowed('GET', '/agents/coding-tools/opencode/models')).toBe(false)
  })

  const gemini = (over: Record<string, unknown> = {}) => tool({ id: 'gemini', name: 'Gemini CLI', sign_in: 'terminal', protocol: 'acp', installed: true, signed_in: true, ...over })

  it('Connect agents shows Installed or Not installed, with no Connect button, and the install command when given', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json(list([gemini(), gemini({ id: 'opencode', name: 'OpenCode', installed: false, signed_in: false, install_command: 'npm i -g opencode-ai' })]))))
    render(<CodingTools />)
    expect(await screen.findByText('Installed')).toBeInTheDocument()
    expect(screen.getByText('Not installed')).toBeInTheDocument()
    expect(screen.getByText('npm i -g opencode-ai')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Sign in/ })).toBeNull()
    // Only the installed tool has a model control, and it is not offered for the missing one.
    expect(screen.queryByLabelText('OpenCode default model')).toBeNull()
  })

  it('an installed tool offers its found models and saves the choice; a failed look falls back to a text field', async () => {
    const user = userEvent.setup()
    const saved: unknown[] = []
    let models: unknown = { ok: true, models_state: 'confirmed', models: [{ id: 'opencode/deepseek-v4.1-flash-free', label: 'DeepSeek Flash (free)' }] }
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      const path = new URL(url, 'http://x').pathname.replace('/api/agentry/agents/coding-tools', '')
      if (path === '/opencode/models') return Response.json(models)
      if (path === '/opencode') { saved.push(JSON.parse(String(init?.body))); return Response.json(gemini({ id: 'opencode', name: 'OpenCode', model: 'opencode/deepseek-v4.1-flash-free' })) }
      return Response.json(list([gemini({ id: 'opencode', name: 'OpenCode' })]))
    }))
    const first = render(<CodingTools />)
    await user.click(await screen.findByRole('combobox', { name: 'OpenCode default model' }))
    await user.click(await screen.findByRole('option', { name: 'DeepSeek Flash (free)' }))
    await waitFor(() => expect(saved).toEqual([{ model: 'opencode/deepseek-v4.1-flash-free' }]))
    first.unmount()
    models = { ok: false, models: [], models_state: 'failed', error: 'x' }
    render(<CodingTools />)
    expect(await screen.findByRole('textbox', { name: 'OpenCode default model' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Refresh OpenCode models' })).toBeInTheDocument()
  })

  it('Kanban never offers a missing ACP tool', async () => {
    const { isMissingAcp } = await import('@/coding/tools')
    const { assigneeOptions } = await import('@/kanban/coding')
    expect(isMissingAcp(gemini() as never)).toBe(false)
    expect(isMissingAcp(gemini({ installed: false }) as never)).toBe(true)
    expect(isMissingAcp(tool() as never)).toBe(false)
    const options = assigneeOptions([], [tool({ signed_in: true }), gemini()] as never, '')
    expect(JSON.stringify(options)).toContain('Codex')
    expect(JSON.stringify(options)).not.toContain('Gemini')
  })
  it('the @ menu lists an ACP tool with why it cannot run: missing, or not on This computer', async () => {
    const { renderHook, waitFor: wait } = await import('@testing-library/react')
    const { useCodingMentions } = await import('@/ui/chat/use-coding-mentions')
    vi.stubGlobal('fetch', vi.fn(async (url: string) => (String(url).includes('/environments')
      ? Response.json({ object: 'list', data: [{ id: 'env_host', provider: 'host' }, { id: 'env_sbx', provider: 'sandbox' }] })
      : Response.json(list([gemini(), gemini({ id: 'opencode', name: 'OpenCode', installed: false, install_command: 'npm i -g opencode-ai' })])))))
    const inSandbox = renderHook(() => useCodingMentions({ sandbox: true, environmentId: 'env_sbx', runs: [] }))
    await wait(() => expect(inSandbox.result.current.find((t) => t.id === 'gemini')?.reason).toBe('This computer only'))
    expect(inSandbox.result.current.find((t) => t.id === 'opencode')).toMatchObject({ reason: 'Not installed', notice: { state: 'not_installed', install: 'npm i -g opencode-ai' } })
    const onHost = renderHook(() => useCodingMentions({ sandbox: true, environmentId: 'env_host', runs: [{ provider: 'gemini', running: false, failure: 'signed_out' }] }))
    await wait(() => expect(onHost.result.current.find((t) => t.id === 'gemini')?.notice).toEqual({ state: 'sign_in', command: 'gemini' }))
    expect(onHost.result.current.find((t) => t.id === 'gemini')?.reason).toBeUndefined()
  })

  it('your own agent is in the @ menu by a name without spaces, and Connect agents lists it only once', async () => {
    const { renderHook, waitFor: wait } = await import('@testing-library/react')
    const { useCodingMentions } = await import('@/ui/chat/use-coding-mentions')
    const { codingItems, mentionHandle } = await import('@/ui/chat/coding-mention')
    const mine = gemini({ id: 'custom:ab12cd34', name: 'My Agent', source: 'custom', command: 'my-agent' })
    vi.stubGlobal('fetch', vi.fn(async (url: string) => (String(url).includes('/coding-agents')
      ? Response.json({ object: 'list', data: [{ id: 'ab12cd34', name: 'My Agent', command: 'my-agent', args: [], env_names: [], created_at: 1, updated_at: 1, check: null }], secrets_enabled: true })
      : String(url).includes('/environments') ? Response.json({ object: 'list', data: [] }) : Response.json(list([mine])))))
    const menu = renderHook(() => useCodingMentions({ sandbox: true, environmentId: undefined as never, runs: [] }))
    await wait(() => expect(menu.result.current.find((t) => t.id === 'custom:ab12cd34')).toMatchObject({ name: 'My Agent' }))
    const found = menu.result.current.find((t) => t.id === 'custom:ab12cd34')!
    expect(mentionHandle(found)).toBe('MyAgent')
    expect(leadingCodingMention('@MyAgent fix it', [found])?.tool.id).toBe('custom:ab12cd34')
    expect(codingItems([found])[0]!.label).toBe('MyAgent')
    render(<CodingTools />)
    expect(await screen.findAllByText('My Agent')).toHaveLength(1)
  })

  it('the status banner shows the install command and stays dismissed for that state', async () => {
    const user = userEvent.setup()
    const { ToolStatusBanner } = await import('@/ui/shared/ToolStatusBanner')
    const { rerender } = render(<ToolStatusBanner name="Gemini CLI" notice={{ state: 'not_installed', install: 'npm i -g x' }} />)
    expect(screen.getByText('Gemini CLI is not installed')).toBeInTheDocument()
    expect(screen.getByText('npm i -g x')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /dismiss/i }))
    expect(screen.queryByText('Gemini CLI is not installed')).toBeNull()
    rerender(<ToolStatusBanner name="Gemini CLI" notice={{ state: 'sign_in', command: 'gemini' }} />)
    expect(screen.getByText('Gemini CLI needs you to sign in: run gemini in a terminal')).toBeInTheDocument()
  })
})

describe('agents in the desktop app', () => {
  const open = (providers: string[]) => {
    vi.stubGlobal('agentryHost', { chooseFolder: async () => ({}), call: async (name: string, input: { action?: string }) => (name === 'agent' && input.action === 'state' ? { codex: { installed: false, signIn: 'here' } } : undefined) })
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      const path = new URL(url, 'http://x').pathname
      if (path.endsWith('/agents/coding-tools')) return Response.json(list([tool({ installed: false, signed_in_here: false })]))
      if (path.endsWith('/agents/harnesses')) return Response.json({ object: 'list', data: [{ id: 'coding:codex', name: 'Codex', kind: 'coding', available: false, reason: 'Codex is not installed on this computer', where: ['desktop'] }] })
      if (path.endsWith('/environments/providers')) return Response.json({ object: 'list', data: providers.map((name) => ({ name, capabilities: {} })) })
      return Response.json({ object: 'list', data: [] })
    }))
    render(<CodingTools />)
  }
  it('lists an agent once, with Install, while there is no sandbox service', async () => {
    open(['local', 'host'])
    expect(await screen.findByRole('button', { name: 'Install Codex' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Sign in to Codex' })).toBeNull()
    expect(screen.queryByText('In sandboxes')).toBeNull()
  })
  it('says what to install when an agent\'s commands are not fenced', async () => {
    vi.stubGlobal('agentryHost', { chooseFolder: async () => ({}), call: async () => undefined })
    let fence: Record<string, unknown> = { on: false, needs: ['bubblewrap', 'socat'] }
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      const path = new URL(url, 'http://x').pathname
      if (path.endsWith('/agents/coding-tools')) return Response.json(list([tool({ id: 'claude-code', name: 'Claude Code', installed: true, signed_in_here: true, fence })]))
      if (path.endsWith('/agents/harnesses')) return Response.json({ object: 'list', data: [{ id: 'coding:claude-code', name: 'Claude Code', kind: 'coding', available: true, where: ['desktop'] }] })
      return Response.json({ object: 'list', data: [] })
    }))
    const { unmount } = render(<CodingTools />)
    expect(await screen.findByText(/Install bubblewrap and socat/)).toBeInTheDocument()
    unmount()
    fence = { on: true }
    render(<CodingTools />)
    expect(await screen.findByText('Ready')).toBeInTheDocument()
    expect(screen.queryByText(/read your keys/)).toBeNull()
  })
  it('tells this computer from sandboxes once a service is connected', async () => {
    open(['local', 'host', 'sandbox'])
    expect(await screen.findByRole('button', { name: 'Sign in to Codex' })).toBeInTheDocument()
    expect(await screen.findByText('On this computer')).toBeInTheDocument()
    expect(screen.getByText('In sandboxes')).toBeInTheDocument()
  })
})
