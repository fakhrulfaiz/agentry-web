// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { OAIAgentSession, SessionDeliverableEntry } from '@/api/types'

const nav = vi.hoisted(() => ({ push: vi.fn() }))
vi.mock('next/navigation', () => ({
  usePathname: () => '/artifacts',
  useRouter: () => ({ push: nav.push, refresh: vi.fn(), replace: vi.fn() }),
}))

const apiMock = vi.hoisted(() => ({
  listSessions: vi.fn(),
  listSessionDeliverables: vi.fn(),
  listSessionApps: vi.fn(),
  models: vi.fn(),
  createSession: vi.fn(),
  createSessionApp: vi.fn(),
}))
vi.mock('@/api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/client')>()),
  api: apiMock,
}))
vi.mock('@/chat/use-conversation', () => ({ goToLogin: vi.fn() }))

const { ArtifactsPage } = await import('@/ui/artifacts/ArtifactsPage')
const { ApiError } = await import('@/api/client')
const { seedText } = await import('@/artifacts/seed')

const session = (id: string, title: string): OAIAgentSession => ({
  id,
  object: 'agent.session',
  created_at: 1_760_000_000,
  last_active_at: 1_760_000_000,
  status: 'idle',
  error: null,
  metadata: { title },
  vault_ids: [],
  agent: { id: 'agent_main', object: 'agent' } as OAIAgentSession['agent'],
  environment: { type: 'local', id: 'env_1' },
  project_id: null,
  required_actions: [],
  usage: null,
})

const entry = (path: string, lastModified: string): SessionDeliverableEntry => ({
  path,
  turn_id: 'turn_1',
  created_at: Date.parse(lastModified) / 1000,
})

const sessions = (data: OAIAgentSession[], has_more = false) => ({ object: 'list' as const, data, has_more })
const artifacts = (data: SessionDeliverableEntry[]) => ({ object: 'list' as const, data })

beforeEach(() => {
  nav.push.mockReset()
  apiMock.listSessions.mockReset()
  apiMock.listSessionDeliverables.mockReset()
  apiMock.listSessions.mockImplementation(async () => sessions([session('sesn_1', 'Planning')]))
  apiMock.listSessionDeliverables.mockImplementation(async () => artifacts([]))
  apiMock.listSessionApps.mockReset()
  apiMock.listSessionApps.mockImplementation(async () => ({ object: 'list', data: [] }))
})
afterEach(cleanup)

describe('ArtifactsPage', () => {
  it('lists the files of the recent sessions in the grid cards', async () => {
    apiMock.listSessionDeliverables.mockImplementation(async () =>
      artifacts([entry('chart.png', '2026-11-10T09:00:00.000Z'), entry('report.docx', '2026-11-10T08:00:00.000Z')]),
    )
    render(<ArtifactsPage />)
    expect(screen.getByRole('heading', { name: 'Artifacts' })).toBeInTheDocument()
    const grid = await screen.findByTestId('artifacts-grid')
    expect(within(grid).getByText('chart.png')).toBeInTheDocument()
    expect(within(grid).getByText('report.docx')).toBeInTheDocument()
    expect(within(grid).getAllByText(/Planning/)).toHaveLength(2)
    expect(grid.querySelector('img')).toHaveAttribute('src', '/api/agentry/agents/sessions/sesn_1/artifacts/chart.png')
    expect(apiMock.listSessionDeliverables).toHaveBeenCalledWith('sesn_1', expect.any(AbortSignal))
  })

  it('shows the empty state', async () => {
    render(<ArtifactsPage />)
    expect(await screen.findByText('No artifacts yet.')).toBeInTheDocument()
  })

  it('opens the create form or a seeded new chat from each tile', async () => {
    render(<ArtifactsPage />)
    const user = userEvent.setup()
    const tiles = within(screen.getByRole('group', { name: 'Make something new' }))
    for (const [label, href] of [['Slides', '/?create=slides'], ['Website', '/?create=website']]) {
      await user.click(tiles.getByRole('button', { name: label }))
      expect(nav.push).toHaveBeenLastCalledWith(href)
    }
    nav.push.mockClear()
    expect(tiles.getByRole('button', { name: 'Data' })).toBeDisabled()
    await user.click(tiles.getByRole('button', { name: 'Data' }))
    expect(tiles.getByRole('button', { name: 'Docs' })).toBeEnabled()
    expect(nav.push).not.toHaveBeenCalled()
    expect(screen.getAllByText('Coming soon')).toHaveLength(1)
    expect([seedText('docs'), seedText('slides'), seedText('website'), seedText('data'), seedText('x')]).toEqual([
      '/office-docx ',
      'Make slides about ',
      'Build a website for ',
      '/office-xlsx ',
      null,
    ])
  })

  it('makes the chat, then a blank document in it, then opens it', async () => {
    apiMock.models.mockResolvedValue(['m1', 'm2'])
    apiMock.createSession.mockResolvedValue({ id: 'sesn_9' })
    apiMock.createSessionApp.mockResolvedValue({ app_id: 'app_abc', title: 'Untitled document', kind: 'doc', updated_at: 1 })
    render(<ArtifactsPage />)
    await userEvent.click(within(screen.getByRole('group', { name: 'Make something new' })).getByRole('button', { name: 'Docs' }))
    await waitFor(() => expect(nav.push).toHaveBeenCalledWith('/c/sesn_9?app=app_abc'))
    expect(apiMock.createSession).toHaveBeenCalledWith({ text: '', title: 'Untitled document', model: 'm1' })
    expect(apiMock.createSessionApp).toHaveBeenCalledWith('sesn_9', { title: 'Untitled document', kind: 'doc', html: '<p></p>' })
  })

  it('makes the chat, then a blank spreadsheet in it, then opens it', async () => {
    apiMock.models.mockResolvedValue(['m1', 'm2'])
    apiMock.createSession.mockResolvedValue({ id: 'sesn_9' })
    apiMock.createSessionApp.mockResolvedValue({ app_id: 'app_abc', title: 'Untitled spreadsheet', kind: 'sheet', updated_at: 1 })
    render(<ArtifactsPage />)
    await userEvent.click(within(screen.getByRole('group', { name: 'Make something new' })).getByRole('button', { name: 'Sheets' }))
    await waitFor(() => expect(nav.push).toHaveBeenCalledWith('/c/sesn_9?app=app_abc'))
    expect(apiMock.createSession).toHaveBeenCalledWith({ text: '', title: 'Untitled spreadsheet', model: 'm1' })
    expect(apiMock.createSessionApp).toHaveBeenCalledWith('sesn_9', { title: 'Untitled spreadsheet', kind: 'sheet', html: '{"sheets":[{"name":"Sheet1","cells":{}}]}' })
  })

  it('shows an error under the tiles when the document cannot be made', async () => {
    apiMock.models.mockResolvedValue(['m1'])
    apiMock.createSession.mockResolvedValue({ id: 'sesn_9' })
    apiMock.createSessionApp.mockRejectedValue(new ApiError(500, 'boom', 'Could not reach the workspace'))
    render(<ArtifactsPage />)
    const docs = within(screen.getByRole('group', { name: 'Make something new' })).getByRole('button', { name: 'Docs' })
    await userEvent.click(docs)
    expect(await screen.findByText('Could not reach the workspace')).toBeInTheDocument()
    expect(nav.push).not.toHaveBeenCalled()
    expect(docs).toBeEnabled()
  })

  it('shows an error banner that retries, and appends the next sessions page', async () => {
    apiMock.listSessions.mockRejectedValueOnce(new ApiError(500, 'server_error', 'Boom'))
    render(<ArtifactsPage />)
    expect(await screen.findByText('Boom')).toBeInTheDocument()
    apiMock.listSessions.mockImplementation(async () => sessions([session('sesn_1', 'Planning')], true))
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Retry' }))
    await screen.findByText('No artifacts yet.')
    apiMock.listSessions.mockImplementation(async () => sessions([session('sesn_2', 'Research')]))
    apiMock.listSessionDeliverables.mockImplementation(async (id: string) =>
      id === 'sesn_2' ? artifacts([entry('two.md', '2026-11-10T09:30:00.000Z')]) : artifacts([]),
    )
    await user.click(screen.getByRole('button', { name: 'Load more' }))
    await screen.findByText('two.md')
    expect(apiMock.listSessions).toHaveBeenLastCalledWith({ after: 'sesn_1', limit: 25 })
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument()
  })

  it('keeps loading when one session answers 404 (it has no workspace)', async () => {
    apiMock.listSessionDeliverables.mockImplementation(async (id: string) => {
      if (id === 'sesn_1') throw new ApiError(404, 'resource_not_found', 'no workspace')
      return artifacts([entry('ok.md', '2026-11-10T09:00:00.000Z')])
    })
    render(<ArtifactsPage />)
    await screen.findByText('No artifacts yet.')
  })

  it('lists apps beside files, newest first, filters them by kind and opens the app in its chat', async () => {
    apiMock.listSessionDeliverables.mockImplementation(async () => artifacts([entry('report.docx', '2026-11-10T09:00:00.000Z')]))
    apiMock.listSessionApps.mockImplementation(async () => ({
      object: 'list',
      data: [{ app_id: 'app_1', title: 'Pitch', kind: 'slides', updated_at: Date.parse('2026-11-11T09:00:00.000Z') / 1000, versions: 2, html: '<section class="slide">x</section>' }],
    }))
    render(<ArtifactsPage />)
    const user = userEvent.setup()
    const cards = () => within(screen.getByTestId('artifacts-grid')).getAllByRole('button').map((b) => b.getAttribute('aria-label'))
    await screen.findByTestId('artifacts-grid')
    expect(cards()).toEqual(['Pitch', 'report.docx'])
    // The picture is the app in the locked frame, out of reach of the pointer and the keyboard.
    const frame = screen.getByTitle('Pitch')
    expect(frame).toHaveAttribute('sandbox', 'allow-scripts')
    expect(frame.closest('[inert]')).not.toBeNull()
    await user.click(screen.getByRole('button', { name: 'Slides 1' }))
    expect(cards()).toEqual(['Pitch'])
    await user.click(screen.getByRole('button', { name: 'Pitch' }))
    expect(nav.push).toHaveBeenCalledWith('/c/sesn_1?app=app_1')
  })

  it('opens the chat with the file in its preview panel', async () => {
    apiMock.listSessionDeliverables.mockImplementation(async () =>
      artifacts([entry('summary.pdf', '2026-11-10T09:00:00.000Z')]),
    )
    render(<ArtifactsPage />)
    const user = userEvent.setup()
    await user.click(await screen.findByText('summary.pdf'))
    expect(nav.push).toHaveBeenCalledWith('/c/sesn_1?file=summary.pdf')
  })
})
