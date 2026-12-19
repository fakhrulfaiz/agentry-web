'use client'

/**
 * Runs agent-written HTML (a mini app) in a locked frame. The iframe is `sandbox="allow-scripts"` with NO
 * `allow-same-origin`, so the app has an opaque origin: it cannot read this site's cookies, storage or the BFF, and it
 * has no popups, forms, downloads or top navigation. Its page (`/app-frame.html`) also has its own CSP that forbids
 * every network request. This component sends the HTML and the theme's colours once the frame says it is ready,
 * re-sends the colours when the theme changes, and listens only to messages that come from its own iframe.
 *
 * With `live` the HTML is still being written: one frame stays, and only the new tail of `html` is sent. `kind`
 * With `edit` the text is editable in place (`html` should have no scripts, see `editableSource`); raising `collect`
 * asks the frame for what changed, which comes back through `onChanges` (`null` when the text no longer lines up).
 * `kind` `slides` adds the slide runtime (`deckPrefix`) and gives the frame a 16:9 box.
 */
import * as stylex from '@stylexjs/stylex'
import { deckPrefix, EDIT_STYLE } from '@/chat/deck'
import { docHtml, docPrefix } from '@/chat/doc'
import { deckHtml } from '@/chat/slide-deck'
import type { TextEdit } from '@/chat/app-edit'
import type { AppKind } from '@/chat/mini-app'
import { isDarkNow } from './use-is-dark'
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
  slides: { aspectRatio: '16 / 9', blockSize: 'auto' },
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
  const dark = isDarkNow()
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

const isTextEdit = (v: unknown): v is TextEdit =>
  v !== null && typeof v === 'object' && Number.isInteger((v as TextEdit).index) && (v as TextEdit).index >= 0 && typeof (v as TextEdit).text === 'string'

/** A new version of an app is a new frame (a fresh page that says ready), so its state starts over. */
export function AppFrame(props: AppFrameProps) {
  // A document arrives as Markdown or as a stored document: neither can be appended to a frame, so it is written whole.
  const shown = props.kind === 'doc' ? { ...props, html: docHtml(props.html), live: false }
    : props.kind === 'deck' ? { ...props, kind: 'slides' as const, html: deckHtml(props.html), live: false }
    : props
  return <AppFrameInner key={shown.live ? 'live' : `${shown.edit ? 'edit:' : ''}${shown.kind ?? 'app'}:${shown.html}`} {...shown} />
}

interface AppFrameProps {
  title: string
  html: string
  kind?: AppKind
  /** `html` is still growing (the model is writing it). */
  live?: boolean
  /** Fill the parent's height (full screen) instead of sizing to the app. */
  fill?: boolean
  onHeight?: (height: number) => void
  /** Edit the text in place. */
  edit?: boolean
  /** Raise to ask an editing frame for its changes. */
  collect?: number
  onChanges?: (changes: TextEdit[] | null) => void
}

function AppFrameInner({ title, html, kind = 'app', live = false, fill = false, onHeight, edit = false, collect = 0, onChanges }: AppFrameProps) {
  const frame = useRef<HTMLIFrameElement>(null)
  const probe = useRef<HTMLSpanElement>(null)
  const ready = useRef(false)
  const sent = useRef(false)
  /** How much of `html` a live frame has. */
  const written = useRef(0)
  const [height, setHeight] = useState(APP_MIN_HEIGHT)

  const send = useCallback((retheme = false) => {
    const target = frame.current?.contentWindow
    if (!target || !ready.current || !probe.current) return
    // The sandboxed page has an opaque origin, so the only targetOrigin that reaches it is '*'. It holds nothing secret: the app's own HTML.
    if (!sent.current) {
      sent.current = true
      const theme = readTheme(probe.current)
      const prefix = (edit ? EDIT_STYLE : '') + (kind === 'slides' ? deckPrefix(live) : kind === 'doc' ? docPrefix() : '')
      target.postMessage(live ? { type: 'open', theme, prefix } : { type: 'render', html, theme, prefix, ...(edit ? { edit: true } : {}) }, '*')
    } else if (retheme) target.postMessage({ type: 'theme', theme: readTheme(probe.current) }, '*')
    if (live && html.length > written.current) {
      target.postMessage({ type: 'chunk', text: html.slice(written.current) }, '*')
      written.current = html.length
    }
  }, [html, kind, live, edit])

  // New text of a live app.
  useEffect(() => send(), [send])

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      // Only our own iframe: anything else (another frame, another window) is ignored.
      if (event.source === null || event.source !== frame.current?.contentWindow) return
      const data: unknown = event.data
      if (data === null || typeof data !== 'object') return
      const { type, height: h, ok, changes } = data as { type?: unknown; height?: unknown; ok?: unknown; changes?: unknown }
      if (type === 'ready') { ready.current = true; send() }
      else if (type === 'changes') onChanges?.(ok === true && Array.isArray(changes) ? changes.filter(isTextEdit) : null)
      else if (type === 'height' && typeof h === 'number' && Number.isFinite(h) && h >= 0) {
        const next = Math.round(h)
        setHeight(next)
        onHeight?.(next)
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [send, onHeight, onChanges])

  const asked = useRef(collect)
  useEffect(() => {
    if (collect === asked.current) return
    asked.current = collect
    frame.current?.contentWindow?.postMessage({ type: 'collect' }, '*')
  }, [collect])

  // Re-send the colours when the theme flips (class/attribute on <html> or the system setting).
  useEffect(() => {
    const again = () => send(true)
    const observer = new MutationObserver(again)
    observer.observe(document.documentElement, { attributes: true, subtree: true, attributeFilter: ['class', 'data-theme-mode', 'data-theme', 'style'] })
    const media = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : undefined
    media?.addEventListener('change', again)
    return () => { observer.disconnect(); media?.removeEventListener('change', again) }
  }, [send])

  const shown = fill || kind === 'slides' ? undefined : Math.min(APP_MAX_HEIGHT, Math.max(APP_MIN_HEIGHT, height))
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
        // A deck takes the keyboard for its arrow keys.
        {...(kind === 'slides' ? { tabIndex: 0 } : {})}
        onLoad={() => { ready.current = true; send() }}
        {...stylex.props(styles.frame, fill ? styles.fill : kind === 'slides' && styles.slides, shown !== undefined && styles.height(shown))}
      />
    </>
  )
}
