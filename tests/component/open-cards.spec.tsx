// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '@/api/client'
import { canvasGroups } from '@/chat/canvas'
import { EMPTY_PANEL, PanelConversationContext } from '@/chat/panel-data'
import type { MessageView } from '@/chat/reducer'
import { PreviewPanelProvider, usePreviewPanel } from '@/preview/store'
import { Message } from '@/ui/chat/Message'
import { OpenApps } from '@/ui/chat/OpenApps'

afterEach(cleanup)

const sheet = '{"sheets":[{"name":"S","cells":{"A1":"Monthly Household Budget"}}]}'
const edit: MessageView = { kind: 'tool', id: 'e1', callId: 'c1', name: 'edit_cells', status: 'done', args: {}, output: JSON.stringify({ app_id: 'app_1', title: 'Untitled spreadsheet', kind: 'sheet', html: sheet }) }

function Panel() {
  const { state } = usePreviewPanel()
  return <output data-testid="panel">{state.open ? state.active : 'closed'}</output>
}
const page = (items: MessageView[], body: React.ReactNode) => (
  <PreviewPanelProvider sessionId="s1">
    <PanelConversationContext.Provider value={{ ...EMPTY_PANEL, sessionId: 's1', canvas: canvasGroups(items, []) }}>
      {body}
      <Panel />
    </PanelConversationContext.Provider>
  </PreviewPanelProvider>
)

describe('cards that open the canvas', () => {
  it('a chat with only an edit_cells call shows the card under the sheet\'s own title, and Open opens its tab', async () => {
    render(page([edit], <Message view={edit} answer={async () => undefined} />))
    const card = screen.getByTestId('canvas-card')
    expect(card).toHaveTextContent('Monthly Household Budget')
    expect(card).toHaveTextContent('Spreadsheet')
    expect(screen.getByTestId('panel')).toHaveTextContent('closed')
    await userEvent.click(screen.getByRole('button', { name: 'Open' }))
    expect(screen.getByTestId('panel')).toHaveTextContent('view:canvas:c1')
  })

  it('an app only the apps list knows (a draft that became a chat) gets a card too, and Open opens it', async () => {
    vi.spyOn(api, 'listSessionApps').mockResolvedValue({ object: 'list', data: [
      { app_id: 'app_9', title: 'Untitled document', kind: 'doc', updated_at: 1, versions: 1, html: '<h1>Trip plan</h1>', edited: true },
      { app_id: 'app_1', title: 'Seen', kind: 'sheet', updated_at: 1, versions: 1, html: sheet, edited: false },
    ] })
    render(page([edit], <OpenApps sessionId="s1" canvas={canvasGroups([edit], [])} place="before" startedAt={5} />))
    const card = await screen.findByTestId('canvas-card')
    expect(card).toHaveTextContent('Trip plan')
    await waitFor(() => expect(screen.getAllByTestId('canvas-card')).toHaveLength(1))
    await userEvent.click(screen.getByRole('button', { name: 'Open' }))
    expect(screen.getByTestId('panel')).toHaveTextContent('view:canvas:app:app_9')
  })

  it('stands above the messages only when it was there before them', async () => {
    vi.spyOn(api, 'listSessionApps').mockResolvedValue({ object: 'list', data: [
      { app_id: 'app_9', title: 'Old', kind: 'doc', updated_at: 1, versions: 1, html: '<h1>Old</h1>', edited: false },
      { app_id: 'app_8', title: 'Made now', kind: 'slides', updated_at: 9, versions: 1, html: '<title>Made now</title>', edited: false },
    ] })
    render(page([], <><div data-testid="top"><OpenApps sessionId="s1" canvas={[]} place="before" startedAt={5} /></div><div data-testid="end"><OpenApps sessionId="s1" canvas={[]} place="after" startedAt={5} /></div></>))
    await waitFor(() => expect(screen.getAllByTestId('canvas-card')).toHaveLength(2))
    expect(screen.getByTestId('top')).toHaveTextContent('Old')
    expect(screen.getByTestId('end')).toHaveTextContent('Made now')
  })
})
