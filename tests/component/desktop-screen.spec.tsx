// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@novnc/novnc', () => ({
  default: class FakeRfb extends EventTarget {
    viewOnly = true
    scaleViewport = false
    clipViewport = false
    constructor() { super(); queueMicrotask(() => this.dispatchEvent(new CustomEvent('disconnect', { detail: { clean: false } }))) }
    disconnect() {}
    focus() {}
    clipboardPasteFrom() {}
  },
}))

const { DesktopScreen } = await import('@/ui/shared/DesktopScreen')
afterEach(cleanup)

describe('DesktopScreen', () => {
  it('has Full screen and Take control in its toolbar', () => {
    render(<DesktopScreen environmentId="env_1" name="Work desktop" waitingText="w" watchingText="You are watching." controllingText="c" />)
    expect(screen.getByRole('button', { name: 'Full screen' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Take control' })).toBeInTheDocument()
    expect(screen.getByText(/You are watching/)).toBeInTheDocument()
  })
  it('says the desktop is not there yet without a screen', () => {
    render(<DesktopScreen environmentId={null} name="x" waitingText="Not running." watchingText="" controllingText="" />)
    expect(screen.getByText('Not running.')).toBeInTheDocument()
  })
})
