// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

const push = vi.hoisted(() => vi.fn())
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))
import { CaptureReceiver, useCaptured } from '@/ui/shell/capture'

afterEach(cleanup)

it('gives a picture to the message box on the page, else to that of a new chat', () => {
  const send = () => window.dispatchEvent(new CustomEvent('agentry-capture', { cancelable: true, detail: { name: 'Excel.png', data: btoa('x') } }))
  const take = vi.fn()
  function Box() { useCaptured(true, take); return null }
  const page = render(<CaptureReceiver />)
  expect(send()).toBe(false)
  expect(push).toHaveBeenCalledWith('/')
  page.rerender(<><CaptureReceiver /><Box /></>)
  expect(take.mock.calls.map(([files]) => files[0].name)).toEqual(['Excel.png'])
  send()
  expect(take).toHaveBeenCalledTimes(2)
  expect(push).toHaveBeenCalledTimes(1)
})
