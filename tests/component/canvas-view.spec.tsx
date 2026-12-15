// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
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
