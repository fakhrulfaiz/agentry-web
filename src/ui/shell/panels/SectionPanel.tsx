'use client'

import { Heading } from '@astryxdesign/core/Heading'
import { HStack } from '@astryxdesign/core/HStack'
import { SideNav, SideNavSection } from '@astryxdesign/core/SideNav'
import { Text } from '@astryxdesign/core/Text'
import * as stylex from '@stylexjs/stylex'
import type { ReactNode } from 'react'
import { PanelList } from './PanelList'
import { PlaceSwitcher } from '../PlaceSwitcher'
import { UserMenu, type ShellIdentity } from '../UserMenu'

const EASE = 'cubic-bezier(0.16, 1, 0.3, 1)'
const rise = stylex.keyframes({ from: { opacity: 0, transform: 'translateY(6px)' }, to: { opacity: 1, transform: 'none' } })

const styles = stylex.create({
  enter: {
    animationName: rise,
    animationDuration: '220ms',
    animationTimingFunction: EASE,
    animationFillMode: 'backwards',
    '@media (prefers-reduced-motion: reduce)': { animationName: 'none' },
  },
  fill: { flexGrow: 1 },
  delay: (ms: number) => ({ animationDelay: `${ms}ms` }),
})

/** The sections follow the panel in closely (40 ms apart, 120 ms at most): a whole panel is there within about a third of a second. */
const delayFor = (index: number): number => Math.min(index * 40, 120)

/** A titled group of rows in a section panel; `index` is its place in the panel and sets when it arrives. */
export function PanelSection({ title, index, endContent, children }: { title: string; index: number; endContent?: ReactNode; children: ReactNode }) {
  return (
    <SideNavSection title={title} xstyle={[styles.enter, styles.delay(delayFor(index))]} {...(endContent === undefined ? {} : { endContent })}>
      <PanelList>{children}</PanelList>
    </SideNavSection>
  )
}

/** The frame of every section panel except the chat list: the section's name and a main action on top, the rows, the profile below. */
export function SectionPanel({ title, action, identity, topContent, children }: { title: string; action?: ReactNode; identity: ShellIdentity; topContent?: ReactNode; children: ReactNode }) {
  return (
    <SideNav
      header={
        <HStack gap={2} vAlign="center" width="100%">
          <Heading level={2}>{title}</Heading>
          <HStack xstyle={styles.fill} />
          {action}
        </HStack>
      }
      {...(topContent === undefined ? {} : { topContent })}
      footer={<><PlaceSwitcher /><UserMenu identity={identity} /></>}
    >
      {children}
    </SideNav>
  )
}

/** Quiet text for a count at the end of a row. */
export function Count({ value }: { value: number }) {
  return <Text type="supporting" color="secondary">{String(value)}</Text>
}
