'use client'

/**
 * Runs agent-written HTML (a mini app) in a locked frame. The iframe is `sandbox="allow-scripts"` with NO
 * `allow-same-origin`, so the app has an opaque origin: it cannot read this site's cookies, storage or the BFF, and it
 * has no popups, forms, downloads or top navigation. Its page (`/app-frame.html`) also has its own CSP that forbids
 * every network request. This component sends the HTML and the theme's colours once the frame says it is ready,
 * re-sends the colours when the theme changes, and listens only to messages that come from its own iframe.
 */
import * as stylex from '@stylexjs/stylex'
import { colorVars, typographyVars } from '@astryxdesign/core/theme/tokens.stylex'
import { useCallback, useEffect, useRef, useState } from 'react'

export const APP_FRAME_SRC = '/app-frame.html'
export const APP_MIN_HEIGHT = 120
export const APP_MAX_HEIGHT = 720

/** What the frame may do: nothing sensitive (the sandbox attribute already blocks the rest). */
const DENY = "camera 'none'; microphone 'none'; geolocation 'none'; clipboard-read 'none'; clipboard-write 'none'; display-capture 'none'; payment 'none'; usb 'none'; fullscreen 'none'"

const styles = stylex.create({
  frame: { display: 'block', inlineSize: '100%', borderWidth: 0, backgroundColor: 'transparent' },
  fill: { blockSize: '100%' },
  height: (px: number) => ({ blockSize: px }),
  // Never shown: read for the theme's computed colours.
  probe: {
    position: 'absolute', visibility: 'hidden', pointerEvents: 'none', inlineSize: 0, blockSize: 0,
    backgroundColor: colorVars['--color-background-card'], color: colorVars['--color-text-primary'],
    borderColor: colorVars['--color-border'], outlineColor: colorVars['--color-accent'],
    outlineStyle: 'solid', outlineWidth: 1, borderStyle: 'solid', borderWidth: 1, fontFamily: typographyVars['--font-family-body'],
    textDecorationColor: colorVars['--color-text-secondary'],
  },
})

interface ThemeMessage { [name: string]: string }

function readTheme(probe: HTMLElement): ThemeMessage {
  const c = getComputedStyle(probe)
  const mode = document.documentElement.getAttribute('data-theme')
  const dark = mode === 'dark' || (mode !== 'light' && typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches)
  return {
    '--app-bg': c.backgroundColor,
    '--app-fg': c.color,
    '--app-muted': c.textDecorationColor,
    '--app-border': c.borderTopColor,
    '--app-accent': c.outlineColor,
    '--app-font': c.fontFamily,
    scheme: dark ? 'dark' : 'light',
  }
}

/** A new version of an app is a new frame (a fresh page that says ready), so its state starts over. */
export function AppFrame(props: AppFrameProps) {
  return <AppFrameInner key={props.html} {...props} />
}

interface AppFrameProps {
  title: string
  html: string
  /** Fill the parent's height (full screen) instead of sizing to the app. */
  fill?: boolean
  onHeight?: (height: number) => void
}

function AppFrameInner({ title, html, fill = false, onHeight }: AppFrameProps) {
  const frame = useRef<HTMLIFrameElement>(null)
  const probe = useRef<HTMLSpanElement>(null)
  const ready = useRef(false)
  const sent = useRef(false)
  const [height, setHeight] = useState(APP_MIN_HEIGHT)

  const send = useCallback(() => {
    const target = frame.current?.contentWindow
    if (!target || !ready.current || !probe.current) return
    const theme = readTheme(probe.current)
    // The sandboxed page has an opaque origin, so the only targetOrigin that reaches it is '*'. It holds nothing secret: the app's own HTML.
    if (!sent.current) {
      sent.current = true
      target.postMessage({ type: 'render', html, theme }, '*')
    } else target.postMessage({ type: 'theme', theme }, '*')
  }, [html])

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      // Only our own iframe: anything else (another frame, another window) is ignored.
      if (event.source === null || event.source !== frame.current?.contentWindow) return
      const data: unknown = event.data
      if (data === null || typeof data !== 'object') return
      const { type, height: h } = data as { type?: unknown; height?: unknown }
      if (type === 'ready') { ready.current = true; send() }
      else if (type === 'height' && typeof h === 'number' && Number.isFinite(h) && h >= 0) {
        const next = Math.round(h)
        setHeight(next)
        onHeight?.(next)
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [send, onHeight])

  // Re-send the colours when the theme flips (class/attribute on <html> or the system setting).
  useEffect(() => {
    const again = () => send()
    const observer = new MutationObserver(again)
    observer.observe(document.documentElement, { attributes: true, subtree: true, attributeFilter: ['class', 'data-theme-mode', 'data-theme', 'style'] })
    const media = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : undefined
    media?.addEventListener('change', again)
    return () => { observer.disconnect(); media?.removeEventListener('change', again) }
  }, [send])

  const shown = fill ? undefined : Math.min(APP_MAX_HEIGHT, Math.max(APP_MIN_HEIGHT, height))
  return (
    <>
      <span ref={probe} aria-hidden {...stylex.props(styles.probe)} />
      <iframe
        ref={frame}
        title={title}
        src={APP_FRAME_SRC}
        sandbox="allow-scripts"
        allow={DENY}
        referrerPolicy="no-referrer"
        onLoad={() => { ready.current = true; send() }}
        {...stylex.props(styles.frame, fill && styles.fill, shown !== undefined && styles.height(shown))}
      />
    </>
  )
}
