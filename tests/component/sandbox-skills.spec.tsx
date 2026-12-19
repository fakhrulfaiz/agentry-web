// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const apiMock = vi.hoisted(() => ({
  listEnvironmentSkills: vi.fn(),
  viewEnvironmentSkill: vi.fn(),
  readEnvironmentSkillFile: vi.fn(),
  getSandboxEnvironment: vi.fn(),
  viewSkill: vi.fn(),
  readSkillFile: vi.fn(),
  getSkill: vi.fn(),
}))
vi.mock('@/api/client', async (orig) => ({ ...(await orig<object>()), api: apiMock }))
const nav = vi.hoisted(() => ({ query: '' }))
vi.mock('next/navigation', () => ({ usePathname: () => '/sandboxes/env_1', useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }), useSearchParams: () => new URLSearchParams(nav.query) }))

const { SandboxSkills } = await import('@/ui/sandboxes/SandboxSkills')
const { SkillPage } = await import('@/ui/plugins/SkillPage')
const { downloadSkill } = await import('@/ui/plugins/SkillFiles')

beforeEach(() => {
  nav.query = ''
  for (const fn of Object.values(apiMock)) fn.mockReset()
})
afterEach(cleanup)

describe('SandboxSkills', () => {
  it('lists the skills with links that carry the environment', async () => {
    apiMock.listEnvironmentSkills.mockResolvedValue({ data: [{ name: 'hello', description: 'Says hello', has_scripts: false, files: 1 }, { name: 'build', description: 'Builds', has_scripts: true, files: 3 }] })
    render(<SandboxSkills environmentId="env_1" environmentName="Test sandbox" />)
    const link = await screen.findByRole('link', { name: /hello/u })
    expect(link.getAttribute('href')).toBe('/plugins/skills/hello?environment=env_1')
    expect(screen.getByRole('link', { name: /build/u })).toBeInTheDocument()
  })

  it('shows an inline notice when the sandbox cannot be read', async () => {
    apiMock.listEnvironmentSkills.mockResolvedValue({ data: [], unavailable: true })
    render(<SandboxSkills environmentId="env_1" environmentName="Test sandbox" />)
    expect(await screen.findByText(/Couldn't reach the sandbox/u)).toBeInTheDocument()
  })
})

describe('SkillPage in a sandbox', () => {
  it('reads through the environment routes and labels the skill', async () => {
    apiMock.viewEnvironmentSkill.mockResolvedValue({ name: 'hello', description: 'Says hello', kind: 'sandbox', files: [{ path: 'SKILL.md', bytes: 4 }], skill_md: 'x' })
    apiMock.getSandboxEnvironment.mockResolvedValue({ id: 'env_1', name: 'Test sandbox' })
    render(<SkillPage name="hello" environmentId="env_1" />)
    await waitFor(() => expect(screen.getAllByText('Sandbox: Test sandbox').length).toBeGreaterThan(0))
    expect(apiMock.viewEnvironmentSkill).toHaveBeenCalledWith('env_1', 'hello')
    expect(apiMock.viewSkill).not.toHaveBeenCalled()
    expect(screen.getByRole('link', { name: 'Test sandbox' }).getAttribute('href')).toBe('/sandboxes/env_1')
  })

  it('says the sandbox could not be reached on a 503', async () => {
    const { ApiError } = await import('@/api/client')
    apiMock.getSandboxEnvironment.mockResolvedValue({ id: 'env_1', name: 'Test sandbox' })
    apiMock.viewEnvironmentSkill.mockRejectedValue(new ApiError(503, 'sandbox_unavailable', 'down'))
    render(<SkillPage name="hello" environmentId="env_1" />)
    expect(await screen.findByText(/sandbox could not be reached/u)).toBeInTheDocument()
  })

  it('zips from the sandbox files', async () => {
    apiMock.readEnvironmentSkillFile.mockResolvedValue({ path: 'SKILL.md', bytes: 2, content: 'hi' })
    const create = vi.fn(() => 'blob:x')
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: create, revokeObjectURL: vi.fn() }))
    await downloadSkill('hello', [{ path: 'SKILL.md' }], 'env_1')
    expect(apiMock.readEnvironmentSkillFile).toHaveBeenCalledWith('env_1', 'hello', 'SKILL.md')
    expect(apiMock.readSkillFile).not.toHaveBeenCalled()
  })
})
