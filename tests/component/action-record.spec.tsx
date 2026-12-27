// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { ActionRecordLine } from '@/ui/chat/ActionRecordLine'

afterEach(() => cleanup())

const LONG = 'Allow this operation with danger-full-access permissions: The desktop-control feature could not start because Windows blocked a needed permission change on your bot’s own work folder.'

describe('the record of an answered question', () => {
  it('keeps a long one to a line, with the rest a click away', async () => {
    render(<ActionRecordLine prompt={LONG} action={{ status: 'approved' } as never} />)
    const line = screen.getByRole('button', { name: 'Allow this operation with danger-full-access permissions · Approved' })
    // Vitest does not compile the styles that fold it: the button says whether it is open.
    expect(line).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(line)
    expect(line).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText(LONG)).toBeInTheDocument()
  })

  it('cuts one with no early stop, and leaves a short one as it is', () => {
    render(<ActionRecordLine prompt={'word '.repeat(40).trim()} action={{ status: 'denied' } as never} />)
    expect(screen.getByRole('button').textContent).toMatch(/^(word ){15}word… · Denied/)
    cleanup()
    render(<ActionRecordLine prompt="Send the mail?" action={{ status: 'approved' } as never} />)
    expect(screen.getByText('Send the mail? · Approved')).toBeInTheDocument()
    expect(screen.queryByRole('button')).toBeNull()
  })
})
