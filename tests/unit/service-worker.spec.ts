import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { describe, expect, it, vi } from 'vitest'

const source = readFileSync(new URL('../../public/sw.js', import.meta.url), 'utf8')

type Listener = (event: unknown) => void

/** `public/sw.js` itself, with a stand-in `self` and `fetch`. */
function worker(...answers: Array<Response | Error>) {
  const listeners = new Map<string, Listener>()
  const showNotification = vi.fn(async (_title: string, _options: Record<string, unknown>) => undefined)
  const openWindow = vi.fn(async (_link: string) => undefined)
  const fetch = vi.fn(async (_url: string, _init?: RequestInit) => {
    const answer = answers.shift()!
    if (answer instanceof Error) throw answer
    return answer
  })
  const self = {
    addEventListener: (type: string, listener: Listener) => listeners.set(type, listener),
    registration: { showNotification },
    clients: { matchAll: async () => [], openWindow },
    location: { origin: 'https://agentry.test' },
  }
  runInNewContext(source, { self, fetch, URL, AbortSignal })
  const fire = async (type: string, event: Record<string, unknown>) => {
    let work: Promise<unknown> | undefined
    listeners.get(type)!({ ...event, waitUntil: (promise: Promise<unknown>) => { work = promise } })
    await work
  }
  const click = (action: string) => fire('notificationclick', { action, notification: { title: 'Wren is waiting', tag: 'action:a1', data: { link: '/c/s1' }, close: vi.fn() } })
  return { fire, click, fetch, showNotification, openWindow }
}

const token = () => Response.json({ token: 't0ken' })

describe('the service worker', () => {
  it('shows the buttons of a message', async () => {
    const actions = [{ action: 'approve:a1', title: 'Approve' }]
    const sw = worker()
    await sw.fire('push', { data: { json: () => ({ title: 'Wren', actions }) } })
    expect(sw.showNotification.mock.calls[0]![1]).toMatchObject({ actions })
  })

  it('presses a button with the token, and says nothing more', async () => {
    const sw = worker(token(), Response.json({ done: true, message: 'Approved.' }))
    await sw.click('approve:a1')
    expect(sw.fetch.mock.calls.map(([url]) => url)).toEqual(['/api/auth/csrf-token', '/api/agentry/agents/notifications/press'])
    const [, init] = sw.fetch.mock.calls[1]!
    expect(init).toMatchObject({ method: 'POST', body: '{"value":"approve:a1"}', headers: { 'x-agentry-csrf': 't0ken' } })
    expect(sw.showNotification).not.toHaveBeenCalled()
    expect(sw.openWindow).not.toHaveBeenCalled()
  })

  it.each([
    ['already answered', [token(), Response.json({ done: false, message: 'That request is no longer waiting.' })], 'That request is no longer waiting.'],
    ['signed out', [Response.json({ error: 'signed_out' }, { status: 401 })], 'Sign in to Agentry first.'],
    ['no network', [new TypeError('offline')], 'Agentry could not be reached.'],
  ])('says once why it could not: %s', async (_name, answers, words) => {
    const sw = worker(...answers)
    await sw.click('approve:a1')
    expect(sw.showNotification).toHaveBeenCalledExactlyOnceWith('Wren is waiting', expect.objectContaining({ body: words, data: { link: '/c/s1' } }))
  })

  it('opens the chat on a tap', async () => {
    const sw = worker()
    await sw.click('')
    expect(sw.openWindow).toHaveBeenCalledWith('/c/s1')
    expect(sw.fetch).not.toHaveBeenCalled()
  })
})
