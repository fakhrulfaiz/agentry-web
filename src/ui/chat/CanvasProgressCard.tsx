'use client'

/** Small live-progress card shown above the floating canvas composer while work is happening. */
import { Card } from '@astryxdesign/core/Card'
import { HStack } from '@astryxdesign/core/HStack'
import { Spinner } from '@astryxdesign/core/Spinner'
import { Text } from '@astryxdesign/core/Text'

export function CanvasProgressCard({ label, live = false }: { label: string; live?: boolean }) {
  if (!label) return null
  return (
    <Card padding={2} width="100%" data-testid="canvas-progress">
      <HStack gap={2} vAlign="center" wrap="nowrap">
        {live && <Spinner size="sm" />}
        <Text type="supporting" color="secondary" maxLines={2}>{label}</Text>
      </HStack>
    </Card>
  )
}
