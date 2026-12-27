'use client'

/**
 * Wraps content (a remote screen) so it can fill the monitor: a Full screen icon button, and in full screen
 * an overlay bar at the top (shown on mouse move, then fades) with your `bar` content and Exit full screen.
 * With `lockKeys` (you are in control) Chrome's Keyboard Lock sends Esc to the content, and the bar says
 * to hold Esc to leave; otherwise Esc leaves as the browser normally does. The fade respects reduced motion.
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
})

export function FullscreenFrame({ children, bar, lockKeys = false, note, stretch = false, fill = false, header }: {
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
}) {
  const root = useRef<HTMLDivElement>(null)
  const [full, setFull] = useState(false)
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
      setFull(now)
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

  const enter = () => { void root.current?.requestFullscreen?.().catch(() => undefined) }
  const leave = () => { void document.exitFullscreen?.().catch(() => undefined) }

  // Capture phase: a VNC canvas stops mouse events from bubbling, so a plain onMouseMove never sees them.
  return (
    <div ref={root} onPointerMoveCapture={full ? showBar : undefined} {...stylex.props(styles.root, fill && !full && styles.column, full && styles.full)}>
      {!full && header?.(enter)}
      <div {...stylex.props(styles.root, fill && styles.grow, full && (stretch ? styles.stretch : styles.fit))}>{typeof children === 'function' ? children(full) : children}</div>
      {!full && note === undefined && header === undefined && (
        <div {...stylex.props(styles.corner)}>
          <IconButton label="Full screen" tooltip="Full screen" size="sm" variant="secondary" icon={<Icon icon={ArrowsPointingOutIcon} size="sm" />} onClick={enter} />
        </div>
      )}
      {full && (
        <div {...stylex.props(styles.bar, !reduced && styles.fade, !barShown && !hint && styles.hidden)}>
          <HStack gap={3} vAlign="center">
            {hint && <Text type="supporting" color="secondary">Hold Esc to leave full screen</Text>}
            {bar}
            <IconButton label="Exit full screen" tooltip="Exit full screen" icon={<Icon icon={ArrowsPointingInIcon} size="sm" />} size="sm" variant="secondary" onClick={leave} />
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
