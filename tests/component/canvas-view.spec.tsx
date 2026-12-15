// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { canvasGroups } from '@/chat/canvas'
import { EMPTY_PANEL, PanelConversationContext } from '@/chat/panel-data'
import type { LiveCall, MessageView } from '@/chat/reducer'
import { PreviewPanelProvider, usePreviewPanel } from '@/preview/store'
import { ApiError, api } from '@/api/client'
import { CanvasAutoOpen, CanvasView } from '@/ui/preview/CanvasView'

vi.mock('@/ui/shared/AppFrame', () => ({
  AppFrame: (p: { html: string; edit?: boolean; collect?: number; onChanges?: (c: { index: number; text: string }[] | null) => void }) => (
    <button type="button" data-testid="frame" data-edit={String(p.edit === true)} onClick={() => p.onChanges?.([{ index: 0, text: 'New' }])}>{p.html}|{p.collect}</button>
  ),
}))

afterEach(cleanup)

const live = (callId: string, html: string): LiveCall => ({ callId, name: 'show_app', broken: false, args: `{"title":"Deck","kind":"slides","html":"${html}` })
const done: MessageView = { kind: 'tool', id: 'a', callId: 'c0', name: 'show_app', status: 'done', args: { title: 'Old deck', kind: 'slides', html: '<section class="slide">x</section>' } }

function Panel() {
  const { state, actions } = usePreviewPanel()
  return (
    <>
      <output>{state.open ? state.active : 'closed'}</output>
      <button type="button" onClick={actions.close}>close</button>
    </>
  )
}
const chat = (items: MessageView[], calls: LiveCall[]) => (
  <PreviewPanelProvider sessionId="s1">
    <PanelConversationContext.Provider value={{ ...EMPTY_PANEL, canvas: canvasGroups(items, calls) }}>
      <CanvasAutoOpen />
      <Panel />
    </PanelConversationContext.Provider>
  </PreviewPanelProvider>
)

describe('canvas opening by itself', () => {
  it('stays closed for an old chat with slides', () => {
    render(chat([done], []))
    expect(screen.getByRole('status')).toHaveTextContent('closed')
  })

  it('opens the app the address asks for once its chat history is there, and only once', () => {
    window.history.replaceState(null, '', '/c/s1?app=app_1')
    const asked: MessageView = { ...done, output: '{"app_id":"app_1"}' }
    const { rerender } = render(chat([], []))
    expect(screen.getByRole('status')).toHaveTextContent('closed')
    rerender(chat([asked], []))
    expect(screen.getByRole('status')).toHaveTextContent('view:canvas:c0')
    fireEvent.click(screen.getByRole('button', { name: 'close' }))
    rerender(chat([{ ...asked }], []))
    expect(screen.getByRole('status')).toHaveTextContent('closed')
    window.history.replaceState(null, '', '/')
  })

  it('opens for slides being written, and not again after the user closes it', () => {
    const { rerender } = render(chat([], [live('c1', '')]))
    expect(screen.getByRole('status')).toHaveTextContent('closed')
    rerender(chat([], [live('c1', '<section')]))
    expect(screen.getByRole('status')).toHaveTextContent('view:canvas:c1')
    fireEvent.click(screen.getByRole('button', { name: 'close' }))
    rerender(chat([], [live('c1', '<section class=')]))
    expect(screen.getByRole('status')).toHaveTextContent('closed')
    rerender(chat([], [live('c2', '<section')]))
    expect(screen.getByRole('status')).toHaveTextContent('view:canvas:c2')
  })
})

describe('one tab for each app', () => {
  function Views() {
    const { state, actions } = usePreviewPanel()
    return (
      <>
        <output>{state.views.map((v) => v.key).join(',')}|{state.active}</output>
        <button type="button" onClick={() => actions.openView('canvas:app:app_1', 'Untitled document')}>open by id</button>
      </>
    )
  }
  const tree = (items: MessageView[]) => (
    <PreviewPanelProvider sessionId="s1">
      <PanelConversationContext.Provider value={{ ...EMPTY_PANEL, canvas: canvasGroups(items, []) }}>
        <CanvasAutoOpen />
        <Views />
      </PanelConversationContext.Provider>
    </PreviewPanelProvider>
  )

  it('hands the active by-id tab to the call group once the chat has a call for that app', async () => {
    const { rerender } = render(tree([]))
    await userEvent.click(screen.getByRole('button', { name: 'open by id' }))
    expect(screen.getByRole('status')).toHaveTextContent('canvas:app:app_1|view:canvas:app:app_1')
    rerender(tree([{ ...done, output: '{"app_id":"app_1"}' }]))
    expect(screen.getByRole('status')).toHaveTextContent('canvas:c0|view:canvas:c0')
    expect(screen.getByRole('status')).not.toHaveTextContent('canvas:app:')
  })
})

describe('canvas edit', () => {
  const stored = (html: string, updated_at: number, edited = false) => ({ app_id: 'app_1', title: 'Old deck', kind: 'slides' as const, updated_at, versions: 1, html, edited })
  const view = () => (
    <PreviewPanelProvider sessionId="s1">
      <PanelConversationContext.Provider value={{ ...EMPTY_PANEL, sessionId: 's1', send: () => {}, canvas: canvasGroups([{ ...done, output: '{"app_id":"app_1"}' }], []) }}>
        <CanvasView viewKey="canvas:c0" />
      </PanelConversationContext.Provider>
    </PreviewPanelProvider>
  )

  it('shows the stored edit as the newest version, and saves on top of what it read', async () => {
    vi.spyOn(api, 'listSessionApps').mockResolvedValue({ object: 'list', data: [stored('<p>edited</p>', 20, true)] })
    const save = vi.spyOn(api, 'saveSessionApp').mockResolvedValue(stored('<p>New</p>', 30, true))
    render(view())
    await screen.findByText(/<p>edited<\/p>/)
    await userEvent.click(screen.getByRole('button', { name: 'Edit' }))
    expect(screen.getByTestId('frame')).toHaveAttribute('data-edit', 'true')
    expect(screen.queryByRole('button', { name: 'Present' })).toBeNull()
    await userEvent.click(screen.getByTestId('frame'))
    await vi.waitFor(() => expect(save).toHaveBeenCalledWith('s1', 'app_1', '<p>New</p>', 20))
  })

  it('keeps editing and shows an error when the app changed meanwhile', async () => {
    vi.spyOn(api, 'listSessionApps').mockResolvedValue({ object: 'list', data: [stored('<p>x</p>', 20)] })
    vi.spyOn(api, 'saveSessionApp').mockRejectedValue(new ApiError(409, 'app_changed', 'changed'))
    render(view())
    await vi.waitFor(() => expect(screen.getByRole('button', { name: 'Edit' })).toBeEnabled())
    await userEvent.click(screen.getByRole('button', { name: 'Edit' }))
    await userEvent.click(screen.getByTestId('frame'))
    expect(await screen.findByText(/changed while you were editing/)).toBeInTheDocument()
    expect(screen.getByTestId('frame')).toHaveAttribute('data-edit', 'true')
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled()
  })
})

describe('canvas publish', () => {
  const stored = { app_id: 'app_1', title: 'Old deck', kind: 'slides' as const, updated_at: 20, versions: 1, html: '<section class="slide">x</section>', edited: false }
  const view = () => (
    <PreviewPanelProvider sessionId="s1">
      <PanelConversationContext.Provider value={{ ...EMPTY_PANEL, sessionId: 's1', send: () => {}, canvas: canvasGroups([{ ...done, output: '{"app_id":"app_1"}' }], []) }}>
        <CanvasView viewKey="canvas:c0" />
      </PanelConversationContext.Provider>
    </PreviewPanelProvider>
  )
  const setup = () => {
    vi.spyOn(api, 'listSessionApps').mockResolvedValue({ object: 'list', data: [stored] })
    vi.spyOn(api, 'publishDestinations').mockResolvedValue({ object: 'list', data: [{ id: 'netlify', ready: true }] })
    vi.spyOn(api, 'listPublished').mockResolvedValue({ object: 'list', data: [] })
    vi.spyOn(api, 'listVaultSecrets').mockResolvedValue({ object: 'list', enabled: true, data: [{ name: 'NETLIFY_TOKEN', last4: 'abcd' }] } as never)
  }
  const result = { id: 'p1', name: 'old-deck', url: 'https://old-deck-1234.netlify.app', destination: 'netlify' as const, files: 1, size_bytes: 10, skipped: [], republished: false }

  it('publishes nothing on Cancel', async () => {
    setup()
    const publish = vi.spyOn(api, 'publishSessionApp').mockResolvedValue(result)
    render(view())
    await userEvent.click(await screen.findByRole('button', { name: 'Publish' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Cancel' }))
    expect(publish).not.toHaveBeenCalled()
  })

  it('sends the standalone deck on Publish, then offers Update with the address', async () => {
    setup()
    const publish = vi.spyOn(api, 'publishSessionApp').mockResolvedValue(result)
    render(view())
    await userEvent.click(await screen.findByRole('button', { name: 'Publish' }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Publish' }))
    await vi.waitFor(() => expect(publish).toHaveBeenCalled())
    const [sid, aid, body] = publish.mock.calls[0]!
    expect([sid, aid, body.destination, body.name]).toEqual(['s1', 'app_1', 'netlify', 'old-deck'])
    expect(body.html).toContain('<!doctype html>')
    expect(body.html).toContain('<section class="slide">x</section>')
    expect(await screen.findByRole('button', { name: 'Update' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open live site' })).toHaveAttribute('href', 'https://old-deck-1234.netlify.app')
  })

  it('shows a no_host error in the dialog', async () => {
    setup()
    vi.spyOn(api, 'publishSessionApp').mockRejectedValue(new ApiError(409, 'no_host', 'Netlify is not set up'))
    render(view())
    await userEvent.click(await screen.findByRole('button', { name: 'Publish' }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Publish' }))
    expect(await within(dialog).findByText('Netlify is not set up')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Update' })).toBeNull()
  })

  it('offers the Agentry link when the server says it is on, with no Vault token', async () => {
    setup()
    vi.spyOn(api, 'publishDestinations').mockResolvedValue({ object: 'list', data: [{ id: 'agentry', ready: true }] })
    vi.spyOn(api, 'listVaultSecrets').mockResolvedValue({ object: 'list', enabled: true, data: [] } as never)
    const publish = vi.spyOn(api, 'publishSessionApp').mockResolvedValue({ ...result, destination: 'agentry' })
    render(view())
    await userEvent.click(await screen.findByRole('button', { name: 'Publish' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).queryByText(/nowhere to publish/u)).toBeNull()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Publish' }))
    await vi.waitFor(() => expect(publish).toHaveBeenCalled())
    expect(publish.mock.calls[0]![2]).toMatchObject({ destination: 'agentry' })
  })

  it('falls back to the Vault when the destinations call fails', async () => {
    setup()
    vi.spyOn(api, 'publishDestinations').mockRejectedValue(new Error('down'))
    render(view())
    await userEvent.click(await screen.findByRole('button', { name: 'Publish' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).queryByText(/nowhere to publish/u)).toBeNull()
  })
})

describe('canvas toolbar', () => {
  const page = (id: string, html: string): MessageView => ({ kind: 'tool', id, callId: id, name: 'show_app', status: 'done', args: { title: 'Site', kind: 'page', html } })
  const view = (items: MessageView[]) => (
    <PreviewPanelProvider sessionId="s1">
      <PanelConversationContext.Provider value={{ ...EMPTY_PANEL, canvas: canvasGroups(items.map((m) => ({ ...m, output: '{"app_id":"app_1"}' }) as MessageView), []) }}>
        <CanvasView viewKey="canvas:c1" />
      </PanelConversationContext.Provider>
    </PreviewPanelProvider>
  )

  it('Code shows the version source and Preview brings the frame back', async () => {
    render(view([page('c1', '<p>hello</p>')]))
    expect(screen.getByTestId('frame')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Code' }))
    expect(screen.queryByTestId('frame')).toBeNull()
    expect(screen.getByTestId('canvas-code')).toHaveTextContent('<p>hello</p>')
    await userEvent.click(screen.getByRole('button', { name: 'Preview' }))
    expect(screen.getByTestId('frame')).toBeInTheDocument()
  })

  it('Tablet and Phone constrain the frame box, Desktop fills it', async () => {
    render(view([page('c1', '<p>x</p>')]))
    const box = () => screen.getByTestId('canvas-frame-box')
    expect(box()).toHaveAttribute('data-device', 'desktop')
    await userEvent.click(screen.getByRole('button', { name: 'Tablet' }))
    expect(box()).toHaveAttribute('data-width', '768')
    await userEvent.click(screen.getByRole('button', { name: 'Phone' }))
    expect(box()).toHaveAttribute('data-width', '390')
    await userEvent.click(screen.getByRole('button', { name: 'Desktop' }))
    expect(box()).toHaveAttribute('data-width', '')
  })

  it('the arrows move through versions', async () => {
    render(view([page('c1', '<p>one</p>'), page('c2', '<p>two</p>')]))
    expect(screen.getByText('2 of 2')).toBeInTheDocument()
    expect(screen.getByTestId('frame')).toHaveTextContent('<p>two</p>')
    await userEvent.click(screen.getByRole('button', { name: 'Previous version' }))
    expect(screen.getByText('1 of 2')).toBeInTheDocument()
    expect(screen.getByTestId('frame')).toHaveTextContent('<p>one</p>')
    await userEvent.click(screen.getByRole('button', { name: 'Next version' }))
    expect(screen.getByTestId('frame')).toHaveTextContent('<p>two</p>')
  })
})
