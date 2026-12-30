// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { setBrainCommands } from '@/commands/brain-commands'
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '@/api/client'
import { Composer, type ComposerSettings } from '@/ui/chat/Composer'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const isDisabled = (el: HTMLElement) => el.hasAttribute('disabled') || el.getAttribute('aria-disabled') === 'true'

function deferred() {
  let resolve!: () => void
  let reject!: (e: unknown) => void
  const promise = new Promise<void>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

describe('Composer', () => {
  const input = () => screen.getByRole('textbox', { name: 'Message input' })

  it('Enter sends, Shift+Enter inserts a newline', async () => {
    const user = userEvent.setup()
    const onSend = vi.fn(async () => {})
    render(<Composer onSend={onSend} />)
    await user.click(input())
    await user.keyboard('first line{Shift>}{Enter}{/Shift}second line')
    expect(onSend).not.toHaveBeenCalled()
    await user.keyboard('{Enter}')
    expect(onSend).toHaveBeenCalledWith('first line\nsecond line')
    await waitFor(() => expect(input()).toHaveTextContent(''))
  })

  it('does not send an empty message', async () => {
    const user = userEvent.setup()
    const onSend = vi.fn(async () => {})
    render(<Composer onSend={onSend} />)
    await user.click(input())
    await user.keyboard('   {Enter}')
    expect(onSend).not.toHaveBeenCalled()
  })

  it('holds a message until the chat has loaded, then gives it to the brain that chat has', async () => {
    const user = userEvent.setup()
    const onSend = vi.fn(async () => {})
    const run = vi.fn(async () => {})
    const { rerender } = render(<Composer onSend={onSend} isLoading coding={{ tools: [], run, brain: { tool: null, onChange: vi.fn() } }} />)
    await user.click(input())
    await user.keyboard('hello{Enter}')
    expect(onSend).not.toHaveBeenCalled()
    rerender(<Composer onSend={onSend} coding={{ tools: [], run, brain: { tool: 'claude-code', onChange: vi.fn() } }} />)
    await waitFor(() => expect(run).toHaveBeenCalledWith('claude-code', 'hello', false, true))
    expect(onSend).not.toHaveBeenCalled()
  })

  it('disables the input while sending, then moves focus back to it', async () => {
    const user = userEvent.setup()
    const pending = deferred()
    const onSend = vi.fn(() => pending.promise)
    render(<Composer onSend={onSend} />)
    await user.click(input())
    await user.keyboard('hello{Enter}')
    await waitFor(() => expect(input()).toHaveAttribute('contenteditable', 'false'))
    ;(document.activeElement as HTMLElement | null)?.blur()
    await act(async () => pending.resolve())
    await waitFor(() => expect(input()).toHaveAttribute('contenteditable', 'true'))
    await waitFor(() => expect(input()).toHaveFocus())
  })

  it('keeps the text when the send fails', async () => {
    const user = userEvent.setup()
    const onSend = vi.fn(async () => {
      throw new Error('nope')
    })
    render(<Composer onSend={onSend} />)
    await user.click(input())
    await user.keyboard('keep me{Enter}')
    await waitFor(() => expect(input()).toHaveAttribute('contenteditable', 'true'))
    expect(input()).toHaveTextContent('keep me')
  })

  it('shows Stop while a turn runs', async () => {
    const user = userEvent.setup()
    const onStop = vi.fn()
    const { rerender } = render(<Composer onSend={vi.fn(async () => {})} onStop={onStop} />)
    expect(screen.queryByRole('button', { name: 'Stop' })).not.toBeInTheDocument()
    rerender(<Composer onSend={vi.fn(async () => {})} onStop={onStop} isRunning />)
    await user.click(screen.getByRole('button', { name: 'Stop' }))
    expect(onStop).toHaveBeenCalledOnce()
  })

  it('a send that gets no answer can be stopped: the text comes back and typing works again', async () => {
    const user = userEvent.setup()
    const onCancelSend = vi.fn()
    render(<Composer onSend={() => new Promise<void>(() => {})} onStop={vi.fn()} onCancelSend={onCancelSend} />)
    await user.click(input())
    await user.keyboard('are you there{Enter}')
    // Not at once: a double click on Send would take the message back.
    expect(screen.queryByRole('button', { name: 'Stop' })).not.toBeInTheDocument()
    await user.click(await screen.findByRole('button', { name: 'Stop' }, { timeout: 3000 }))
    expect(onCancelSend).toHaveBeenCalledOnce()
    await waitFor(() => expect(input()).toHaveAttribute('contenteditable', 'true'))
    expect(input()).toHaveTextContent('are you there')
  })

  it('shows an inline error status', () => {
    render(<Composer onSend={vi.fn(async () => {})} status={{ type: 'error', message: 'Model not found' }} />)
    expect(screen.getByText('Model not found')).toBeInTheDocument()
  })
})
describe('Composer focus', () => {
  it('autofocus waits for the editor to be enabled and never lands on the attach button', async () => {
    const { rerender } = render(<Composer onSend={vi.fn(async () => {})} autoFocus isDisabled />)
    await act(async () => {})
    expect(screen.getByRole('button', { name: 'Attach files' })).not.toHaveFocus()
    rerender(<Composer onSend={vi.fn(async () => {})} autoFocus />)
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Message input' })).toHaveFocus())
  })
})

describe('Composer footer and header', () => {
  const live = (over: Partial<ComposerSettings> = {}): ComposerSettings => ({
    models: [{ id: 'mock-model', available: true }, { id: 'mock-large', available: true }],
    model: 'mock-model',
    onModelChange: vi.fn(),
    effort: 'auto',
    onEffortChange: vi.fn(),
    ...over,
  })

  it('a new chat picks the model from the offered list', async () => {
    const user = userEvent.setup()
    const settings = live()
    render(<Composer onSend={vi.fn(async () => {})} settings={settings} />)
    const model = screen.getByRole('combobox', { name: 'Model' })
    expect(model).toHaveTextContent('mock-model')
    await user.click(model)
    await user.click(await screen.findByRole('option', { name: 'mock-large' }))
    expect(settings.onModelChange).toHaveBeenCalledWith('mock-large')
  })

  it('a new chat picks the reasoning effort: Auto, Low, Medium or High', async () => {
    const user = userEvent.setup()
    const settings = live()
    render(<Composer onSend={vi.fn(async () => {})} settings={settings} />)
    const effort = screen.getByRole('combobox', { name: 'Reasoning effort' })
    expect(effort).toHaveTextContent('Auto')
    await user.click(effort)
    expect((await screen.findAllByRole('option')).map((o) => o.textContent)).toEqual(['Auto', 'Low', 'Medium', 'High'])
    await user.click(screen.getByRole('option', { name: 'High' }))
    expect(settings.onEffortChange).toHaveBeenCalledWith('high')
  })

  it('an open chat starts at its stored model and effort, and both menus are live', async () => {
    const user = userEvent.setup()
    const settings = live({ model: 'mock-large', effort: 'low' })
    render(<Composer onSend={vi.fn(async () => {})} settings={settings} />)
    const model = screen.getByRole('combobox', { name: 'Model' })
    const effort = screen.getByRole('combobox', { name: 'Reasoning effort' })
    expect(model).toHaveTextContent('mock-large')
    expect(effort).toHaveTextContent('Low')
    expect(isDisabled(model)).toBe(false)
    expect(isDisabled(effort)).toBe(false)
    // Auto stays offered over a stored effort: choosing it sends effort: null.
    await user.click(effort)
    expect((await screen.findAllByRole('option')).map((o) => o.textContent)).toEqual(['Auto', 'Low', 'Medium', 'High'])
    await user.click(screen.getByRole('option', { name: 'High' }))
    expect(settings.onEffortChange).toHaveBeenCalledWith('high')
  })

  it('menus without a change handler show their value, disabled, with the reason', () => {
    const hint = 'Not available here'
    render(<Composer onSend={vi.fn(async () => {})} settings={{ models: null, model: 'mock-large', effort: 'low', hint }} />)
    const model = screen.getByRole('combobox', { name: 'Model' })
    const effort = screen.getByRole('combobox', { name: 'Reasoning effort' })
    expect(model).toHaveTextContent('mock-large')
    expect(effort).toHaveTextContent('Low')
    expect(isDisabled(model)).toBe(true)
    expect(isDisabled(effort)).toBe(true)
    expect(document.body).toHaveTextContent(hint)
  })

  it('stages a picked file, blocks Send until it is uploaded, and sends its id', async () => {
    const user = userEvent.setup()
    let finish!: () => void
    vi.spyOn(api, 'uploadFile').mockImplementation(
      (file) =>
        new Promise((resolve) => {
          finish = () => resolve({ id: 'file_1', object: 'file', bytes: file.size, filename: file.name, media_type: 'text/plain', status: 'staged' })
        }),
    )
    const onSend = vi.fn(async () => {})
    render(<Composer onSend={onSend} />)
    expect(isDisabled(screen.getByRole('button', { name: 'Attach files' }))).toBe(false)
    await user.click(screen.getByRole('textbox', { name: 'Message input' }))
    await user.keyboard('read it')
    await user.upload(screen.getByTestId('attach-input'), new File(['hello'], 'notes.txt', { type: 'text/plain' }))
    expect(await screen.findByTestId('attachment-card')).toHaveTextContent('notes.txt')
    expect(isDisabled(screen.getByRole('button', { name: 'Send' }))).toBe(true)
    await user.click(screen.getByRole('textbox', { name: 'Message input' }))
    await user.keyboard('{Enter}')
    expect(onSend).not.toHaveBeenCalled()
    await act(async () => finish())
    await waitFor(() => expect(isDisabled(screen.getByRole('button', { name: 'Send' }))).toBe(false))
    await user.keyboard('{Enter}')
    expect(onSend).toHaveBeenCalledWith('read it', [{ id: 'file_1', name: 'notes.txt', bytes: 5, mediaType: 'text/plain' }])
    await waitFor(() => expect(screen.queryByTestId('attachment-card')).not.toBeInTheDocument())
  })

  it('a very long paste becomes a text file, which can go into the message after all', async () => {
    const user = userEvent.setup()
    vi.spyOn(api, 'uploadFile').mockImplementation(async (file) => ({ id: 'file_3', object: 'file', bytes: file.size, filename: file.name, media_type: 'text/plain', status: 'staged' }))
    vi.spyOn(api, 'deleteFile').mockResolvedValue(undefined)
    render(<Composer onSend={vi.fn(async () => {})} />)
    const box = screen.getByRole('textbox', { name: 'Message input' })
    await user.click(box)
    await user.paste('a short one ')
    expect(box).toHaveTextContent('a short one')
    await user.paste('long words '.repeat(500))
    expect(await screen.findByTestId('attachment-card')).toHaveTextContent('Pasted text.txt')
    expect(box).not.toHaveTextContent('long words')
    await user.click(screen.getByRole('button', { name: 'Put it in the message' }))
    expect(screen.queryByTestId('attachment-card')).not.toBeInTheDocument()
    expect(box).toHaveTextContent('long words')
  })

  it('removing a staged file deletes it, and an oversized file is refused with a short error', async () => {
    const user = userEvent.setup()
    vi.spyOn(api, 'uploadFile').mockImplementation(async (file) => ({ id: 'file_2', object: 'file', bytes: file.size, filename: file.name, media_type: 'text/plain', status: 'staged' }))
    const del = vi.spyOn(api, 'deleteFile').mockResolvedValue(undefined)
    render(<Composer onSend={vi.fn(async () => {})} />)
    await user.upload(screen.getByTestId('attach-input'), new File(['x'], 'a.txt', { type: 'text/plain' }))
    await waitFor(() => expect(screen.getByTestId('attachment-card')).toHaveAttribute('data-status', 'done'))
    await user.click(screen.getByRole('button', { name: 'Remove a.txt' }))
    expect(del).toHaveBeenCalledWith('file_2')
    expect(screen.queryByTestId('attachment-card')).not.toBeInTheDocument()
    const big = new File(['x'], 'big.bin')
    Object.defineProperty(big, 'size', { value: 26 * 1024 * 1024 })
    await user.upload(screen.getByTestId('attach-input'), big)
    await waitFor(() => expect(document.body).toHaveTextContent('big.bin is over 25 MB.'))
  })

  it('the attach button sits in the footer row, after the input and before the model menu', () => {
    const settings: ComposerSettings = { models: [{ id: 'm1', available: true }], model: 'm1', onModelChange: vi.fn(), effort: 'auto', onEffortChange: vi.fn() }
    render(<Composer onSend={vi.fn(async () => {})} settings={settings} />)
    const attach = screen.getByRole('button', { name: 'Attach files' })
    const input = screen.getByRole('textbox', { name: 'Message input' })
    const model = screen.getByRole('combobox', { name: 'Model' })
    expect(input.compareDocumentPosition(attach) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(attach.compareDocumentPosition(model) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
})

describe('Composer slash commands', () => {
  // With commands the editor is a combobox (it owns the menu); without, a textbox.
  const input = () => screen.queryByRole('combobox', { name: 'Message input' }) ?? screen.getByRole('textbox', { name: 'Message input' })
  const COMMANDS = [
    { name: 'review', description: 'Review the open diff' },
    { name: 'plan', description: 'Write a plan' },
    { name: 'test' },
  ]
  const menu = () => screen.queryByRole('listbox', { name: 'Commands' })

  it('typing / at the start opens the commands; arrows and Enter insert one', async () => {
    const user = userEvent.setup()
    const onSend = vi.fn(async () => {})
    render(<Composer onSend={onSend} commands={COMMANDS} />)
    await user.click(input())
    await user.keyboard('/')
    const list = await screen.findByRole('listbox', { name: 'Commands' })
    expect(within(list).getAllByRole('option').map((o) => o.textContent)).toEqual(['/reviewReview the open diff', '/planWrite a plan', '/test'])
    await user.keyboard('{ArrowDown}{Enter}')
    await waitFor(() => expect(menu()).not.toBeInTheDocument())
    expect(onSend).not.toHaveBeenCalled()
    await user.keyboard('the API{Enter}')
    expect(onSend).toHaveBeenCalledWith('/plan the API')
  })

  it('filters by what follows the slash, and Escape closes the menu', async () => {
    const user = userEvent.setup()
    render(<Composer onSend={vi.fn(async () => {})} commands={COMMANDS} />)
    await user.click(input())
    await user.keyboard('/te')
    const list = await screen.findByRole('listbox', { name: 'Commands' })
    // Names matching the text come first; a description that contains it comes after ("Write" contains "te").
    expect(within(list).getAllByRole('option').map((o) => o.textContent)).toEqual(['/test', '/planWrite a plan'])
    await user.keyboard('{Escape}')
    await waitFor(() => expect(menu()).not.toBeInTheDocument())
    expect(input()).toHaveTextContent('/te')
  })

  it('a slash later in the message opens nothing', async () => {
    const user = userEvent.setup()
    render(<Composer onSend={vi.fn(async () => {})} commands={COMMANDS} />)
    await user.click(input())
    await user.keyboard('and/or /')
    await act(async () => {})
    expect(menu()).not.toBeInTheDocument()
  })

  it('without commands there is no menu and /x is sent as text', async () => {
    const user = userEvent.setup()
    const onSend = vi.fn(async () => {})
    render(<Composer onSend={onSend} />)
    await user.click(input())
    await user.keyboard('/compact')
    expect(menu()).not.toBeInTheDocument()
    await user.keyboard('{Enter}')
    expect(onSend).toHaveBeenCalledWith('/compact')
  })
})

describe('Composer @ coding tools', () => {
  const tools = [{ id: 'codex', name: 'Codex', hasSession: true, model: null }]
  it('"New session" picked from the menu does not stick to a later hand-typed mention', async () => {
    const user = userEvent.setup()
    const run = vi.fn(async () => {})
    const onSend = vi.fn(async () => {})
    render(<Composer onSend={onSend} coding={{ tools, run }} />)
    const box = screen.getByRole('combobox', { name: 'Message input' })
    await user.click(box)
    await user.keyboard('@')
    await user.click(await screen.findByText(/Codex · New session/))
    await user.keyboard('{Control>}a{/Control}{Backspace}hello{Enter}')
    await waitFor(() => expect(onSend).toHaveBeenCalled())
    await user.keyboard('@codex fix it{Enter}')
    await waitFor(() => expect(run).toHaveBeenCalled())
    expect(run).toHaveBeenCalledWith('codex', 'fix it', false, false)
  })

  it('"New session" picked from the menu is sent with the message that follows it', async () => {
    const user = userEvent.setup()
    const run = vi.fn(async () => {})
    render(<Composer onSend={vi.fn(async () => {})} coding={{ tools, run }} />)
    await user.click(screen.getByRole('combobox', { name: 'Message input' }))
    await user.keyboard('@')
    await user.click(await screen.findByText(/Codex · New session/))
    await user.keyboard('fix it{Enter}')
    await waitFor(() => expect(run).toHaveBeenCalledWith('codex', 'fix it', true, false))
  })
})

describe('Composer brain', () => {
  const tools = [{ id: 'codex', name: 'Codex', hasSession: true, model: null }]
  it('with an agent as the brain a plain message goes to it', async () => {
    const user = userEvent.setup()
    const run = vi.fn(async () => {})
    const onSend = vi.fn(async () => {})
    render(<Composer onSend={onSend} coding={{ tools, run, brain: { tool: 'codex', onChange: vi.fn() } }} />)
    await user.click(screen.getByRole('combobox', { name: 'Message input' }))
    await user.keyboard('fix it{Enter}')
    await waitFor(() => expect(run).toHaveBeenCalledWith('codex', 'fix it', false, true))
    expect(onSend).not.toHaveBeenCalled()
  })

  it('offers the brain\'s own commands and sends them to it; Agentry\'s /compact is not used', async () => {
    const user = userEvent.setup()
    setBrainCommands([{ name: 'compact', description: 'Free up context', input_hint: 'instructions', source: 'builtin' }], 'codex')
    const run = vi.fn(async () => {})
    const onRunCommand = vi.fn(async () => {})
    render(<Composer onSend={vi.fn(async () => {})} onRunCommand={onRunCommand} dshCommands={[{ name: 'compact', description: 'Agentry', accepts_attachments: false }]} coding={{ tools, run, brain: { tool: 'codex', onChange: vi.fn() } }} />)
    await user.click(screen.getByRole('combobox', { name: 'Message input' }))
    await user.keyboard('/')
    const list = await screen.findByRole('listbox')
    expect(within(list).getAllByRole('option').map((o) => o.textContent)).toEqual(['/compactFree up contextinstructions'])
    await user.keyboard('{Escape}compact keep the names{Enter}')
    await waitFor(() => expect(run).toHaveBeenCalledWith('codex', '/compact keep the names', false, true))
    expect(onRunCommand).not.toHaveBeenCalled()
  })
})

describe('Composer model menu with an unavailable model', () => {
  it('shows it disabled with the reason', async () => {
    const settings: ComposerSettings = { models: [{ id: 'm1', available: true }, { id: 'm2', available: false, reason: 'No API key for DeepSeek' }], model: 'm1', onModelChange: vi.fn(), effort: 'auto', onEffortChange: vi.fn() }
    render(<Composer onSend={vi.fn(async () => {})} settings={settings} />)
    await userEvent.click(screen.getByRole('combobox', { name: 'Model' }))
    expect(screen.getByText('No API key for DeepSeek')).toBeTruthy()
    expect(screen.getByRole('option', { name: /m2/ }).getAttribute('aria-disabled')).toBe('true')
  })
})

describe('Composer on a phone', () => {
  const box = (container: HTMLElement) => container.querySelector('[data-phone-box]')?.getAttribute('data-phone-box')
  const settings: ComposerSettings = { model: 'deepseek/deepseek-v4', models: [{ id: 'deepseek/deepseek-v4', available: true }], onModelChange: () => {}, effort: 'high', onEffortChange: () => {} } as ComposerSettings

  afterEach(() => {
    // @ts-expect-error jsdom has none of its own; without it the page is a computer's.
    delete window.matchMedia
  })

  it('is one line until it is used, stays open with text in it, and keeps Stop in reach', async () => {
    window.matchMedia = ((query: string) => ({ matches: query.includes('768'), media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia
    const user = userEvent.setup()
    const page = (onStop?: () => void) => <><button>Elsewhere</button><Composer onSend={async () => {}} settings={settings} {...(onStop ? { isRunning: true, onStop } : {})} /></>
    const { container, rerender } = render(page())
    expect(box(container)).toBe('closed')
    expect(screen.queryByRole('button', { name: /^Model and settings/ })).not.toBeInTheDocument()

    await user.click(screen.getByRole('textbox', { name: 'Message input' }))
    expect(box(container)).toBe('open')
    expect(screen.getByRole('button', { name: 'Model and settings: deepseek-v4 · High' })).toBeInTheDocument()

    await user.keyboard('hello')
    await user.click(screen.getByRole('button', { name: 'Elsewhere' }))
    expect(box(container)).toBe('open')

    // Sent: the box is empty again and gives the screen back to the conversation.
    await user.click(screen.getByRole('button', { name: 'Send' }))
    await waitFor(() => expect(box(container)).toBe('closed'))
    expect(screen.queryByRole('button', { name: /send/i })).not.toBeInTheDocument()

    rerender(page(() => {}))
    expect(box(container)).toBe('closed')
    expect(screen.getByRole('button', { name: /stop/i })).toBeInTheDocument()
  })

  it('opens on a tap also when the cursor is in it already', async () => {
    window.matchMedia = ((query: string) => ({ matches: query.includes('768'), media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia
    const user = userEvent.setup()
    const { container } = render(<Composer onSend={async () => {}} settings={settings} />)
    const input = screen.getByRole('textbox', { name: 'Message input' })
    await user.click(input)
    // A tap on plain text closes the box, but does not always take the cursor out.
    act(() => { document.body.dispatchEvent(new Event('pointerdown', { bubbles: true })); document.body.click() })
    expect(box(container)).toBe('closed')
    expect(input).toHaveFocus()
    await user.click(input)
    expect(box(container)).toBe('open')
  })
})
