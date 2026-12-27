// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const rfb = vi.hoisted(() => vi.fn())
vi.mock('@novnc/novnc', () => ({ default: rfb }))

/** A desktop that is off: the socket closes before the screen server says anything. */
class ClosedSocket {
  onclose: (() => void) | null = null
  constructor() { queueMicrotask(() => this.onclose?.()) }
  close() {}
}
vi.stubGlobal('WebSocket', ClosedSocket)

const { DesktopScreen } = await import('@/ui/shared/DesktopScreen')
afterEach(cleanup)

describe('DesktopScreen', () => {
  it('has Full screen and Take control in its toolbar', () => {
    render(<DesktopScreen environmentId="env_1" name="Work desktop" waitingText="w" watchingText="You are watching." controllingText="c" />)
    expect(screen.getByRole('button', { name: 'Full screen' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Take control' })).toBeInTheDocument()
    expect(screen.getByText(/You are watching/)).toBeInTheDocument()
  })
  it('shows the simpler view for a desktop that is off, without starting noVNC (it would log an error)', async () => {
    render(<DesktopScreen environmentId="env_1" name="Work desktop" waitingText="w" watchingText="You are watching." controllingText="c" />)
    expect(await screen.findByText(/simpler view/)).toBeInTheDocument()
    expect(rfb).not.toHaveBeenCalled()
  })
  it('says the desktop is not there yet without a screen', () => {
    render(<DesktopScreen environmentId={null} name="x" waitingText="Not running." watchingText="" controllingText="" />)
    expect(screen.getByText('Not running.')).toBeInTheDocument()
  })
})
