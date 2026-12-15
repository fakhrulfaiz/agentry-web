import { describe, expect, it } from 'vitest'
import { canvasGroups } from '@/chat/canvas'
import { parsePartialApp } from '@/chat/mini-app'
import { applyEvent, initialState, type ConversationState } from '@/chat/reducer'
import type { OAISessionEvent } from '@/api/types'

const delta = (offset: number, text: string): OAISessionEvent => ({ type: 'agent.session.tool_call.delta', event_id: `e${offset}`, session_id: 's1', call_id: 'c1', name: 'show_app', offset, delta: text })
const feed = (events: OAISessionEvent[], from: ConversationState = initialState('s1')) => events.reduce((s, event) => applyEvent(s, { event }), from)
const item = (callId: string, args: object): OAISessionEvent => ({
  type: 'agent.session.turn.item.added', event_id: `i_${callId}`, session_id: 's1', turn_id: 't1',
  item: { type: 'function_call', id: `item_${callId}`, call_id: callId, turn_id: 't1', name: 'show_app', arguments: JSON.stringify(args), status: 'in_progress' } as never,
})

describe('parsePartialApp', () => {
  it('returns the text before an escape that is cut off', () => {
    const head = '{"title":"Deck","kind":"slides","html":"<p>a'
    for (const tail of ['', '\\', '\\u', '\\u00', '\\ud83d', '\\ud83d\\ude']) expect(parsePartialApp(head + tail)).toEqual({ title: 'Deck', kind: 'slides', html: '<p>a' })
    expect(parsePartialApp(`${head}\\n\\"b\\u00e9`).html).toBe('<p>a\n"bé')
  })

  it('takes the small fields only once their strings are complete', () => {
    expect(parsePartialApp('{"title":"De')).toEqual({ html: '' })
    expect(parsePartialApp('{"title":"Deck","kind":"sli')).toEqual({ title: 'Deck', html: '' })
    expect(parsePartialApp('{"title":"a \\"kind\\": \\"page\\"","app_id":null,"html":"')).toEqual({ title: 'a "kind": "page"', html: '' })
  })
})

describe('live calls', () => {
  it('collects the text, and the saved call replaces it', () => {
    const s = feed([delta(0, '{"title":"Deck",'), delta(16, '"html":"<p>')])
    expect(s.liveCalls).toEqual([{ callId: 'c1', name: 'show_app', args: '{"title":"Deck","html":"<p>', broken: false }])
    expect(s.items).toEqual([])
    expect(feed([item('c1', { title: 'Deck', html: '<p>x</p>' })], s).liveCalls).toEqual([])
  })

  it('has nothing to preview when the start was missed', () => {
    const s = feed([delta(40, 'more'), delta(44, 'text')])
    expect(s.liveCalls).toEqual([{ callId: 'c1', name: 'show_app', args: '', broken: true }])
    expect(canvasGroups(s.items, s.liveCalls)[0]?.live).toEqual({ callId: 'c1', html: '' })
  })

  it('drops them when the turn ends', () => {
    for (const status of ['completed', 'failed', 'cancelled'] as const) {
      const s = feed([delta(0, '{'), { type: `agent.session.turn.${status}`, event_id: 't', session_id: 's1', turn_id: 't1', turn: { id: 't1', status } as never }])
      expect(s.liveCalls).toEqual([])
    }
  })
})

describe('canvasGroups', () => {
  it('groups the calls of one app id into versions, with the live one', () => {
    const s = feed([
      item('c2', { title: 'Deck', kind: 'slides', app_id: 'app_a', html: 'one' }),
      item('c3', { title: 'Deck 2', kind: 'slides', app_id: 'app_a', html: 'two' }),
      delta(0, '{"title":"Deck 3","app_id":"app_a","html":"thr'),
    ])
    expect(canvasGroups(s.items, s.liveCalls)).toEqual([
      { key: 'c2', appId: 'app_a', title: 'Deck 3', kind: 'slides', versions: [{ callId: 'c2', html: 'one' }, { callId: 'c3', html: 'two' }], live: { callId: 'c1', html: 'thr' } },
    ])
  })
})

describe('plainTitle', () => {
  it('turns the entities a model puts in a title back into text', () => {
    expect(parsePartialApp('{"title":"Ember &amp; Crumb &lt;3","html":""}').title).toBe('Ember & Crumb <3')
  })
})
