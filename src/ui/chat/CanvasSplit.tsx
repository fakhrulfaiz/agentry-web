'use client'

/**
 * A canvas (sheet, document, slides) with its chat: side by side (`split`, the chat on the left) or the canvas over the
 * whole page (`full`; also reached by dragging the divider shut). Ask chat on the canvas opens a second, floating
 * composer in either. The canvas keeps its place in the tree, so switching does not reload the editor.
 */
import { Button } from '@astryxdesign/core/Button'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { colorVars, radiusVars, shadowVars } from '@astryxdesign/core/theme/tokens.stylex'
import { ArrowsPointingInIcon, ArrowsPointingOutIcon, ChatBubbleLeftEllipsisIcon } from '@heroicons/react/24/outline'
import * as stylex from '@stylexjs/stylex'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useCanvasSelection } from '@/chat/canvas-selection'
import { AskDock } from '@/ui/shared/AskDock'
import { useStoredChoice } from '@/ui/shared/FilterChips'

export type CanvasLayout = 'split' | 'full'
const LAYOUTS = ['split', 'full'] as const
export const useCanvasLayout = () => useStoredChoice<CanvasLayout>('canvas-layout', 'split', LAYOUTS)

const MIN = 300
const MAX = 620
const WIDTH_KEY = 'agentry.canvas-chat-width'

const styles = stylex.create({
  root: { display: 'flex', flexGrow: 1, minBlockSize: 0, minInlineSize: 0, inlineSize: '100%', borderBlockStartWidth: 1, borderBlockStartStyle: 'solid', borderBlockStartColor: colorVars['--color-border'] },
  chat: { display: 'flex', flexDirection: 'column', flexShrink: 0, minBlockSize: 0, maxInlineSize: '50%' },
  covered: { display: 'none' },
  width: (px: number) => ({ inlineSize: px }),
  divider: {
    flexShrink: 0, inlineSize: 5, cursor: 'col-resize', touchAction: 'none', outline: 'none',
    borderInlineStartWidth: 1, borderInlineStartStyle: 'solid', borderInlineStartColor: colorVars['--color-border'],
    backgroundColor: { default: 'transparent', ':hover': colorVars['--color-background-muted'], ':focus-visible': colorVars['--color-background-muted'] },
    transitionProperty: 'background-color', transitionDuration: '150ms',
  },
  stage: { position: 'relative', display: 'flex', flexDirection: 'column', flexGrow: 1, minBlockSize: 0, minInlineSize: 0, overflow: 'hidden', backgroundColor: colorVars['--color-background-card'] },
  pill: {
    position: 'absolute', insetBlockEnd: 60, insetInlineStart: '50%', transform: 'translateX(-50%)', zIndex: 10,
    maxInlineSize: 'calc(100% - 32px)', borderRadius: radiusVars['--radius-element'], boxShadow: shadowVars['--shadow-med'],
  },
})

/** Switches between chat beside the canvas and the canvas alone. */
export function CanvasLayoutToggle({ layout, onChange }: { layout: CanvasLayout; onChange(next: CanvasLayout): void }) {
  const label = layout === 'split' ? 'Full screen' : 'Show chat beside'
  return <IconButton label={label} tooltip={label} variant="ghost" size="sm" icon={<Icon icon={layout === 'split' ? ArrowsPointingOutIcon : ArrowsPointingInIcon} size="sm" />} onClick={() => onChange(layout === 'split' ? 'full' : 'split')} />
}

export function CanvasSplit({ layout, onLayoutChange, chat, canvas, ask, askHeader, status, open, onOpenChange }: {
  layout: CanvasLayout
  onLayoutChange(next: CanvasLayout): void
  /** The chat beside the canvas, its own composer included. It stays mounted while covered. */
  chat: ReactNode
  canvas: ReactNode
  /** The second composer, which Ask chat opens over the canvas, in either layout. */
  ask: ReactNode
  askHeader?: ReactNode
  /** Work under way, shown over the canvas while it covers the chat. */
  status?: ReactNode
  open: boolean
  onOpenChange(open: boolean): void
}) {
  const [width, setWidth] = useState(400)
  useEffect(() => {
    try {
      const stored = Number(window.localStorage.getItem(WIDTH_KEY))
      if (stored >= MIN && stored <= MAX) setWidth(stored)
    } catch { /* storage can be blocked */ }
  }, [])
  const resize = (next: number) => {
    const clamped = Math.round(Math.min(MAX, Math.max(MIN, next)))
    setWidth(clamped)
    try { window.localStorage.setItem(WIDTH_KEY, String(clamped)) } catch { /* not remembered */ }
  }
  /** Where the divider was dragged to: well under the narrowest chat covers it. */
  const drag = (x: number) => {
    if (x < MIN / 2) return onLayoutChange('full')
    if (layout === 'full') onLayoutChange('split')
    resize(x)
  }
  const root = useRef<HTMLDivElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const selection = useCanvasSelection()
  // The floating composer is made on first use, and stays so what was typed survives closing it.
  const [used, setUsed] = useState(false)
  useEffect(() => {
    if (!open) return
    setUsed(true)
    const frame = requestAnimationFrame(() => stage.current?.querySelector<HTMLElement>('[data-testid="ask-dock"] [aria-label="Message input"]')?.focus())
    return () => cancelAnimationFrame(frame)
  }, [open])
  const split = layout === 'split'
  const busy = !split && status !== undefined && status !== null && status !== false
  return (
    <div ref={root} {...stylex.props(styles.root)} data-testid="canvas-split" data-layout={layout}>
      <div {...stylex.props(styles.chat, styles.width(width), !split && styles.covered)} data-testid="canvas-chat">{chat}</div>
      <div
        {...stylex.props(styles.divider)}
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize chat"
        aria-valuemin={0}
        aria-valuemax={MAX}
        aria-valuenow={split ? width : 0}
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') drag(split ? (width <= MIN ? 0 : Math.max(MIN, width - 24)) : 0)
          if (e.key === 'ArrowRight') drag(split ? width + 24 : width)
        }}
        // Captured, so the drag keeps going over a framed editor.
        onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId) && root.current) drag(e.clientX - root.current.getBoundingClientRect().left)
        }}
      />
      <div ref={stage} {...stylex.props(styles.stage)}>
        {canvas}
        {(used || open || busy) && (
          <AskDock open={open} onClose={() => onOpenChange(false)} header={askHeader} status={busy ? status : undefined}>
            {ask}
          </AskDock>
        )}
        {!open && !busy && (
          <div {...stylex.props(styles.pill)}>
            <Button label={selection === null ? 'Ask chat' : `Ask about ${selection.label}`} variant="primary" size="sm" icon={<Icon icon={ChatBubbleLeftEllipsisIcon} size="sm" />} onClick={() => onOpenChange(true)} />
          </div>
        )}
      </div>
    </div>
  )
}
