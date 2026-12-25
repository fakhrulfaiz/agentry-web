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
it('says why it could not change', async () => {
  app([], { error: 'Work is not answering.' })
  await pickWork()
  expect(await screen.findByText('Work is not answering.')).toBeVisible()
})
it('names a few and counts the rest', () => {
  expect(named(['A'])).toBe('A')
  expect(named(['A', 'B', 'C', 'D', 'E'])).toBe('A, B, C and 2 more')
})
