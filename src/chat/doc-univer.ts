/**
 * A document's stored HTML as Univer's document data and back. Univer's own converters lose text (headings, quotes,
 * code lines), so this is ours. It covers what the document tools write plus what the editor's toolbar offers; anything
 * else is caught by comparing a round trip (`DocEditor` keeps such a document in the Tiptap editor). Browser only.
 */

interface TextStyle { bl?: number; it?: number; ul?: { s: number }; st?: { s: number }; ff?: string; fs?: number; cl?: { rgb?: string | null }; bg?: { rgb?: string | null }; va?: number }
interface Paragraph { startIndex: number; paragraphId?: string; paragraphStyle?: { namedStyleType?: number; headingId?: string; horizontalAlign?: number; borderBottom?: object }; bullet?: { listId: string; listType: string; nestingLevel: number } }
interface Body {
  dataStream: string
  paragraphs?: Paragraph[]
  sectionBreaks?: { startIndex: number; sectionId?: string }[]
  textRuns?: { st: number; ed: number; ts?: TextStyle }[]
  customRanges?: { startIndex: number; endIndex: number; rangeId: string; rangeType: number; properties?: { url?: string } }[]
  blockRanges?: { blockId: string; blockType: string; startIndex: number; endIndex: number }[]
  tables?: { startIndex: number; endIndex: number; tableId: string }[]
}
interface TableSource { tableRows: { tableCells: { backgroundColor?: { rgb: string } }[] }[] }
export interface UniverDocData { body: Body; tableSource?: Record<string, unknown> }

const MONO = 'Courier New'
const HEADER_BG = '#f4f4f4'
const HEADING_1 = 4
const ALIGN: Record<string, number> = { center: 2, right: 3, justify: 4 }
const SAFE_URL = /^(https?:|mailto:|tel:|[/#])/iu

let counter = 0
const id = (): string => `a${String(++counter)}`

export function htmlToUniverDoc(html: string): UniverDocData {
  const body: Required<Body> = { dataStream: '', paragraphs: [], sectionBreaks: [], textRuns: [], customRanges: [], blockRanges: [], tables: [] }
  const tableSource: Record<string, unknown> = {}
  const put = (s: string) => { body.dataStream += s }
  const at = () => body.dataStream.length

  const inline = (node: Node, style: TextStyle) => {
    if (node.nodeType === 3) {
      const text = (node.textContent ?? '').replace(/[\r\n\t]+/gu, ' ')
      if (text === '') return
      const st = at()
      put(text)
      if (Object.keys(style).length > 0) body.textRuns.push({ st, ed: at(), ts: { ...style } })
      return
    }
    if (!(node instanceof Element)) return
    const next: TextStyle = { ...style }
    const tag = node.tagName
    if (tag === 'STRONG' || tag === 'B') next.bl = 1
    if (tag === 'EM' || tag === 'I') next.it = 1
    if (tag === 'U') next.ul = { s: 1 }
    if (tag === 'S' || tag === 'DEL') next.st = { s: 1 }
    if (tag === 'CODE') next.ff = MONO
    if (tag === 'SUB') next.va = 2
    if (tag === 'SUP') next.va = 3
    const css = (node as HTMLElement).style
    if (css.color) next.cl = { rgb: css.color }
    if (css.backgroundColor) next.bg = { rgb: css.backgroundColor }
    if (css.fontSize.endsWith('pt')) next.fs = parseFloat(css.fontSize)
    const st = at()
    node.childNodes.forEach((child) => inline(child, next))
    const url = tag === 'A' ? node.getAttribute('href') ?? '' : ''
    if (url !== '' && SAFE_URL.test(url) && at() > st) body.customRanges.push({ startIndex: st, endIndex: at() - 1, rangeId: id(), rangeType: 0, properties: { url } })
  }

  const paragraph = (el: Element | null, extra: Omit<Paragraph, 'startIndex' | 'paragraphId'> = {}) => {
    el?.childNodes.forEach((child) => inline(child, {}))
    const align = el ? ALIGN[(el as HTMLElement).style.textAlign] : undefined
    const style = { ...extra.paragraphStyle, ...(align ? { horizontalAlign: align } : {}) }
    body.paragraphs.push({ startIndex: at(), paragraphId: id(), ...(extra.bullet ? { bullet: extra.bullet } : {}), ...(Object.keys(style).length > 0 ? { paragraphStyle: style } : {}) })
    put('\r')
  }

  const list = (el: Element, depth: number) => {
    const listId = id()
    const listType = el.tagName === 'OL' ? 'ORDER_LIST' : 'BULLET_LIST'
    for (const li of el.children) {
      for (const child of li.children) {
        if (child.tagName === 'UL' || child.tagName === 'OL') list(child, depth + 1)
        else paragraph(child, { bullet: { listId, listType, nestingLevel: depth } })
      }
    }
  }

  const range = (blockType: string, inside: () => void) => {
    const startIndex = at()
    put('\x10')
    inside()
    body.blockRanges.push({ blockId: id(), blockType, startIndex, endIndex: at() })
    put('\x11')
  }

  const table = (el: Element) => {
    const startIndex = at()
    const rows = Array.from(el.querySelectorAll('tr'))
    const columns = Math.max(1, ...rows.map((tr) => tr.children.length))
    put('\x1a')
    for (const tr of rows) {
      put('\x1b')
      for (const cell of tr.children) {
        put('\x1c')
        const inner = Array.from(cell.children)
        if (inner.length === 0) paragraph(cell)
        else inner.forEach((p) => paragraph(p))
        body.sectionBreaks.push({ startIndex: at(), sectionId: id() })
        put('\n\x1d')
      }
      put('\x0e')
    }
    put('\x0f')
    const tableId = id()
    body.tables.push({ startIndex, endIndex: at(), tableId })
    const margin = { start: { v: 10 }, end: { v: 10 }, top: { v: 5 }, bottom: { v: 5 } }
    const width = 660
    tableSource[tableId] = {
      tableId, align: 0, indent: { v: 0 }, textWrap: 0,
      position: { positionH: { relativeFrom: 0, posOffset: 0 }, positionV: { relativeFrom: 0, posOffset: 0 } },
      dist: { distB: 0, distL: 0, distR: 0, distT: 0 }, cellMargin: margin,
      size: { type: 1, width: { v: width } },
      tableColumns: Array.from({ length: columns }, () => ({ size: { type: 1, width: { v: width / columns } } })),
      tableRows: rows.map((tr) => ({ trHeight: { val: { v: 30 }, hRule: 0 }, tableCells: Array.from(tr.children, (cell) => ({ margin, ...(cell.tagName === 'TH' ? { backgroundColor: { rgb: HEADER_BG } } : {}) })) })),
    }
  }

  const block = (el: Element) => {
    const tag = el.tagName
    const heading = /^H([1-4])$/u.exec(tag)
    if (heading) paragraph(el, { paragraphStyle: { namedStyleType: HEADING_1 + Number(heading[1]) - 1, headingId: id() } })
    else if (tag === 'UL' || tag === 'OL') list(el, 0)
    else if (tag === 'TABLE') table(el)
    else if (tag === 'BLOCKQUOTE') range('quote', () => Array.from(el.children).forEach(block))
    else if (tag === 'PRE') range('code', () => {
      for (const line of (el.textContent ?? '').split('\n')) {
        put(line)
        body.paragraphs.push({ startIndex: at(), paragraphId: id() })
        put('\r')
      }
    })
    else if (tag === 'HR') paragraph(null, { paragraphStyle: { borderBottom: { padding: 0, color: { rgb: '#cccccc' }, width: 1, dashStyle: 0 } } })
    else paragraph(el)
  }

  Array.from(new DOMParser().parseFromString(html, 'text/html').body.children).forEach(block)
  if (body.paragraphs.length === 0 || !body.dataStream.endsWith('\r')) paragraph(null)
  body.sectionBreaks.push({ startIndex: at(), sectionId: id() })
  put('\n')
  return { body, tableSource }
}

const escape = (text: string): string => text.replace(/&/gu, '&amp;').replace(/</gu, '&lt;').replace(/>/gu, '&gt;').replace(/"/gu, '&quot;')
/** What Univer writes on typed text when no colour was picked: not stored, so text follows the theme. */
const DEFAULT_INK = /^(rgb\(27,\s*28,\s*31\)|#1b1c1f|rgb\(0,\s*0,\s*0\)|#000000)$/iu
const colour = (value: string | null | undefined): string | null => (value && /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|[a-z]+)$/iu.test(value) ? value : null)

export function univerDocToHtml(data: UniverDocData): string {
  const { body } = data
  const stream = body.dataStream
  const paragraphs = new Map((body.paragraphs ?? []).map((p) => [p.startIndex, p]))
  const blocks = new Map((body.blockRanges ?? []).map((b) => [b.startIndex, b]))
  const tables = new Map((body.tables ?? []).map((t) => [t.startIndex, t]))
  const runs = body.textRuns ?? []
  const links = (body.customRanges ?? []).filter((r) => r.rangeType === 0 && SAFE_URL.test(r.properties?.url ?? ''))

  const text = (from: number, to: number): string => {
    const cuts = new Set([from, to])
    for (const r of runs) for (const i of [r.st, r.ed]) if (i > from && i < to) cuts.add(i)
    for (const l of links) for (const i of [l.startIndex, l.endIndex + 1]) if (i > from && i < to) cuts.add(i)
    const points = [...cuts].sort((a, b) => a - b)
    let out = ''
    let open: string | null = null
    for (let k = 0; k + 1 < points.length; k++) {
      const a = points[k]!
      // Control characters (images, soft marks) have no place in the HTML.
      // eslint-disable-next-line no-control-regex
      let piece = escape(stream.slice(a, points[k + 1]).replace(/[\x00-\x1f]/gu, ''))
      if (piece === '') continue
      const ts = runs.find((r) => r.st <= a && r.ed > a)?.ts ?? {}
      const css = [colour(ts.cl?.rgb) && !DEFAULT_INK.test(ts.cl!.rgb!) ? `color: ${ts.cl!.rgb!}` : '', colour(ts.bg?.rgb) ? `background-color: ${ts.bg!.rgb!}` : '', typeof ts.fs === 'number' ? `font-size: ${String(ts.fs)}pt` : ''].filter(Boolean).join('; ')
      if (css) piece = `<span style="${css}">${piece}</span>`
      if (ts.va === 2) piece = `<sub>${piece}</sub>`
      if (ts.va === 3) piece = `<sup>${piece}</sup>`
      if (ts.ff === MONO) piece = `<code>${piece}</code>`
      if (ts.st?.s === 1) piece = `<s>${piece}</s>`
      if (ts.ul?.s === 1) piece = `<u>${piece}</u>`
      if (ts.it === 1) piece = `<em>${piece}</em>`
      if (ts.bl === 1) piece = `<strong>${piece}</strong>`
      const url = links.find((l) => l.startIndex <= a && l.endIndex >= a)?.properties?.url ?? null
      if (url !== open) {
        if (open !== null) out += '</a>'
        if (url !== null) out += `<a href="${escape(url)}">`
        open = url
      }
      out += piece
    }
    return open === null ? out : `${out}</a>`
  }

  /** The HTML of the stream between two indexes. */
  const region = (from: number, to: number): string => {
    let out = ''
    /** Open lists, outermost first. */
    const lists: string[] = []
    const closeTo = (depth: number) => { while (lists.length > depth) out += `</li></${lists.pop()!}>` }
    let start = from
    for (let i = from; i < to; i++) {
      const ch = stream[i]
      const range = ch === '\x10' ? blocks.get(i) : undefined
      const table = ch === '\x1a' ? tables.get(i) : undefined
      if (range) {
        closeTo(0)
        if (range.blockType === 'code') out += `<pre><code>${escape(stream.slice(i + 1, range.endIndex).replace(/\r$/u, '').replace(/\r/gu, '\n'))}</code></pre>`
        else out += `<blockquote>${region(i + 1, range.endIndex)}</blockquote>`
        i = range.endIndex
        start = i + 1
      } else if (table) {
        closeTo(0)
        const source = (data.tableSource?.[table.tableId] ?? {}) as Partial<TableSource>
        let row = -1
        let cell = 0
        let cellStart = 0
        out += '<table><tbody>'
        for (let j = i; j < table.endIndex; j++) {
          if (stream[j] === '\x1b') { row++; cell = 0; out += '<tr>' }
          else if (stream[j] === '\x0e') out += '</tr>'
          else if (stream[j] === '\x1c') cellStart = j + 1
          else if (stream[j] === '\x1d') {
            const tag = source.tableRows?.[row]?.tableCells?.[cell]?.backgroundColor?.rgb === HEADER_BG ? 'th' : 'td'
            out += `<${tag}>${region(cellStart, j)}</${tag}>`
            cell++
          }
        }
        out += '</tbody></table>'
        i = table.endIndex - 1
        start = i + 1
      } else if (ch === '\r') {
        const p = paragraphs.get(i)
        const inner = text(start, i)
        const align = Object.entries(ALIGN).find(([, n]) => n === p?.paragraphStyle?.horizontalAlign)?.[0]
        const attrs = align ? ` style="text-align: ${align}"` : ''
        const level = (p?.paragraphStyle?.namedStyleType ?? 0) - HEADING_1 + 1
        if (p?.bullet) {
          const tag = p.bullet.listType.startsWith('ORDER') ? 'ol' : 'ul'
          const depth = Math.min(p.bullet.nestingLevel, lists.length) + 1
          closeTo(depth)
          if (lists.length === depth && lists[depth - 1] !== tag) closeTo(depth - 1)
          if (lists.length === depth) out += '</li>'
          else { out += `<${tag}>`; lists.push(tag) }
          out += `<li><p${attrs}>${inner}</p>`
        } else {
          closeTo(0)
          if (p?.paragraphStyle?.borderBottom && inner === '') out += '<hr>'
          else if (level >= 1 && level <= 5) out += `<h${String(Math.min(level, 4))}${attrs}>${inner}</h${String(Math.min(level, 4))}>`
          else out += `<p${attrs}>${inner}</p>`
        }
        start = i + 1
      } else if (ch === '\n') start = i + 1
    }
    closeTo(0)
    return out
  }

  // Univer wants a paragraph last, so one is added after a closing table, quote or code block: it is not the person's.
  const tail = /[\x0f\x11]\r\n$/u.test(stream) ? stream.length - 2 : stream.length
  return region(0, tail)
}
