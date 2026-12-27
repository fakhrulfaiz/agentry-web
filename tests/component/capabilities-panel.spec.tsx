// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CapabilitiesPanel } from '@/ui/agents/CapabilitiesPanel'

const groups = [{ name: 'routines', title: 'Routines', description: 'Schedule work.', tools: [], tokens: 1200, defaults: { agent: 'loaded' as const } }]
const presets = [
  { id: 'standard', name: 'Standard', description: 'All', shipped: true, tool_groups: {}, estimated_tokens: 1200 },
  { id: 'coding', name: 'Coding', description: 'Code', shipped: true, tool_groups: {}, estimated_tokens: 900 },
] as never

afterEach(cleanup)

describe('CapabilitiesPanel', () => {
  it('asks before switching preset discards changes', async () => {
    const onChange = vi.fn()
    render(<CapabilitiesPanel groups={groups} presets={presets} preset="standard" toolGroups={{ routines: 'off' }} onChange={onChange} onPresetSaved={async () => presets} />)
    await userEvent.click(screen.getByRole('combobox'))
    await userEvent.click(await screen.findByRole('option', { name: 'Coding' }))
    expect(onChange).not.toHaveBeenCalled()
    await userEvent.click(await screen.findByRole('button', { name: 'Discard and switch' }))
    expect(onChange).toHaveBeenCalledWith({ preset: 'coding', toolGroups: {} })
  })

  it('has no switch for what comes with a sandbox', () => {
    const browser = { name: 'browser', title: 'Browser', description: 'In a sandbox.', tools: [], tokens: 700, defaults: { agent: 'loaded' as const }, fromSandbox: true }
    render(<CapabilitiesPanel groups={[...groups, browser]} presets={presets} preset="standard" toolGroups={{}} onChange={vi.fn()} onPresetSaved={async () => presets} />)
    expect(screen.queryByText('Browser')).toBeNull()
  })
})
