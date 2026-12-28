'use client'

/**
 * Wraps content (a remote screen) so it can fill the monitor: a Full screen icon button, and in full screen
 * an overlay bar at the top (shown on mouse move, then fades) with your `bar` content and Exit full screen.
 * With `lockKeys` (you are in control) Chrome's Keyboard Lock sends Esc to the content, and the bar says
 * to hold Esc to leave; otherwise Esc leaves as the browser normally does. The fade respects reduced motion.
 * With `keepsBar` the bar is a row of its own that stays: content that is a page of its own (an iframe) takes the mouse,
 * so an overlay bar could not be called back. Where the browser has no full screen for this (iPhone), it covers the page
 * instead, as a popover: the content stays the same element, so a running app does not start again.
 */
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Text } from '@astryxdesign/core/Text'
import { colorVars, radiusVars } from '@astryxdesign/core/theme/tokens.stylex'
import { ArrowsPointingInIcon, ArrowsPointingOutIcon } from '@heroicons/react/24/outline'
import * as stylex from '@stylexjs/stylex'
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react'
import { usePrefersReducedMotion } from '@/ui/chat/use-reduced-motion'

const BAR_MS = 2500
const HINT_MS = 4000

const styles = stylex.create({
  root: { position: 'relative', inlineSize: '100%' },
  full: { display: 'flex', alignItems: 'center', justifyContent: 'center', blockSize: '100%', backgroundColor: colorVars['--color-background-muted'] },
  fit: { inlineSize: 'min(100vw, 160vh)' },
  stretch: { inlineSize: '100%', blockSize: '100%' },
  corner: { position: 'absolute', insetBlockStart: 8, insetInlineEnd: 8, zIndex: 1 },
  bar: {
    position: 'absolute', insetBlockStart: 12, insetInlineStart: '50%', transform: 'translateX(-50%)', zIndex: 2,
    paddingInline: 12, paddingBlock: 6, borderRadius: radiusVars['--radius-element'],
    backgroundColor: colorVars['--color-background-card'], boxShadow: '0 4px 16px rgba(0, 0, 0, 0.3)',
  },
  fade: { transitionProperty: 'opacity', transitionDuration: '200ms' },
  toolbar: { marginBlockStart: 12 },
  column: { display: 'flex', flexDirection: 'column', blockSize: '100%', minBlockSize: 0 },
  grow: { display: 'flex', flexDirection: 'column', flexGrow: 1, minBlockSize: 0 },
  hidden: { opacity: 0, pointerEvents: 'none' },
  over: {
    position: 'fixed', inset: 0, inlineSize: '100%', blockSize: '100%', maxInlineSize: 'none', maxBlockSize: 'none', margin: 0, borderWidth: 0, overflow: 'hidden',
    paddingBlockStart: 'env(safe-area-inset-top)', paddingBlockEnd: 'env(safe-area-inset-bottom)', paddingInline: 0, boxSizing: 'border-box',
  },
  rows: { flexDirection: 'column', alignItems: 'stretch', justifyContent: 'flex-start', backgroundColor: colorVars['--color-background-card'] },
  rest: { flexGrow: 1, blockSize: 'auto', minBlockSize: 0 },
  kept: { flexShrink: 0, paddingBlock: 6, paddingInline: 12, borderBlockEndWidth: 1, borderBlockEndStyle: 'solid', borderBlockEndColor: colorVars['--color-border'] },
  keptTitle: { flexGrow: 1, minInlineSize: 0 },
})

export function FullscreenFrame({ children, bar, lockKeys = false, note, stretch = false, fill = false, header, footer, keepsBar = false, title }: {
  /** A function receives whether the frame is full screen. */
  children: ReactNode | ((full: boolean) => ReactNode)
  /** In full screen, fill the whole monitor (a web page or app) instead of a 16:10 area (a screen). */
  stretch?: boolean
  /** Controls shown beside Full screen in the toolbar row, and in the overlay bar in full screen. */
  bar?: ReactNode
  lockKeys?: boolean
  /** When given, a toolbar row under the screen shows this text, `bar` and a labelled Full screen button (instead of the corner icon). */
  note?: ReactNode
  /** Take the parent's height. */
  fill?: boolean
  /** Your own row above the content, instead of the corner button; `enter` goes full screen. */
  header?: (enter: () => void) => ReactNode
  /** The same under the content. */
  footer?: (enter: () => void) => ReactNode
  /** In full screen the bar is a row above the content that stays, with `title`. */
  keepsBar?: boolean
  title?: string
}) {
  const root = useRef<HTMLDivElement>(null)
  const [isNative, setIsNative] = useState(false)
  /** Covers the page, where the browser gives no full screen. */
  const [isOver, setIsOver] = useState(false)
  const full = isNative || isOver
  const [barShown, setBarShown] = useState(true)
  const [hint, setHint] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const reduced = usePrefersReducedMotion()

  const showBar = useCallback(() => {
    setBarShown(true)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setBarShown(false), BAR_MS)
  }, [])

  useEffect(() => {
    const onChange = () => {
      const now = document.fullscreenElement !== null && document.fullscreenElement === root.current
      setIsNative(now)
      if (now) showBar()
    }
    document.addEventListener('fullscreenchange', onChange)
    return () => { document.removeEventListener('fullscreenchange', onChange); clearTimeout(timer.current) }
  }, [showBar])

  // Keyboard Lock (Chrome, secure context): Esc goes to the desktop while you are in control.
  useEffect(() => {
    if (!full || !lockKeys) return
    const keyboard = (navigator as Navigator & { keyboard?: { lock?(keys?: string[]): Promise<void>; unlock?(): void } }).keyboard
    if (typeof keyboard?.lock !== 'function') return
    void keyboard.lock(['Escape']).catch(() => undefined)
    setHint(true)
    const hide = setTimeout(() => setHint(false), HINT_MS)
    return () => { clearTimeout(hide); setHint(false); keyboard.unlock?.() }
  }, [full, lockKeys])

  // In the top layer, or a panel with a transform or its own scrolling would hold it.
  useEffect(() => {
    const node = root.current
    if (!isOver || node === null) return
    node.setAttribute('popover', 'manual')
    node.showPopover?.()
    showBar()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setIsOver(false) } }
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      node.removeAttribute('popover')
    }
  }, [isOver, showBar])

  const enter = () => {
    const node = root.current
    if (typeof node?.requestFullscreen !== 'function') return setIsOver(true)
    node.requestFullscreen().catch(() => setIsOver(true))
  }
  const leave = () => {
    setIsOver(false)
    if (isNative) void document.exitFullscreen?.().catch(() => undefined)
  }
  const exit = <IconButton label="Exit full screen" tooltip="Exit full screen" icon={<Icon icon={ArrowsPointingInIcon} size="sm" />} size="sm" variant="secondary" onClick={leave} />

  // Capture phase: a VNC canvas stops mouse events from bubbling, so a plain onMouseMove never sees them.
  return (
    <div ref={root} onPointerMoveCapture={full ? showBar : undefined} {...stylex.props(styles.root, fill && !full && styles.column, full && styles.full, isOver && styles.over, full && keepsBar && styles.rows)}>
      {!full && header?.(enter)}
      {full && keepsBar && (
        <HStack gap={2} vAlign="center" xstyle={styles.kept}>
          <Text weight="medium" maxLines={1} xstyle={styles.keptTitle}>{title ?? ''}</Text>
          {bar}
          {exit}
        </HStack>
      )}
      <div {...stylex.props(styles.root, fill && styles.grow, full && (stretch ? styles.stretch : styles.fit), full && keepsBar && styles.rest)}>{typeof children === 'function' ? children(full) : children}</div>
      {!full && note === undefined && header === undefined && footer === undefined && (
        <div {...stylex.props(styles.corner)}>
          <IconButton label="Full screen" tooltip="Full screen" size="sm" variant="secondary" icon={<Icon icon={ArrowsPointingOutIcon} size="sm" />} onClick={enter} />
        </div>
      )}
      {!full && footer?.(enter)}
      {full && !keepsBar && (
        <div {...stylex.props(styles.bar, !reduced && styles.fade, !barShown && !hint && styles.hidden)}>
          <HStack gap={3} vAlign="center">
            {hint && <Text type="supporting" color="secondary">Hold Esc to leave full screen</Text>}
            {bar}
            {exit}
          </HStack>
        </div>
      )}
      {!full && note !== undefined && (
        <HStack gap={3} vAlign="center" hAlign="between" xstyle={styles.toolbar}>
          {note}
          <HStack gap={2} vAlign="center">
            {bar}
            <IconButton label="Full screen" tooltip="Full screen" icon={<Icon icon={ArrowsPointingOutIcon} size="sm" />} size="sm" variant="secondary" onClick={enter} />
          </HStack>
        </HStack>
      )}
    </div>
  )
}
