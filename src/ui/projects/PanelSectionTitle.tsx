/** The heading of one part of a project's page, with its action on the right. */
import { Heading } from '@astryxdesign/core/Heading'
import { HStack } from '@astryxdesign/core/HStack'
import { StackItem } from '@astryxdesign/core/Layout'
import type { ReactNode } from 'react'

export function PanelSectionTitle({ title, end }: { title: string; end?: ReactNode }) {
  return (
    <HStack gap={2} vAlign="center" minHeight={32}>
      <StackItem size="fill"><Heading level={4} accessibilityLevel={2}>{title}</Heading></StackItem>
      {end}
    </HStack>
  )
}
