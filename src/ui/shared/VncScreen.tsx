'use client'

/**
 * A remote screen over VNC (noVNC, loaded in the browser only): scaled to the panel width, view-only unless
 * `isViewOnly` is false, with the clipboard going both ways (the server's copy lands in yours; Ctrl/Cmd+V
 * sends yours). `onStatus` reports `connecting`, `connected`, `failed` (never connected or dropped with an
 * error) and `closed` (a clean end); `onActivity` fires when you act on it (to renew a control lease).
 */
import { Spinner } from '@astryxdesign/core/Spinner'
import * as stylex from '@stylexjs/stylex'
import { useEffect, useRef, useState, type ClipboardEvent } from 'react'
import { colorVars, radiusVars } from '@astryxdesign/core/theme/tokens.stylex'

export type VncStatus = 'connecting' | 'connected' | 'failed' | 'closed'

const styles = stylex.create({
  frame: { position: 'relative', inlineSize: '100%', aspectRatio: '16 / 10', borderRadius: radiusVars['--radius-element'], overflow: 'hidden', backgroundColor: colorVars['--color-background-muted'] },
  controlling: { boxShadow: `0 0 0 2px ${colorVars['--color-accent']}` },
  target: { position: 'absolute', inset: 0 },
  waiting: { position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' },
})

export function VncScreen({ url, isViewOnly, onStatus, onActivity, label }: {
  /** The WebSocket address (ws:// or wss://). */
  url: string
  isViewOnly: boolean
  onStatus?(status: VncStatus): void
  onActivity?(): void
  label: string
}) {
  const target = useRef<HTMLDivElement>(null)
  const rfb = useRef<import('@novnc/novnc').default | null>(null)
  const viewOnly = useRef(isViewOnly)
  const status = useRef(onStatus)
  const [connected, setConnected] = useState(false)
  viewOnly.current = isViewOnly
  status.current = onStatus

  useEffect(() => {
    let alive = true
    let client: import('@novnc/novnc').default | null = null
    let socket: WebSocket | null = null
    // Set once the screen ended; disconnecting again then only logs "Tried changing state of a disconnected RFB object".
    let ended = false
    status.current?.('connecting')
    void (async () => {
      try {
        const { default: RFB } = await import('@novnc/novnc')
        if (!alive || target.current === null) return
        // A desktop that is off closes the socket without a word, and noVNC logs that as an error. The VNC server
        // speaks first, so noVNC takes the socket over at its first message, which is then handed on.
        const ws = new WebSocket(url)
        ws.binaryType = 'arraybuffer'
        socket = ws
        const greeting = await new Promise<MessageEvent | null>((resolve) => {
          ws.onmessage = resolve
          ws.onclose = () => resolve(null)
        })
        if (!alive) return
        if (greeting === null || target.current === null) { ended = true; status.current?.('failed'); return }
        client = new RFB(target.current, ws, { shared: true })
        client.scaleViewport = true
        client.clipViewport = false
        client.viewOnly = viewOnly.current
        rfb.current = client
        client.addEventListener('connect', () => { setConnected(true); status.current?.('connected') })
        client.addEventListener('disconnect', (e) => {
          ended = true
          setConnected(false)
          status.current?.((e as CustomEvent<{ clean: boolean }>).detail?.clean ? 'closed' : 'failed')
        })
        client.addEventListener('securityfailure', () => status.current?.('failed'))
        client.addEventListener('clipboard', (e) => {
          const text = (e as CustomEvent<{ text: string }>).detail.text
          void navigator.clipboard?.writeText(text).catch(() => undefined)
        })
        ws.onmessage?.(greeting)
      } catch {
        if (alive) status.current?.('failed')
      }
    })()
    return () => {
      alive = false
      rfb.current = null
      // noVNC closes its socket without a code, and websockify then answers with 1005, a reserved code that must
      // never be sent ("broken close frame" in the console). Close it first with a normal 1000; noVNC then sees
      // it closing and skips its own close.
      if (socket === null || ended) return
      try { socket.close(1000) } catch { /* not open */ }
      if (client === null) return
      try { client.disconnect() } catch { /* already closed */ }
    }
  }, [url])

  useEffect(() => {
    if (rfb.current === null) return
    rfb.current.viewOnly = isViewOnly
    if (!isViewOnly) rfb.current.focus()
  }, [isViewOnly, connected])

  // noVNC hides the local cursor when it shows a remote one; in view-only there is no local
  // mouse movement to move the remote cursor, so the screen ends up with no cursor at all.
  // Keep a normal cursor visible while only watching.
  useEffect(() => {
    const el = target.current
    if (el === null) return
    const apply = () => {
      const value = isViewOnly ? 'default' : ''
      const important = isViewOnly ? 'important' : ''
      el.style.setProperty('cursor', value, important)
      for (const node of el.querySelectorAll('canvas')) (node as HTMLElement).style.setProperty('cursor', value, important)
    }
    apply()
    if (!isViewOnly) return
    const obs = new MutationObserver(apply)
    obs.observe(el, { subtree: true, attributes: true, attributeFilter: ['style'], childList: true })
    return () => obs.disconnect()
  }, [isViewOnly, connected])

  const onPaste = (e: ClipboardEvent) => {
    if (isViewOnly) return
    const text = e.clipboardData.getData('text')
    if (text) rfb.current?.clipboardPasteFrom(text)
  }

  return (
    <div
      role="group"
      aria-label={label}
      onPaste={onPaste}
      onKeyDown={isViewOnly ? undefined : onActivity}
      onMouseDown={isViewOnly ? undefined : onActivity}
      onWheel={isViewOnly ? undefined : onActivity}
      {...stylex.props(styles.frame, !isViewOnly && styles.controlling)}
    >
      <div ref={target} {...stylex.props(styles.target)} />
      {!connected && <div {...stylex.props(styles.waiting)}><Spinner size="sm" label="Connecting to the screen…" /></div>}
    </div>
  )
}
