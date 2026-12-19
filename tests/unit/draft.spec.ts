import { describe, expect, it, vi } from 'vitest'
import { contentTitle, createDraftPromoter, docTitle, sheetTitle } from '@/artifacts/draft'

const deps = () => ({
  createSession: vi.fn(async () => ({ id: 's1' })),
  createSessionApp: vi.fn(async () => ({ app_id: 'a1' })),
  deleteSession: vi.fn(async () => undefined),
})

describe('draft titles', () => {
  it('takes the first heading or paragraph of a document, trimmed to 60 characters', () => {
    expect(docTitle('<p></p>')).toBeNull()
    expect(docTitle('<p></p><h1>Trip &amp; plan</h1><p>later</p>')).toBe('Trip & plan')
    expect(docTitle(`<p>${'x'.repeat(80)}</p>`)).toBe('x'.repeat(60))
  })
  it('takes the first cell with text of a sheet, skipping formulas', () => {
    expect(sheetTitle('{"sheets":[{"name":"S","cells":{}}]}')).toBeNull()
    expect(sheetTitle('{"sheets":[{"name":"S","cells":{"B2":"later","A1":"=1+1","B1":"Budget"}}]}')).toBe('Budget')
    expect(contentTitle('sheet', '{"sheets":[{"name":"S","cells":{"A1":42}}]}')).toBe('42')
  })
})

describe('createDraftPromoter', () => {
  const sheet = '{"sheets":[{"name":"S","cells":{"A1":"Budget"}}]}'
  it('makes the session, then the app with the content, named after the first text', async () => {
    const d = deps()
    const result = await createDraftPromoter(d).promote({ kind: 'sheet', content: sheet, sessionOptions: { model: 'm1' } })
    expect(result).toEqual({ sessionId: 's1', appId: 'a1' })
    expect(d.createSession).toHaveBeenCalledWith({ text: '', title: 'Budget', model: 'm1' })
    expect(d.createSessionApp).toHaveBeenCalledWith('s1', { title: 'Budget', kind: 'sheet', html: sheet })
    expect(d.createSession.mock.invocationCallOrder[0]).toBeLessThan(d.createSessionApp.mock.invocationCallOrder[0]!)
  })

  it('waits while there is no text and no message', async () => {
    const d = deps()
    expect(await createDraftPromoter(d).promote({ kind: 'doc', content: '<p></p>' })).toBeNull()
    expect(d.createSession).not.toHaveBeenCalled()
  })

  it('names the chat after the message, and the app Untitled only when the content has no text', async () => {
    const d = deps()
    await createDraftPromoter(d).promote({ kind: 'doc', content: '<p></p>', message: 'Write a letter\nto my landlord' })
    expect(d.createSession).toHaveBeenCalledWith(expect.objectContaining({ title: 'Write a letter' }))
    expect(d.createSessionApp).toHaveBeenCalledWith('s1', { title: 'Untitled document', kind: 'doc', html: '<p></p>' })
  })

  it('creates only one session however often it is asked', async () => {
    const d = deps()
    const p = createDraftPromoter(d)
    const [a, b] = await Promise.all([p.promote({ kind: 'sheet', content: sheet }), p.promote({ kind: 'sheet', content: sheet, message: 'hi' })])
    expect(a).toEqual(b)
    await p.promote({ kind: 'sheet', content: sheet })
    expect(d.createSession).toHaveBeenCalledTimes(1)
    expect(d.createSessionApp).toHaveBeenCalledTimes(1)
  })

  it('removes the empty chat when the app cannot be stored, and can try again', async () => {
    const d = deps()
    d.createSessionApp.mockRejectedValueOnce(new Error('boom'))
    const p = createDraftPromoter(d)
    await expect(p.promote({ kind: 'sheet', content: sheet })).rejects.toThrow('boom')
    expect(d.deleteSession).toHaveBeenCalledWith('s1')
    await expect(p.promote({ kind: 'sheet', content: sheet })).resolves.toEqual({ sessionId: 's1', appId: 'a1' })
  })
})
