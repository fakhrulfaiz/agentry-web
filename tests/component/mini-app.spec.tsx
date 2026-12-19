// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { standaloneHtml } from '@/chat/deck'
import { replacedApps } from '@/chat/mini-app'
import type { MessageView } from '@/chat/reducer'
import { Message } from '@/ui/chat/Message'
import { ReplacedApps } from '@/ui/chat/AppCard'
import { AppFrame } from '@/ui/shared/AppFrame'

afterEach(cleanup)

const call = (id: string, over: Partial<Extract<MessageView, { kind: 'tool' }>> = {}): MessageView => ({
  kind: 'tool', id, callId: `c_${id}`, name: 'show_app', status: 'done',
  args: { title: 'Tip calc', html: '<p>hi</p>' },
  output: JSON.stringify({ app_id: 'app_aaaaaaaaaaaa', title: 'Tip calc' }),
  ...over,
})
const noAnswer = async () => undefined

describe('mini app card', () => {
  it('runs the app in a locked frame: scripts only, never the same origin', () => {
    render(<Message view={call('a')} answer={noAnswer} />)
    const frame = screen.getByTitle('Tip calc')
    expect(frame.tagName).toBe('IFRAME')
    expect(frame.getAttribute('sandbox')).toBe('allow-scripts')
    expect(frame.getAttribute('sandbox')).not.toContain('allow-same-origin')
    expect(frame.getAttribute('src')).toBe('/app-frame.html')
    expect(screen.getByRole('button', { name: 'Full screen' })).toBeInTheDocument()
  })

  it('sends the app only to its own frame, and ignores messages from any other window', () => {
    render(<Message view={call('a')} answer={noAnswer} />)
    const frame = screen.getByTitle('Tip calc') as HTMLIFrameElement
    const post = vi.spyOn(frame.contentWindow!, 'postMessage')
    // Another window says "ready": nothing is sent.
    fireEvent(window, new MessageEvent('message', { data: { type: 'ready' }, source: window }))
    expect(post).not.toHaveBeenCalled()
    // Its own frame says "ready": the HTML goes to that frame only.
    fireEvent(window, new MessageEvent('message', { data: { type: 'ready' }, source: frame.contentWindow }))
    expect(post).toHaveBeenCalledTimes(1)
    expect(post.mock.calls[0]![0]).toMatchObject({ type: 'render', html: '<p>hi</p>' })
  })

  it('collapses an older version to one line when a later call has the same app id', () => {
    const views = [call('a'), call('b', { args: { title: 'Tip calc', html: '<p>v2</p>', app_id: 'app_aaaaaaaaaaaa' } })]
    const replaced = replacedApps(views)
    expect([...replaced]).toEqual(['a'])
    render(
      <ReplacedApps.Provider value={replaced}>
        {views.map((v) => <Message key={v.id} view={v} answer={noAnswer} />)}
      </ReplacedApps.Provider>,
    )
    expect(screen.getByText(/Replaced by a newer version below/)).toBeInTheDocument()
    expect(screen.getAllByTitle('Tip calc')).toHaveLength(1)
  })

  it('says it is building while the arguments stream, and shows the normal tool card for bad HTML', () => {
    const { unmount } = render(<Message view={call('a', { status: 'running', output: undefined, args: '{"title":"Tip calc","html":"<p>' })} answer={noAnswer} />)
    expect(screen.getByTestId('app-building')).toHaveTextContent('Building Tip calc…')
    unmount()
    render(<Message view={call('b', { args: { title: 'x' } })} answer={noAnswer} />)
    expect(screen.queryByTestId('app-card')).toBeNull()
    expect(screen.getByText('show_app')).toBeInTheDocument()
  })
})

describe('slides and live frames', () => {
  it('saves a deck as a file that holds the slides and the slide runtime', () => {
    const file = standaloneHtml({ kind: 'slides', html: '<section class="slide">One</section>' })
    expect(file).toMatch(/^<!doctype html>/)
    expect(file).toContain('<section class="slide">One</section>')
    expect(file).toContain("querySelectorAll('section.slide')")
    expect(standaloneHtml({ kind: 'page', html: '<p>hi</p>' })).toBe('<p>hi</p>')
  })

  it('opens a live frame once, then sends only the new text', () => {
    const { rerender } = render(<AppFrame title="Deck" kind="slides" live html="<section>" />)
    const frame = screen.getByTitle('Deck') as HTMLIFrameElement
    const post = vi.spyOn(frame.contentWindow!, 'postMessage')
    fireEvent(window, new MessageEvent('message', { data: { type: 'ready' }, source: frame.contentWindow }))
    rerender(<AppFrame title="Deck" kind="slides" live html="<section>a</section>" />)
    expect(screen.getByTitle('Deck')).toBe(frame)
    expect(post.mock.calls.map((c) => { const m = c[0] as { type: string; text?: string }; return [m.type, m.text] })).toEqual([['open', undefined], ['chunk', '<section>'], ['chunk', 'a</section>']])
  })
})
