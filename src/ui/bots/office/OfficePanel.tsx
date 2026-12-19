'use client'

/** The panel that opens over the office (a bot's chat, a sandbox): title, Close, Esc. */
import { Button } from '@astryxdesign/core/Button'
import { HStack } from '@astryxdesign/core/HStack'
import { Text } from '@astryxdesign/core/Text'
import { colorVars, radiusVars, spacingVars } from '@astryxdesign/core/theme/tokens.stylex'
import * as stylex from '@stylexjs/stylex'
import { useEffect, useRef, type ReactNode } from 'react'

const styles = stylex.create({
  panel: {
    position: 'absolute',
    insetBlock: spacingVars['--spacing-3'],
    insetInlineEnd: spacingVars['--spacing-3'],
    inlineSize: 'min(360px, calc(100% - 24px))',
    display: 'flex',
    flexDirection: 'column',
    gap: spacingVars['--spacing-2'],
    padding: spacingVars['--spacing-3'],
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: colorVars['--color-border'],
    borderRadius: radiusVars['--radius-container'],
    backgroundColor: colorVars['--color-background-surface'],
    // Above the 3D name tags.
    zIndex: 100000000,
    outlineStyle: 'none',
  },
})

export function OfficePanel({ label, title, extra, onClose, children }: {
  /** Accessible name of the panel. */
  label: string
  title: string
  /** Beside Close, such as a link to the full page. */
  extra?: ReactNode
  onClose(): void
  children: ReactNode
}) {
  // Focus comes in on opening (unless a field took it), so Esc closes it and Tab goes through it.
  const ref = useRef<HTMLElement>(null)
  useEffect(() => {
    if (ref.current && !ref.current.contains(document.activeElement)) ref.current.focus({ preventScroll: true })
  }, [])
  return (
    <aside ref={ref} tabIndex={-1} aria-label={label} onKeyDown={(e) => { if (e.key === 'Escape') onClose() }} {...stylex.props(styles.panel)}>
      <HStack gap={2} vAlign="center" hAlign="between">
        <Text weight="semibold">{title}</Text>
        <HStack gap={2} vAlign="center">
          {extra}
          <Button label="Close" size="sm" variant="ghost" onClick={onClose} />
        </HStack>
      </HStack>
      {children}
    </aside>
  )
}
