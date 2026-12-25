'use client'

import { Heading } from '@astryxdesign/core/Heading'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { SideNav, SideNavSection } from '@astryxdesign/core/SideNav'
import { Text } from '@astryxdesign/core/Text'
import * as stylex from '@stylexjs/stylex'
import type { ReactNode } from 'react'
import { SidebarLeftIcon } from '@/ui/brand/Wordmark'
import { PanelList } from './PanelList'
import { usePanelWidth } from './panel-width'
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

/** A panel that folds to a strip of icons: `rail` is what the strip shows. */
export interface PanelFold { isCollapsed: boolean; onChange(next: boolean): void; rail: ReactNode }

/** The frame of every section panel except the chat list: the section's name and a main action on top, the rows, the profile below. */
export function SectionPanel({ title, action, identity, topContent, fold, children }: { title: string; action?: ReactNode; identity: ShellIdentity; topContent?: ReactNode; fold?: PanelFold; children: ReactNode }) {
  const folded = fold?.isCollapsed === true
  const width = usePanelWidth(folded)
  return (
    <SideNav
      {...width}
      {...(fold === undefined ? {} : { collapsible: { isCollapsed: folded, onCollapsedChange: fold.onChange, hasButton: false } })}
      header={folded ? <IconButton label="Expand sidebar" tooltip="Expand sidebar" icon={<Icon icon={SidebarLeftIcon} />} variant="ghost" onClick={() => fold?.onChange(false)} /> :
        <HStack gap={2} vAlign="center" width="100%">
          {fold !== undefined && <IconButton label="Collapse sidebar" tooltip="Collapse sidebar" icon={<Icon icon={SidebarLeftIcon} size="sm" />} variant="ghost" size="sm" onClick={() => fold.onChange(true)} />}
          <Heading level={2}>{title}</Heading>
          <HStack xstyle={styles.fill} />
          {action}
        </HStack>
      }
      {...(topContent === undefined || folded ? {} : { topContent })}
      footer={<>{!folded && <PlaceSwitcher />}<UserMenu identity={identity} /></>}
    >
      {folded ? fold?.rail : children}
    </SideNav>
  )
}

/** Quiet text for a count at the end of a row. */
export function Count({ value }: { value: number }) {
  return <Text type="supporting" color="secondary">{String(value)}</Text>
}
