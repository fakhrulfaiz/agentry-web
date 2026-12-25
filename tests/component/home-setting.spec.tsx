// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import { HomeSetting, named } from '@/ui/settings/HomeSetting'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })
const places = [{ id: 'local', name: 'This computer' }, { id: 'c1', name: 'Work' }]
function app(bots: string[], answer: unknown = { ok: true }) {
  const call = vi.fn(async (name: string, _arg?: unknown) => (name === 'home-state' ? { home: 'local', places, bots } : answer))
  vi.stubGlobal('agentryHost', { chooseFolder: async () => ({}), call })
  return call
}
async function pickWork() {
  render(<HomeSetting />)
  await userEvent.click(await screen.findByRole('combobox', { name: 'Home' }))
  await userEvent.click(await screen.findByRole('option', { name: 'Work' }))
}

it('names the bots that stop before home moves to a server', async () => {
  const call = app(['Sara', 'Tom'])
  await pickWork()
  expect(await screen.findByText(/Sara and Tom stop while/)).toBeVisible()
  expect(call).not.toHaveBeenCalledWith('home-set', 'c1')
  await userEvent.click(screen.getByRole('button', { name: 'Change home' }))
  await waitFor(() => expect(call).toHaveBeenCalledWith('home-set', 'c1'))
})
const none = { phase: 'none', server: '', at: 0, progress: null, summary: null, problem: '' }
const preview = { ok: true, bots: ['Sara'], goes: { bots: 1, chats: 4, agents: 0, projects: 0, skills: 2, schedules: 1, bytes: 2048 }, stays: { keys: [], servers: [], channels: ['telegram'], addons: [], sandboxes: 1, folders: [] }, running: 0 }
it('offers to move the bots, says what does not go, and starts them only from the list', async () => {
  let move: Record<string, unknown> = none
  const call = vi.fn(async (name: string, _arg?: unknown) => {
    if (name === 'home-state') return { home: 'local', places, bots: ['Sara'], hasLocal: true, move }
    if (name === 'move-preview') return preview
    if (name === 'move-copy') move = { ...none, phase: 'ready', server: 'Work', summary: { bots: [{ name: 'Sara', new_name: 'Sara 2' }], chats: 4, schedules: [], models: [{ name: 'Sara', model: 'big-model' }], servers: [] } }
    return { ok: true }
  })
  vi.stubGlobal('agentryHost', { chooseFolder: async () => ({}), call })
  await pickWork()
  expect(await screen.findByText('Sara · 4 chats · 2 skills · 1 schedule · 2 KB')).toBeVisible()
  expect(screen.getByText('Channels: telegram')).toBeVisible()
  expect(call).not.toHaveBeenCalledWith('home-set', 'c1')
  await userEvent.click(screen.getByRole('button', { name: 'Move my bots' }))
  expect(await screen.findByText('Sara, now Sara 2')).toBeVisible()
  expect(screen.getByText('Sara needs big-model, which Work does not have')).toBeVisible()
  expect(call).not.toHaveBeenCalledWith('move-start', undefined)
  await userEvent.click(screen.getByRole('button', { name: 'Start on Work' }))
  await waitFor(() => expect(call).toHaveBeenCalledWith('move-start', undefined))
})
it('says why it could not change', async () => {
  app([], { error: 'Work is not answering.' })
  await pickWork()
  expect(await screen.findByText('Work is not answering.')).toBeVisible()
})
it('names a few and counts the rest', () => {
  expect(named(['A'])).toBe('A')
  expect(named(['A', 'B', 'C', 'D', 'E'])).toBe('A, B, C and 2 more')
})
