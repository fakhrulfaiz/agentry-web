// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { OwnComputer } from '@/api/types'
import type { ControlState } from '@/computers/window-control'

const apiMock = vi.hoisted(() => ({ listOwnComputers: vi.fn() }))
const control = vi.hoisted(() => ({ take: vi.fn(), send: vi.fn(), end: vi.fn() }))
vi.mock('@/api/client', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/api/client')>()), api: apiMock }))
vi.mock('@/chat/use-conversation', () => ({ goToLogin: vi.fn() }))
vi.mock('@/ui/page-cache', async () => { const { useState } = await import('react'); return { useCachedState: () => useState(null) } })
vi.mock('@/computers/window-video', () => ({ canShowVideo: () => true, watchWindow: (_url: string, _canvas: unknown, say: (now: string) => void) => { say('live'); return () => undefined } }))
vi.mock('@/computers/window-control', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/computers/window-control')>()), takeControl: control.take }))

const { SharedWindowPage } = await import('@/ui/computers/SharedWindowPage')
const laptop: OwnComputer = { id: 'cmp_a1', name: 'Work laptop', connected: true, control: true, windows: [{ id: 'win_1', title: 'Budget.xlsx', app: 'Excel', minimized: false }], created_at: 1, service_id: 'default' }
const show = (computer: OwnComputer) => { apiMock.listOwnComputers.mockResolvedValue({ object: 'list', can_connect: true, away: [], data: [computer] }); return render(<SharedWindowPage computerId="cmp_a1" />) }

beforeEach(() => { for (const fn of [apiMock.listOwnComputers, control.take, control.send, control.end]) fn.mockReset() })
afterEach(cleanup)

it('watches, takes control with the number of that computer, gives it back, and lets go when the page closes', async () => {
  const user = userEvent.setup()
  let say: (state: ControlState) => void = () => undefined
  control.take.mockImplementation((_url: string, _window: string, tell: typeof say) => { say = tell; return { send: control.send, end: control.end } })
  const { unmount } = show(laptop)
  expect(await screen.findByText('You are watching.')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Take control' }))
  expect(control.take.mock.calls[0]?.[0]).toContain('/api/agentry-ws/window?computer=cmp_a1&window=win_1&kind=control')
  act(() => say({ is: 'asking', number: '123 456' }))
  expect(screen.getByText('123 456')).toBeInTheDocument()
  act(() => say({ is: 'on' }))
  await user.click(screen.getByRole('button', { name: 'Give back' }))
  expect(control.send).toHaveBeenCalledWith({ k: 'back' })
  unmount()
  await waitFor(() => expect(control.end).toHaveBeenCalled())
})

it('says what to turn on, and what to do when nothing is shared', async () => {
  const user = userEvent.setup()
  show({ ...laptop, control: false })
  await screen.findByText('You are watching.')
  await user.click(screen.getByRole('button', { name: 'Take control' }))
  expect(await screen.findByText(/May be controlled from the page/)).toBeInTheDocument()
  expect(control.take).not.toHaveBeenCalled()
  cleanup()
  show({ ...laptop, windows: [] })
  expect(await screen.findByText('Shares nothing')).toBeInTheDocument()
})

it('asks to see a whole screen at once, and takes control only when the person presses for it', async () => {
  const user = userEvent.setup()
  let say: (state: ControlState) => void = () => undefined
  control.take.mockImplementation((_url: string, _window: string, tell: typeof say) => { say = tell; return { send: control.send, end: control.end } })
  show({ ...laptop, windows: [], screens: [{ id: 'win_s1', title: 'Whole screen' }] })
  await waitFor(() => expect(control.take).toHaveBeenCalledTimes(1))
  expect(screen.queryByText('You are watching.')).not.toBeInTheDocument()
  act(() => say({ is: 'asking', number: '123 456' }))
  expect(screen.getByText('123 456')).toBeInTheDocument()
  act(() => say({ is: 'watching', key: 'a2V5' }))
  expect(await screen.findByText('You are watching.')).toBeInTheDocument()
  expect(control.send).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: 'Take control' }))
  expect(control.send).toHaveBeenCalledWith({ k: 'take' })
  act(() => say({ is: 'on' }))
  await user.click(screen.getByRole('button', { name: 'Give back' }))
  act(() => say({ is: 'watching', key: 'a2V5', why: 'back' }))
  expect(screen.getByText('You are watching.')).toBeInTheDocument()
  expect(control.take).toHaveBeenCalledTimes(1)
})
