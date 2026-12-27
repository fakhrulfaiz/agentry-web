// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { OAIProject } from '@/api/types'
import { AppTheme } from '@/ui/theme/AppTheme'

const apiMock = vi.hoisted(() => ({
  getProject: vi.fn(), updateProject: vi.fn(), listSessions: vi.fn(), listInstalledSkills: vi.fn(),
  listProjectFiles: vi.fn(), addProjectFile: vi.fn(), deleteProjectFile: vi.fn(), uploadFile: vi.fn(),
  projectFileUrl: (id: string, name: string) => `/files/${id}/${name}`, listAgents: vi.fn(), listEnvironments: vi.fn(),
}))
vi.mock('@/api/client', async (orig) => ({ ...(await orig<object>()), api: apiMock }))
vi.mock('next/navigation', () => ({ usePathname: () => '/', useRouter: () => ({ replace: vi.fn(), push: vi.fn() }), useSearchParams: () => new URLSearchParams('') }))
vi.mock('@/ui/chat/NewChat', () => ({ NewChatIn: ({ render: place }: { render(box: ReactNode): ReactNode }) => place(<p>message box</p>) }))

const { ApiError } = await import('@/api/client')
const { ProjectPage } = await import('@/ui/projects/ProjectPage')
const { DeliveredFiles } = await import('@/ui/chat/SessionArtifacts')
const { ChatProjectContext } = await import('@/ui/chat/chat-project')
const { PreviewPanelProvider } = await import('@/preview/store')

const project = (extra: Partial<OAIProject> = {}): OAIProject => ({ id: 'proj_1', object: 'project', name: 'Website', pinned: false, archived_at: null, instructions: 'Write short.', agent_id: null, environment: null, ...extra }) as unknown as OAIProject
const taken = () => new ApiError(409, 'file_exists', 'The project already has a file "plan.md"')

beforeEach(() => {
  apiMock.getProject.mockReset().mockResolvedValue(project())
  apiMock.updateProject.mockReset()
  apiMock.listSessions.mockReset().mockResolvedValue({ data: [{ id: 's1', metadata: { title: 'First plan' }, last_active_at: 1 }], has_more: false, last_id: 's1' })
  apiMock.listInstalledSkills.mockReset().mockResolvedValue([])
  apiMock.listProjectFiles.mockReset().mockResolvedValue([{ name: 'plan.md', bytes: 2048, modified_at: 1 }])
  apiMock.addProjectFile.mockReset().mockResolvedValue({})
  apiMock.deleteProjectFile.mockReset().mockResolvedValue(undefined)
  apiMock.uploadFile.mockReset().mockResolvedValue({ id: 'file_1' })
})
afterEach(cleanup)

describe('the page of a project', () => {
  it('shows the message box, the chats and what every chat gets', async () => {
    render(<AppTheme mode="light"><ProjectPage projectId="proj_1" /></AppTheme>)
    expect(await screen.findByRole('heading', { name: 'Website' })).toBeInTheDocument()
    expect(screen.getByText('message box')).toBeInTheDocument()
    expect(await screen.findByRole('link', { name: /First plan/u })).toHaveAttribute('href', '/c/s1')
    expect(screen.getByText('Write short.')).toBeInTheDocument()
    expect(await screen.findByText('plan.md')).toBeInTheDocument()
    expect(apiMock.listSessions).toHaveBeenCalledWith({ projectId: 'proj_1', limit: 30 })
  })

  it('saves the instructions, and an empty text as none', async () => {
    const user = userEvent.setup()
    apiMock.updateProject.mockResolvedValue(project({ instructions: null }))
    render(<AppTheme mode="light"><ProjectPage projectId="proj_1" /></AppTheme>)
    await user.click(await screen.findByRole('button', { name: 'Edit instructions' }))
    await user.clear(screen.getByRole('textbox', { name: 'Instructions' }))
    apiMock.getProject.mockResolvedValue(project({ instructions: null }))
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(apiMock.updateProject).toHaveBeenCalledWith('proj_1', { instructions: null }))
    expect(await screen.findByText('None yet')).toBeInTheDocument()
  })

  it('asks before a file replaces one of the same name', async () => {
    const user = userEvent.setup()
    apiMock.addProjectFile.mockRejectedValueOnce(taken()).mockResolvedValueOnce({})
    render(<AppTheme mode="light"><ProjectPage projectId="proj_1" /></AppTheme>)
    await screen.findByText('plan.md')
    await user.upload(screen.getByLabelText('Files to add'), new File(['x'], 'plan.md'))
    const ask = await screen.findByRole('alertdialog', { name: 'Replace plan.md?' })
    expect(apiMock.addProjectFile).toHaveBeenLastCalledWith('proj_1', { file_id: 'file_1' }, false)
    await user.click(within(ask).getByRole('button', { name: 'Replace' }))
    await waitFor(() => expect(apiMock.addProjectFile).toHaveBeenLastCalledWith('proj_1', { file_id: 'file_1' }, true))
  })

  it('an archived project can be read, not changed', async () => {
    apiMock.getProject.mockResolvedValue(project({ archived_at: 5 }))
    render(<AppTheme mode="light"><ProjectPage projectId="proj_1" /></AppTheme>)
    expect(await screen.findByText('This project is archived.')).toBeInTheDocument()
    expect(screen.queryByText('message box')).toBeNull()
    await screen.findByText('plan.md')
    for (const name of ['Edit instructions', 'Add files', 'Delete plan.md', 'Add a skill']) expect(screen.queryByRole('button', { name })).toBeNull()
  })
})

describe('Add to project on a file of a chat', () => {
  const file = { id: 'a1', name: 'plan.md', path: 'out/plan.md', session_id: 's1', mime_type: 'text/markdown', size: 3, updated_at: '', content_url: '' } as never
  it('keeps the old file when the person cancels', async () => {
    const user = userEvent.setup()
    apiMock.addProjectFile.mockRejectedValueOnce(taken())
    render(<AppTheme mode="light"><PreviewPanelProvider sessionId="s1"><ChatProjectContext.Provider value={{ sessionId: 's1', projectId: 'proj_1' }}><DeliveredFiles files={[file]} /></ChatProjectContext.Provider></PreviewPanelProvider></AppTheme>)
    await user.click(screen.getByRole('button', { name: 'Add plan.md to the project' }))
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(apiMock.addProjectFile).toHaveBeenCalledTimes(1)
    expect(apiMock.addProjectFile).toHaveBeenCalledWith('proj_1', { session_id: 's1', path: 'out/plan.md' }, false)
  })

  it('is not offered outside a project', () => {
    render(<AppTheme mode="light"><PreviewPanelProvider sessionId="s1"><DeliveredFiles files={[file]} /></PreviewPanelProvider></AppTheme>)
    expect(screen.queryByRole('button', { name: /to the project/u })).toBeNull()
  })
})
