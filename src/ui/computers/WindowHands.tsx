'use client'

/**
 * The person's mouse, keyboard and fingers over the live picture `canvas`, for the window they control. A finger works
 * as on any page: a tap clicks, a drag scrolls, a long press is the right button, two fingers zoom the picture.
 */
import * as stylex from '@stylexjs/stylex'
import { type RefObject, useEffect, useRef } from 'react'
import { held, type Place, pressed, type WindowControl } from '@/computers/window-control'

/** Esc held this long gives control back. */
const BACK_MS = 2_000
/** About one turn of a mouse wheel, and the same for a finger. */
const TURN = 100
const FINGER_TURN = 30
/** At most about 60 moves a second, also on a fast screen. */
const MOVE_MS = 15
/** The computer lets a button go when it hears nothing for 3 seconds. */
const STILL_DOWN_MS = 1_000
const LONG_PRESS_MS = 500
/** A finger that moved this far drags; before that it is a tap. */
const DRAG_PX = 10

const styles = stylex.create({
  field: {
    position: 'absolute', inset: 0, inlineSize: '100%', blockSize: '100%', padding: 0, margin: 0, borderWidth: 0, outline: 'none', resize: 'none',
    // 16px: a smaller field makes an iPhone zoom in when it is touched.
    fontSize: 16, color: 'transparent', caretColor: 'transparent', backgroundColor: 'transparent', cursor: 'default', userSelect: 'none', touchAction: 'pinch-zoom',
  },
})

/** Where a point of the page is in the picture shown inside `canvas`, or `undefined` beside it. */
export function placeIn(canvas: HTMLCanvasElement, point: { clientX: number; clientY: number }): Place | undefined {
  const { width: w, height: h } = canvas
  const box = canvas.getBoundingClientRect()
  const scale = Math.min(box.width / w, box.height / h)
  const x = (point.clientX - box.x - (box.width - w * scale) / 2) / (w * scale)
  const y = (point.clientY - box.y - (box.height - h * scale) / 2) / (h * scale)
  return x >= 0 && x <= 1 && y >= 0 && y <= 1 ? { x, y, w, h } : undefined
}

export function WindowHands({ control, canvas, field, hasKeyboard, onBack }: {
  control: WindowControl
  canvas: RefObject<HTMLCanvasElement | null>
  /** The field that takes the keys; a phone's keyboard opens when it gets the focus. */
  field: RefObject<HTMLTextAreaElement | null>
  /** Off on a phone until its keyboard is asked for, or every tap would open it. */
  hasKeyboard: boolean
  onBack: () => void
}) {
  const back = useRef(onBack)
  useEffect(() => { back.current = onBack })

  useEffect(() => {
    const el = field.current!
    el.focus({ preventScroll: true })
    const over = new AbortController()
    const at = (e: { clientX: number; clientY: number }) => placeIn(canvas.current!, e)
    const on = <K extends keyof HTMLElementEventMap>(name: K, run: (e: HTMLElementEventMap[K]) => void) => el.addEventListener(name, run, { signal: over.signal, passive: false })

    // Moves may be left out when there are many; clicks and keys never are.
    let moved: PointerEvent | undefined
    let latest: PointerEvent | undefined
    let turned = { x: 0, y: 0 }
    let wheel: { clientX: number; clientY: number; m: string[] } | undefined
    let frame = 0
    let sentAt = 0
    let down: ReturnType<typeof setInterval> | undefined
    const flush = () => {
      sentAt = performance.now()
      const place = moved && at(moved)
      if (place) control.send({ k: 'move', ...place })
      moved = undefined
      const [dx = 0, dy = 0] = [turned.x, turned.y].map((n) => Math.max(-20, Math.min(20, Math.trunc(n / TURN))))
      const under = wheel && at(wheel)
      if (wheel && under && (dx !== 0 || dy !== 0)) {
        turned = { x: turned.x - dx * TURN, y: turned.y - dy * TURN }
        control.send({ k: 'wheel', dx, dy, m: wheel.m, ...under })
      }
    }
    const soon = () => {
      frame ||= requestAnimationFrame(() => {
        frame = 0
        if (performance.now() - sentAt < MOVE_MS) soon()
        else flush()
      })
    }

    let finger: { id: number; x: number; y: number; startX: number; startY: number; is: 'tap' | 'drag' | 'done'; long: ReturnType<typeof setTimeout> } | undefined
    const click = (e: { clientX: number; clientY: number }, b: number) => {
      const place = at(e)
      if (!place) return
      control.send({ k: 'down', b, m: [], ...place })
      control.send({ k: 'up', ...place })
    }
    const lift = () => { clearTimeout(finger?.long); finger = undefined }

    on('pointerdown', (e) => {
      if (e.pointerType === 'touch') {
        // A second finger: the browser zooms, and nothing is clicked.
        if (finger) return lift()
        const { clientX, clientY } = e
        finger = {
          id: e.pointerId, x: clientX, y: clientY, startX: clientX, startY: clientY, is: 'tap',
          long: setTimeout(() => { if (finger?.is === 'tap') { finger.is = 'done'; click({ clientX, clientY }, 2) } }, LONG_PRESS_MS),
        }
        return
      }
      e.preventDefault()
      el.focus({ preventScroll: true })
      const place = at(e)
      if (!place) return
      el.setPointerCapture(e.pointerId)
      moved = undefined
      latest = e
      clearInterval(down)
      down = setInterval(() => { moved = latest; flush() }, STILL_DOWN_MS)
      control.send({ k: 'down', b: e.button, m: held(e), ...place })
    })
    on('pointermove', (e) => {
      if (e.pointerType !== 'touch') {
        moved = latest = e
        return soon()
      }
      if (finger?.id !== e.pointerId || finger.is === 'done') return
      if (finger.is === 'tap' && Math.hypot(e.clientX - finger.startX, e.clientY - finger.startY) < DRAG_PX) return
      finger.is = 'drag'
      clearTimeout(finger.long)
      turned = { x: turned.x + ((finger.x - e.clientX) * TURN) / FINGER_TURN, y: turned.y + ((finger.y - e.clientY) * TURN) / FINGER_TURN }
      wheel = { clientX: finger.startX, clientY: finger.startY, m: [] }
      finger.x = e.clientX
      finger.y = e.clientY
      soon()
    })
    const up = (e: PointerEvent) => {
      if (e.pointerType === 'touch') {
        if (finger?.id === e.pointerId) {
          if (finger.is === 'tap' && e.type === 'pointerup') click(e, 0)
          lift()
        }
        return
      }
      clearInterval(down)
      if (frame) {
        cancelAnimationFrame(frame)
        frame = 0
        flush()
      }
      control.send({ k: 'up', ...(at(e) ?? { x: 0, y: 0, w: 1, h: 1 }) })
    }
    on('pointerup', up)
    on('pointercancel', up)
    on('contextmenu', (e) => e.preventDefault())
    on('wheel', (e) => {
      e.preventDefault()
      const unit = e.deltaMode === 1 ? TURN / 3 : e.deltaMode === 2 ? TURN * 3 : 1
      turned = { x: turned.x + e.deltaX * unit, y: turned.y + e.deltaY * unit }
      wheel = { clientX: e.clientX, clientY: e.clientY, m: held(e) }
      soon()
    })

    let escape: ReturnType<typeof setTimeout> | undefined
    on('keydown', (e) => {
      // An accent, or Chinese: the letters come together, when they are done.
      if (e.isComposing || e.key === 'Process' || e.key === 'Dead') return
      // The keys are for that computer, not for this app's own shortcuts.
      e.stopPropagation()
      if (e.key === 'Escape' && held(e).length === 0) {
        e.preventDefault()
        if (!e.repeat) escape = setTimeout(() => { escape = undefined; back.current() }, BACK_MS)
        return
      }
      const event = pressed(e)
      if (!event) return
      e.preventDefault()
      control.send(event)
    })
    on('keyup', (e) => {
      if (e.key !== 'Escape' || escape === undefined) return
      clearTimeout(escape)
      escape = undefined
      control.send({ k: 'key', key: 'Escape' })
    })
    // What the keys above did not take: composed letters, pasted text, and the keyboard of a phone.
    const typed = () => {
      const text = el.value.replace(/\s*\n\s*/g, ' ').slice(0, 500)
      el.value = ''
      if (text) control.send({ k: 'text', text })
    }
    on('compositionend', () => { setTimeout(typed, 0) })
    on('input', (e) => { if (!(e as InputEvent).isComposing) typed() })
    return () => {
      over.abort()
      lift()
      clearTimeout(escape)
      clearInterval(down)
      cancelAnimationFrame(frame)
    }
  }, [control, canvas, field])

  return (
    <textarea
      ref={field}
      aria-label="Your mouse and keyboard go to the window on that computer. Hold Escape to give them back."
      inputMode={hasKeyboard ? 'text' : 'none'}
      autoCapitalize="off"
      autoComplete="off"
      autoCorrect="off"
      spellCheck={false}
      {...stylex.props(styles.field)}
    />
  )
}
