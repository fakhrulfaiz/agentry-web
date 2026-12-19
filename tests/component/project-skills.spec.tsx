// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { InstalledSkill } from '@/api/types'

const apiMock = vi.hoisted(() => ({
  listInstalledSkills: vi.fn(),
  createSkill: vi.fn(),
  deleteSkill: vi.fn(),
  getSkill: vi.fn(),
  activateSkill: vi.fn(),
  uploadSkill: vi.fn(),
  importSkill: vi.fn(),
  viewSkill: vi.fn(),
  getProject: vi.fn(),
}))
vi.mock('@/api/client', async (orig) => ({ ...(await orig<object>()), api: apiMock }))
vi.mock('next/navigation', () => ({ usePathname: () => '/', useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }), useSearchParams: () => new URLSearchParams('') }))

const { ProjectSkills } = await import('@/ui/projects/ProjectSkills')
const { SkillPage } = await import('@/ui/plugins/SkillPage')

const row = (extra: Partial<InstalledSkill> = {}): InstalledSkill => ({
  id: `skill_${'b'.repeat(32)}`, object: 'agent.skill', scope: 'project', agent_id: null, project_id: 'proj_1', name: 'style-guide', description: 'House style', source: 'editor',
  origin: null, content_hash: 'h', has_scripts: false, status: 'active', created_at: 1, updated_at: 1, used_by: [], ...extra,
})

beforeEach(() => {
  for (const fn of Object.values(apiMock)) fn.mockReset()
  apiMock.listInstalledSkills.mockResolvedValue([row()])
})
afterEach(cleanup)

describe('ProjectSkills', () => {
  it('lists the project\'s skills, each opening its skill page', async () => {
    render(<ProjectSkills projectId="proj_1" projectName="Website work" />)
    const link = await screen.findByRole('link', { name: /style-guide/u })
    expect(link.getAttribute('href')).toBe('/plugins/skills/style-guide')
    expect(apiMock.listInstalledSkills).toHaveBeenCalledWith({ scope: 'project', projectId: 'proj_1' })
    expect(screen.getByRole('button', { name: 'Write a skill' })).toBeInTheDocument()
  })

  it('writes a skill into the project and shows a name clash inline', async () => {
    const user = userEvent.setup()
    apiMock.createSkill.mockRejectedValueOnce(new Error('A skill named notes already exists.')).mockResolvedValueOnce(row({ name: 'notes' }))
    render(<ProjectSkills projectId="proj_1" projectName="Website work" />)
    await user.click(await screen.findByRole('button', { name: 'Write a skill' }))
    const dialog = await screen.findByRole('dialog', { name: 'Write a skill' })
    await user.type(within(dialog).getByLabelText(/^Name/u), 'notes')
    await user.type(within(dialog).getByLabelText(/^Description/u), 'Takes notes')
    await user.type(within(dialog).getByLabelText(/^Instructions/u), 'Write notes.')
    await user.click(within(dialog).getByRole('button', { name: 'Save skill' }))
    expect(await within(dialog).findByText(/already exists/u)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Save skill' }))
    await waitFor(() => expect(apiMock.createSkill).toHaveBeenLastCalledWith({ name: 'notes', description: 'Takes notes', body: 'Write notes.', scope: 'project', projectId: 'proj_1' }))
  })

  it('deletes a skill after a confirm', async () => {
    const user = userEvent.setup()
    apiMock.deleteSkill.mockResolvedValue(undefined)
    render(<ProjectSkills projectId="proj_1" projectName="Website work" />)
    await user.click(await screen.findByRole('button', { name: 'Delete style-guide' }))
    await user.click(await screen.findByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(apiMock.deleteSkill).toHaveBeenCalledWith(`skill_${'b'.repeat(32)}`))
  })

  it('says so when the project has no skills', async () => {
    apiMock.listInstalledSkills.mockResolvedValue([])
    render(<ProjectSkills projectId="proj_1" projectName="Website work" />)
    expect(await screen.findByText('No skills in this project yet')).toBeInTheDocument()
  })
})

describe('SkillPage for a project skill', () => {
  it('reads Project: <name> in the Kind row', async () => {
    apiMock.viewSkill.mockResolvedValue({ name: 'style-guide', description: 'House style', kind: 'project', id: `skill_${'b'.repeat(32)}`, files: [{ path: 'SKILL.md', bytes: 4 }], skill_md: 'x' })
    apiMock.getSkill.mockResolvedValue({ skill: row(), files: [], skill_md: '' })
    apiMock.getProject.mockResolvedValue({ id: 'proj_1', name: 'Website work' })
    render(<SkillPage name="style-guide" />)
    await waitFor(() => expect(screen.getAllByText('Project: Website work').length).toBeGreaterThan(0))
  })
})
