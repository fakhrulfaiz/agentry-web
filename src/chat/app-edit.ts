/**
 * Editing the text of a slide or page by hand (the canvas's Edit). Text nodes are numbered in document order, skipping
 * whitespace-only ones and anything inside script, style, noscript, textarea or title; `public/app-frame.html` numbers
 * the frame's text the same way (keep the two in step). Browser only (needs `DOMParser`). Pure otherwise.
 */

const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'TITLE'])
const FULL_DOCUMENT = /^\s*(?:<!--[\s\S]*?-->\s*)*(?:<!doctype|<html)/i

export interface TextEdit {
  index: number
  text: string
}

interface Parsed {
  /** Where the text lives: a document's body, or the fragment itself. */
  root: Node
  doc?: Document
  fragment?: DocumentFragment
}

function parse(html: string): Parsed {
  if (FULL_DOCUMENT.test(html)) {
    const doc = new DOMParser().parseFromString(html, 'text/html')
    return { root: doc.body, doc }
  }
  // A template's content is inert: nothing runs and nothing loads while it is read.
  const template = document.createElement('template')
  template.innerHTML = html
  return { root: template.content, fragment: template.content }
}

function textNodes(root: Node): Text[] {
  const out: Text[] = []
  const walker = (root.ownerDocument ?? document).createTreeWalker(root, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    if (!/\S/.test(node.nodeValue ?? '')) continue
    let skipped = false
    for (let p = node.parentNode; p !== null && p !== root; p = p.parentNode) {
      if (SKIP.has(p.nodeName)) { skipped = true; break }
    }
    if (!skipped) out.push(node as Text)
  }
  return out
}

function serialize(parsed: Parsed): string {
  if (parsed.doc) {
    const t = parsed.doc.doctype
    const doctype = t === null ? '' : `<!DOCTYPE ${t.name}${t.publicId ? ` PUBLIC "${t.publicId}"` : ''}${t.systemId ? ` "${t.systemId}"` : ''}>`
    return doctype + parsed.doc.documentElement.outerHTML
  }
  const holder = document.createElement('div')
  holder.appendChild(parsed.fragment!.cloneNode(true))
  return holder.innerHTML
}

/** The source as the frame shows it for editing: no scripts, so only text the HTML itself holds can be edited. */
export function editableSource(html: string): string {
  const parsed = parse(html)
  const scope = parsed.doc ?? parsed.fragment!
  for (const script of Array.from(scope.querySelectorAll('script'))) script.remove()
  return serialize(parsed)
}

/** How many text nodes the source has (what the frame should report as editable). */
export function textNodeCount(html: string): number {
  return textNodes(parse(html).root).length
}

/**
 * `html` with the changed text nodes replaced. The text is set as text (`<`, `&` and pasted markup stay characters);
 * a fragment stays a fragment and a whole document keeps its doctype, `<style>` and `<script>`. An index with no
 * node is skipped; with no changes the source comes back untouched.
 */
export function applyTextEdits(html: string, changes: readonly TextEdit[]): string {
  if (changes.length === 0) return html
  const parsed = parse(html)
  const nodes = textNodes(parsed.root)
  for (const { index, text } of changes) {
    const node = nodes[index]
    if (node) node.nodeValue = text
  }
  return serialize(parsed)
}
