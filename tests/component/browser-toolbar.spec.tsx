// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { parseAddress } from '@/ui/preview/browser-address'
import { BrowserToolbar, type BrowserToolbarProps } from '@/ui/preview/BrowserToolbar'

const base: BrowserToolbarProps = {
  address: null,
  statusText: 'Live',
  isLive: true,
  running: false,
  controlStatus: 'off',
  onTake: () => {},
  onHandBack: () => {},
}

function show(props: Partial<BrowserToolbarProps> = {}) {
  return render(<BrowserToolbar {...base} {...props} />)
}

afterEach(() => cleanup())

describe('Browser toolbar', () => {
  const field = () => within(screen.getByTestId('browser-address')).getByRole('textbox')

  it('shows the security state, the full address and a new-tab button for a web page', () => {
    show({ address: parseAddress('https://example.com/a?q=1') })
    expect(screen.getByTestId('browser-address')).toHaveAttribute('data-secure', 'true')
    expect(field()).toHaveValue('https://example.com/a?q=1')
    const link = within(screen.getByTestId('browser-toolbar')).getByRole('link', { name: 'Open this page in a new tab' })
    expect(link).toHaveAttribute('href', 'https://example.com/a?q=1')
    expect(link).toHaveAttribute('target', '_blank')
  })

  it('keeps the page title in the field\'s name without replacing the address', () => {
    show({ address: parseAddress('https://example.com/a?q=1'), title: 'Example page' })
    expect(screen.getByRole('textbox', { name: 'Address of Example page' })).toHaveValue('https://example.com/a?q=1')
  })

  it('shows a non-web address without a new-tab button', () => {
    show({ address: parseAddress('about:blank') })
    expect(screen.getByTestId('browser-address')).toHaveAttribute('data-secure', 'false')
    expect(field()).toHaveValue('about:blank')
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })

  it('is read-only without a way to open pages, and opens what the person types', async () => {
    const user = userEvent.setup()
    const { rerender } = show({ address: parseAddress('https://example.com/') })
    expect(field()).toHaveAttribute('readonly')
    const onNavigate = vi.fn()
    const onHistory = vi.fn()
    rerender(<BrowserToolbar {...base} address={parseAddress('https://example.com/')} onNavigate={onNavigate} onHistory={onHistory} />)
    await user.clear(field())
    await user.type(field(), 'best ramen{Enter}')
    expect(onNavigate).toHaveBeenCalledWith('best ramen')
    // Esc puts the page's address back.
    await user.type(field(), 'half typed{Escape}')
    expect(field()).toHaveValue('https://example.com/')
    await user.click(screen.getByRole('button', { name: 'Back' }))
    await user.click(screen.getByRole('button', { name: 'Reload' }))
    expect(onHistory.mock.calls).toEqual([['back'], ['reload']])
  })

  it('takes and hands back control from the same row', async () => {
    const user = userEvent.setup()
    const onTake = vi.fn()
    const onHandBack = vi.fn()
    const { rerender } = show({ onTake, onHandBack })
    await user.click(screen.getByRole('button', { name: 'Take control' }))
    expect(onTake).toHaveBeenCalledTimes(1)

    rerender(<BrowserToolbar {...base} onTake={onTake} onHandBack={onHandBack} controlStatus="taking" statusText="Taking control" />)
    const taking = screen.getByRole('button', { name: 'Hand back' })
    expect(taking).toHaveAttribute('aria-disabled', 'true')

    rerender(<BrowserToolbar {...base} onTake={onTake} onHandBack={onHandBack} controlStatus="on" statusText="You have control" />)
    await user.click(screen.getByRole('button', { name: 'Hand back' }))
    expect(onHandBack).toHaveBeenCalledTimes(1)

    rerender(<BrowserToolbar {...base} onTake={onTake} onHandBack={onHandBack} controlStatus="held" statusText="You have control in another tab" />)
    await user.click(screen.getByRole('button', { name: 'Take control here' }))
    expect(onTake).toHaveBeenCalledTimes(2)
  })

  it('shows a spinner while the browser is working', () => {
    show({ running: true })
    expect(screen.getByLabelText('The browser is working')).toBeInTheDocument()
  })
})
