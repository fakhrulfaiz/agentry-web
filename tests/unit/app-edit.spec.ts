// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { applyTextEdits, editableSource, textNodeCount } from '@/chat/app-edit'

describe('app text edits', () => {
  it('numbers text in document order, skipping whitespace, scripts and styles', () => {
    const html = '<style>p{color:red}</style>\n<section class="slide"><h1>Title</h1>\n<p>One <b>two</b></p><script>var s = "text"</script></section>'
    expect(textNodeCount(html)).toBe(3)
    expect(applyTextEdits(html, [{ index: 0, text: 'New' }, { index: 2, text: 'deux' }])).toBe(
      '<style>p{color:red}</style>\n<section class="slide"><h1>New</h1>\n<p>One <b>deux</b></p><script>var s = "text"</script></section>',
    )
  })

  it('saves typed markup and ampersands as text, never as elements', () => {
    const out = applyTextEdits('<p>Hi</p>', [{ index: 0, text: '<img src=x onerror=alert(1)> & <b>bold</b>' }])
    expect(out).toBe('<p>&lt;img src=x onerror=alert(1)&gt; &amp; &lt;b&gt;bold&lt;/b&gt;</p>')
    const again = document.createElement('div')
    again.innerHTML = out
    expect(again.querySelector('img,b')).toBeNull()
    expect(again.textContent).toBe('<img src=x onerror=alert(1)> & <b>bold</b>')
  })

  it('keeps a fragment a fragment and a whole document its doctype, style and script', () => {
    expect(applyTextEdits('<p>a</p><p>b</p>', [{ index: 1, text: 'c' }])).toBe('<p>a</p><p>c</p>')
    const doc = '<!doctype html><html><head><title>T</title><style>b{}</style></head><body><h1>A</h1><script>go()</script></body></html>'
    const out = applyTextEdits(doc, [{ index: 0, text: 'B' }])
    expect(out.startsWith('<!DOCTYPE html>')).toBe(true)
    expect(out).toContain('<title>T</title>')
    expect(out).toContain('<style>b{}</style>')
    expect(out).toContain('<h1>B</h1><script>go()</script>')
  })

  it('leaves the source alone with no changes, and removes scripts for the editing frame', () => {
    const html = '<p>Hi</p>'
    expect(applyTextEdits(html, [])).toBe(html)
    expect(editableSource('<p>Hi</p><script>x()</script>')).toBe('<p>Hi</p>')
    expect(editableSource('<!doctype html><html><head><script>a()</script></head><body><p>Hi</p></body></html>')).not.toContain('script')
  })
})
