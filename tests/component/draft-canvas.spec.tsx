// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const nav = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), query: '' }))
const pendingFirst = vi.hoisted(() => ({ setPendingFirst: vi.fn() }))
const editor = vi.hoisted(() => ({ onSave: null as null | ((c: string) => Promise<unknown>), current: '' }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: nav.push, replace: nav.replace, refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(nav.query),
  usePathname: () => '/',
}))
const apiMock = vi.hoisted(() => ({ models: vi.fn(), createSession: vi.fn(), createSessionApp: vi.fn(), deleteSession: vi.fn(), sendMessage: vi.fn(), listSkills: vi.fn(), listCommands: vi.fn(), listAgents: vi.fn(), listSandboxEnvironments: vi.fn(), listSandboxProviders: vi.fn(), listSandboxTemplates: vi.fn(), getProject: vi.fn() }))
vi.mock('@/api/client', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/api/client')>()), api: apiMock }))
vi.mock('@/chat/pending-first', () => ({ setPendingFirst: pendingFirst.setPendingFirst }))
vi.mock('@/chat/use-conversation', () => ({ goToLogin: vi.fn() }))
vi.mock('@/ui/shell/TopBar', () => ({ TopBar: () => null }))
// The real editors need a browser layout: stand-ins that report an edit the way they do.
vi.mock('@/ui/preview/DocEditor', () => ({
  DocEditor: ({ onSave, readRef }: { onSave: (c: string) => Promise<unknown>; readRef?: { current: (() => string) | null } }) => {
    editor.onSave = onSave
    if (readRef) readRef.current = () => editor.current
    return <div data-testid="doc-editor" />
  },
}))
vi.mock('@/ui/preview/SheetEditor', () => ({ SheetEditor: () => <div data-testid="sheet-editor" /> }))

const { NewChat } = await import('@/ui/chat/NewChat')
const input = () => screen.queryByRole('combobox', { name: 'Message input' }) ?? screen.getByRole('textbox', { name: 'Message input' })

beforeEach(() => {
  for (const f of [nav.push, nav.replace, pendingFirst.setPendingFirst, apiMock.createSession, apiMock.createSessionApp, apiMock.deleteSession, apiMock.sendMessage]) f.mockReset()
  apiMock.sendMessage.mockResolvedValue(undefined)
  editor.current = '<p></p>'
  apiMock.models.mockResolvedValue(['m1'])
  apiMock.createSession.mockResolvedValue({ id: 'sesn_1' })
  apiMock.createSessionApp.mockResolvedValue({ app_id: 'app_1' })
  for (const list of [apiMock.listAgents, apiMock.listSandboxEnvironments, apiMock.listSandboxProviders, apiMock.listSandboxTemplates]) list.mockResolvedValue({ object: 'list', data: [], has_more: false })
})
afterEach(() => cleanup())

describe('a Docs draft on the new-chat page', () => {
  it('shows the editor and the composer and stores nothing, keeping its address', async () => {
    nav.query = 'create=doc'
    render(<NewChat />)
    expect(await screen.findByTestId('doc-editor')).toBeInTheDocument()
    await waitFor(() => expect(input()).toBeInTheDocument())
    await new Promise((r) => setTimeout(r, 100))
    expect(apiMock.createSession).not.toHaveBeenCalled()
    expect(apiMock.createSessionApp).not.toHaveBeenCalled()
    expect(nav.replace).not.toHaveBeenCalled()
  })

  it('the first edit with text makes one chat named after it, stores the document, and opens it', async () => {
    nav.query = 'create=doc'
    render(<NewChat />)
    await screen.findByTestId('doc-editor')
    await waitFor(() => expect(apiMock.models).toHaveBeenCalled())
    await act(async () => { expect(await editor.onSave!('<h1>Trip plan</h1><p>x</p>')).toEqual({ ok: true }) })
    expect(apiMock.createSession).toHaveBeenCalledTimes(1)
    expect(apiMock.createSession).toHaveBeenCalledWith(expect.objectContaining({ text: '', title: 'Trip plan' }))
    expect(apiMock.createSessionApp).toHaveBeenCalledWith('sesn_1', { title: 'Trip plan', kind: 'doc', html: '<h1>Trip plan</h1><p>x</p>' })
    expect(nav.replace).toHaveBeenCalledWith('/c/sesn_1?app=app_1')
    await act(async () => { await editor.onSave!('<h1>Trip plan</h1><p>xy</p>') })
    expect(apiMock.createSession).toHaveBeenCalledTimes(1)
  })

  it('an edit with no text yet (only formatting) creates nothing', async () => {
    nav.query = 'create=doc'
    render(<NewChat />)
    await screen.findByTestId('doc-editor')
    await act(async () => { expect(await editor.onSave!('<p><strong></strong></p>')).toEqual({ ok: true }) })
    expect(apiMock.createSession).not.toHaveBeenCalled()
  })

  it('a message sent first makes the chat named after the message, stores the document, then sends it as the first turn', async () => {
    nav.query = 'create=doc'
    render(<NewChat />)
    await screen.findByTestId('doc-editor')
    await waitFor(() => expect(input()).toBeInTheDocument())
    await userEvent.type(input(), 'write me a poem{Enter}')
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith('/c/sesn_1?app=app_1'))
    expect(apiMock.createSession).toHaveBeenCalledWith(expect.objectContaining({ text: '', title: 'write me a poem' }))
    expect(apiMock.createSessionApp).toHaveBeenCalledWith('sesn_1', { title: 'Untitled document', kind: 'doc', html: '<p></p>' })
    // The chat is made without a turn: the message must be sent, after the document is stored and before the chat opens.
    expect(apiMock.sendMessage).toHaveBeenCalledWith('sesn_1', 'write me a poem', {}, undefined)
    expect(apiMock.createSessionApp.mock.invocationCallOrder[0]).toBeLessThan(apiMock.sendMessage.mock.invocationCallOrder[0]!)
    expect(apiMock.sendMessage.mock.invocationCallOrder[0]).toBeLessThan(nav.replace.mock.invocationCallOrder[0]!)
    expect(pendingFirst.setPendingFirst).toHaveBeenCalledWith('sesn_1', expect.objectContaining({ text: 'write me a poem' }))
    for (const call of apiMock.createSession.mock.calls) expect(call[0].title).not.toMatch(/^Untitled/u)
  })

  it('a failed first turn keeps the draft page, shows the reason and gives the message back', async () => {
    nav.query = 'create=doc'
    apiMock.sendMessage.mockRejectedValue(new Error('boom'))
    render(<NewChat />)
    await screen.findByTestId('doc-editor')
    await waitFor(() => expect(input()).toBeInTheDocument())
    await userEvent.type(input(), 'hello there{Enter}')
    expect(await screen.findByText('Could not start the chat.')).toBeInTheDocument()
    expect(nav.replace).not.toHaveBeenCalled()
    await waitFor(() => expect(input()).toHaveTextContent('hello there'))
  })

  it('a failure keeps the draft, shows the reason and leaves no chat behind', async () => {
    nav.query = 'create=doc'
    apiMock.createSessionApp.mockRejectedValue(new Error('boom'))
    render(<NewChat />)
    await screen.findByTestId('doc-editor')
    await act(async () => { expect(await editor.onSave!('<p>Hello</p>')).toMatchObject({ ok: false }) })
    expect(apiMock.deleteSession).toHaveBeenCalledWith('sesn_1')
    expect(nav.replace).not.toHaveBeenCalled()
    expect(await screen.findByText('Could not start the chat.')).toBeInTheDocument()
  })
})

describe('a Sheets draft', () => {
  it('shows the grid, stores nothing, and a message names the chat while the sheet is stored blank', async () => {
    nav.query = 'create=sheet'
    render(<NewChat />)
    expect(await screen.findByTestId('sheet-editor')).toBeInTheDocument()
    await waitFor(() => expect(input()).toBeInTheDocument())
    expect(apiMock.createSession).not.toHaveBeenCalled()
    await userEvent.type(input(), 'make a budget{Enter}')
    await waitFor(() => expect(apiMock.createSessionApp).toHaveBeenCalledWith('sesn_1', { title: 'Untitled spreadsheet', kind: 'sheet', html: '{"sheets":[{"name":"Sheet1","cells":{}}]}' }))
    expect(apiMock.createSession).toHaveBeenCalledWith(expect.objectContaining({ title: 'make a budget' }))
    await waitFor(() => expect(apiMock.sendMessage).toHaveBeenCalledWith('sesn_1', 'make a budget', {}, undefined))
  })
})
