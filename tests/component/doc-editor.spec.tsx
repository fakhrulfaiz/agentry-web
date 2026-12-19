// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { canvasGroups } from '@/chat/canvas'
import { EMPTY_PANEL, PanelConversationContext } from '@/chat/panel-data'
import type { LiveCall, MessageView } from '@/chat/reducer'
import { PreviewPanelProvider } from '@/preview/store'
import { ApiError, api } from '@/api/client'
import { CanvasView } from '@/ui/preview/CanvasView'
import { TiptapDocEditor as DocEditor } from '@/ui/preview/TiptapDocEditor'

// ProseMirror measures text with ranges, which jsdom does not lay out.
Range.prototype.getBoundingClientRect = () => new DOMRect()
Range.prototype.getClientRects = () => ({ length: 0, item: () => null, [Symbol.iterator]: function* () { /* none */ } }) as unknown as DOMRectList
document.elementFromPoint = () => null

afterEach(() => { cleanup(); vi.restoreAllMocks() })

const typeInto = async (text: string) => {
  const paragraph = await screen.findByRole('textbox', { name: 'Document' })
  const node = paragraph.querySelector('p')!
  // ProseMirror watches the page for changes to its text.
  await act(async () => { node.textContent = text; await new Promise((r) => setTimeout(r, 20)) })
}

// Univer needs a real browser: these tests are about saving, which the plain editor does the same way.
vi.mock('@/ui/preview/DocEditor', async () => {
  const { TiptapDocEditor, SAVE_DELAY_MS } = await import('@/ui/preview/TiptapDocEditor')
  return { DocEditor: TiptapDocEditor, SAVE_DELAY_MS }
})

describe('DocEditor', () => {
  it('shows the HTML it is given', async () => {
    render(<DocEditor html="<h1>Plan</h1><p>Hello <strong>there</strong></p>" live={false} editable onSave={async () => ({ ok: true })} />)
    expect(await screen.findByRole('heading', { name: 'Plan' })).toBeInTheDocument()
    expect(screen.getByText('there').tagName).toBe('STRONG')
  })

  it('drops what a document cannot hold (scripts, handlers, styles)', async () => {
    render(<DocEditor html={'<p onclick="x()">Hi</p><script>alert(1)</script><style>p{}</style><img src="x">'} live={false} editable onSave={async () => ({ ok: true })} />)
    const box = await screen.findByRole('textbox', { name: 'Document' })
    expect(box.querySelector('script, style, img')).toBeNull()
    expect(box.innerHTML).not.toContain('onclick')
    expect(box).toHaveTextContent('Hi')
  })

  it('sends nothing for text it only loaded, even when it writes it back differently', async () => {
    const onSave = vi.fn().mockResolvedValue({ ok: true })
    const { unmount } = render(<DocEditor html={'<h1 id="x">Plan</h1>\n\nbare text <b>bold</b>'} live={false} editable onSave={onSave} />)
    await screen.findByRole('heading', { name: 'Plan' })
    await act(async () => { await new Promise((r) => setTimeout(r, 1800)) })
    unmount()
    expect(onSave).not.toHaveBeenCalled()
  })

  it('saves the edited HTML about a second and a half after the last change', async () => {
    const onSave = vi.fn().mockResolvedValue({ ok: true })
    render(<DocEditor html="<p>Hi</p>" live={false} editable onSave={onSave} />)
    await typeInto('Changed')
    expect(screen.getByTestId('doc-status')).toHaveTextContent('Unsaved')
    expect(onSave).not.toHaveBeenCalled()
    await waitFor(() => expect(onSave).toHaveBeenCalledWith('<p>Changed</p>'), { timeout: 4000 })
    await waitFor(() => expect(screen.getByTestId('doc-status')).toHaveTextContent('Saved'))
  })

  it('says Not saved with the reason when saving fails, and puts the newest text back after a conflict', async () => {
    const onSave = vi.fn().mockResolvedValue({ ok: false, message: 'This changed elsewhere', latest: '<p>Theirs</p>' })
    render(<DocEditor html="<p>Hi</p>" live={false} editable onSave={onSave} />)
    await typeInto('Mine')
    await waitFor(() => expect(screen.getByTestId('doc-status')).toHaveTextContent('Not saved'), { timeout: 4000 })
    expect(screen.getByText('This changed elsewhere')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Document' })).toHaveTextContent('Theirs')
  })

  it('is read-only while the agent writes, and shows the text as it arrives', async () => {
    const onSave = vi.fn()
    const { rerender } = render(<DocEditor html="<p>One</p>" live editable onSave={onSave} />)
    const box = await screen.findByRole('textbox', { name: 'Document' })
    expect(box).toHaveAttribute('contenteditable', 'false')
    expect(screen.getByRole('button', { name: 'Bold' })).toHaveAttribute('aria-disabled', 'true')
    rerender(<DocEditor html="<p>One two</p>" live editable onSave={onSave} />)
    await waitFor(() => expect(box).toHaveTextContent('One two'))
    rerender(<DocEditor html="<p>One two</p>" live={false} editable onSave={onSave} />)
    await waitFor(() => expect(box).toHaveAttribute('contenteditable', 'true'))
    expect(onSave).not.toHaveBeenCalled()
  })

  it('does not edit an older version', async () => {
    render(<DocEditor html="<p>Old</p>" live={false} editable={false} onSave={vi.fn()} />)
    expect(await screen.findByRole('textbox', { name: 'Document' })).toHaveAttribute('contenteditable', 'false')
  })
})

describe('a document in the canvas', () => {
  const stored = (html: string, updated_at: number, edited = false) => ({ app_id: 'app_1', title: 'Plan', kind: 'doc' as const, updated_at, versions: 1, html, edited })
  const view = (items: MessageView[] = [], calls: LiveCall[] = [], key = 'canvas:app:app_1') => (
    <PreviewPanelProvider sessionId="s1">
      <PanelConversationContext.Provider value={{ ...EMPTY_PANEL, sessionId: 's1', send: () => {}, canvas: canvasGroups(items, calls) }}>
        <CanvasView viewKey={key} />
      </PanelConversationContext.Provider>
    </PreviewPanelProvider>
  )

  it('opens a document no call made, saves on top of the stored copy, and hides the page-only controls', async () => {
    vi.spyOn(api, 'listSessionApps').mockResolvedValue({ object: 'list', data: [stored('<p></p>', 20, true)] })
    vi.spyOn(api, 'listPublished').mockResolvedValue({ object: 'list', data: [] })
    vi.spyOn(api, 'listVaultSecrets').mockResolvedValue({ object: 'list', enabled: true, data: [] } as never)
    vi.spyOn(api, 'publishDestinations').mockResolvedValue({ object: 'list', data: [] })
    const save = vi.spyOn(api, 'saveSessionApp').mockResolvedValue(stored('<p>Typed</p>', 30, true))
    render(view())
    await screen.findByRole('textbox', { name: 'Document' })
    for (const name of ['Preview', 'Code', 'Edit', 'Present', 'Desktop']) expect(screen.queryByRole('button', { name })).toBeNull()
    expect(screen.getByRole('button', { name: 'Download' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Publish' })).toBeInTheDocument()
    await typeInto('Typed')
    await waitFor(() => expect(save).toHaveBeenCalledWith('s1', 'app_1', '<p>Typed</p>', 20), { timeout: 4000 })
  })

  it('does not count the agent text as an edit when the stored copy is only written back differently', async () => {
    const agent: MessageView = { kind: 'tool', id: 'c1', callId: 'c1', name: 'show_app', status: 'done', args: { title: 'Plan', kind: 'doc', html: '<h1 id="x">Plan</h1>bare text' }, output: '{"app_id":"app_1"}' }
    vi.spyOn(api, 'listSessionApps').mockResolvedValue({ object: 'list', data: [stored('<h1>Plan</h1><p>bare text</p>', 20, true)] })
    vi.spyOn(api, 'listPublished').mockResolvedValue({ object: 'list', data: [] })
    vi.spyOn(api, 'listVaultSecrets').mockResolvedValue({ object: 'list', enabled: true, data: [] } as never)
    vi.spyOn(api, 'publishDestinations').mockResolvedValue({ object: 'list', data: [] })
    const save = vi.spyOn(api, 'saveSessionApp')
    render(view([agent], [], 'canvas:c1'))
    await screen.findByRole('textbox', { name: 'Document' })
    await new Promise((r) => setTimeout(r, 100))
    expect(screen.queryByText(/of \d/)).toBeNull()
    cleanup()
    expect(save).not.toHaveBeenCalled()
  })

  it('shows a document being written, read-only', async () => {
    vi.spyOn(api, 'listSessionApps').mockResolvedValue({ object: 'list', data: [] })
    const live: LiveCall = { callId: 'c1', name: 'show_app', broken: false, args: '{"title":"Plan","kind":"doc","app_id":"app_1","html":"<h1>Start</h1><p>Hel' }
    render(view([], [live], 'canvas:c1'))
    expect(await screen.findByRole('heading', { name: 'Start' })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Document' })).toHaveAttribute('contenteditable', 'false')
    expect(screen.getByRole('button', { name: 'Publish' })).toHaveAttribute('aria-disabled', 'true')
  })

  it('reloads the newest copy when the save finds the document changed', async () => {
    const list = vi.spyOn(api, 'listSessionApps').mockResolvedValue({ object: 'list', data: [stored('<p>Mine</p>', 20, true)] })
    vi.spyOn(api, 'saveSessionApp').mockRejectedValue(new ApiError(409, 'app_changed', 'changed'))
    render(view())
    await screen.findByRole('textbox', { name: 'Document' })
    list.mockResolvedValue({ object: 'list', data: [stored('<p>Agent wrote this</p>', 40, false)] })
    await typeInto('Typed')
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Document' })).toHaveTextContent('Agent wrote this'), { timeout: 4000 })
    expect(screen.getByTestId('canvas-save-mark')).toHaveTextContent('Not saved')
  })
})
