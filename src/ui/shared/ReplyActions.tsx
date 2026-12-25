'use client'

/** Copy and Read aloud under a finished reply. */
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { SpeakerWaveIcon, StopIcon } from '@heroicons/react/24/outline'
import { useId } from 'react'
import { read, stopReading, useCanRead, useIsReading } from '@/voice/read-aloud'
import { CopyButton } from './CopyButton'

export function ReplyActions({ text }: { text: string }) {
  const id = useId()
  const isReading = useIsReading(id)
  const hasVoice = useCanRead()
  return (
    <HStack gap={0.5} data-testid="reply-actions">
      <CopyButton text={text} label="Copy" />
      {hasVoice && (
        <IconButton
          label={isReading ? 'Stop reading' : 'Read aloud'}
          tooltip={isReading ? 'Stop reading' : 'Read aloud'}
          size="sm"
          variant="ghost"
          icon={<Icon icon={isReading ? StopIcon : SpeakerWaveIcon} />}
          onClick={() => (isReading ? stopReading() : read(id, text))}
        />
      )}
    </HStack>
  )
}
