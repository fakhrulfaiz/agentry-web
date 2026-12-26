'use client'

/**
 * Whether a phone's message box is open. It is one line until it is used: touching it opens it, and touching anything else,
 * or putting the keyboard away, closes it. What opens over the page from the box (a menu, a sheet) and
 * a new chat's choices under it belong to it.
 */
import { useEffect, useState, type RefObject } from 'react'

const LAYER = '[popover], dialog, [role="dialog"], [role="listbox"], [role="menu"], [data-testid="composer-context"]'
/** A tap on one of the box's own buttons takes the focus from the text first; the tap itself comes within this time. */
const SETTLE_MS = 300

/** @param holds - the box has something in it (text, a file, a recording), so it stays open. */
export function usePhoneBox(box: RefObject<HTMLElement | null>, isOn: boolean, holds: boolean): { isOpen: boolean; close(): void } {
  const [isUsed, setUsed] = useState(false)
  useEffect(() => {
    const node = box.current
    if (!isOn || node === null) return
    // Judged when the finger comes down: opening moves things, so the click that follows can land beside the box.
    let wasOurs = false
    let wasText = false
    let lastTapAt = 0
    let timer: ReturnType<typeof setTimeout> | undefined
    const isOurs = (target: Node | null) => target !== null && (node.contains(target) || (target instanceof Element && target.closest(LAYER) !== null))
    // The page can come with the cursor in the box (it was a computer's page for a moment): take it out, so the keyboard waits for a tap.
    if (node.contains(document.activeElement)) (document.activeElement as HTMLElement).blur()
    const onDown = (event: Event) => {
      const target = event.target as Element
      wasOurs = isOurs(target)
      wasText = node.contains(target) && target.closest('button') === null
      lastTapAt = performance.now()
    }
    // A click, not a touch: scrolling the conversation while writing keeps the box open.
    const onClick = (event: Event) => {
      const byFinger = performance.now() - lastTapAt < 1000
      if (byFinger && wasText) setUsed(true)
      else if (!(byFinger ? wasOurs : isOurs(event.target as Node))) setUsed(false)
    }
    const onFocusIn = (event: FocusEvent) => { if ((event.target as Element).matches('[contenteditable="true"], textarea')) setUsed(true) }
    const onFocusOut = () => {
      clearTimeout(timer)
      timer = setTimeout(() => {
        if (isOurs(document.activeElement) || (wasOurs && performance.now() - lastTapAt < SETTLE_MS * 2)) return
        setUsed(false)
      }, SETTLE_MS)
    }
    document.addEventListener('pointerdown', onDown, true)
    document.addEventListener('click', onClick, true)
    node.addEventListener('focusin', onFocusIn)
    node.addEventListener('focusout', onFocusOut)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('pointerdown', onDown, true)
      document.removeEventListener('click', onClick, true)
      node.removeEventListener('focusin', onFocusIn)
      node.removeEventListener('focusout', onFocusOut)
    }
  }, [box, isOn])
  return { isOpen: !isOn || isUsed || holds, close: () => setUsed(false) }
}
