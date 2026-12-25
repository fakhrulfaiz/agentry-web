// @vitest-environment jsdom
import '../helpers/dom'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { ScreenHelper } from '@/ui/agents/ScreenHelper'

afterEach(() => { cleanup(); delete (window as unknown as { agentryHost?: unknown }).agentryHost })

it('sets up the GNOME extension once, then asks for a new sign-in; shows nothing where it is ready', async () => {
  const call = vi.fn(async (_name: string, action?: unknown) => ({ state: action === 'set-up' ? 'sign-in' : 'missing' }))
  Object.assign(window, { agentryHost: { call } })
  render(<ScreenHelper />)
  fireEvent.click(await screen.findByRole('button', { name: 'Set up' }))
  await screen.findByText(/Log out of your computer/)
  expect(call.mock.calls).toEqual([['screen-helper', 'state'], ['screen-helper', 'set-up']])
  cleanup()
  call.mockResolvedValue({ state: 'ready' })
  const { container } = render(<ScreenHelper />)
  await vi.waitFor(() => expect(call).toHaveBeenCalledTimes(3))
  expect(container.textContent).toBe('')
})
