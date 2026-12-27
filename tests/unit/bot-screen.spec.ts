import { expect, it } from 'vitest'
import { usedScreen } from '@/chat/used-screen'
import type { MessageView } from '@/chat/reducer'
import { pickScreen, type BotScreenOption } from '@/ui/bots/bot-screen'

const call = (callId: string, name: string, args: unknown, status: 'done' | 'running' | 'failed' = 'done') => ({ kind: 'tool', id: callId, callId, name, args, status }) as MessageView

it('the screen a bot worked on is the one of its last call that went through', () => {
  const items = [
    call('a', 'mcp__desktop__screenshot', {}),
    call('b', 'mcp__computer__computer_read', '{"window":"win_1"}'),
    call('c', 'mcp__computer__computer_list', {}),
    call('d', 'mcp__computer__computer_click', { window: 'win_2' }, 'failed'),
    call('e', 'mcp__desktop__click', {}, 'running'),
  ]
  expect(usedScreen(items)).toEqual({ key: 'b', screen: { kind: 'window', window: 'win_1' } })
  expect(usedScreen(items.slice(0, 1))).toEqual({ key: 'a', screen: { kind: 'desktop' } })
  expect(usedScreen([])).toBeNull()
})

it('the newest choice counts, whoever made it; a window that is gone does not', () => {
  const options = [{ id: 'desktop' }, { id: 'win_1', window: {} }, { id: 'win_2', window: {} }] as BotScreenOption[]
  const pick = (...rest: [Parameters<typeof pickScreen>[1], Parameters<typeof pickScreen>[2]]) => { const { current, byPerson } = pickScreen(options, ...rest); return [current?.id, byPerson] }
  expect(pick(undefined, null)).toEqual(['desktop', false])
  expect(pick({ id: 'win_1', after: null }, null)).toEqual(['win_1', true])
  expect(pick({ id: 'win_1', after: null }, { key: 'k1', id: 'win_2' })).toEqual(['win_2', false])
  expect(pick({ id: 'desktop', after: 'k1' }, { key: 'k1', id: 'win_2' })).toEqual(['desktop', true])
  expect(pick({ id: 'win_gone', after: null }, null)).toEqual(['desktop', false])
})

it('a whole screen shows only when the person picks it', () => {
  const options = [{ id: 'all', window: { isScreen: true } }, { id: 'win_1', window: {} }] as BotScreenOption[]
  expect(pickScreen(options, undefined, null).current?.id).toBe('win_1')
  expect(pickScreen(options.slice(0, 1), undefined, null).current).toBeUndefined()
  expect(pickScreen(options, { id: 'all', after: null }, null).current?.id).toBe('all')
})
