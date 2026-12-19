// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const apiMock = vi.hoisted(() => ({ viewSkill: vi.fn(), getSkill: vi.fn(), readSkillFile: vi.fn() }))
vi.mock('@/api/client', async (orig) => ({ ...(await orig<object>()), api: apiMock }))
const nav = vi.hoisted(() => ({ replace: vi.fn(), query: '', path: '/plugins/skills/x' }))
vi.mock('next/navigation', () => ({
  usePathname: () => nav.path,
  useRouter: () => ({ replace: nav.replace, push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(nav.query),
}))

const { SkillPage } = await import('@/ui/plugins/SkillPage')

const files = [{ path: 'SKILL.md', bytes: 40 }, { path: 'scripts/run.sh', bytes: 9 }]
const view = (extra = {}) => ({ name: 'haiku', description: 'Writes haiku', kind: 'library', id: 'sk1', files, skill_md: '---\nname: haiku\n---\nCount.', ...extra })

beforeEach(() => {
  nav.query = ''
  nav.path = '/plugins/skills/x'
  for (const fn of Object.values(apiMock)) fn.mockReset()
})
afterEach(cleanup)

describe('SkillPage', () => {
  it('shows a library skill with its source link and users', async () => {
    apiMock.viewSkill.mockResolvedValue(view())
    apiMock.getSkill.mockResolvedValue({ skill: { source: 'github', origin: { repo: 'acme/skills', path: 'haiku', ref: 'main', commit: 'abc' }, used_by: ['agent_1'], status: 'active', updated_at: 1, has_scripts: false }, files, skill_md: '' })
    render(<SkillPage name="haiku" />)
    expect(await screen.findByText('Used by')).toBeInTheDocument()
    expect(screen.getAllByText('Library').length).toBeGreaterThan(0)
    expect(screen.getByRole('link', { name: /acme\/skills/u }).getAttribute('href')).toContain('github.com/acme/skills')
    expect(screen.getAllByText(/Files · 2/u).length).toBeGreaterThan(0)
  })

  it('shows a built-in skill with kind only', async () => {
    apiMock.viewSkill.mockResolvedValue(view({ kind: 'builtin', id: undefined }))
    render(<SkillPage name="haiku" />)
    expect(await screen.findByText('Kind')).toBeInTheDocument()
    expect(screen.getAllByText('Built-in').length).toBeGreaterThan(0)
    expect(screen.queryByText('Source')).toBeNull()
    expect(screen.queryByText('Used by')).toBeNull()
    expect(apiMock.getSkill).not.toHaveBeenCalled()
  })

  it('shows a notice and a way back when the skill cannot load', async () => {
    apiMock.viewSkill.mockRejectedValue(new Error('nope'))
    render(<SkillPage name="gone" />)
    expect(await screen.findByText(/could not be loaded/u)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Plugins' }).getAttribute('href')).toBe('/plugins?tab=skills')
  })

  it('keeps the back link in Bot mode', async () => {
    nav.path = '/bots/apps/skills/x'
    apiMock.viewSkill.mockResolvedValue(view({ id: undefined }))
    render(<SkillPage name="x" />)
    expect((await screen.findByRole('link', { name: 'Plugins' })).getAttribute('href')).toBe('/bots/apps?tab=skills')
  })

  it('passes the name to the API as given', async () => {
    apiMock.viewSkill.mockResolvedValue(view({ id: undefined }))
    render(<SkillPage name="my skill:v2" />)
    await waitFor(() => expect(apiMock.viewSkill).toHaveBeenCalledWith('my skill:v2'))
  })
})
