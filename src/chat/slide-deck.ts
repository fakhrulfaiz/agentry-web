/**
 * Editable slides (`kind: 'deck'` apps), stored as a Univer slide deck (JSON). The agent's `show_app` call holds
 * Markdown, slides separated by `---`. `deckHtml` gives either as the HTML of an ordinary slides app, for showing it
 * outside the editor: thumbnails, chat cards, Present, Download and Publish.
 */
import { marked } from 'marked'

interface Run { st: number; ed: number; ts?: { fs?: number; bl?: number; it?: number; cl?: { rgb?: string | null } } }
interface TextBody { dataStream: string; paragraphs?: { startIndex: number; bullet?: unknown }[]; textRuns?: Run[] }
interface Element {
  zIndex?: number
  left: number
  top: number
  width: number
  height: number
  richText?: { text?: string; fs?: number; cl?: { rgb?: string | null }; rich?: { body: TextBody } }
  shape?: { shapeProperties?: { shapeBackgroundFill?: { rgb?: string | null } } }
}
interface Page { pageBackgroundFill?: { rgb?: string | null }; pageElements: Record<string, Element> }
export interface DeckData {
  id: string
  title?: string
  pageSize: { width: number; height: number }
  body: { pageOrder: string[]; pages: Record<string, Page> }
}

export function deckOf(content: string): DeckData | null {
  if (!content.trimStart().startsWith('{')) return null
  try {
    const value = JSON.parse(content) as Partial<DeckData>
    return Array.isArray(value.body?.pageOrder) && typeof value.body?.pages === 'object' ? value as DeckData : null
  } catch {
    return null
  }
}

export const blankDeck = (): string => JSON.stringify({
  id: 'deck', title: '', pageSize: { width: 960, height: 540 },
  body: { pageOrder: ['slide-1'], pages: { 'slide-1': { id: 'slide-1', pageType: 0, zIndex: 1, title: '', description: '', pageBackgroundFill: { rgb: 'rgb(255,255,255)' }, pageElements: {
    title: { id: 'title', zIndex: 1, left: 72, top: 200, width: 816, height: 80, title: '', description: '', type: 2, richText: { rich: { id: 'title', body: { dataStream: 'Click twice to write a title\r\n', paragraphs: [{ startIndex: 28 }], textRuns: [{ st: 0, ed: 28, ts: { fs: 40, cl: { rgb: 'rgb(30,30,30)' } } }], sectionBreaks: [{ startIndex: 29 }] }, documentStyle: { pageSize: { width: 816, height: 80 }, marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0 } } } },
  } } } },
})

const escape = (text: string): string => text.replace(/&/gu, '&amp;').replace(/</gu, '&lt;').replace(/>/gu, '&gt;')
const colour = (value: string | null | undefined, fallback: string): string => (value && /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|[a-z]+)$/iu.test(value) ? value : fallback)
const size = (value: unknown, fallback = 0): number => (typeof value === 'number' && Number.isFinite(value) ? value : fallback)

function textHtml(element: Element, scale: number): string {
  const rich = element.richText
  if (!rich) return ''
  const body = rich.rich?.body
  if (!body) return `<p style="font-size:${String(size(rich.fs, 24) * scale * 1.333)}px;color:${colour(rich.cl?.rgb, '#1e1e1e')}">${escape(rich.text ?? '')}</p>`
  let out = ''
  let start = 0
  for (const paragraph of body.paragraphs ?? []) {
    const end = paragraph.startIndex
    let line = ''
    let at = start
    const piece = (to: number, run?: Run) => {
      if (to <= at) return
      const ts = run?.ts
      const style = `font-size:${String(size(ts?.fs, 24) * scale * 1.333)}px;color:${colour(ts?.cl?.rgb, '#1e1e1e')}${ts?.bl === 1 ? ';font-weight:700' : ''}${ts?.it === 1 ? ';font-style:italic' : ''}`
      line += `<span style="${style}">${escape(body.dataStream.slice(at, to))}</span>`
      at = to
    }
    for (const run of body.textRuns ?? []) {
      if (run.ed <= start || run.st >= end) continue
      piece(Math.min(run.st, end))
      piece(Math.min(run.ed, end), run)
    }
    piece(end)
    out += `<p${paragraph.bullet ? ' class="b"' : ''}>${line === '' ? '&nbsp;' : line}</p>`
    start = end + 1
  }
  return out
}

const STYLE = `<style>.slide{font-family:Arial,Helvetica,sans-serif;color:#1e1e1e;background:#fff}
.slide .el{position:absolute;line-height:1.3}
.slide .el p{margin:0 0 .25em}
.slide .el p.b{padding-left:1.1em;text-indent:-1.1em}
.slide .el p.b::before{content:"• ";font-size:32px}
.slide .md{padding:140px 144px;font-size:48px;line-height:1.4}
.slide .md h1{font-size:96px;margin:0 0 60px}</style>`

export function deckHtml(content: string): string {
  const deck = deckOf(content)
  if (deck === null) {
    // Cut off (still arriving) JSON shows as nothing rather than as text.
    if (content.trimStart().startsWith('{')) return ''
    return STYLE + content.split(/^\s*---\s*$/mu).filter((part) => part.trim() !== '')
      .map((part) => `<section class="slide"><div class="md">${marked.parse(part, { async: false })}</div></section>`).join('\n')
  }
  const scale = 1920 / size(deck.pageSize?.width, 960)
  return STYLE + deck.body.pageOrder.map((id) => {
    const page = deck.body.pages[id]
    if (!page) return ''
    const elements = Object.values(page.pageElements ?? {}).sort((a, b) => size(a.zIndex) - size(b.zIndex)).map((e) => {
      const box = `left:${String(size(e.left) * scale)}px;top:${String(size(e.top) * scale)}px;width:${String(size(e.width) * scale)}px`
      if (e.shape) return `<div class="el" style="${box};height:${String(size(e.height) * scale)}px;background:${colour(e.shape.shapeProperties?.shapeBackgroundFill?.rgb, 'transparent')}"></div>`
      return `<div class="el" style="${box}">${textHtml(e, scale)}</div>`
    }).join('')
    return `<section class="slide" style="background:${colour(page.pageBackgroundFill?.rgb, '#fff')}">${elements}</section>`
  }).join('\n')
}

/** The first text of a deck (its title slide's heading), or null while it has none. */
export function deckTitle(content: string): string | null {
  const deck = deckOf(content)
  let text = content
  if (deck !== null) {
    const page = deck.body.pages[deck.body.pageOrder[0] ?? '']
    const first = Object.values(page?.pageElements ?? {}).filter((e) => e.richText).sort((a, b) => a.top - b.top)[0]
    text = first?.richText?.rich?.body.dataStream ?? first?.richText?.text ?? ''
  }
  const line = text.split(/[\r\n]/u).map((l) => l.replace(/^#+\s*/u, '').replace(/\s+/gu, ' ').trim()).find((l) => l !== '' && l !== '---')
  return line === undefined || line === 'Click twice to write a title' ? null : line.slice(0, 60)
}
