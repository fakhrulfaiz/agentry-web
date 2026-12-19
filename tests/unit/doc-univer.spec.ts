// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { htmlToUniverDoc, univerDocToHtml } from '@/chat/doc-univer'

const back = (html: string) => univerDocToHtml(htmlToUniverDoc(html))

describe('a document through Univer and back', () => {
  it.each([
    ['headings', '<h1>Guide</h1><h2>Part</h2><h3>Small</h3><h4>Smaller</h4><p>Text</p>'],
    ['marks', '<p>a <strong>bold</strong> <em>italic</em> <u>under</u> <s>gone</s> <code>x &lt; 1</code></p>'],
    ['a link', '<p>see <a href="https://example.com/a?b=1">this page</a> now</p>'],
    ['nested lists', '<ul><li><p>one</p></li><li><p>two</p><ol><li><p>nested</p></li></ol></li></ul><ol><li><p>first</p></li></ol>'],
    ['a table', '<table><tbody><tr><th><p>Item</p></th><th><p>Cost</p></th></tr><tr><td><p>Tea</p></td><td><p>3</p></td></tr></tbody></table><p>after</p>'],
    ['a quote with a list', '<blockquote><p>said</p><ul><li><p>point</p></li></ul></blockquote>'],
    ['code lines', '<pre><code>const a = 1\n\n  const b = 2</code></pre>'],
    ['a rule and empty lines', '<p>a</p><hr><p></p><p>b</p>'],
    ['alignment, colour and size', '<p style="text-align: center"><span style="color: rgb(255, 0, 0); font-size: 18pt">big</span><sup>2</sup></p>'],
  ])('keeps %s', (_name, html) => {
    expect(back(html)).toBe(html)
  })

  it('drops a script address from a link and keeps its text', () => {
    expect(back('<p><a href="javascript:alert(1)">x</a></p>')).toBe('<p>x</p>')
  })

  it('does not store the colour of ordinary typed text', () => {
    expect(univerDocToHtml({ body: { dataStream: 'hi\r\n', paragraphs: [{ startIndex: 2 }], textRuns: [{ st: 0, ed: 2, ts: { cl: { rgb: 'rgb(27, 28, 31)' } } }] } })).toBe('<p>hi</p>')
  })

  it('gives an empty document one paragraph', () => {
    expect(back('')).toBe('<p></p>')
  })
})
