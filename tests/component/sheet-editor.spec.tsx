// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { act, cleanup, render, screen, waitFor, within, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { canvasGroups } from '@/chat/canvas'
import { EMPTY_PANEL, PanelConversationContext } from '@/chat/panel-data'
import type { LiveCall, MessageView } from '@/chat/reducer'
import { parseWorkbook, stringifyWorkbook, type Workbook } from '@/chat/sheet'
import { PreviewPanelProvider } from '@/preview/store'
import { ApiError, api } from '@/api/client'
import { CanvasView } from '@/ui/preview/CanvasView'
import { SheetEditor } from '@/ui/preview/SheetEditor'

// Univer needs a real canvas and layout: the module that loads it is replaced by a small stand-in.
const host = vi.hoisted(() => {
  const state = { workbook: null as Workbook | null, onChange: (() => undefined) as () => void, editable: true, mounts: 0, disposed: 0, set: [] as Workbook[], selected: [] as string[] }
  return { state }
})
vi.mock('@/ui/preview/univer-host', () => ({
  mountSheet: async (_el: HTMLElement, workbook: Workbook, editable: boolean, onChange: () => void) => {
    host.state.workbook = structuredClone(workbook)
    host.state.onChange = onChange
    host.state.editable = editable
    host.state.mounts += 1
    return {
      snapshot: () => structuredClone(host.state.workbook!),
      values: () => ({ Sheet1: { B3: 7 } }),
      setEditable: (v: boolean) => { host.state.editable = v },
      select: (name: string, range: string) => {
        host.state.selected.push(`${name} ${range}`)
        if (!host.state.workbook!.sheets.some((s) => s.name === name)) host.state.workbook!.sheets.push({ name, cells: {} })
      },
      write: (name: string, cells: { ref: string; value: string | number | null }[]) => {
        const sheet = host.state.workbook!.sheets.find((s) => s.name === name)!
        for (const { ref, value } of cells) { if (value === null) delete sheet.cells[ref]; else sheet.cells[ref] = value }
        host.state.onChange()
      },
      charts: () => {},
      dress: () => undefined,
      setWorkbook: (w: Workbook) => { host.state.workbook = structuredClone(w); host.state.set.push(w) },
      dispose: () => { host.state.disposed += 1 },
    }
  },
}))

// Recharts needs layout: the drawing module is replaced by a stand-in that lists what it was given.
vi.mock('@/ui/preview/ChartPlot', () => ({ ChartPlot: ({ type, data }: { type: string; data: { series: Array<{ name: string; values: unknown[] }> } }) => <div data-testid="plot">{`${type}:${data.series.map((x) => `${x.name}=${x.values.join('/')}`).join(',')}`}</div> }))

const sheetJson = (cells: Record<string, string | number> = { A1: 'Item', B1: 'Price' }) => JSON.stringify({ sheets: [{ name: 'Sheet1', cells }] })
/** What a person typing into Univer does to its data. */
const type = (ref: string, value: string | number) => {
  host.state.workbook!.sheets[0]!.cells[ref] = value
  act(() => host.state.onChange())
}

beforeEach(() => { Object.assign(host.state, { workbook: null, mounts: 0, disposed: 0, set: [], selected: [], editable: true }) })
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

describe('SheetEditor', () => {
  it('loads Univer with the workbook it is given', async () => {
    render(<SheetEditor html={sheetJson()} editable onSave={async () => ({ ok: true })} />)
    await waitFor(() => expect(host.state.mounts).toBe(1))
    expect(host.state.workbook!.sheets[0]!.cells).toEqual({ A1: 'Item', B1: 'Price' })
    expect(host.state.editable).toBe(true)
  })

  it('sends nothing for a sheet it only opened, even when Univer fires commands while calculating', async () => {
    const onSave = vi.fn().mockResolvedValue({ ok: true })
    const { unmount } = render(<SheetEditor html={sheetJson({ A1: 1, B3: '=SUM(A1:A1)' })} editable onSave={onSave} />)
    await waitFor(() => expect(host.state.mounts).toBe(1))
    act(() => host.state.onChange())
    await act(async () => { await new Promise((r) => setTimeout(r, 1900)) })
    unmount()
    expect(onSave).not.toHaveBeenCalled()
    expect(host.state.disposed).toBe(1)
  })

  it('saves a real change about a second and a half later and says so', async () => {
    const onSave = vi.fn().mockResolvedValue({ ok: true })
    const onStatus = vi.fn()
    render(<SheetEditor html={sheetJson()} editable onSave={onSave} onStatus={onStatus} />)
    await waitFor(() => expect(host.state.mounts).toBe(1))
    type('A2', 'Tea')
    await waitFor(() => expect(onStatus).toHaveBeenLastCalledWith('unsaved'))
    expect(onSave).not.toHaveBeenCalled()
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1), { timeout: 4000 })
    const sent = parseWorkbook(onSave.mock.calls[0]![0] as string)
    expect(sent.ok && sent.workbook.sheets[0]!.cells).toEqual({ A1: 'Item', B1: 'Price', A2: 'Tea' })
    await waitFor(() => expect(onStatus).toHaveBeenLastCalledWith('saved'))
  })

  it('says Not saved with the reason, and shows the newest sheet after a conflict', async () => {
    const theirs = sheetJson({ A1: 'Theirs' })
    const onSave = vi.fn().mockResolvedValue({ ok: false, message: 'This changed elsewhere', latest: theirs })
    const onStatus = vi.fn()
    render(<SheetEditor html={sheetJson()} editable onSave={onSave} onStatus={onStatus} />)
    await waitFor(() => expect(host.state.mounts).toBe(1))
    type('A2', 'Mine')
    await waitFor(() => expect(onStatus).toHaveBeenLastCalledWith('failed'), { timeout: 4000 })
    expect(screen.getByText('This changed elsewhere')).toBeInTheDocument()
    expect(stringifyWorkbook(host.state.workbook!)).toBe(stringifyWorkbook(parseWorkbook(theirs).ok ? (parseWorkbook(theirs) as { workbook: Workbook }).workbook : { sheets: [] }))
  })

  it('does not edit an older version, and shows a newer one that arrives', async () => {
    const onSave = vi.fn()
    const { rerender } = render(<SheetEditor html={sheetJson()} editable={false} onSave={onSave} />)
    await waitFor(() => expect(host.state.mounts).toBe(1))
    expect(host.state.editable).toBe(false)
    type('A9', 'ignored')
    rerender(<SheetEditor html={sheetJson({ A1: 'Newer' })} editable={false} onSave={onSave} />)
    // Filled into the grid already open: the range is selected, then written, with no reload.
    await waitFor(() => expect(host.state.workbook!.sheets[0]!.cells).toEqual({ A1: 'Newer' }))
    expect(host.state.selected).toEqual(['Sheet1 A1:B1', 'Sheet1 A9:A9'])
    expect(host.state.set).toHaveLength(0)
    expect(host.state.mounts).toBe(1)
    await act(async () => { await new Promise((r) => setTimeout(r, 1800)) })
    expect(onSave).not.toHaveBeenCalled()
  })

  it('names a sheet it cannot read and does not start Univer', async () => {
    render(<SheetEditor html="{" editable onSave={vi.fn()} />)
    expect(await screen.findByText('The spreadsheet is not valid JSON.')).toBeInTheDocument()
    expect(host.state.mounts).toBe(0)
  })
})

describe('a spreadsheet in the canvas', () => {
  const stored = (html: string, updated_at: number, edited = false) => ({ app_id: 'app_1', title: 'Budget', kind: 'sheet' as const, updated_at, versions: 1, html, edited })
  const view = (items: MessageView[] = [], calls: LiveCall[] = [], key = 'canvas:app:app_1') => (
    <PreviewPanelProvider sessionId="s1">
      <PanelConversationContext.Provider value={{ ...EMPTY_PANEL, sessionId: 's1', send: () => {}, canvas: canvasGroups(items, calls) }}>
        <CanvasView viewKey={key} />
      </PanelConversationContext.Provider>
    </PreviewPanelProvider>
  )
  const quiet = () => {
    vi.spyOn(api, 'listPublished').mockResolvedValue({ object: 'list', data: [] })
    vi.spyOn(api, 'listVaultSecrets').mockResolvedValue({ object: 'list', enabled: true, data: [] } as never)
    vi.spyOn(api, 'publishDestinations').mockResolvedValue({ object: 'list', data: [] })
  }

  it('opens a sheet no call made, saves on top of the stored copy, and hides what only pages and slides have', async () => {
    quiet()
    vi.spyOn(api, 'listSessionApps').mockResolvedValue({ object: 'list', data: [stored(sheetJson(), 20, true)] })
    const save = vi.spyOn(api, 'saveSessionApp').mockResolvedValue(stored(sheetJson({ A1: 'x' }), 30, true))
    render(view())
    await waitFor(() => expect(host.state.mounts).toBe(1))
    for (const name of ['Preview', 'Code', 'Edit', 'Present', 'Desktop', 'Publish', 'Update']) expect(screen.queryByRole('button', { name })).toBeNull()
    expect(screen.getByRole('button', { name: 'Download' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Refresh' })).toBeNull()
    expect(screen.queryByTestId('canvas-toolbar')).toBeNull()
    type('A2', 'Tea')
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1), { timeout: 4000 })
    expect(save.mock.calls[0]![0]).toBe('s1')
    expect(save.mock.calls[0]![3]).toBe(20)
    expect(JSON.parse(save.mock.calls[0]![2]).sheets[0].cells).toEqual({ A1: 'Item', B1: 'Price', A2: 'Tea' })
  })

  it('offers Excel and CSV in the Download menu', async () => {
    quiet()
    vi.spyOn(api, 'listSessionApps').mockResolvedValue({ object: 'list', data: [stored(sheetJson(), 20, true)] })
    render(view())
    await waitFor(() => expect(host.state.mounts).toBe(1))
    await userEvent.click(screen.getByRole('button', { name: 'Download' }))
    expect(await screen.findByRole('menuitem', { name: 'Excel (.xlsx)' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'CSV (.csv)' })).toBeInTheDocument()
  })

  it('does not count the agent text as an edit when the stored copy is the same data written differently', async () => {
    quiet()
    const agentJson = '{"sheets":[{"cells":{"B1":"Price","A1":"Item"},"name":"Sheet1"}]}'
    const agent: MessageView = { kind: 'tool', id: 'c1', callId: 'c1', name: 'show_app', status: 'done', args: { title: 'Budget', kind: 'sheet', html: agentJson }, output: '{"app_id":"app_1"}' }
    vi.spyOn(api, 'listSessionApps').mockResolvedValue({ object: 'list', data: [stored(sheetJson(), 20, true)] })
    const save = vi.spyOn(api, 'saveSessionApp')
    render(view([agent], [], 'canvas:c1'))
    await waitFor(() => expect(host.state.mounts).toBe(1))
    await new Promise((r) => setTimeout(r, 100))
    expect(screen.queryByText(/of \d/)).toBeNull()
    cleanup()
    expect(save).not.toHaveBeenCalled()
  })

  it('keeps the grid while the agent writes and fills the finished cells into it', async () => {
    vi.spyOn(api, 'listSessionApps').mockResolvedValue({ object: 'list', data: [] })
    const live: LiveCall = { callId: 'c1', name: 'show_app', broken: false, args: '{"title":"Budget","kind":"sheet","app_id":"app_1","html":"{\\"sheets\\":[{\\"name\\":\\"Sales\\",\\"cells\\":{\\"A1\\":\\"Month\\",\\"B1\\":\\"Uni' }
    render(view([], [live], 'canvas:c1'))
    await waitFor(() => expect(host.state.workbook?.sheets.at(-1)).toEqual({ name: 'Sales', cells: { A1: 'Month' } }))
    expect(screen.getByTestId('canvas-writing')).toHaveTextContent('Writing')
    expect(screen.queryByTestId('app-building')).toBeNull()
    expect(host.state.mounts).toBe(1)
  })

  it('reloads the newest copy when the save finds the sheet changed', async () => {
    quiet()
    const list = vi.spyOn(api, 'listSessionApps').mockResolvedValue({ object: 'list', data: [stored(sheetJson(), 20, true)] })
    vi.spyOn(api, 'saveSessionApp').mockRejectedValue(new ApiError(409, 'app_changed', 'changed'))
    render(view())
    await waitFor(() => expect(host.state.mounts).toBe(1))
    list.mockResolvedValue({ object: 'list', data: [stored(sheetJson({ A1: 'Agent wrote this' }), 40, false)] })
    type('A2', 'Mine')
    await waitFor(() => expect(host.state.workbook!.sheets[0]!.cells).toEqual({ A1: 'Agent wrote this' }), { timeout: 4000 })
  })

  const withChart = () => JSON.stringify({ sheets: [{ name: 'Sheet1', cells: { A1: 'Item', B1: 'Price', A2: 'Tea', B2: 3, A3: 'Milk', B3: '=B2*2' }, charts: [{ type: 'bar', title: 'Spending', range: 'A1:B3' }] }] })

  it('shows the Charts view with computed values, keeps the grid mounted, and saves a removed chart', async () => {
    quiet()
    vi.spyOn(api, 'listSessionApps').mockResolvedValue({ object: 'list', data: [stored(withChart(), 20, true)] })
    const save = vi.spyOn(api, 'saveSessionApp').mockResolvedValue(stored(sheetJson(), 30, true))
    host.state.workbook = null
    render(view())
    await waitFor(() => expect(host.state.mounts).toBe(1))
    const toggle = await screen.findByRole('button', { name: 'Charts' })
    await userEvent.click(toggle)
    expect(await screen.findByTestId('plot')).toHaveTextContent('bar:Price=3/7')
    expect(screen.getByText('Spending')).toBeInTheDocument()
    expect(host.state.disposed).toBe(0)
    await userEvent.click(screen.getByRole('button', { name: 'Remove Spending' }))
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1), { timeout: 4000 })
    expect(JSON.parse(save.mock.calls[0]![2]).sheets[0].charts).toBeUndefined()
  })

  it('adds a chart from the dialog and saves it in the workbook', async () => {
    quiet()
    vi.spyOn(api, 'listSessionApps').mockResolvedValue({ object: 'list', data: [stored(sheetJson({ A1: 'Item', B1: 'Price', A2: 'Tea', B2: 3 }), 20, true)] })
    const save = vi.spyOn(api, 'saveSessionApp').mockResolvedValue(stored(sheetJson(), 30, true))
    render(view())
    await waitFor(() => expect(host.state.mounts).toBe(1))
    expect(screen.queryByRole('button', { name: 'Charts' })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Add chart' }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Line' }))
    await userEvent.type(within(dialog).getByLabelText('Range'), 'A1:B2')
    await userEvent.type(within(dialog).getByLabelText(/Title/u), 'Prices')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add chart' }))
    expect(await screen.findByTestId('plot')).toHaveTextContent('line:Price=3')
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1), { timeout: 4000 })
    expect(JSON.parse(save.mock.calls[0]![2]).sheets[0].charts).toEqual([{ type: 'line', title: 'Prices', range: 'A1:B2' }])
  })

  it('imports a CSV into the grid and saves it as the person\'s edit; a bad file shows the reason', async () => {
    quiet()
    vi.spyOn(api, 'listSessionApps').mockResolvedValue({ object: 'list', data: [stored(sheetJson(), 20, true)] })
    const save = vi.spyOn(api, 'saveSessionApp').mockResolvedValue(stored(sheetJson(), 30, true))
    document.head.innerHTML = '<meta name="agentry-csrf" content="t">'
    vi.stubGlobal('fetch', vi.fn(async (url: string) => url.includes('stock.csv')
      ? Response.json({ workbook: { sheets: [{ name: 'stock', cells: { A1: 'Name', B1: 'Qty', A2: 'Tea', B2: 2 } }] }, locked: null, notices: [], editable: true })
      : Response.json({ error: 'This is not a spreadsheet.' }, { status: 422 })))
    render(view())
    await waitFor(() => expect(host.state.mounts).toBe(1))
    const input = screen.getByTestId('sheet-import-input')
    fireEvent.change(input, { target: { files: [new File(['Name,Qty\nTea,2\n'], 'stock.csv', { type: 'text/csv' })] } })
    await waitFor(() => expect(host.state.set).toHaveLength(1))
    expect(host.state.workbook!.sheets[0]!.cells).toEqual({ A1: 'Name', B1: 'Qty', A2: 'Tea', B2: 2 })
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1), { timeout: 4000 })
    expect(JSON.parse(save.mock.calls[0]![2]).sheets[0].cells.B2).toBe(2)
    fireEvent.change(input, { target: { files: [new File(['not a zip'], 'x.xlsx')] } })
    expect(await screen.findByText('This is not a spreadsheet.')).toBeInTheDocument()
  })
})
