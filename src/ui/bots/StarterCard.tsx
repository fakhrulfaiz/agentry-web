'use client'

/** The first choice a new bot offers: a few plain starting points, or type your own below. */
import { Card } from '@astryxdesign/core/Card'
import { Heading } from '@astryxdesign/core/Heading'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { StackItem } from '@astryxdesign/core/Layout'
import { List, ListItem } from '@astryxdesign/core/List'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { XMarkIcon } from '@heroicons/react/24/outline'
import { useEffect } from 'react'

export const STARTING_POINTS = [
  'Look into topics and explain them',
  'Keep an eye on things for me',
  'Help with email, calendar and messages',
  'Bookings, shopping and errands',
  'Numbers, spreadsheets and reports',
  'Something else',
] as const

const letter = (index: number) => String.fromCharCode(65 + index)

export function StarterCard({ name, onPick, onDismiss }: { name: string; onPick(text: string): void; onDismiss(): void }) {
  // The letters work as shortcuts, but never while the user is typing.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (event.ctrlKey || event.metaKey || event.altKey || target?.closest('input, textarea, [contenteditable="true"], [role="textbox"]')) return
      const choice = STARTING_POINTS[event.key.toUpperCase().charCodeAt(0) - 65]
      if (event.key.length === 1 && choice !== undefined) onPick(choice)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onPick])

  return (
    <Card padding={3} maxWidth={640}>
      <VStack gap={2}>
        <HStack gap={2} vAlign="start">
          <StackItem size="fill">
            <Heading level={2}>Pick a starting point</Heading>
            <Text type="supporting" color="secondary">{`${name} sets itself up for whichever you choose, or type your own below.`}</Text>
          </StackItem>
          <IconButton label="Close starting points" size="sm" variant="ghost" icon={<Icon icon={XMarkIcon} />} onClick={onDismiss} />
        </HStack>
        <List density="balanced">
          {STARTING_POINTS.map((choice, index) => (
            <ListItem key={choice} label={<Text>{choice}</Text>} align="first-line" endContent={<Text type="supporting" color="secondary" aria-hidden="true">{letter(index)}</Text>} onClick={() => onPick(choice)} />
          ))}
        </List>
      </VStack>
    </Card>
  )
}
