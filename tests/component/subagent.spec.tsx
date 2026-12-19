// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { OAIApprovalAction, OAISubagent, OAITurn, StoredSessionItem } from '@/api/types'
import { applyItems, applySubagents, initialState, type MessageView } from '@/chat/reducer'
import { CodingRunEntry } from '@/ui/chat/CodingRunLine'
import { Message } from '@/ui/chat/Message'
import { formatDuration, MAX_SUBAGENT_DEPTH, SubagentActions, SubagentItems } from '@/ui/chat/SubagentCard'
import delegation from '../fixtures/live/subagent.json'

const openTerminalMock = vi.hoisted(() => vi.fn())
vi.mock('@/preview/store', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/preview/store')>()
  const noop = () => {}
  return {
    ...actual,
    usePreviewPanel: () => ({
      state: actual.initialState(),
      actions: { openFile: noop, pinTab: noop, closeTab: noop, showFiles: noop, closeFiles: noop, showStart: noop, toggle: noop, openTerminal: openTerminalMock, closeTerminal: noop, selectTerminal: noop, openView: noop, closeView: noop, toggleTree: noop, close: noop, setWidth: noop } as unknown as ReturnType<typeof actual.usePreviewPanel>['actions'],
    }),
  }
})

interface RecordedChild { subagent: OAISubagent; turns: OAITurn[]; items: StoredSessionItem[] }
const FIXTURE = delegation as unknown as { session_id: string; items: StoredSessionItem[]; subagents: RecordedChild[] }
const CHILD = FIXTURE.subagents[0]
const SID = FIXTURE.session_id
const itemsUrl = `/api/agentry/agents/sessions/${SID}/subagents/${CHILD.subagent.id}/items?limit=100`
const noAnswer = vi.fn(async () => {})
const fetchMock = vi.fn<typeof fetch>()

/** The card the reducer makes for the recorded child. */
function card(turns: OAITurn[] = CHILD.turns, subagent: OAISubagent = CHILD.subagent): Extract<MessageView, { kind: 'subagent' }> {
  const s = applySubagents(applyItems(initialState(SID), FIXTURE.items), [{ subagent, turns }])
  return s.items.find((v): v is Extract<MessageView, { kind: 'subagent' }> => v.kind === 'subagent')!
}

beforeEach(() => {
  openTerminalMock.mockReset()
  fetchMock.mockReset()
  fetchMock.mockImplementation(async (input) =>
    String(input) === itemsUrl
      ? Response.json({ object: 'list', data: CHILD.items, first_id: null, last_id: null, has_more: false })
      : Response.json({ error: 'not_found' }, { status: 404 }),
  )
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('SubagentCard', () => {
  it('shows the model it ran in the header, and the prompt collapsed until opened', async () => {
    const user = userEvent.setup()
    const view = card(CHILD.turns, { ...CHILD.subagent, model: 'deepseek-flash' })
    expect(view.prompt).toMatch(/^Your task: list the files/)
    render(<Message view={view} answer={noAnswer} />)
    const header = screen.getByRole('button', { name: /List workspace files and count/ })
    expect(within(header).getByTestId('subagent-model')).toHaveTextContent('deepseek-flash')
    await user.click(header)
    const prompt = screen.getByRole('button', { name: 'Prompt' })
    expect(prompt).toHaveAttribute('aria-expanded', 'false')
    await user.click(prompt)
    expect(prompt).toHaveAttribute('aria-expanded', 'true')
    expect(within(screen.getByTestId('subagent-prompt')).getByText(/Your task: list the files/)).toBeVisible()
  })

  it('carries the Claude Code provider and transcript id into the view', () => {
    const view = card(CHILD.turns, { ...CHILD.subagent, provider: 'claude-code', transcript_id: '11111111-2222-3333-4444-555555555555' })
    expect(view.provider).toBe('claude-code')
    expect(view.transcriptId).toBe('11111111-2222-3333-4444-555555555555')
  })

  it('offers resume in terminal on a finished Claude Code helper with a transcript id', async () => {
    const user = userEvent.setup()
    const id = '11111111-2222-3333-4444-555555555555'
    render(<Message view={card(CHILD.turns, { ...CHILD.subagent, provider: 'claude-code', transcript_id: id })} answer={noAnswer} />)
    await user.click(screen.getByRole('button', { name: 'Resume in terminal' }))
    expect(openTerminalMock).toHaveBeenCalledWith(`claude --resume ${id}`)
  })

  it('resumes a Codex run in its own home, with no credential in the command', async () => {
    const user = userEvent.setup()
    const id = '00000000-0000-7000-8000-000000000001'
    openTerminalMock.mockClear()
    render(<Message view={card(CHILD.turns, { ...CHILD.subagent, provider: 'codex', transcript_id: id })} answer={noAnswer} />)
    await user.click(screen.getByRole('button', { name: 'Resume in terminal' }))
    expect(openTerminalMock).toHaveBeenCalledWith(`CODEX_HOME=~/.agentry/codex codex resume ${id}`)
  })

  it('hides resume while the helper runs, and without a Claude Code transcript id', () => {
    const id = '11111111-2222-3333-4444-555555555555'
    const views = [
      card([{ ...CHILD.turns[0], status: 'in_progress', completed_at: null }], { ...CHILD.subagent, provider: 'claude-code', transcript_id: id }),
      card(CHILD.turns, { ...CHILD.subagent, provider: 'claude-code' }),
      card(CHILD.turns, { ...CHILD.subagent, transcript_id: id }),
      card(CHILD.turns, { ...CHILD.subagent, provider: 'claude-code', transcript_id: 'not-a-uuid' }),
    ]
    for (const view of views) {
      const { unmount } = render(<Message view={view} answer={noAnswer} />)
      expect(screen.queryByRole('button', { name: 'Resume in terminal' })).toBeNull()
      unmount()
    }
  })

  it('offers Save as agent on a finished subagent with a prompt, as a link to the prefilled editor', () => {
    const view = card(CHILD.turns, { ...CHILD.subagent, model: 'deepseek-flash' })
    render(<Message view={view} answer={noAnswer} />)
    expect(screen.getByRole('link', { name: 'Save as agent' })).toHaveAttribute('href', '/agents?new=1&draft=1')
  })

  it('shows an approval the subagent waits on inside its card, collapsed or not, and answers it through the conversation', async () => {
    const user = userEvent.setup()
    const answer = vi.fn(async () => {})
    const action: OAIApprovalAction = { type: 'approval', id: 'appr-c', kind: 'tool_approval', prompt: 'Run ls -la', options: ['approve', 'deny'], tool_name: 'bash', subagent_id: CHILD.subagent.id }
    render(
      <SubagentActions.Provider value={new Map([[CHILD.subagent.id, [action]]])}>
        <Message view={card()} answer={answer} />
      </SubagentActions.Provider>,
    )
    const inCard = within(screen.getByTestId('subagent-card'))
    expect(inCard.getByRole('group', { name: 'Approval needed' })).toHaveTextContent('Run ls -la')
    await user.click(inCard.getByRole('button', { name: 'Allow' }))
    expect(answer).toHaveBeenCalledWith('appr-c', { decision: 'approve' })
  })

  it('collapsed: shows the name, status and duration without loading the child', () => {
    render(<Message view={card()} answer={noAnswer} />)
    const header = screen.getByRole('button', { name: /List workspace files and count/ })
    expect(header).toHaveAttribute('aria-expanded', 'false')
    expect(header).toHaveTextContent('Done')
    expect(header).toHaveTextContent(formatDuration(CHILD.turns[0].completed_at! - CHILD.turns[0].started_at!))
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('running: says it is working', () => {
    render(<Message view={card([{ ...CHILD.turns[0], status: 'in_progress', completed_at: null }])} answer={noAnswer} />)
    expect(screen.getByRole('button', { name: /List workspace files and count/ })).toHaveTextContent('Working')
  })

  it('expanded: loads the child items and renders them with the same message, thinking and tool views', async () => {
    const user = userEvent.setup()
    render(<Message view={card()} answer={noAnswer} />)
    await user.click(screen.getByRole('button', { name: /List workspace files and count/ }))
    expect(fetchMock).toHaveBeenCalledWith(itemsUrl, expect.objectContaining({ method: 'GET' }))
    const activity = await screen.findByTestId('subagent-activity')
    expect(await within(activity).findAllByRole('button', { name: /glob/ })).not.toHaveLength(0)
    expect(within(activity).getAllByRole('button', { name: /command/ })).toHaveLength(2)
    expect(within(activity).getAllByRole('button', { name: /^Thought/ }).length).toBeGreaterThan(0)
    expect(within(activity).getAllByTestId('assistant-message').at(-1)).toHaveTextContent(/couldn.t complete the requested commands/)
    // The child's prompt shows as the user message it received.
    expect(within(activity).getByText(/Your task: list the files/)).toBeInTheDocument()
  })

  it('expanded inside a conversation: shows the items the conversation read, and never polls by itself', async () => {
    vi.useFakeTimers()
    try {
      const running = card([{ ...CHILD.turns[0], status: 'in_progress', completed_at: null }])
      const shared = new Map([[CHILD.subagent.id, CHILD.items.slice(0, 2)]])
      const { rerender } = render(
        <SubagentItems.Provider value={shared}>
          <Message view={running} answer={noAnswer} />
        </SubagentItems.Provider>,
      )
      fireEvent.click(screen.getByRole('button', { name: /List workspace files and count/ }))
      expect(within(screen.getByTestId('subagent-activity')).getByText(/Your task: list the files/)).toBeInTheDocument()
      await act(async () => {
        await vi.advanceTimersByTimeAsync(30_000)
      })
      expect(fetchMock).not.toHaveBeenCalled()
      // The conversation's next read shows up in the open card.
      rerender(
        <SubagentItems.Provider value={new Map([[CHILD.subagent.id, CHILD.items]])}>
          <Message view={running} answer={noAnswer} />
        </SubagentItems.Provider>,
      )
      expect(within(screen.getByTestId('subagent-activity')).getAllByTestId('assistant-message').at(-1)).toHaveTextContent(/couldn.t complete the requested commands/)
      expect(fetchMock).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it(`stops nesting at depth ${MAX_SUBAGENT_DEPTH}: the card there cannot expand`, () => {
    render(<Message view={card()} answer={noAnswer} depth={MAX_SUBAGENT_DEPTH} />)
    expect(screen.getByText('List workspace files and count')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /List workspace files and count/ })).toBeNull()
  })

  it('formats durations', () => {
    expect(formatDuration(0)).toBe('0s')
    expect(formatDuration(17)).toBe('17s')
    expect(formatDuration(125)).toBe('2m 5s')
  })
})

describe('coding run cards', () => {
  const run = (over: Partial<OAISubagent>): OAISubagent => ({ ...CHILD.subagent, provider: 'claude-code', name: 'Claude Code', task: 'Fix the login test\nmore detail', ...over })
  const cardOf = (subagent: OAISubagent) => {
    const s = applySubagents(initialState(SID), [{ subagent, turns: [] }])
    return s.items.find((v): v is Extract<MessageView, { kind: 'subagent' }> => v.kind === 'subagent')!
  }

  it('shows the tool and the first line of the task, and Stop while running calls the stop route', async () => {
    const user = userEvent.setup()
    fetchMock.mockImplementation(async (input) => String(input).endsWith('/stop') ? Response.json(run({ status: 'closed', run_status: 'cancelled' })) : Response.json({ object: 'list', data: [], first_id: null, last_id: null, has_more: false }))
    render(<Message view={cardOf(run({ status: 'active', run_status: 'running', closed_at: undefined }))} answer={noAnswer} />)
    expect(screen.getByTestId('subagent-title')).toHaveTextContent('Fix the login test')
    expect(screen.queryByText('Working')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Stop' }))
    expect(fetchMock.mock.calls.some(([url, init]) => String(url) === `/api/agentry/agents/sessions/${SID}/subagents/${CHILD.subagent.id}/stop` && init?.method === 'POST')).toBe(true)
  })

  it('a failed run shows its reason with Continue and no Stop; a done run has no Done label', async () => {
    const user = userEvent.setup()
    fetchMock.mockImplementation(async (input) => String(input).endsWith('/turns')
      ? Response.json({ object: 'list', data: [{ id: 't', object: 'agent.session.turn', status: 'failed', created_at: 1, error: { code: 'x', message: 'Claude Code stopped: it timed out.' } }], first_id: null, last_id: null, has_more: false })
      : Response.json({ object: 'list', data: [], first_id: null, last_id: null, has_more: false }))
    const failed = render(<Message view={cardOf(run({ run_status: 'failed', failure: 'timeout' }))} answer={noAnswer} />)
    expect(await screen.findByText('Claude Code stopped: it timed out.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Stop' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    const sent = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/delegations'))
    expect(JSON.parse(String(sent?.[1]?.body))).toEqual({ to: 'claude-code', task: 'Continue where you left off.', continue: CHILD.subagent.id })
    failed.unmount()
    render(<Message view={cardOf(run({ run_status: 'completed', changes: [{ path: 'a.ts', added: 42, removed: 8 }] }))} answer={noAnswer} />)
    expect(screen.queryByText('Done')).toBeNull()
    expect(screen.getByRole('button', { name: /1 file \+42 −8/ })).toBeInTheDocument()
  })

  it('a stopped run says Stopped once, with Continue, and does not repeat the tool\'s own last words', async () => {
    const user = userEvent.setup()
    const own = { id: 'item_stop', type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'Claude Code was stopped.' }], status: 'completed', turn_id: 't1', subagent_id: CHILD.subagent.id } as unknown as StoredSessionItem
    fetchMock.mockImplementation(async (input) => String(input).includes('/items')
      ? Response.json({ object: 'list', data: [own], first_id: null, last_id: null, has_more: false })
      : Response.json({ object: 'list', data: [], first_id: null, last_id: null, has_more: false }))
    render(<Message view={cardOf(run({ status: 'closed', run_status: 'cancelled', direct: true }))} answer={noAnswer} />)
    expect(await screen.findByRole('button', { name: 'Continue' })).toBeInTheDocument()
    expect(screen.getAllByText(/stopped/i).map((el) => el.textContent)).toEqual(['Stopped'])
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith('/delegations'))).toBe(true)
  })

  it('Continue on a run the API no longer has says so and offers a new session', async () => {
    const user = userEvent.setup()
    fetchMock.mockImplementation(async (input) => String(input).endsWith('/delegations')
      ? Response.json({ error: { code: 'run_not_found', message: 'No such run.' } }, { status: 404 })
      : Response.json({ object: 'list', data: [], first_id: null, last_id: null, has_more: false }))
    render(<Message view={cardOf(run({ status: 'closed', run_status: 'cancelled', direct: true }))} answer={noAnswer} />)
    await user.click(await screen.findByRole('button', { name: 'Continue' }))
    expect(await screen.findByText('That run can no longer be continued.')).toBeInTheDocument()
    fetchMock.mockImplementation(async () => Response.json(run({})))
    await user.click(screen.getByRole('button', { name: 'New session' }))
    const sent = fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/delegations')).at(-1)
    expect(JSON.parse(String(sent?.[1]?.body))).toEqual({ to: 'claude-code', task: 'Continue where you left off.', new_session: true })
  })

  it('in a chat without cards only a completed run is one line; a failed, stopped or interrupted run keeps its card with Continue', async () => {
    fetchMock.mockImplementation(async () => Response.json({ object: 'list', data: [], first_id: null, last_id: null, has_more: false }))
    const done = render(<CodingRunEntry sessionId={SID} run={run({ run_status: 'completed' })} />)
    expect(screen.getByTestId('coding-run-line')).toBeInTheDocument()
    done.unmount()
    for (const over of [{ run_status: 'failed', failure: 'timeout' }, { status: 'closed', run_status: 'cancelled' }, { run_status: 'interrupted' }] as Partial<OAISubagent>[]) {
      const view = render(<CodingRunEntry sessionId={SID} run={run(over)} />)
      expect(screen.queryByTestId('coding-run-line')).toBeNull()
      expect(await screen.findByRole('button', { name: 'Continue' })).toBeInTheDocument()
      view.unmount()
    }
  })

  it('a plan limit offers another signed-in tool with the same task as a new session', async () => {
    const user = userEvent.setup()
    fetchMock.mockImplementation(async (input) => String(input).endsWith('/coding-tools')
      ? Response.json({ object: 'list', data: [{ id: 'claude-code', name: 'Claude Code', signed_in: true, sign_in: 'code', updated_at: 1, model: null }, { id: 'codex', name: 'Codex', signed_in: true, sign_in: 'device', updated_at: 1, model: null }], preferred: null, secrets_enabled: true })
      : Response.json({ object: 'list', data: [], first_id: null, last_id: null, has_more: false }))
    render(<Message view={cardOf(run({ run_status: 'failed', failure: 'limit', plan: [{ window: 'five_hour', label: '5-hour', used: 1, resets_at: 1_795_000_000, status: 'reached' }] }))} answer={noAnswer} />)
    expect(await screen.findByText(/Plan limit reached/)).toBeInTheDocument()
    await user.click(await screen.findByRole('button', { name: 'Try with Codex' }))
    const sent = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/delegations'))
    expect(JSON.parse(String(sent?.[1]?.body))).toEqual({ to: 'codex', task: 'Fix the login test\nmore detail', new_session: true })
  })
})
