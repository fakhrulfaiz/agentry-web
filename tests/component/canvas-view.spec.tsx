// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { canvasGroups } from '@/chat/canvas'
import { EMPTY_PANEL, PanelConversationContext } from '@/chat/panel-data'
import type { LiveCall, MessageView } from '@/chat/reducer'
import { PreviewPanelProvider, usePreviewPanel } from '@/preview/store'
import { CanvasAutoOpen } from '@/ui/preview/CanvasView'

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
