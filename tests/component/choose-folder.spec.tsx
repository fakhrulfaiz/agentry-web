// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const apiMock = vi.hoisted(() => ({
  listAgents: vi.fn(),
  listSandboxEnvironments: vi.fn(),
  listEnvironmentFolders: vi.fn(),
  createHostEnvironment: vi.fn(),
  createProject: vi.fn(),
}))
vi.mock('@/api/client', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/api/client')>()), api: apiMock }))

const { ProjectDialog } = await import('@/ui/shell/project-actions')
const { ApiError } = await import('@/api/client')
const { chooseFolder, chooseFolderOffered } = await import('@/ui/shared/choose-folder')

const page = <T,>(data: T[]) => ({ object: 'list', data, has_more: false })
const thisComputer = { id: 'env_this_computer', object: 'agent.environment', name: 'This computer', provider: 'host', status: 'connected' }
const sandbox = { id: 'env_1', object: 'agent.environment', name: 'Data box', provider: 'sandbox', status: 'connected' }
const setBridge = (bridge: unknown) => { (window as unknown as { agentryHost?: unknown }).agentryHost = bridge }

beforeEach(() => {
  for (const mock of Object.values(apiMock)) mock.mockReset()
  apiMock.listAgents.mockResolvedValue(page([]))
  apiMock.listEnvironmentFolders.mockResolvedValue(page([]))
  apiMock.createProject.mockResolvedValue({})
})
afterEach(() => { cleanup(); setBridge(undefined) })

describe('Choose a folder', () => {
  it('is offered only with the shell\'s dialog and a This computer environment', () => {
    setBridge({ chooseFolder: vi.fn() })
    expect(chooseFolderOffered([thisComputer, sandbox])).toBe(true)
    expect(chooseFolderOffered([sandbox])).toBe(false)
    setBridge(undefined)
    expect(chooseFolderOffered([thisComputer])).toBe(false)
  })

  it('the project dialog lists it, and works in the folder the dialog returns', async () => {
    const user = userEvent.setup()
    setBridge({ chooseFolder: vi.fn().mockResolvedValue({ path: '/home/u/proj' }) })
    apiMock.listSandboxEnvironments.mockResolvedValue(page([thisComputer, sandbox]))
    apiMock.createHostEnvironment.mockResolvedValue({ id: 'env_proj', object: 'agent.environment', name: 'proj', provider: 'host', status: 'connected' })
    render(<ProjectDialog project={null} isOpen onClose={vi.fn()} />)
    await user.type(await screen.findByRole('textbox', { name: 'Name' }), 'Work')
    await waitFor(() => expect(apiMock.listSandboxEnvironments).toHaveBeenCalled())
    await user.click(screen.getByRole('combobox', { name: 'Works in' }))
    await user.click(await screen.findByRole('option', { name: 'Choose a folder…' }))
    await waitFor(() => expect(apiMock.createHostEnvironment).toHaveBeenCalledWith('/home/u/proj'))
    await user.click(await screen.findByRole('button', { name: 'Save' }))
    await waitFor(() => expect(apiMock.createProject).toHaveBeenCalledWith(expect.objectContaining({ environment: { type: 'sandbox', environment_id: 'env_proj' } })))
  })

  it('without the dialog (the server edition) the project dialog keeps the browse picker only', async () => {
    const user = userEvent.setup()
    apiMock.listSandboxEnvironments.mockResolvedValue(page([sandbox]))
    render(<ProjectDialog project={null} isOpen onClose={vi.fn()} />)
    await waitFor(() => expect(apiMock.listSandboxEnvironments).toHaveBeenCalled())
    await user.click(screen.getByRole('combobox', { name: 'Sandbox' }))
    expect(await screen.findByRole('option', { name: 'Data box' })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: 'Choose a folder…' })).toBeNull()
  })

  it('answers a cancel quietly and a refused folder with the reason in words', async () => {
    setBridge({ chooseFolder: vi.fn().mockResolvedValueOnce({ canceled: true }).mockResolvedValueOnce({ path: 'C:\\' }) })
    expect(await chooseFolder()).toEqual({ canceled: true })
    apiMock.createHostEnvironment.mockRejectedValue(new ApiError(422, 'folder_refused', 'Choose a folder, not a whole drive.'))
    expect(await chooseFolder()).toEqual({ error: 'Choose a folder, not a whole drive.' })
    setBridge(undefined)
    expect(await chooseFolder()).toEqual({ error: 'The folder dialog is not available here.' })
  })
})
