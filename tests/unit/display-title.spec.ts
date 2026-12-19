import { describe, expect, it } from 'vitest'
import { displayTitle } from '@/chat/display-title'
import { hiddenEditCards } from '@/chat/mini-app'
import type { MessageView } from '@/chat/reducer'

const sheet = '{"sheets":[{"name":"S","cells":{"B2":"later","A1":"Monthly Household Budget"}}]}'

describe('displayTitle', () => {
  it('shows an unrenamed sheet or document under its own first text', () => {
    expect(displayTitle('sheet', 'Untitled spreadsheet', sheet)).toBe('Monthly Household Budget')
    expect(displayTitle('doc', 'Untitled document', '<p></p><h1>Trip &amp; plan</h1>')).toBe('Trip & plan')
    expect(displayTitle('doc', 'Untitled document', `<p>${'x'.repeat(90)}</p>`)).toHaveLength(60)
  })
  it('keeps a real title, decoding entities, and the placeholder while there is no text', () => {
    expect(displayTitle('sheet', 'Budget', sheet)).toBe('Budget')
    expect(displayTitle('page', 'Marlow &amp; Rye', '<html/>')).toBe('Marlow & Rye')
    expect(displayTitle('sheet', 'Untitled spreadsheet', '{"sheets":[{"name":"S","cells":{}}]}')).toBe('Untitled spreadsheet')
  })
})

describe('hiddenEditCards', () => {
  const edit = (id: string, appId: string): MessageView => ({ kind: 'tool', id, callId: id, name: 'edit_cells', status: 'done', args: {}, output: JSON.stringify({ app_id: appId, title: 'T', kind: 'sheet', html: sheet }) })
  const show: MessageView = { kind: 'tool', id: 's', callId: 's', name: 'show_app', status: 'done', args: { title: 'T', kind: 'sheet', html: sheet }, output: '{"app_id":"a1"}' }
  const turns = (ids: string[], turn: string) => new Map(ids.map((i) => [i, turn]))
  it('keeps one card for each app and turn: the last edit', () => {
    expect([...hiddenEditCards([edit('e1', 'a1'), edit('e2', 'a1'), edit('e3', 'a2')], turns(['e1', 'e2', 'e3'], 't1'))]).toEqual(['e1'])
  })
  it('hides edits of an app the same turn showed with show_app, not another turn\'s', () => {
    const turnOf = new Map([['s', 't1'], ['e1', 't1'], ['e2', 't2']])
    expect([...hiddenEditCards([show, edit('e1', 'a1'), edit('e2', 'a1')], turnOf)]).toEqual(['e1'])
  })
})
