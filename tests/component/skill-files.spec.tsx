// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const apiMock = vi.hoisted(() => ({ viewSkill: vi.fn(), getSkill: vi.fn(), readSkillFile: vi.fn() }))
vi.mock('@/api/client', async (orig) => ({ ...(await orig<object>()), api: apiMock }))
const nav = vi.hoisted(() => ({ replace: vi.fn(), query: '' }))
vi.mock('next/navigation', () => ({
  usePathname: () => '/plugins/skills/haiku',
  useRouter: () => ({ replace: nav.replace, push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(nav.query),
}))

const { SkillFiles, downloadSkill } = await import('@/ui/plugins/SkillFiles')
const { SkillPage } = await import('@/ui/plugins/SkillPage')

const files = [{ path: 'SKILL.md', bytes: 40 }, { path: 'scripts/run.sh', bytes: 9 }]
const view = { name: 'haiku', description: 'd', kind: 'library' as const, files, skill_md: '---\nname: haiku\n---\nCount the syllables.' }
const media = (wide: boolean) =>
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: wide, media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }))

beforeEach(() => {
  nav.query = ''
  for (const fn of Object.values(apiMock)) fn.mockReset()
  media(true)
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('SkillFiles', () => {
  it('renders SKILL.md without frontmatter and toggles to code', async () => {
    render(<SkillFiles name="haiku" view={view} file="SKILL.md" onFile={vi.fn()} />)
    expect(screen.getByText('/SKILL.md')).toBeInTheDocument()
    expect(screen.getByText('Count the syllables.')).toBeInTheDocument()
    expect(screen.queryByText(/name: haiku/u)).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Code' }))
    expect(screen.getByText(/name: haiku/u)).toBeInTheDocument()
  })

  it('opens a script from the tree and shows it as code', async () => {
    apiMock.readSkillFile.mockResolvedValue({ path: 'scripts/run.sh', bytes: 9, content: 'echo hello' })
    const onFile = vi.fn()
    const { rerender } = render(<SkillFiles name="haiku" view={view} file="SKILL.md" onFile={onFile} />)
    await userEvent.click(screen.getByRole('treeitem', { name: /run\.sh/u }))
    expect(onFile).toHaveBeenCalledWith('scripts/run.sh')
    rerender(<SkillFiles name="haiku" view={view} file="scripts/run.sh" onFile={onFile} />)
    expect(await screen.findByText(/echo hello/u)).toBeInTheDocument()
    expect(apiMock.readSkillFile).toHaveBeenCalledWith('haiku', 'scripts/run.sh')
  })

  it('warns inline when a file cannot be read and keeps the tree', async () => {
    apiMock.readSkillFile.mockRejectedValue(new Error('Not text'))
    render(<SkillFiles name="haiku" view={view} file="scripts/run.sh" onFile={vi.fn()} />)
    expect(await screen.findByText('Not text')).toBeInTheDocument()
    expect(screen.getByRole('tree')).toBeInTheDocument()
  })

  it('uses a selector instead of the tree on a narrow screen', () => {
    media(false)
    render(<SkillFiles name="haiku" view={view} file="SKILL.md" onFile={vi.fn()} />)
    expect(screen.queryByRole('tree')).toBeNull()
    expect(screen.getByRole('combobox')).toBeInTheDocument()
  })
})

describe('download', () => {
  beforeEach(() => {
    URL.createObjectURL = vi.fn(() => 'blob:x')
    URL.revokeObjectURL = vi.fn()
  })

  it('leaves out a file that fails and still saves', async () => {
    apiMock.readSkillFile.mockImplementation((_n: string, p: string) => (p === 'bad.bin' ? Promise.reject(new Error('x')) : Promise.resolve({ path: p, bytes: 1, content: 'ok' })))
    const out = await downloadSkill('haiku', [{ path: 'SKILL.md' }, { path: 'bad.bin' }])
    expect(out).toEqual({ skipped: ['bad.bin'] })
    expect(URL.createObjectURL).toHaveBeenCalled()
  })

  it('names the skipped file in a banner after Download', async () => {
    nav.query = 'tab=files'
    URL.createObjectURL = vi.fn(() => 'blob:x')
    URL.revokeObjectURL = vi.fn()
    apiMock.viewSkill.mockResolvedValue({ ...view, files: [...files, { path: 'bad.bin', bytes: 3 }] })
    apiMock.readSkillFile.mockImplementation((_n: string, p: string) => (p === 'bad.bin' ? Promise.reject(new Error('x')) : Promise.resolve({ path: p, bytes: 1, content: 'ok' })))
    render(<SkillPage name="haiku" />)
    await userEvent.click(await screen.findByRole('button', { name: 'Download' }))
    await waitFor(() => expect(screen.getByText(/Left out of the zip: bad\.bin/u)).toBeInTheDocument())
  })
})
