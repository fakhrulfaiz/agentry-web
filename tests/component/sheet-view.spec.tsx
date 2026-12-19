// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { RendererBody } from '@/ui/preview/renderers'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

/** The file is parsed by the sheet route; the view only draws its answer. */
function answer(sheets: Array<{ name: string; cells: Record<string, string | number> }>, locked: string | null = null) {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ workbook: { sheets }, locked })))
}

describe('RendererBody sheet', () => {
  it('renders sheet tabs and cell values for a workbook', async () => {
    answer([{ name: 'First', cells: { A1: 'Name', B1: 'Value', A2: 'Alpha', B2: 1 } }, { name: 'Second', cells: { A1: 'Other', A2: 'Beta' } }])
    render(<RendererBody id="sheet" sessionId="s1" path="report.xlsx" reloadKey={0} wrap runScripts={false} />)
    await screen.findByRole('tab', { name: 'First' })
    expect(screen.getByRole('tab', { name: 'Second' })).toBeInTheDocument()
    expect(screen.getByText('Alpha')).toBeInTheDocument()
    expect(screen.getByText('1')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('tab', { name: 'Second' }))
    expect(screen.getByText('Beta')).toBeInTheDocument()
  })

  it('shows a truncation banner when rows exceed the cap', async () => {
    answer([{ name: 'Big', cells: { A1: 'N', A2: 0 } }], '1,999 rows shown')
    render(<RendererBody id="sheet" sessionId="s1" path="big.xlsx" reloadKey={0} wrap runScripts={false} />)
    await screen.findByText(/Showing the first rows of this spreadsheet/)
  })

  it('shows a parse error banner with download fallback', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('not-a-zip', { status: 200 })))
    render(<RendererBody id="sheet" sessionId="s1" path="bad.xlsx" reloadKey={0} wrap runScripts={false} />)
    await screen.findByText('Could not read this spreadsheet.')
    expect(screen.getByRole('link', { name: 'Download' })).toHaveAttribute('href', '/api/agentry/agents/sessions/s1/artifacts/bad.xlsx?download=1')
  })
})
