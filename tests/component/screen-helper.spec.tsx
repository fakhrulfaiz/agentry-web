// @vitest-environment jsdom
import '../helpers/dom'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { api } from '@/api/client'
import { OwnDisplaySetting } from '@/ui/agents/OwnDisplaySetting'
import { ScreenHelper } from '@/ui/agents/ScreenHelper'

afterEach(() => { cleanup(); vi.restoreAllMocks(); delete (window as unknown as { agentryHost?: unknown }).agentryHost })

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

it('offers bots their own display only where the computer can make one', async () => {
  const get = vi.spyOn(api, 'getOwnDisplay').mockResolvedValue({ on: false, available: false })
  const set = vi.spyOn(api, 'setOwnDisplay').mockResolvedValue({ on: true, available: true })
  const { container } = render(<OwnDisplaySetting />)
  await vi.waitFor(() => expect(get).toHaveBeenCalled())
  expect(container.textContent).toBe('')
  cleanup()
  get.mockResolvedValue({ on: false, available: true })
  render(<OwnDisplaySetting />)
  fireEvent.click(await screen.findByRole('switch', { name: 'Give them their own display' }))
  await vi.waitFor(() => expect(screen.getByRole<HTMLInputElement>('switch').checked).toBe(true))
  expect(set).toHaveBeenCalledWith(true)
})
