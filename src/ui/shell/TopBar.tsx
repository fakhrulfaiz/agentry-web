'use client'

import type { DropdownMenuOption } from '@astryxdesign/core/DropdownMenu'
import { Heading } from '@astryxdesign/core/Heading'
import { HStack } from '@astryxdesign/core/HStack'
import { StackItem } from '@astryxdesign/core/Layout'
import { MoreMenu } from '@astryxdesign/core/MoreMenu'
import { VStack } from '@astryxdesign/core/VStack'
import { colorVars } from '@astryxdesign/core/theme/tokens.stylex'
import * as stylex from '@stylexjs/stylex'
import type { ReactNode } from 'react'
import { InPhoneBar } from './PhoneBar'
import { useIsPhone } from './use-is-phone'

const styles = stylex.create({
  line: { borderBlockEndWidth: 1, borderBlockEndStyle: 'solid', borderBlockEndColor: colorVars['--color-border'] },
})

/**
 * The bar above a page's content. Row 1: the title, then page controls. A
 * string title is a page heading (Settings); a chat passes its title menu
 * button; a blank chat passes none, so the row keeps only its controls.
 * A plain block, not `<header>`: it sits inside the page's main region, where a header landmark only confuses screen readers.
 * On a phone it is the phone's top row, with `menu` behind ⋯ in place of `end`.
 */
export function TopBar({ title, end, menu, status, hasLine = false }: {
  title?: ReactNode
  end?: ReactNode
  /** What `end` offers, as menu rows for a phone. Without it a phone shows `end` itself. */
  menu?: DropdownMenuOption[]
  /** Shown on every screen (the connection, when it is lost). */
  status?: ReactNode
  /** A thin line under it, for content that scrolls right below. */
  hasLine?: boolean
}) {
  const isPhone = useIsPhone()
  const name = (
    <StackItem size="fill">
      {typeof title === 'string' ? (
        <Heading level={1} maxLines={1} weight="medium">
          {title}
        </Heading>
      ) : (
        title
      )}
    </StackItem>
  )
  if (isPhone) {
    if (title === undefined && end === undefined && menu === undefined && status === undefined) return null
    return (
      <InPhoneBar>
        {name}
        {status}
        {menu === undefined ? end : menu.length > 0 && <MoreMenu label="More" items={menu} alignment="end" presentation="bottom-sheet" />}
      </InPhoneBar>
    )
  }
  return (
    <VStack data-testid="top-bar" paddingInline={4} paddingBlockStart={2} paddingBlockEnd={2} xstyle={hasLine && styles.line}>
      <HStack gap={3} vAlign="center">
        {name}
        {(end !== undefined || status !== undefined) && <HStack gap={2} vAlign="center">{end}{status}</HStack>}
      </HStack>
    </VStack>
  )
}
