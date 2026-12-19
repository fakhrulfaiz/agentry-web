// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '@/api/client'

const fetchMock = vi.fn<typeof fetch>()
beforeEach(() => {
  document.head.innerHTML = '<meta name="agentry-csrf" content="tok">'
  fetchMock.mockReset()
  fetchMock.mockImplementation(async () => Response.json({ data: [] }))
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => vi.unstubAllGlobals())

function lastCall() {
  const [url, init] = fetchMock.mock.calls.at(-1)!
  const u = new URL(String(url), 'http://web.test')
  return { path: u.pathname, search: u.search, method: init?.method, body: init?.body && typeof init.body === 'string' ? JSON.parse(init.body) : init?.body }
}

describe('skills client', () => {
  it('reads sandbox skills through the environment routes', async () => {
    await api.listEnvironmentSkills('env_1')
    expect(lastCall()).toMatchObject({ path: '/api/agentry/agents/environments/env_1/skills', method: 'GET' })
    await api.viewEnvironmentSkill('env_1', 'my skill')
    expect(lastCall().path).toBe('/api/agentry/agents/environments/env_1/skills/my%20skill')
    await api.readEnvironmentSkillFile('env_1', 'my skill', 'scripts/a.py')
    expect(lastCall().path).toBe('/api/agentry/agents/environments/env_1/skills/my%20skill/files/scripts/a.py')
  })

  it('lists a project\'s skills', async () => {
    await api.listInstalledSkills({ scope: 'project', projectId: 'proj_1' })
    expect(lastCall().search).toBe('?scope=project&project_id=proj_1')
    await api.listInstalledSkills('library')
    expect(lastCall().search).toBe('?scope=library')
  })

  it('creates and imports with a project id', async () => {
    await api.createSkill({ name: 'a', description: 'd', body: 'b', scope: 'project', projectId: 'proj_1' })
    expect(lastCall()).toMatchObject({ path: '/api/agentry/agents/skills', body: { name: 'a', scope: 'project', project_id: 'proj_1' } })
    await api.importSkill({ repo: 'o/r', path: 'p', scope: 'project', projectId: 'proj_1' })
    expect(lastCall().body).toMatchObject({ scope: 'project', project_id: 'proj_1' })
  })
})
