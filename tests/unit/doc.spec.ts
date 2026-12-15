// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { canvasGroups } from '@/chat/canvas'
import { blankDoc, docFileName, docStandalone, docToMarkdown } from '@/chat/doc'
import { editedAppOf, miniAppOf } from '@/chat/mini-app'
import type { MessageView } from '@/chat/reducer'

describe('docToMarkdown', () => {
  it('writes headings, emphasis, links, lists, quotes, code and tables', () => {
    const html = '<h1>Plan</h1><p>A <strong>bold</strong> and <em>soft</em> <a href="https://x.dev">link</a>.</p><ul><li>one</li><li>two<ul><li>deep</li></ul></li></ul><ol><li>a</li><li>b</li></ol><blockquote><p>quoted</p></blockquote><pre><code>let x = 1</code></pre><table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table><hr>'
    expect(docToMarkdown(html)).toBe([
      '# Plan',
      'A **bold** and *soft* [link](https://x.dev).',
      '- one\n- two\n  - deep',
      '1. a\n2. b',
      '> quoted',
      '```\nlet x = 1\n```',
      '| A | B |\n| --- | --- |\n| 1 | 2 |',
      '---',
    ].join('\n\n') + '\n')
  })

  it('is empty for a blank document', () => {
    expect(docToMarkdown(blankDoc())).toBe('\n')
  })
})

describe('docStandalone', () => {
  it('is a whole page with the escaped title and the text', () => {
    const page = docStandalone('<p>Hi</p>', 'A <b> & C')
    expect(page).toContain('<!doctype html>')
    expect(page).toContain('<title>A &lt;b&gt; &amp; C</title>')
    expect(page).toContain('<body><p>Hi</p></body>')
  })

  it('names a file from the title', () => {
    expect(docFileName('Q4 / plan?', 'md')).toBe('Q4 - plan-.md')
    expect(docFileName('', 'html')).toBe('document.html')
  })
})

describe('docs in the canvas', () => {
  type Tool = Extract<MessageView, { kind: 'tool' }>
  const tool = (callId: string, name: string, args: object, output?: object): Tool => ({ kind: 'tool', id: callId, callId, name, status: 'done', args, ...(output ? { output: JSON.stringify(output) } : {}) })

  it('reads kind doc from a show_app call', () => {
    const view = tool('c1', 'show_app', { title: 'Plan', kind: 'doc', html: '<p>x</p>' }, { app_id: 'app_1' }) 
    expect(miniAppOf(view)).toMatchObject({ kind: 'doc', appId: 'app_1' })
  })

  it('counts a finished edit_app call as a new version of its app', () => {
    const items = [
      tool('c1', 'show_app', { title: 'Plan', kind: 'doc', html: '<p>long intro</p>' }, { app_id: 'app_1', kind: 'doc' }),
      tool('c2', 'edit_app', { app_id: 'app_1', find: 'long ', replace: '' }, { app_id: 'app_1', title: 'Plan', kind: 'doc', html: '<p>intro</p>' }),
    ]
    const groups = canvasGroups(items, [])
    expect(groups).toHaveLength(1)
    expect(groups[0]!.versions.map((v) => [v.callId, v.html])).toEqual([['c1', '<p>long intro</p>'], ['c2', '<p>intro</p>']])
  })

  it('ignores an edit_app call that failed or has no result yet', () => {
    expect(editedAppOf({ ...tool('c2', 'edit_app', {}), status: 'running' })).toBeNull()
    expect(editedAppOf({ ...tool('c2', 'edit_app', {}, { app_id: 'a', html: '<p>x</p>' }), status: 'failed' })).toBeNull()
    expect(canvasGroups([tool('c2', 'edit_app', {})], [])).toEqual([])
  })
})
