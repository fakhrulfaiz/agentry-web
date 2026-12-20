// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { ToastViewport } from '@astryxdesign/core/Toast'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PlaceSwitcher } from '@/ui/shell/PlaceSwitcher'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

const local = { id: 'local', name: 'This computer', active: true }
const server = { id: 'c1', name: 'Work', active: false }
function app(places: unknown[], result = 'switched') {
  const call = vi.fn(async (name: string, _arg?: unknown) => (name === 'places' ? places : { result }))
  vi.stubGlobal('agentryHost', { chooseFolder: async () => ({}), call })
  return call
}

describe('the place switcher', () => {
  it('is not there in a browser, nor with only this computer', async () => {
    const { container, rerender } = render(<PlaceSwitcher />)
    expect(container).toBeEmptyDOMElement()
    const call = app([local])
    rerender(<PlaceSwitcher key="app" />)
    await waitFor(() => expect(call).toHaveBeenCalledWith('places', undefined))
    expect(container).toBeEmptyDOMElement()
  })
  it('names where you are and opens another place', async () => {
    const call = app([local, server])
    render(<PlaceSwitcher />)
    await userEvent.click(await screen.findByRole('button', { name: /Showing This computer/ }))
    await userEvent.click(await screen.findByRole('menuitem', { name: /Work/ }))
    await waitFor(() => expect(call).toHaveBeenCalledWith('open-place', 'c1'))
  })
  it('says so when the place does not answer', async () => {
    app([local, server], 'unreachable')
    render(<ToastViewport><PlaceSwitcher /></ToastViewport>)
    await userEvent.click(await screen.findByRole('button', { name: /Showing This computer/ }))
    await userEvent.click(await screen.findByRole('menuitem', { name: /Work/ }))
    expect((await screen.findAllByText('Work is not answering.')).length).toBeGreaterThan(0)
  })
})
