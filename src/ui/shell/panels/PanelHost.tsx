'use client'

import * as stylex from '@stylexjs/stylex'
import type { ReactNode } from 'react'
import type { PanelKind } from './panel-kind'

/** Exponential ease-out: arrives fast, settles slowly. */
const EASE = 'cubic-bezier(0.16, 1, 0.3, 1)'
const OPEN_MS = 250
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
  },
  frameOpen: { gridTemplateColumns: '1fr' },
  clip: { minWidth: 0, overflow: 'hidden', position: 'relative', height: '100dvh' },
  layer: { height: '100%', animationDuration: `${OPEN_MS}ms`, animationTimingFunction: EASE, animationFillMode: 'both', animationName: settleIn, [NO_MOTION]: { animationName: 'none' } },
  hidden: { display: 'none' },
})

/**
 * The second panel beside the rail. It opens and closes at once, in the same frame as the page it belongs to: an
 * animated width dragged the centred page sideways on every click. Only the panel's own content fades in. `render`
 * makes the content of a kind.
 */
export function PanelHost({ kind, render }: { kind: PanelKind | null; render: (kind: PanelKind) => ReactNode }) {
  const open = kind !== null
  const content = kind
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
