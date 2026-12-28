import { expect, it } from 'vitest'
import { usedScreen } from '@/chat/used-screen'
import type { MessageView } from '@/chat/reducer'
import { pickScreen, screenForMessage, type BotScreenOption } from '@/ui/bots/bot-screen'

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
  const pick = (...rest: [Parameters<typeof pickScreen>[1], Parameters<typeof pickScreen>[2]]) => pickScreen(options, ...rest)?.id
  expect(pick(undefined, null)).toBe('desktop')
  expect(pick({ id: 'win_1', after: null }, null)).toBe('win_1')
  expect(pick({ id: 'win_1', after: null }, { key: 'k1', id: 'win_2' })).toBe('win_2')
  expect(pick({ id: 'desktop', after: 'k1' }, { key: 'k1', id: 'win_2' })).toBe('desktop')
  expect(pick({ id: 'win_gone', after: null }, null)).toBe('desktop')
})

it('a whole screen shows only when the person picks it', () => {
  const options = [{ id: 'all', window: { isScreen: true } }, { id: 'win_1', window: {} }] as BotScreenOption[]
  expect(pickScreen(options, undefined, null)?.id).toBe('win_1')
  expect(pickScreen(options.slice(0, 1), undefined, null)).toBeUndefined()
  expect(pickScreen(options, { id: 'all', after: null }, null)?.id).toBe('all')
})

it('the whole screen stays while the bot works in windows of that computer', () => {
  const [laptop, other] = [{ id: 'c1' }, { id: 'c2' }]
  const options = [{ id: 'desktop' }, { id: 'all', computer: laptop, window: { isScreen: true } }, { id: 'win_1', computer: laptop, window: {} }, { id: 'win_2', computer: other, window: {} }] as BotScreenOption[]
  const after = (id: string) => pickScreen(options, { id: 'all', after: null }, { key: 'k1', id })?.id
  expect(['win_1', 'win_closed', 'win_2', 'desktop'].map(after)).toEqual(['all', 'all', 'win_2', 'desktop'])
})

it('with the whole screen picked, the bot hears which computer, never the screen itself', () => {
  const computer = { name: 'Laptop' }
  const say = (window: object | undefined, id = 'win_1') => screenForMessage({ id, computer, window } as unknown as BotScreenOption)
  expect(say({ id: 'win_1', title: 'Whole screen', isScreen: true })).toEqual({ kind: 'computer', computer: 'Laptop' })
  expect(say({ id: 'win_1', title: 'Book1' })).toEqual({ kind: 'window', window: 'win_1', title: 'Book1', computer: 'Laptop' })
  expect(say(undefined, 'desktop')).toEqual({ kind: 'desktop' })
  expect(say(undefined, 'browser')).toBeUndefined()
})
