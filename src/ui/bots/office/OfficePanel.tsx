'use client'

/** The panel that opens over the office (a bot's chat, a sandbox): title, Close, Esc. */
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { XMarkIcon } from '@heroicons/react/24/outline'
import { HStack } from '@astryxdesign/core/HStack'
import { StackItem } from '@astryxdesign/core/Layout'
import { Text } from '@astryxdesign/core/Text'
import { colorVars, radiusVars, shadowVars, spacingVars } from '@astryxdesign/core/theme/tokens.stylex'
import * as stylex from '@stylexjs/stylex'
import { useEffect, useRef, type ReactNode } from 'react'

const styles = stylex.create({
  panel: {
    position: 'absolute',
    insetBlock: spacingVars['--spacing-3'],
    insetInlineEnd: spacingVars['--spacing-3'],
    inlineSize: 'min(400px, calc(100% - 24px))',
    display: 'flex',
    flexDirection: 'column',
    gap: spacingVars['--spacing-2'],
    padding: spacingVars['--spacing-3'],
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: colorVars['--color-border'],
    borderRadius: radiusVars['--radius-container'],
    backgroundColor: colorVars['--color-background-surface'],
    boxShadow: shadowVars['--shadow-med'],
    // Above the 3D name tags.
    zIndex: 100000000,
    outlineStyle: 'none',
  },
  title: { display: 'flex', flexDirection: 'column', minInlineSize: 0 },
})

export function OfficePanel({ label, title, lead, subtitle, extra, onClose, children }: {
  /** Accessible name of the panel. */
  label: string
  title: string
  /** Before the title, such as a bot's picture. */
  lead?: ReactNode
  /** Quiet words under the title, such as a state. */
  subtitle?: string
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
      <HStack gap={2} vAlign="center" wrap="nowrap">
        {lead}
        <StackItem size="fill" xstyle={styles.title}>
          <Text weight="semibold" maxLines={1}>{title}</Text>
          {subtitle !== undefined && <Text type="supporting" color="secondary" maxLines={1}>{subtitle}</Text>}
        </StackItem>
        <HStack gap={0.5} vAlign="center" wrap="nowrap">
          {extra}
          <IconButton label="Close" tooltip="Close (Esc)" size="sm" variant="ghost" icon={<Icon icon={XMarkIcon} size="sm" />} onClick={onClose} />
        </HStack>
      </HStack>
      {children}
    </aside>
  )
}
