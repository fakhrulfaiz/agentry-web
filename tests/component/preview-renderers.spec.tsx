// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { besidePath } from '@/preview/html-page'
import { firstPages } from '@/ui/chat/PageCards'
import { RendererBody } from '@/ui/preview/renderers'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const base = { sessionId: 's1', path: 'a.html', reloadKey: 0, wrap: true }
const stub = (status: number, body = '') => vi.stubGlobal('fetch', vi.fn(async () => new Response(body, { status })))

describe('RendererBody', () => {
  it('runs an HTML file with the files beside it, locked away from this app', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => url.endsWith('/site/main.css') ? new Response('h1{color:red}') : url.endsWith('/site/index.html') ? new Response('<!doctype html><link rel="stylesheet" href="./main.css"><script src="gone.js"></script><h1>Hi</h1>') : new Response('', { status: 404 })))
    const { container } = render(<RendererBody {...base} path="site/index.html" id="html" />)
    await waitFor(() => expect(container.querySelector('iframe')).not.toBeNull())
    const frame = container.querySelector('iframe')!
    expect(frame.getAttribute('sandbox')).toBe('allow-scripts')
    const page = frame.getAttribute('srcdoc')!
    expect(page).toContain('<style>h1{color:red}</style>')
    expect(page).toMatch(/^<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="default-src 'none'/u)
  })
  it('renders CSV rows and reports a missing file', async () => {
    stub(200, 'a,b\n1,2\n3,4\n')
    const { container } = render(<RendererBody {...base} path="t.csv" id="table" />)
    await waitFor(() => expect(container.querySelectorAll('tbody tr')).toHaveLength(2))
    cleanup()
    stub(404)
    const onMissing = vi.fn()
    render(<RendererBody {...base} path="gone.md" id="markdown" onMissing={onMissing} />)
    await screen.findByText('File no longer exists.')
    await waitFor(() => expect(onMissing).toHaveBeenCalled())
  })
})

describe('RendererBody docx', () => {
  it('reports a missing document', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 404 })))
    render(<RendererBody sessionId="s1" path="a.docx" reloadKey={0} wrap id="docx" />)
    await screen.findByText('File no longer exists.')
  })
})

describe('RendererBody officePdf', () => {
  const office = { sessionId: 's1', path: 'deck.pptx', reloadKey: 0, wrap: true, id: 'officePdf' as const }
  it('shows the rendered PDF from a blob URL, fetched with no-cache so the etag is used', async () => {
    const fetchMock = vi.fn(async () => new Response('%PDF-1.7', { status: 200, headers: { 'x-agentry-missing-fonts': 'Calibri,Noto%20Sans' } }))
    vi.stubGlobal('fetch', fetchMock)
    URL.createObjectURL = vi.fn(() => 'blob:pdf-1')
    URL.revokeObjectURL = vi.fn()
    const { container } = render(<RendererBody {...office} />)
    await waitFor(() => expect(container.querySelector('iframe')?.getAttribute('src')).toBe('blob:pdf-1'))
    expect(fetchMock).toHaveBeenCalledWith('/api/agentry/agents/sessions/s1/renders/pdf/deck.pptx', expect.objectContaining({ cache: 'no-cache' }))
    expect(screen.getByText('Some fonts are not installed; the layout may differ.')).toBeInTheDocument()
  })
  it('explains a document that cannot be read and offers Download', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: { code: 'invalid_document' } }, { status: 422 })))
    render(<RendererBody {...office} />)
    await screen.findByText('This file could not be read as a document.')
    expect(screen.getByRole('link', { name: 'Download' })).toHaveAttribute('href', '/api/agentry/agents/sessions/s1/artifacts/deck.pptx?download=1')
  })
  it('when the server has no Office runtime: a download card for a deck, the in-browser text for a docx', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => String(url).includes('/renders/pdf/')
      ? Response.json({ error: { code: 'render_unavailable' } }, { status: 503 })
      : new Response(new ArrayBuffer(0), { status: 404 })))
    const { unmount } = render(<RendererBody {...office} />)
    await screen.findByText('Preview is not available for this file here.')
    expect(screen.getByRole('link', { name: 'Download' })).toBeInTheDocument()
    expect(screen.queryByText('Preview is busy or unavailable. Try again.')).toBeNull()
    unmount()
    render(<RendererBody {...office} path="a.docx" />)
    await screen.findByText('File no longer exists.') // DocxView took over (its own fetch answered 404 here)
  })
})

describe('PageCards', () => {
  it('shows a site by its first page', () => {
    expect(firstPages(['site/about.html', 'site/index.html', 'site/shop/cart.html', 'notes.html'])).toEqual(['site/index.html', 'notes.html'])
    expect(besidePath('site/shop/cart.html', '../main.css?v=2')).toBe('site/main.css')
    expect([besidePath('a.html', '../x.css'), besidePath('a.html', 'https://x.org/a.css'), besidePath('a.html', '#top')]).toEqual([null, null, null])
  })
})
