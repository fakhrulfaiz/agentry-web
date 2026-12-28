// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { MessageView } from '@/chat/reducer'
import { stepInput, stepTitle, ToolCard, ToolRows } from '@/ui/chat/ToolCard'

const call = (over: object) => ({ kind: 'tool', id: 't1', callId: 'c1', name: 'Bash', args: {}, status: 'done', output: 'ok', ...over }) as Extract<MessageView, { kind: 'tool' }>

describe('a step as a row', () => {
  it('is said in words: the description of a command, else what was done', () => {
    expect(stepTitle(call({ args: { command: 'pnpm test', description: 'Run the tests' } }))).toEqual({ text: 'Run the tests' })
    expect(stepTitle(call({ args: '{"command":"pnpm test"}' }))).toEqual({ text: 'Ran pnpm test' })
    expect(stepTitle(call({ args: { command: 'pnpm test' }, status: 'running' }))).toEqual({ text: 'Running pnpm test' })
    expect(stepTitle(call({ name: 'read_file', args: { path: 'src/a.ts' } }))).toEqual({ text: 'Read a.ts' })
    expect(stepTitle(call({ name: 'lookup', args: { query: 'x' } }))).toEqual({ text: 'lookup', detail: 'x' })
  })

  it('shows a command and a change as they are, and nothing for a call without arguments', () => {
    expect(stepInput(call({ args: { command: 'ls -a', description: 'List' } }))).toEqual({ code: 'ls -a', language: 'bash' })
    expect(stepInput(call({ name: 'Edit', args: { file_path: 'a', old_string: 'one\n', new_string: 'two' } }))).toEqual({ code: '-one\n+two', language: 'plaintext', isDiff: true })
    expect(stepInput(call({ name: 'screenshot', args: {} }))).toBeNull()
    expect(stepInput(call({ name: 'screenshot', args: '{}' }))).toBeNull()
  })

  it('marks one that failed while closed, and opens to what went wrong', async () => {
    render(<ToolRows><ToolCard view={call({ args: { command: 'pnpm test', description: 'Run the tests' }, status: 'failed', output: '2 tests broke' })} /></ToolRows>)
    const row = screen.getByRole('button', { name: /Run the tests\s*Failed/ })
    expect(screen.queryByText(/2 tests broke/)).not.toBeInTheDocument()
    await userEvent.click(row)
    expect(row).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText(/2 tests broke/)).toBeInTheDocument()
  })
})
