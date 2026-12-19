/**
 * Documents (`kind: 'doc'` apps), stored as Univer documents. `docHtml` gives any of their forms as a body fragment.
 * Pure helpers for a blank document, a standalone page to download or publish, and Markdown. Browser only
 * (`docToMarkdown` reads the HTML with `DOMParser`).
 */
import { marked } from 'marked'
import { univerDocToHtml, type UniverDocData } from './doc-univer'

/** What a new document holds. */
/**
 * A document's content as HTML, for showing it outside the editor. It is stored as a Univer document (JSON); the agent's
 * `show_app` call holds Markdown; calls from before that hold HTML.
 */
export function docHtml(content: string): string {
  const text = content.trimStart()
  if (text === '' || text.startsWith('<')) return content
  if (text.startsWith('{')) {
    const data = univerDocOf(text)
    // Cut off (still arriving) JSON shows as nothing rather than as text.
    return data === null ? '' : univerDocToHtml(data)
  }
  return marked.parse(content, { async: false })
}

/** The stored Univer document, or null for Markdown, HTML or unreadable text. */
export function univerDocOf(content: string): UniverDocData | null {
  if (!content.trimStart().startsWith('{')) return null
  try {
    const value = JSON.parse(content) as Partial<UniverDocData>
    return typeof value.body?.dataStream === 'string' ? value as UniverDocData : null
  } catch {
    return null
  }
}

export const blankDoc = (): string => '<p></p>'

const escapeHtml = (text: string): string => text.replace(/&/gu, '&amp;').replace(/</gu, '&lt;').replace(/>/gu, '&gt;').replace(/"/gu, '&quot;')

const DOC_STYLE = 'body{max-width:44rem;margin:3rem auto;padding:0 1.25rem;font:1.0625rem/1.65 Georgia,"Times New Roman",serif;color:#1a1a1a;background:#fff}h1,h2,h3,h4{font-family:system-ui,sans-serif;line-height:1.25;margin:1.6em 0 .5em}h1{font-size:2rem}h2{font-size:1.5rem}h3{font-size:1.25rem}p,ul,ol,blockquote,pre,table{margin:0 0 1em}blockquote{margin-left:0;padding-left:1em;border-left:3px solid #ccc;color:#555}pre,code{font-family:ui-monospace,Menlo,monospace;font-size:.9em;background:#f4f4f4;border-radius:4px}code{padding:.1em .3em}pre{padding:.8em 1em;overflow:auto}pre code{padding:0;background:none}table{border-collapse:collapse;width:100%}th,td{border:1px solid #ccc;padding:.4em .6em;text-align:left}th{background:#f4f4f4}hr{border:0;border-top:1px solid #ccc;margin:2em 0}a{color:#1a4fb5}'

/** Ahead of a document written into a frame (a thumbnail, a card): the page style of `docStandalone`. */
export const docPrefix = (): string => `<style>${DOC_STYLE}</style>`

/** The document as a page that opens by itself in a browser. */
export function docStandalone(html: string, title: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(title)}</title><style>${DOC_STYLE}</style></head><body>${html}</body></html>`
}

function inline(node: Node): string {
  if (node.nodeType === 3) return (node.textContent ?? '').replace(/([\\`*_[\]])/gu, '\\$1')
  if (!(node instanceof Element)) return ''
  const inner = (): string => Array.from(node.childNodes, inline).join('')
  switch (node.tagName) {
    case 'STRONG': case 'B': return `**${inner()}**`
    case 'EM': case 'I': return `*${inner()}*`
    case 'S': case 'DEL': case 'STRIKE': return `~~${inner()}~~`
    case 'CODE': return `\`${node.textContent ?? ''}\``
    case 'A': { const href = node.getAttribute('href'); return href ? `[${inner()}](${href})` : inner() }
    case 'BR': return '  \n'
    default: return inner()
  }
}

function table(node: Element): string {
  const rows = Array.from(node.querySelectorAll('tr'), (tr) => Array.from(tr.children, (cell) => Array.from(cell.childNodes, inline).join('').replace(/\|/gu, '\\|').replace(/\n/gu, ' ').trim()))
  if (rows.length === 0) return ''
  const width = Math.max(...rows.map((r) => r.length))
  const line = (cells: string[]): string => `| ${Array.from({ length: width }, (_, i) => cells[i] ?? '').join(' | ')} |`
  return [line(rows[0]!), line(Array.from({ length: width }, () => '---')), ...rows.slice(1).map(line)].join('\n')
}

function list(node: Element, depth: number): string {
  const ordered = node.tagName === 'OL'
  return Array.from(node.children).filter((li) => li.tagName === 'LI').map((li, i) => {
    const marker = ordered ? `${String(i + 1)}.` : '-'
    const text = Array.from(li.childNodes).filter((c) => !(c instanceof Element && (c.tagName === 'UL' || c.tagName === 'OL'))).map((c) => (c instanceof Element && c.tagName === 'P' ? Array.from(c.childNodes, inline).join('') : inline(c))).join('').trim()
    const nested = Array.from(li.children).filter((c) => c.tagName === 'UL' || c.tagName === 'OL').map((c) => `\n${list(c, depth + 1)}`).join('')
    return `${'  '.repeat(depth)}${marker} ${text}${nested}`
  }).join('\n')
}

function block(node: Node): string {
  if (!(node instanceof Element)) return node.nodeType === 3 ? inline(node).trim() : ''
  const tag = node.tagName
  if (/^H[1-6]$/u.test(tag)) return `${'#'.repeat(Number(tag[1]))} ${Array.from(node.childNodes, inline).join('').trim()}`
  switch (tag) {
    case 'P': return Array.from(node.childNodes, inline).join('').trim()
    case 'UL': case 'OL': return list(node, 0)
    case 'BLOCKQUOTE': return Array.from(node.childNodes, block).filter((b) => b !== '').join('\n\n').split('\n').map((l) => `> ${l}`.trimEnd()).join('\n')
    case 'PRE': return `\`\`\`\n${(node.textContent ?? '').replace(/\n$/u, '')}\n\`\`\``
    case 'HR': return '---'
    case 'TABLE': return table(node)
    default: return Array.from(node.childNodes, block).filter((b) => b !== '').join('\n\n')
  }
}

/** The document as Markdown (headings, emphasis, links, lists, quotes, code, tables). */
export function docToMarkdown(html: string): string {
  const body = new DOMParser().parseFromString(`<!doctype html><body>${html}`, 'text/html').body
  return `${Array.from(body.childNodes, block).filter((b) => b !== '').join('\n\n')}\n`
}

/** A safe file name for a downloaded document. */
export function docFileName(title: string, extension: 'md' | 'html'): string {
  const base = title.replace(/[^\p{L}\p{N}._ -]+/gu, '-').replace(/\s+/gu, ' ').trim().slice(0, 80)
  return `${base === '' ? 'document' : base}.${extension}`
}
