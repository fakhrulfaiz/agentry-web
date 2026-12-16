// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import '../helpers/dom'
import { RunDialog } from '@/ui/workflows/RunDialog'

afterEach(() => { cleanup(); window.localStorage.clear() })

describe('the run dialog', () => {
  it('runs with the typed message and remembers it for the next run', async () => {
    const onRun = vi.fn()
    const user = userEvent.setup()
    const { unmount } = render(<RunDialog workflowId="wf_1" isOpen onClose={vi.fn()} onRun={onRun} />)
    await user.type(await screen.findByRole('textbox', { name: 'Message to run with' }), 'My invoice is wrong')
    await user.click(screen.getByRole('button', { name: 'Run' }))
    expect(onRun).toHaveBeenCalledWith('My invoice is wrong')
    unmount()
    render(<RunDialog workflowId="wf_1" isOpen onClose={vi.fn()} onRun={vi.fn()} />)
    expect(await screen.findByDisplayValue('My invoice is wrong')).toBeTruthy()
  })
})
