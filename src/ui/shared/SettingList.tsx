'use client'

/**
 * A bordered list of settings: each row has an optional logo or icon, a title with one line of help, and
 * its control on the right (under the text on narrow screens). Extra fields go under the row.
 */
import { Card } from '@astryxdesign/core/Card'
import { HStack } from '@astryxdesign/core/HStack'
import { StackItem } from '@astryxdesign/core/Layout'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { colorVars, spacingVars } from '@astryxdesign/core/theme/tokens.stylex'
import * as stylex from '@stylexjs/stylex'
import type { ReactNode } from 'react'

const styles = stylex.create({
  row: {
    paddingBlock: spacingVars['--spacing-3'],
    paddingInline: spacingVars['--spacing-4'],
    borderBlockStartWidth: { default: 1, ':first-child': 0 },
    borderBlockStartStyle: 'solid',
    borderBlockStartColor: colorVars['--color-border'],
  },
  // Basis 0: the text shrinks before the control wraps under it, so controls stay in one right-hand column.
  text: { minWidth: 160, flexBasis: 0 },
})

export function SettingList({ label, children }: { label?: string; children: ReactNode }) {
  return (
    <Card padding={0}>
      <VStack role={label ? 'group' : undefined} aria-label={label}>{children}</VStack>
    </Card>
  )
}

export function SettingRow({ media, title, description, control, children }: {
  media?: ReactNode
  title?: string
  description?: string
  control?: ReactNode
  /** Under the row: a field the control opened, or a row that is a control of its own (a switch). */
  children?: ReactNode
}) {
  return (
    <VStack gap={3} xstyle={styles.row}>
      {(title !== undefined || control !== undefined) && (
        <HStack gap={3} vAlign="center" wrap="wrap">
          {media}
          <StackItem size="fill" xstyle={styles.text}>
            <VStack gap={0.5}>
              {title !== undefined && <Text weight="medium">{title}</Text>}
              {description !== undefined && <Text type="supporting" color="secondary">{description}</Text>}
            </VStack>
          </StackItem>
          {control}
        </HStack>
      )}
      {children}
    </VStack>
  )
}
