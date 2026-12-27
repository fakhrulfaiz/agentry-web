'use client'

/** Small live-progress card above a composer while work is happening, with Stop when the work can be stopped. */
import { StopIcon } from '@heroicons/react/24/outline'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Card } from '@astryxdesign/core/Card'
import { HStack } from '@astryxdesign/core/HStack'
import { StackItem } from '@astryxdesign/core/Layout'
import { Spinner } from '@astryxdesign/core/Spinner'
import { Text } from '@astryxdesign/core/Text'

export function CanvasProgressCard({ label, live = false, onStop }: { label: string; live?: boolean; onStop?: () => void }) {
  if (!label) return null
  return (
    <Card padding={2} width="100%" data-testid="canvas-progress">
      <HStack gap={2} vAlign="center" wrap="nowrap">
        {live && <Spinner size="sm" />}
        <StackItem size="fill"><Text type="supporting" color="secondary" maxLines={2}>{label}</Text></StackItem>
        {onStop && <IconButton label="Stop" tooltip="Stop" icon={<Icon icon={StopIcon} size="sm" />} size="sm" variant="secondary" onClick={onStop} />}
      </HStack>
    </Card>
  )
}
