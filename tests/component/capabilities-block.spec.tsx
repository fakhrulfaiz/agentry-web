// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CapabilitiesBlock } from '@/ui/shared/CapabilitiesBlock'

const groups = [
  { name: 'routines', title: 'Routines', description: 'Schedule work.', tools: [], tokens: 1200, defaults: { agent: 'off' as const } },
  { name: 'sandboxes', title: 'Sandboxes', description: 'Run code.', tools: [], tokens: 1400, defaults: { agent: 'off' as const } },
]

afterEach(cleanup)

describe('CapabilitiesBlock', () => {
  it('marks changed groups, shows the cost and resets to the preset', async () => {
    const onChange = vi.fn()
    render(<CapabilitiesBlock groups={groups} base={{ routines: 'off', sandboxes: 'loaded' }} overrides={{ routines: 'loaded' }} baseName="Coding" onChange={onChange} />)
    expect(screen.getByText('changed')).toBeInTheDocument()
    expect(screen.getByText('from preset')).toBeInTheDocument()
    expect(screen.getByText(/about 1.2k tokens a message/i)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Reset to preset' }))
    expect(onChange).toHaveBeenCalledWith({})
  })

  it('switches a group off and only stores real changes', async () => {
    const onChange = vi.fn()
    render(<CapabilitiesBlock groups={groups} base={{ routines: 'off', sandboxes: 'loaded' }} overrides={{}} baseName="Coding" onChange={onChange} />)
    await userEvent.click(screen.getAllByRole('radio', { name: 'Off' })[1])
    expect(onChange).toHaveBeenCalledWith({ sandboxes: 'off' })
  })
})
