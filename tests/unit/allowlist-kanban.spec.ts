import { describe, expect, it } from 'vitest'
import { isAllowed } from '@/server/allowlist'

const CARD = 'kb_0123456789abcdef0123456789abcdef'

describe('kanban allow-list', () => {
  it.each([
    ['GET', '/agents/kanban/cards'],
    ['POST', '/agents/kanban/cards'],
    ['GET', `/agents/kanban/cards/${CARD}`],
    ['POST', `/agents/kanban/cards/${CARD}`],
    ['DELETE', `/agents/kanban/cards/${CARD}`],
    ['POST', `/agents/kanban/cards/${CARD}/move`],
    ['POST', `/agents/kanban/cards/${CARD}/comments`],
    ['POST', `/agents/kanban/cards/${CARD}/send-back`],
    ['POST', '/agents/kanban/dispatch'],
  ])('allows %s %s', (method, path) => {
    expect(isAllowed(method, path)).toBe(true)
  })

  it.each([
    ['PUT', `/agents/kanban/cards/${CARD}`],
    ['GET', '/agents/kanban/dispatch'],
    ['GET', '/agents/kanban/cards/not_a_card'],
    ['POST', `/agents/kanban/cards/${CARD}/run`],
    ['GET', `/agents/kanban/cards/${CARD}/send-back`],
    ['GET', '/agents/kanban'],
  ])('refuses %s %s', (method, path) => {
    expect(isAllowed(method, path)).toBe(false)
  })
})
