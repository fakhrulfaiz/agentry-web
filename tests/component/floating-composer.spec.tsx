// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

const { CanvasProgressCard } = await import('@/ui/chat/CanvasProgressCard')
const { FloatingComposer } = await import('@/ui/chat/FloatingComposer')

afterEach(cleanup)

describe('FloatingComposer', () => {
  it('toggles open and minimized', async () => {
    const onOpenChange = vi.fn()
    const { rerender } = render(
      <FloatingComposer open={false} onOpenChange={onOpenChange} label="Ask chat">
        <div data-testid="composer-body">composer</div>
      </FloatingComposer>,
    )

    expect(screen.queryByTestId('composer-body')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /ask chat/i }))
    expect(onOpenChange).toHaveBeenCalledWith(true)

    rerender(
      <FloatingComposer open={true} onOpenChange={onOpenChange} label="Ask chat">
        <div data-testid="composer-body">composer</div>
      </FloatingComposer>,
    )
    expect(screen.getByTestId('composer-body')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /minimize/i }))
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('shows live label on progress card', () => {
    render(<CanvasProgressCard label="Selecting A1:J10" live />)
    expect(screen.getByText('Selecting A1:J10')).toBeInTheDocument()
  })
})
