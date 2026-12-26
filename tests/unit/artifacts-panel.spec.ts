import { describe, expect, it } from 'vitest'
import { artifactsFeed } from '@/artifacts/panel'

describe('artifactsFeed', () => {
  it('counts by kind and by project then chat', () => {
    const feed = artifactsFeed([
      { kind: 'docs', projectId: 'p1', chatId: 'c1', chatTitle: 'Plan' },
      { kind: 'docs', projectId: 'p1', chatId: 'c1', chatTitle: 'Plan' },
      { kind: 'sheets', projectId: null, chatId: 'c2', chatTitle: 'Costs' },
    ])
    expect(feed.total).toBe(3)
    expect(feed.kinds).toMatchObject({ all: 3, docs: 2, sheets: 1, slides: 0 })
    expect(feed.projects).toEqual([
      { id: 'p1', count: 2, chats: [{ id: 'c1', title: 'Plan', count: 2 }] },
      { id: null, count: 1, chats: [{ id: 'c2', title: 'Costs', count: 1 }] },
    ])
  })
})
