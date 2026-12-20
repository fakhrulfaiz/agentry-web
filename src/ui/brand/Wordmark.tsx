'use client'

import { Heading } from '@astryxdesign/core/Heading'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { Text } from '@astryxdesign/core/Text'
import type { SVGProps } from 'react'

/** The Agentry mark: three board columns and one amber card. The columns use `currentColor` (the accent turns light on dark, set by `Icon`); the card is a fixed amber that reads on both. */
export function AgentryMark(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="64 64 384 384" aria-hidden="true" {...props}>
      <rect x="64" y="176" width="112" height="272" rx="32" fill="currentColor" />
      <rect x="200" y="64" width="112" height="384" rx="32" fill="currentColor" />
      <rect x="336" y="256" width="112" height="192" rx="32" fill="currentColor" />
      <rect x="336" y="96" width="112" height="112" rx="32" fill="#f2b54b" />
    </svg>
  )
}

/** A window with a left panel: the sidebar open/close icon (heroicons has none). Drawn in `currentColor`. */
export function SidebarLeftIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <rect x="3" y="4" width="18" height="16" rx="2.5" />
      <path d="M9 4v16" />
    </svg>
  )
}

/** Mark plus product name. The large one is the new-chat page's title, so its name is the page's level-one heading. */
export function Wordmark({ size = 'md' }: { size?: 'md' | 'lg' }) {
  return (
    <HStack gap={2} vAlign="center">
      <Icon icon={AgentryMark} color="accent" size={size === 'lg' ? 'lg' : 'md'} />
      {size === 'lg' ? (
        <Heading level={1} type="display-3" weight="semibold">
          Agentry
        </Heading>
      ) : (
        <Text type="label" weight="semibold">
          Agentry
        </Text>
      )}
    </HStack>
  )
}
