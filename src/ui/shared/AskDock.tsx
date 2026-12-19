'use client'

/**
 * A composer floating over the bottom of a page that is itself the main surface, with `header` (the last reply, or
 * starter chips) on top of it. It puts itself away (`onClose`) as soon as the person goes back to the content, staying
 * mounted so nothing typed is lost; the caller shows the button that opens it again. While `status` is given (work
 * under way) it shows that instead. Put it in a positioned parent that also holds the content.
 */
import { VStack } from '@astryxdesign/core/VStack'
import { colorVars, radiusVars, shadowVars } from '@astryxdesign/core/theme/tokens.stylex'
import * as stylex from '@stylexjs/stylex'
import { useEffect, useRef, type ReactNode } from 'react'

const REDUCED = '@media (prefers-reduced-motion: reduce)'
const EASE = 'cubic-bezier(0.16, 1, 0.3, 1)'
const styles = stylex.create({
  // Above a spreadsheet's sheet tabs. The states share one cell, so one gives way to the other in place.
  dock: {
    position: 'absolute', insetInline: 0, insetBlockEnd: 60, zIndex: 10, display: 'grid', justifyItems: 'center',
    alignItems: 'end', paddingInline: 16, pointerEvents: 'none',
  },
  layer: {
    gridArea: '1 / 1', minInlineSize: 0, inlineSize: '100%', pointerEvents: 'auto', transformOrigin: 'bottom center',
    opacity: 1, transform: 'none', visibility: 'visible',
    transitionProperty: 'opacity, transform, visibility', transitionDuration: '260ms', transitionTimingFunction: EASE,
  },
  away: {
    opacity: 0, visibility: 'hidden', pointerEvents: 'none', transitionDuration: '160ms',
    transform: { default: 'translateY(8px) scale(0.96)', [REDUCED]: 'none' },
  },
  card: {
    maxInlineSize: 640, padding: 4,
    borderWidth: 1, borderStyle: 'solid', borderColor: colorVars['--color-border'], borderRadius: radiusVars['--radius-page'],
    backgroundColor: colorVars['--color-background-card'], boxShadow: shadowVars['--shadow-med'],
  },
  status: { maxInlineSize: 420, borderRadius: radiusVars['--radius-page'], boxShadow: shadowVars['--shadow-med'] },
})

export function AskDock({ open, onClose, header, status, children }: {
  open: boolean
  /** The person went back to the content. */
  onClose(): void
  header?: ReactNode
  /** Work under way, shown in place of the composer. */
  status?: ReactNode
  /** The composer. It stays mounted, so what was typed is never lost. */
  children: ReactNode
}) {
  const dock = useRef<HTMLDivElement>(null)
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    if (!open) return
    const content = dock.current?.parentElement
    if (!content) return
    const onContent = (target: EventTarget | null) => target instanceof Node && content.contains(target) && !dock.current?.contains(target)
    const onPointer = (event: PointerEvent) => { if (onContent(event.target)) close.current() }
    // A click into a framed editor (slides) never reaches this document: the window loses focus to the frame instead.
    const onBlur = () => { if (document.activeElement?.tagName === 'IFRAME' && onContent(document.activeElement)) close.current() }
    document.addEventListener('pointerdown', onPointer, true)
    window.addEventListener('blur', onBlur)
    return () => {
      document.removeEventListener('pointerdown', onPointer, true)
      window.removeEventListener('blur', onBlur)
    }
  }, [open])
  const busy = status !== undefined && status !== null && status !== false
  return (
    <div ref={dock} {...stylex.props(styles.dock)} data-testid="ask-dock">
      {busy && <div {...stylex.props(styles.layer, styles.status)}>{status}</div>}
      <div {...stylex.props(styles.layer, styles.card, (busy || !open) && styles.away)} data-testid="ask-card">
        {header}
        <VStack gap={2}>{children}</VStack>
      </div>
    </div>
  )
}
