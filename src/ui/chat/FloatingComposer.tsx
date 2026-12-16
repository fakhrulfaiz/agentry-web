'use client'

/**
 * Floating minimal composer for the expanded canvas: pinned near the bottom, can be minimized to a small button and
 * reopened. When minimized during live work it still shows a live indicator.
 */
import { Button } from '@astryxdesign/core/Button'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { VStack } from '@astryxdesign/core/VStack'
import { ChevronDownIcon } from '@heroicons/react/24/outline'
import { colorVars, radiusVars, shadowVars } from '@astryxdesign/core/theme/tokens.stylex'
import * as stylex from '@stylexjs/stylex'
import type { ReactNode } from 'react'
import { CanvasProgressCard } from './CanvasProgressCard'

const styles = stylex.create({
  wrap: {
    position: 'absolute',
    insetInline: 0,
    insetBlockEnd: 0,
    display: 'flex',
    justifyContent: 'center',
    paddingInline: 16,
    paddingBlockEnd: 16,
    pointerEvents: 'none',
    zIndex: 5,
  },
  inner: {
    width: '100%',
    maxWidth: 760,
    pointerEvents: 'auto',
  },
  panel: {
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: colorVars['--color-border'],
    borderRadius: radiusVars['--radius-container'],
    backgroundColor: colorVars['--color-background-card'],
    boxShadow: shadowVars['--shadow-med'],
    padding: 8,
  },
  minimized: {
    pointerEvents: 'auto',
  },
  liveDot: {
    inlineSize: 8,
    blockSize: 8,
    borderRadius: 999,
    backgroundColor: colorVars['--color-accent'],
    flexShrink: 0,
  },
})

export function FloatingComposer({
  open,
  onOpenChange,
  label = 'Ask chat',
  progressLabel,
  live = false,
  children,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  label?: string
  progressLabel?: string | null
  live?: boolean
  children: ReactNode
}) {
  if (!open) {
    return (
      <div {...stylex.props(styles.wrap)} data-testid="floating-composer">
        <div {...stylex.props(styles.minimized)}>
          <HStack gap={2} vAlign="center">
            {live ? <span {...stylex.props(styles.liveDot)} data-testid="composer-live-dot" /> : null}
            <Button label={label} variant="secondary" onClick={() => onOpenChange(true)} />
          </HStack>
        </div>
      </div>
    )
  }

  return (
    <div {...stylex.props(styles.wrap)} data-testid="floating-composer">
      <div {...stylex.props(styles.inner)}>
        <VStack gap={2}>
          {progressLabel ? <CanvasProgressCard label={progressLabel} live={live} /> : null}
          <div {...stylex.props(styles.panel)}>
            <VStack gap={2}>
              <HStack hAlign="end">
                <IconButton label="Minimize composer" icon={<Icon icon={ChevronDownIcon} size="sm" />} size="sm" variant="ghost" onClick={() => onOpenChange(false)} />
              </HStack>
              {children}
            </VStack>
          </div>
        </VStack>
      </div>
    </div>
  )
}
