'use client'

/** The keys of the office, one row each. */
import { HStack } from '@astryxdesign/core/HStack'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { OfficePanel } from './OfficePanel'

const ROWS: ReadonlyArray<readonly [string, string]> = [
  ['Arrows', 'Turn and tilt the camera'],
  ['+ −', 'Zoom'],
  ['W A S D', 'Move the view; walk when Walk is on'],
  ['Shift', 'Run'],
  ['E', 'Use what is near you'],
  ['V', 'Open the computer of the bot near you'],
  ['N', 'Go to the next bot that needs you'],
]

export function OfficeShortcuts({ onClose }: { onClose(): void }) {
  return (
    <OfficePanel label="Shortcuts" title="Shortcuts" onClose={onClose}>
      <VStack gap={2}>
        {ROWS.map(([keys, action]) => (
          <HStack key={keys} gap={3} vAlign="center" hAlign="between">
            <Text weight="semibold">{keys}</Text>
            <Text color="secondary">{action}</Text>
          </HStack>
        ))}
      </VStack>
    </OfficePanel>
  )
}
