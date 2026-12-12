/**
 * `EntryList` / `EntryCard`: one card per remembered item (its text, then what and when on the left and its actions
 * on the right). Same props as `SettingList` / `SettingRow`, so a panel can switch between rows and cards.
 */
import { Card } from '@astryxdesign/core/Card'
import { HStack } from '@astryxdesign/core/HStack'
import { StackItem } from '@astryxdesign/core/Layout'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import type { ReactNode } from 'react'

export function EntryList({ label, children }: { label?: string; children: ReactNode }) {
  return <VStack gap={2} role={label ? 'group' : undefined} aria-label={label}>{children}</VStack>
}

export function EntryCard({ title, description, control, children }: { title?: string; description?: string; control?: ReactNode; children?: ReactNode }) {
  return (
    <Card padding={4}>
      <VStack gap={3}>
        {title !== undefined && <Text>{title}</Text>}
        {children}
        <HStack gap={3} vAlign="center" wrap="wrap">
          <StackItem size="fill">{description !== undefined && <Text type="supporting" color="secondary">{description}</Text>}</StackItem>
          {control}
        </HStack>
      </VStack>
    </Card>
  )
}
