// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, expect, test, vi } from 'vitest'
import { AskDock } from '@/ui/shared/AskDock'

afterEach(cleanup)

test('going back to the content closes it, and what was typed is still there', () => {
  const onClose = vi.fn()
  function Harness() {
    const [open, setOpen] = useState(true)
    return (
      <div>
        <button>a cell</button>
        <AskDock open={open} onClose={() => { onClose(); setOpen(false) }} header={<p>Done</p>}>
          <input aria-label="Message" />
        </AskDock>
      </div>
    )
  }
  render(<Harness />)
  fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'half a thought' } })
  fireEvent.pointerDown(screen.getByRole('button', { name: 'a cell' }))
  expect(onClose).toHaveBeenCalledOnce()
  expect((screen.getByLabelText('Message') as HTMLInputElement).value).toBe('half a thought')
})
