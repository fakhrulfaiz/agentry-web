// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { KanbanCard, OAIAgent, SandboxEnvironment } from '@/api/types'
import type { CodingTool } from '@/coding/tools'

const { CardDrawer } = await import('@/ui/kanban/CardDrawer')

afterEach(cleanup)

function card(id: string, over: Partial<KanbanCard> = {}): KanbanCard {
  return {
    id, title: id, body: '', priority: 0, status: 'review', assignee: 'agent_a', parents: [], comments: [], runs: [],
    blocked_reason: null, scheduled_at: null, failures: 0, revision: 1, created_at: 1, updated_at: 1, ...over,
  }
}
const agents = [{ id: 'agent_a', name: 'Builder' } as OAIAgent]

function open(over: Partial<KanbanCard> = {}, handlers: Partial<Parameters<typeof CardDrawer>[0]> = {}) {
  const parent = card('Schema', { status: 'done' })
  const target = card('API', {
    parents: ['Schema'],
    comments: [{ id: 'c1', author: 'user', text: 'use REST', created_at: 1 }],
    runs: [{ id: 'r1', session_id: 'sess_9', started_at: 1, ended_at: 2, outcome: 'review', summary: 'drafted the routes' }],
    ...over,
  })
  const props = { card: target, cards: [parent, target], agents, onClose: vi.fn(), onSave: vi.fn(), onMove: vi.fn(), onComment: vi.fn(async () => undefined), onDelete: vi.fn(), ...handlers }
  render(<CardDrawer {...props} />)
  return props
}

describe('CardDrawer', () => {
  it('lists parents, comments and runs with an Open chat link', () => {
    open()
    expect(screen.getByText('Schema')).toBeInTheDocument()
    expect(screen.getByText('use REST')).toBeInTheDocument()
    expect(screen.getByText('drafted the routes')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open chat' })).toHaveAttribute('href', '/c/sess_9')
  })

  it('a review card offers Done, which hands the move to the page', async () => {
    const props = open()
    await userEvent.click(screen.getByRole('button', { name: 'Done' }))
    expect(props.onMove).toHaveBeenCalledWith(expect.objectContaining({ id: 'API' }), { status: 'done', needs: 'summary' })
  })

  it('Delete is offered only on triage or archived cards', () => {
    open({ status: 'review' })
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull()
    cleanup()
    open({ status: 'triage' })
    expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument()
  })

  it('sends a comment', async () => {
    const props = open()
    await userEvent.type(screen.getByRole('textbox', { name: 'Comment' }), 'looks good')
    await userEvent.click(screen.getByRole('button', { name: 'Comment' }))
    expect(props.onComment).toHaveBeenCalledWith(expect.objectContaining({ id: 'API' }), 'looks good')
  })
})

describe('CardDrawer edits survive a refresh', () => {
  it('keeps unsaved edits when the same card comes back with a newer revision', async () => {
    const target = card('API', { title: 'API' })
    const props = { cards: [target], agents, onClose: vi.fn(), onSave: vi.fn(), onMove: vi.fn(), onComment: vi.fn(async () => undefined), onDelete: vi.fn() }
    const { rerender } = render(<CardDrawer card={target} {...props} />)
    const title = screen.getByRole('textbox', { name: 'Title' })
    await userEvent.clear(title)
    await userEvent.type(title, 'API v2')
    rerender(<CardDrawer card={{ ...target, revision: 2, comments: [{ id: 'k', author: 'agent', text: 'hi', created_at: 1 }] }} {...props} />)
    expect(screen.getByRole('textbox', { name: 'Title' })).toHaveValue('API v2')
    expect(screen.getByText('hi')).toBeInTheDocument()
  })

  it('shows the server value again once nothing is edited', () => {
    const target = card('API', { title: 'API' })
    const props = { cards: [target], agents, onClose: vi.fn(), onSave: vi.fn(), onMove: vi.fn(), onComment: vi.fn(async () => undefined), onDelete: vi.fn() }
    const { rerender } = render(<CardDrawer card={target} {...props} />)
    rerender(<CardDrawer card={{ ...target, revision: 2, title: 'Renamed elsewhere' }} {...props} />)
    expect(screen.getByRole('textbox', { name: 'Title' })).toHaveValue('Renamed elsewhere')
  })
})

describe('MoveDialog', () => {
  it('keeps what was typed when the move is refused', async () => {
    const { MoveDialog } = await import('@/ui/kanban/CardDialogs')
    const onSubmit = vi.fn(async () => false)
    render(<MoveDialog card={card('API', { status: 'ready' })} move={{ status: 'blocked', needs: 'reason' }} onClose={vi.fn()} onSubmit={onSubmit} />)
    await userEvent.type(screen.getByRole('textbox', { name: 'Reason' }), 'need a key')
    await userEvent.click(screen.getByRole('button', { name: 'Block' }))
    expect(onSubmit).toHaveBeenCalledWith({ reason: 'need a key' })
    expect(screen.getByRole('textbox', { name: 'Reason' })).toHaveValue('need a key')
  })
})

const tools: CodingTool[] = [
  { id: 'claude-code', name: 'Claude Code', signed_in: true, sign_in: 'code', updated_at: 1, model: null },
  { id: 'codex', name: 'Codex', signed_in: false, sign_in: 'device', updated_at: 1, model: null },
]
const sandboxes = [{ id: 'env_1', name: 'Test sandbox', provider: 'sandbox' } as SandboxEnvironment]

describe('coding cards in the drawer', () => {
  const coded = (over: Partial<KanbanCard> = {}) => card('Login', {
    assignee: null, coding: { tool: 'claude-code', environment_id: 'env_1' }, status: 'review',
    runs: [{ id: 'r1', session_id: 'sess_c', started_at: 10, ended_at: 370, outcome: 'review', summary: 'The login page is at /login.\n\nTests pass.', changes: [{ path: 'src/login.tsx', added: 120, removed: 8 }] }],
    ...over,
  })
  const base = (target: KanbanCard) => ({ card: target, cards: [target], agents, tools, sandboxes, onClose: vi.fn(), onSave: vi.fn(async () => undefined), onMove: vi.fn(), onComment: vi.fn(async () => undefined), onSendBack: vi.fn(async () => true), onDelete: vi.fn() })

  it('review shows the result and files, and Send back posts the text for this revision', async () => {
    const props = base(coded({ revision: 4 }))
    render(<CardDrawer {...props} />)
    expect(screen.getByText(/The login page is at \/login/)).toBeInTheDocument()
    expect(screen.getByText('src/login.tsx')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open chat' })).toHaveAttribute('href', '/c/sess_c')
    expect(screen.getByRole('button', { name: 'Send back' })).toHaveAttribute('aria-disabled', 'true')
    await userEvent.type(screen.getByRole('textbox', { name: 'What should change?' }), 'make the button blue')
    await userEvent.click(screen.getByRole('button', { name: 'Send back' }))
    expect(props.onSendBack).toHaveBeenCalledWith(expect.objectContaining({ id: 'Login', revision: 4 }), 'make the button blue')
    expect(screen.getByRole('textbox', { name: 'What should change?' })).toHaveValue('')
    await userEvent.click(screen.getByRole('button', { name: 'Done' }))
    expect(props.onMove).toHaveBeenCalledWith(expect.objectContaining({ id: 'Login' }), { status: 'done', needs: 'summary' })
  })

  it('keeps the Send back text across a refresh, and when the card changed', async () => {
    const target = coded()
    const props = base(target)
    props.onSendBack = vi.fn(async () => false)
    const { rerender } = render(<CardDrawer {...props} />)
    await userEvent.type(screen.getByRole('textbox', { name: 'What should change?' }), 'shorter')
    rerender(<CardDrawer {...props} card={{ ...target, revision: 2, updated_at: 5 }} problem="This card changed." />)
    expect(screen.getByRole('textbox', { name: 'What should change?' })).toHaveValue('shorter')
    expect(screen.getByText('This card changed.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Send back' }))
    expect(props.onSendBack).toHaveBeenCalledWith(expect.objectContaining({ revision: 2 }), 'shorter')
    expect(screen.getByRole('textbox', { name: 'What should change?' })).toHaveValue('shorter')
  })

  it('keeps an edited sandbox when a refresh brings a newer revision', async () => {
    const target = coded({ status: 'todo', runs: [] })
    const props = base(target)
    const { rerender } = render(<CardDrawer {...props} />)
    expect(screen.getByRole('combobox', { name: 'Sandbox' })).toHaveTextContent('Test sandbox')
    await userEvent.click(screen.getByRole('combobox', { name: 'Assignee' }))
    await userEvent.click(screen.getByRole('option', { name: /Builder/ }))
    rerender(<CardDrawer {...props} card={{ ...target, revision: 2 }} />)
    expect(screen.getByRole('combobox', { name: 'Assignee' })).toHaveTextContent('Builder')
  })

  it('saves coding or an agent, never both', async () => {
    const target = card('Plain', { status: 'todo' })
    const props = base(target)
    render(<CardDrawer {...props} />)
    await userEvent.click(screen.getByRole('combobox', { name: 'Assignee' }))
    // Only signed-in tools are offered.
    expect(screen.queryByRole('option', { name: /Codex/ })).toBeNull()
    await userEvent.click(screen.getByRole('option', { name: /Claude Code/ }))
    expect(screen.getByRole('button', { name: 'Save' })).toHaveAttribute('aria-disabled', 'true')
    await userEvent.click(screen.getByRole('combobox', { name: 'Sandbox' }))
    await userEvent.click(screen.getByRole('option', { name: 'Test sandbox' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(props.onSave).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ assignee: null, coding: { tool: 'claude-code', environment_id: 'env_1' } }))
    await userEvent.click(screen.getByRole('combobox', { name: 'Assignee' }))
    await userEvent.click(screen.getByRole('option', { name: /Builder/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(props.onSave).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ assignee: 'agent_a', coding: null }))
  })

  it('Done starts with the first paragraph of the last answer', async () => {
    const { MoveDialog } = await import('@/ui/kanban/CardDialogs')
    render(<MoveDialog card={coded()} move={{ status: 'done', needs: 'summary' }} onClose={vi.fn()} onSubmit={vi.fn(async () => true)} />)
    expect(screen.getByRole('textbox', { name: 'Summary of what was delivered' })).toHaveValue('The login page is at /login.')
  })

  it('renders the result as Markdown but suggests plain text for Done', async () => {
    const { MoveDialog } = await import('@/ui/kanban/CardDialogs')
    const md = coded({ runs: [{ id: 'r1', session_id: 's', started_at: 1, ended_at: 2, outcome: 'review', summary: 'Added `prime.py` with [docs](https://x.dev) and **tests**.\n\nMore.' }] })
    render(<CardDrawer {...base(md)} />)
    expect(screen.getByText('prime.py')).toBeInTheDocument()
    expect(screen.queryByText(/`prime\.py`/)).toBeNull()
    expect(screen.queryByText(/\]\(https/)).toBeNull()
    cleanup()
    render(<MoveDialog card={md} move={{ status: 'done', needs: 'summary' }} onClose={vi.fn()} onSubmit={vi.fn(async () => true)} />)
    expect(screen.getByRole('textbox', { name: 'Summary of what was delivered' })).toHaveValue('Added prime.py with docs and tests.')
  })

  it('a ready card says which sandbox it waits for', async () => {
    const { KanbanBoard } = await import('@/ui/kanban/KanbanBoard')
    render(<KanbanBoard cards={[coded({ status: 'ready', waiting_for: 'Test sandbox', runs: [] })]} agents={agents} tools={tools} sandboxes={sandboxes} onOpen={vi.fn()} onMove={vi.fn()} />)
    expect(screen.getByText('Waiting for Test sandbox')).toBeInTheDocument()
    expect(screen.getByText('Claude Code · Test sandbox')).toBeInTheDocument()
  })

  it('choosing a coding tool asks for a sandbox, and Ready is off until one is chosen', async () => {
    const { NewCardDialog } = await import('@/ui/kanban/CardDialogs')
    const onCreate = vi.fn(async () => true)
    render(<NewCardDialog isOpen agents={agents} tools={tools} sandboxes={sandboxes} onClose={vi.fn()} onCreate={onCreate} />)
    await userEvent.type(screen.getByRole('textbox', { name: 'Title' }), 'Add login')
    expect(screen.queryByRole('combobox', { name: 'Sandbox' })).toBeNull()
    await userEvent.click(screen.getByRole('combobox', { name: 'Assignee' }))
    await userEvent.click(screen.getByRole('option', { name: /Claude Code/ }))
    expect(screen.getByRole('button', { name: 'Create' })).toHaveAttribute('aria-disabled', 'true')
    await userEvent.click(screen.getByRole('combobox', { name: 'Start in' }))
    expect(screen.getByRole('option', { name: /Ready/ })).toHaveAttribute('aria-disabled', 'true')
    await userEvent.keyboard('{Escape}')
    await userEvent.click(screen.getByRole('combobox', { name: 'Sandbox' }))
    await userEvent.click(screen.getByRole('option', { name: 'Test sandbox' }))
    await userEvent.click(screen.getByRole('button', { name: 'Create' }))
    expect(onCreate).toHaveBeenCalledWith({ title: 'Add login', body: '', assignee: null, coding: { tool: 'claude-code', environment_id: 'env_1' }, labels: [], due_on: null, status: 'todo' })
  })
})

describe('a saved tool that is signed out', () => {
  it('stays shown with Sign in first', () => {
    const target = card('Login', { status: 'todo', assignee: null, coding: { tool: 'codex', environment_id: 'env_1' } })
    render(<CardDrawer card={target} cards={[target]} agents={agents} tools={tools} sandboxes={sandboxes} onClose={vi.fn()} onSave={vi.fn()} onMove={vi.fn()} onComment={vi.fn()} onDelete={vi.fn()} />)
    expect(screen.getByRole('combobox', { name: 'Assignee' })).toHaveTextContent('Codex')
    expect(screen.getByText('Sign in first')).toBeInTheDocument()
  })
})
