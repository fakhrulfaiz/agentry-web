// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PreviewPanelProvider, usePreviewPanel } from '@/preview/store'
import { ChangesCard } from '@/ui/chat/ChangesCard'
import { DiffView } from '@/ui/preview/ChangesPanel'
import '../helpers/dom'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const routes = (table: Record<string, () => Response>) =>
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const hit = table[String(url)]
    return hit ? hit() : Response.json({ error: { code: 'not_found', message: 'x' } }, { status: 404 })
  }))

function ActiveTab() {
  const { state } = usePreviewPanel()
  return <output data-testid="active">{state.active}|{state.views.map((v) => v.title).join(',')}</output>
}

describe('ChangesCard', () => {
  it('is hidden when nothing was recorded', async () => {
    routes({ '/api/agentry/agents/sessions/s1/turns/turn_1/changes': () => Response.json({ object: 'agent.session.turn.changes', turn_id: 'turn_1', available: false, total: 0, added: 0, deleted: 0, outside: 0, files: [] }) })
    const { container } = render(<ChangesCard sessionId="s1" turnId="turn_1" completed />)
    await waitFor(() => expect(fetch).toHaveBeenCalled())
    expect(container.querySelector('[data-testid="changes-card"]')).toBeNull()
  })

  it('does not load before the turn completes', () => {
    routes({})
    render(<ChangesCard sessionId="s1" turnId="turn_1" completed={false} />)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('shows counts and opens a diff tab', async () => {
    routes({ '/api/agentry/agents/sessions/s1/turns/turn_1/changes': () => Response.json({
      object: 'agent.session.turn.changes', turn_id: 'turn_1', available: true, total: 2, added: 42, deleted: 7, outside: 1,
      files: [{ index: 1, path: 'src/app.ts', display: 'src/app.ts', added: 40, deleted: 7 }, { index: 2, path: 'logo.png', display: 'logo.png', added: 0, deleted: 0, binary: true }],
    }) })
    render(<PreviewPanelProvider sessionId="s1"><ChangesCard sessionId="s1" turnId="turn_1" completed defaultOpen /><ActiveTab /></PreviewPanelProvider>)
    await screen.findByText('2 files changed and 1 outside the workspace')
    expect(screen.getByText('+42')).toBeInTheDocument()
    expect(screen.getAllByText('−7')).toHaveLength(2)
    expect(screen.getByText('Binary')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Show changes in src/app.ts' }))
    expect(screen.getByTestId('active')).toHaveTextContent('view:diff:turn_1:1|app.ts (changes)')
  })
})

describe('Undo on the card', () => {
  const card = (undo: 'ready' | 'undone') => Response.json({
    object: 'agent.session.turn.changes', turn_id: 'turn_1', available: true, total: 2, added: 4, deleted: 1, outside: 0, undo,
    files: [{ index: 0, path: 'a.txt', display: 'a.txt', added: 4, deleted: 1 }, { index: 1, path: 'b.txt', display: 'b.txt', added: 0, deleted: 0 }],
  })
  const base = '/api/agentry/agents/sessions/s1/turns/turn_1/changes'

  it('puts files back, asks about files changed since, and redoes', async () => {
    const forced: unknown[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (url === base) return card('ready')
      const { force } = JSON.parse(String(init?.body)) as { force: boolean }
      if (url === `${base}/redo`) return card('ready')
      forced.push(force)
      return force ? card('undone') : Response.json({ error: { code: 'files_changed', message: 'x', files: ['a.txt', 'b.txt', 'c.txt', 'd.txt', 'e.txt', 'f.txt', 'g.txt'] } }, { status: 409 })
    }))
    render(<ChangesCard sessionId="s1" turnId="turn_1" completed />)
    fireEvent.click(await screen.findByRole('button', { name: 'Undo these changes' }))
    await screen.findByText('7 files changed again after this')
    expect(screen.getByText(/e\.txt and 2 more\s+Those later changes will be lost\./)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Put back anyway' }))
    await screen.findByText('2 files put back')
    expect(forced).toEqual([false, true])
    fireEvent.click(screen.getByRole('button', { name: 'Redo these changes' }))
    await screen.findByText('2 files changed')
  })

  it('offers to undo the later answers along with this one', async () => {
    const sent: unknown[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (url === base) return card(sent.length > 1 ? 'undone' : 'ready')
      sent.push(JSON.parse(String(init?.body)))
      return sent.length > 1 ? card('undone') : Response.json({ error: { code: 'files_changed', message: 'x', files: ['a.txt'], answers: 3 } }, { status: 409 })
    }))
    render(<ChangesCard sessionId="s1" turnId="turn_1" completed />)
    fireEvent.click(await screen.findByRole('button', { name: 'Undo these changes' }))
    await screen.findByText('Later answers changed these files too')
    fireEvent.click(screen.getByRole('button', { name: 'Undo all 3 answers' }))
    await screen.findByText('2 files put back')
    expect(sent).toEqual([{ force: false }, { force: false, later: true }])
  })

  it('has no button while the chat works', async () => {
    routes({ [base]: () => card('ready') })
    render(<ChangesCard sessionId="s1" turnId="turn_1" completed isWorking />)
    await screen.findByText('2 files changed')
    expect(screen.queryByRole('button', { name: 'Undo these changes' })).toBeNull()
  })
})

describe('DiffView', () => {
  it('renders added, deleted and context rows with a gap', async () => {
    routes({ '/api/agentry/agents/sessions/s1/turns/turn_1/changes/1': () => Response.json({
      object: 'agent.session.turn.change', kind: 'text', path: 'src/app.ts', display: 'src/app.ts', before: true, after: true, coarse: false,
      hunks: [
        { old_start: 1, old_lines: 2, new_start: 1, new_lines: 2, lines: [' keep', '-old', '+new'] },
        { old_start: 20, old_lines: 1, new_start: 20, new_lines: 1, lines: [' tail'] },
      ],
    }) })
    const { container } = render(<DiffView sessionId="s1" turnId="turn_1" index={1} />)
    await screen.findByText('new')
    expect(container.querySelectorAll('tr[data-kind="add"]')).toHaveLength(1)
    expect(container.querySelectorAll('tr[data-kind="del"]')).toHaveLength(1)
    expect(container.querySelectorAll('tr[data-kind="context"]')).toHaveLength(2)
    expect(screen.getByText('⋯ 17 unchanged lines')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Open file' })).toBeInTheDocument()
  })

  it('says the changes are gone on 404', async () => {
    routes({})
    render(<DiffView sessionId="s1" turnId="turn_1" index={4} />)
    await screen.findByText('These changes are no longer available.')
  })
})
