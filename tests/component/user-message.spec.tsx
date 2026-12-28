// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/api/client'
import type { RewindPreview } from '@/api/types'
import { Message } from '@/ui/chat/Message'
import type { Rewinding } from '@/ui/chat/UserMessage'

afterEach(cleanup)

const view = { kind: 'user' as const, id: 'item_1', text: 'hello there' }

describe('user message actions', () => {
  it('offers Retry, Edit and Copy; Retry sends the same text', async () => {
    const user = userEvent.setup()
    const onSend = vi.fn()
    render(<Message answer={async () => {}} view={view} onSend={onSend} />)
    await user.hover(screen.getByText('hello there'))
    await user.click(screen.getByRole('button', { name: 'Retry' }))
    expect(onSend).toHaveBeenCalledWith('hello there')
    expect(screen.getByRole('button', { name: 'Edit' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copy' })).toBeInTheDocument()
  })

  it('copies the text to the clipboard', async () => {
    const user = userEvent.setup()
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue()
    render(<Message answer={async () => {}} view={view} />)
    await user.click(screen.getByRole('button', { name: 'Copy' }))
    expect(writeText).toHaveBeenCalledWith('hello there')
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeInTheDocument()
  })

  it('edits the text and sends it; Escape cancels', async () => {
    const user = userEvent.setup()
    const onSend = vi.fn()
    render(<Message answer={async () => {}} view={view} onSend={onSend} />)
    await user.click(screen.getByRole('button', { name: 'Edit' }))
    const box = screen.getByRole('textbox', { name: 'Edit message' })
    await user.keyboard('{Escape}')
    expect(box).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Edit' }))
    await user.clear(screen.getByRole('textbox', { name: 'Edit message' }))
    await user.type(screen.getByRole('textbox', { name: 'Edit message' }), 'hello again')
    await user.click(screen.getByRole('button', { name: 'Send' }))
    expect(onSend).toHaveBeenCalledWith('hello again')
    expect(screen.getByText('hello there')).toBeInTheDocument()
  })

  it('hides Retry and Edit while a turn runs (no onSend)', () => {
    render(<Message answer={async () => {}} view={view} />)
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument()
  })
})

describe('user message that the chat can go back to', () => {
  const preview = (partial: Partial<RewindPreview> = {}): RewindPreview => ({
    messages: 2, total: 2, can_restore: true, reason: null,
    files: [{ path: 'a.txt', display: 'a.txt', added: 1, deleted: 0 }, { path: 'b.txt', display: 'b.txt', added: 0, deleted: 1 }],
    ...partial,
  })
  const show = (found: RewindPreview, send = vi.fn<Rewinding['send']>(async () => {})) => {
    const onSend = vi.fn()
    render(<Message answer={async () => {}} view={view} onSend={onSend} rewind={{ preview: async () => found, send }} />)
    return { user: userEvent.setup(), send, onSend }
  }

  it('puts the files back with the edit unless switched off', async () => {
    const { user, send, onSend } = show(preview())
    await user.click(screen.getByRole('button', { name: 'Edit' }))
    const files = await screen.findByRole('switch', { name: 'Put 2 files back' })
    expect(files).toBeChecked()
    await user.click(screen.getByRole('button', { name: 'Show the files' }))
    expect(screen.getByText('b.txt')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Send' }))
    expect(send).toHaveBeenCalledWith('hello there', { restore_files: true })
    await user.click(screen.getByRole('button', { name: 'Edit' }))
    await user.click(await screen.findByRole('switch', { name: 'Put 2 files back' }))
    await user.click(screen.getByRole('button', { name: 'Send' }))
    expect(send).toHaveBeenLastCalledWith('hello there', { restore_files: false })
    expect(onSend).not.toHaveBeenCalled()
  })

  it('asks before putting back over files that changed again, and keeps the editor until then', async () => {
    const send = vi.fn<Rewinding['send']>(async (_text, choice) => {
      if (!choice.force) throw new ApiError(409, 'files_changed', 'x', ['a.txt'])
    })
    const { user } = show(preview(), send)
    await user.click(screen.getByRole('button', { name: 'Edit' }))
    await screen.findByRole('switch')
    await user.click(screen.getByRole('button', { name: 'Send' }))
    await user.click(await screen.findByRole('button', { name: 'Put back anyway' }))
    expect(send).toHaveBeenLastCalledWith('hello there', { restore_files: true, force: true })
    expect(screen.queryByRole('textbox', { name: 'Edit message' })).not.toBeInTheDocument()
  })

  it('retries at once without changed files, and opens the editor with them', async () => {
    const none = show(preview({ total: 0, files: [], can_restore: false }))
    await none.user.click(screen.getByRole('button', { name: 'Retry' }))
    expect(none.send).toHaveBeenCalledWith('hello there', { restore_files: false })
    cleanup()
    const some = show(preview())
    await some.user.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByRole('switch', { name: 'Put 2 files back' })).toBeInTheDocument()
    expect(some.send).not.toHaveBeenCalled()
  })

  it('says why it cannot go back, and sends a new message where the agent never can', async () => {
    const stuck = show(preview({ reason: 'summarised' }))
    await stuck.user.click(screen.getByRole('button', { name: 'Edit' }))
    await screen.findByText('This part was summarised, so the chat cannot go back there.')
    expect(screen.getByRole('button', { name: 'Send' })).toHaveAttribute('aria-disabled', 'true')
    cleanup()
    const outside = show(preview({ reason: 'not_supported' }))
    await outside.user.click(screen.getByRole('button', { name: 'Retry' }))
    expect(outside.onSend).toHaveBeenCalledWith('hello there')
    expect(outside.send).not.toHaveBeenCalled()
  })
})
