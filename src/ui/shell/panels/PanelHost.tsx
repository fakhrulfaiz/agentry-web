'use client'

import * as stylex from '@stylexjs/stylex'
import { useEffect, useState, type ReactNode } from 'react'
import type { PanelKind } from './panel-kind'

/** Exponential ease-out: arrives fast, settles slowly. */
const EASE = 'cubic-bezier(0.16, 1, 0.3, 1)'
const OPEN_MS = 250
const CLOSE_MS = 180
const NO_MOTION = '@media (prefers-reduced-motion: reduce)'

const settleIn = stylex.keyframes({
  from: { opacity: 0, transform: 'translateX(-10px)', filter: 'blur(3px)' },
  to: { opacity: 1, transform: 'translateX(0)', filter: 'blur(0)' },
})
const styles = stylex.create({
  // Below 768px the page's drawer carries the sidebar; the rail and this panel are for wider screens.
  frame: {
    display: { default: 'none', '@media (min-width: 768px)': 'grid' },
    gridTemplateColumns: '0fr',
    flexShrink: 0,
    minWidth: 0,
    transitionProperty: 'grid-template-columns',
    transitionDuration: `${CLOSE_MS}ms`,
    transitionTimingFunction: EASE,
    [NO_MOTION]: { transitionDuration: '0ms' },
  },
  frameOpen: { gridTemplateColumns: '1fr', transitionDuration: `${OPEN_MS}ms` },
  clip: { minWidth: 0, overflow: 'hidden', position: 'relative', height: '100dvh' },
  layer: { height: '100%', animationDuration: `${OPEN_MS}ms`, animationTimingFunction: EASE, animationFillMode: 'both', animationName: settleIn, [NO_MOTION]: { animationName: 'none' } },
  hidden: { display: 'none' },
})

/**
 * The second panel beside the rail. It opens and closes by width (the page beside it takes the room), keeps its content at its own
 * width so nothing reflows while it moves, and cross-fades when the section changes. `render` makes the content of a kind.
 */
export function PanelHost({ kind, render }: { kind: PanelKind | null; render: (kind: PanelKind) => ReactNode }) {
  // The last kind stays rendered while the panel closes, so its content slides away with the width instead of vanishing.
  const [shown, setShown] = useState<PanelKind | null>(kind)
  useEffect(() => {
    if (kind !== null) { setShown(kind); return undefined }
    const done = window.setTimeout(() => setShown(null), CLOSE_MS)
    return () => window.clearTimeout(done)
  }, [kind])

  const open = kind !== null
  const content = kind ?? shown
  return (
    <div {...stylex.props(styles.frame, open && styles.frameOpen)} data-testid="panel-host" data-open={open ? 'true' : 'false'} aria-hidden={open ? undefined : true} {...(open ? {} : { inert: true })}>
      <div {...stylex.props(styles.clip)}>
        {/* The chat list stays mounted (it keeps its loaded chats and open projects); hiding it restarts the entrance when it comes back. */}
        <div {...stylex.props(styles.layer, content !== 'chats' && styles.hidden)}>{render('chats')}</div>
        {content !== null && content !== 'chats' && (
          <div key={content} {...stylex.props(styles.layer)}>
            {render(content)}
          </div>
        )}
      </div>
    </div>
  )
}
