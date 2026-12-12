'use client'

/**
 * A live remote screen you can take control of. With a `streamUrl` and `isLive` it plays the screen's MJPEG
 * stream in an `<img>`; if the stream errors it falls back to a self-refreshing picture (`LiveImage`).
 * While `isControlling` it turns hover, clicks, drags, right clicks, the wheel, typing and paste (Ctrl/Cmd+V
 * sends the clipboard as text) into screen inputs (screen pixels) sent through `onInput` one at a time and in order.
 */
import * as stylex from '@stylexjs/stylex'
import { useEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent, type MouseEvent, type WheelEvent } from 'react'
import type { ScreenInput } from '@/api/types'
import { colorVars, radiusVars } from '@astryxdesign/core/theme/tokens.stylex'
import { LiveImage } from './LiveImage'

const styles = stylex.create({
  surface: { position: 'relative', inlineSize: '100%', borderRadius: radiusVars['--radius-element'], overflow: 'hidden', outline: 'none' },
  image: { display: 'block', inlineSize: '100%', blockSize: 'auto' },
  controlling: {
    cursor: 'default',
    boxShadow: `0 0 0 2px ${colorVars['--color-accent']}`,
    ':focus-visible': { boxShadow: `0 0 0 3px ${colorVars['--color-accent']}` },
  },
})

/** Keys with a name of their own in the screen's keyboard (xdotool), by `KeyboardEvent.key`. */
const NAMED: Record<string, string> = {
  Enter: 'Return', Backspace: 'BackSpace', Tab: 'Tab', Escape: 'Escape', Delete: 'Delete', Home: 'Home', End: 'End',
  PageUp: 'Prior', PageDown: 'Next', ArrowLeft: 'Left', ArrowRight: 'Right', ArrowUp: 'Up', ArrowDown: 'Down', ' ': 'space',
}

/** The input for a key press, or null for keys left to the page (modifiers alone, function keys we do not pass). */
export function keyInput(e: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'altKey' | 'metaKey' | 'shiftKey'>): ScreenInput | null {
  const chord = e.ctrlKey || e.altKey || e.metaKey
  const named = NAMED[e.key]
  if (!chord && e.key.length === 1) return { type: 'type', text: e.key }
  const base = named ?? (e.key.length === 1 ? e.key.toLowerCase() : null)
  if (base === null) return null
  const mods = [e.ctrlKey || e.metaKey ? 'ctrl' : '', e.altKey ? 'alt' : '', e.shiftKey && (named !== undefined || chord) ? 'shift' : ''].filter(Boolean)
  return { type: 'key', key: [...mods, base].join('+') }
}

/** Moves of the pointer past this many pixels turn a press into a drag. */
export const DRAG_PIXELS = 4
/** Pointer moves are sent at most this often. */
const MOVE_EVERY_MS = 60
/** Pasted text goes in pieces of at most this many characters. */
const PASTE_CHUNK = 1000

/** Splits pasted text into inputs of at most `size` characters. */
export function chunkText(text: string, size = PASTE_CHUNK): string[] {
  const chunks: string[] = []
  for (let i = 0; i < text.length; i += size) chunks.push(text.slice(i, i + size))
  return chunks
}

/** True once the pointer has left the press point by more than a click's wobble. */
export const isDrag = (from: { x: number; y: number }, to: { x: number; y: number }) =>
  Math.abs(to.x - from.x) > DRAG_PIXELS || Math.abs(to.y - from.y) > DRAG_PIXELS

export function RemoteScreen({ url, streamUrl, isLive = false, alt, width, height, isControlling, onInput, label, waitingText, failedText }: {
  /** The still picture's address (also the fallback when the stream fails). */
  url: string
  /** The live MJPEG stream; used while `isLive`. */
  streamUrl?: string
  /** Play the stream; false shows refreshing pictures only. */
  isLive?: boolean
  alt: string
  /** The screen's size in pixels (what input coordinates are measured in). */
  width: number
  height: number
  isControlling: boolean
  onInput(input: ScreenInput): Promise<void>
  /** Accessible name of the surface while controlled, e.g. "Wren’s screen, you are in control". */
  label: string
  waitingText: string
  failedText: string
}) {
  const surface = useRef<HTMLDivElement>(null)
  const queue = useRef<Promise<void>>(Promise.resolve())
  const typed = useRef('')
  const flushTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const [streamFailed, setStreamFailed] = useState(false)
  const press = useRef<{ x: number; y: number; dragging: boolean } | null>(null)
  const lastMove = useRef(0)
  const moveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const send = (input: ScreenInput) => {
    queue.current = queue.current.then(() => onInput(input)).catch(() => undefined)
  }
  // Letters typed quickly go as one text input instead of one request each.
  const flushTyped = () => {
    if (flushTimer.current !== undefined) clearTimeout(flushTimer.current)
    flushTimer.current = undefined
    if (typed.current) { send({ type: 'type', text: typed.current }); typed.current = '' }
  }
  useEffect(() => () => {
    if (flushTimer.current !== undefined) clearTimeout(flushTimer.current)
    if (moveTimer.current !== undefined) clearTimeout(moveTimer.current)
  }, [])
  useEffect(() => { if (isControlling) surface.current?.focus() }, [isControlling])
  useEffect(() => { press.current = null }, [isControlling])
  // A new stream address gets another try.
  useEffect(() => { setStreamFailed(false) }, [streamUrl])

  const point = (e: MouseEvent | WheelEvent): { x: number; y: number } | null => {
    const img = surface.current?.querySelector('img')
    if (!img) return null
    const r = img.getBoundingClientRect()
    if (r.width === 0 || r.height === 0) return null
    const x = Math.floor(((e.clientX - r.left) / r.width) * width)
    const y = Math.floor(((e.clientY - r.top) / r.height) * height)
    return x >= 0 && y >= 0 && x < width && y < height ? { x, y } : null
  }

  const onMouseDown = (e: MouseEvent) => {
    if (!isControlling || e.button !== 0) return
    const p = point(e)
    if (p) press.current = { ...p, dragging: false }
  }
  const onMouseMove = (e: MouseEvent) => {
    if (!isControlling) return
    const p = point(e)
    if (!p) return
    const held = press.current
    if (held !== null && !held.dragging) {
      if (!isDrag(held, p)) return
      held.dragging = true
      flushTyped()
      send({ type: 'down', x: held.x, y: held.y, button: 1 })
    }
    // Throttled: at most one move every MOVE_EVERY_MS, the last position always lands.
    const wait = MOVE_EVERY_MS - (Date.now() - lastMove.current)
    const go = () => { lastMove.current = Date.now(); moveTimer.current = undefined; send({ type: 'move', ...p }) }
    if (moveTimer.current !== undefined) clearTimeout(moveTimer.current)
    if (wait <= 0) go()
    else moveTimer.current = setTimeout(go, wait)
  }
  const onMouseUp = (e: MouseEvent) => {
    if (!isControlling || e.button !== 0) return
    const held = press.current
    press.current = null
    const p = point(e) ?? held
    if (held === null || p === null) return
    flushTyped()
    if (moveTimer.current !== undefined) { clearTimeout(moveTimer.current); moveTimer.current = undefined }
    if (held.dragging) send({ type: 'up', x: p.x, y: p.y, button: 1 })
    else send({ type: 'click', x: p.x, y: p.y })
  }
  const onMouseLeave = () => {
    if (moveTimer.current !== undefined) { clearTimeout(moveTimer.current); moveTimer.current = undefined }
    // Leaving mid-drag lets go where the press started being dragged, so nothing stays held on the screen.
    const held = press.current
    press.current = null
    if (held?.dragging) send({ type: 'up', x: held.x, y: held.y, button: 1 })
  }
  const onContextMenu = (e: MouseEvent) => {
    if (!isControlling) return
    e.preventDefault()
    const p = point(e)
    if (p) { flushTyped(); send({ type: 'click', ...p, button: 3 }) }
  }
  const onWheel = (e: WheelEvent) => {
    if (!isControlling) return
    const p = point(e)
    const steps = Math.max(1, Math.min(5, Math.round(Math.abs(e.deltaY) / 100)))
    if (p && e.deltaY !== 0) send({ type: 'scroll', ...p, dy: e.deltaY > 0 ? steps : -steps })
  }
  const onKeyDown = (e: KeyboardEvent) => {
    if (!isControlling) return
    // Ctrl/Cmd+V is left to the browser so the paste event carries the clipboard text.
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'v') return
    const input = keyInput(e)
    if (input === null) return
    e.preventDefault()
    if (input.type === 'type') {
      typed.current += input.text
      if (flushTimer.current !== undefined) clearTimeout(flushTimer.current)
      flushTimer.current = setTimeout(flushTyped, 120)
    } else {
      flushTyped()
      send(input)
    }
  }
  const onPaste = (e: ClipboardEvent) => {
    if (!isControlling) return
    e.preventDefault()
    const text = e.clipboardData.getData('text')
    if (!text) return
    flushTyped()
    for (const chunk of chunkText(text)) send({ type: 'type', text: chunk })
  }

  const streaming = isLive && streamUrl !== undefined && !streamFailed
  return (
    <div
      ref={surface}
      role={isControlling ? 'application' : undefined}
      aria-label={isControlling ? label : undefined}
      tabIndex={isControlling ? 0 : undefined}
      onMouseDown={onMouseDown}
      onMouseMove={onMouseMove}
      onMouseUp={onMouseUp}
      onMouseLeave={onMouseLeave}
      onContextMenu={onContextMenu}
      onWheel={onWheel}
      onKeyDown={onKeyDown}
      onPaste={onPaste}
      {...stylex.props(styles.surface, isControlling && styles.controlling)}
    >
      {streaming
        ? <img src={streamUrl} alt={alt} draggable={false} onError={() => setStreamFailed(true)} {...stylex.props(styles.image)} />
        : <LiveImage url={url} alt={alt} intervalMs={isControlling ? 350 : 1000} waitingText={waitingText} failedText={failedText} />}
    </div>
  )
}
