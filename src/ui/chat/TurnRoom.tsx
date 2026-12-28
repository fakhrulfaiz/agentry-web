'use client'

/**
 * Room under the newest turn, so that a message just sent stands near the top of the chat and its reply grows into the
 * space below, instead of both sitting at the bottom. The room shrinks as the reply grows and is gone once that fills the
 * screen; from then on the chat follows the end as before. Put it last in the message list.
 */
import { useChatLayoutContext } from '@astryxdesign/core/Chat'
import { useEffect, useRef } from 'react'

/** What stays free above the message. */
const ABOVE = 20

/** @param at - counts the messages sent while this chat is open; 0 leaves no room (an old chat opens at its end). */
export function TurnRoom({ at }: { at: number }): React.JSX.Element {
  const layout = useChatLayoutContext()
  const room = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const scroller = layout?.scrollContainerRef.current
    const el = room.current
    const list = el?.parentElement
    if (!scroller || !el || !list || at === 0 || typeof ResizeObserver === 'undefined') return
    let shown = -1
    // Its row can come a moment after it was sent.
    let newest: Element | undefined = [...list.querySelectorAll('[data-user-message]')].at(-1)
    const until = Date.now() + 3_000
    const toEnd = () => { scroller.scrollTop = scroller.scrollHeight }
    const fit = () => {
      const message = [...list.querySelectorAll('[data-user-message]')].at(-1)
      if (!message) return
      // Everything below the room: the list's own end and the message box, which stands over the chat's end.
      const below = scroller.scrollHeight - scroller.scrollTop - (el.getBoundingClientRect().bottom - scroller.getBoundingClientRect().top)
      const turn = el.getBoundingClientRect().top - message.getBoundingClientRect().top
      const height = Math.max(0, Math.floor(scroller.clientHeight - below - turn - ABOVE))
      const isNew = message !== newest && Date.now() < until
      newest = message
      if (Math.abs(height - shown) >= 2) {
        shown = height
        el.style.height = `${String(height)}px`
      }
      if (isNew) toEnd()
    }
    const observer = new ResizeObserver(fit)
    observer.observe(scroller)
    observer.observe(list)
    const rows = new MutationObserver(fit)
    rows.observe(list, { childList: true })
    fit()
    // At once, not smoothly: the layout follows new text again only from the very end.
    const frame = requestAnimationFrame(() => {
      fit()
      toEnd()
    })
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      rows.disconnect()
    }
  }, [at, layout])
  return <div ref={room} aria-hidden="true" data-testid="turn-room" />
}
