'use client'

/** A dismissible line above the composer saying a coding tool is not ready (not installed, with its install command and Copy; or needs a sign-in in a terminal). Dismissal is remembered per tool and state. */
import { Banner } from '@astryxdesign/core/Banner'
import { HStack } from '@astryxdesign/core/HStack'
import { Text } from '@astryxdesign/core/Text'
import { useState } from 'react'
import { CopyButton } from './CopyButton'

export type ToolNotice = { state: 'not_installed'; install?: string } | { state: 'sign_in'; command: string }

export function ToolStatusBanner({ name, notice }: { name: string; notice: ToolNotice }) {
  const [dismissed, setDismissed] = useState<string[]>([])
  const key = `${name}:${notice.state}`
  if (dismissed.includes(key)) return null
  const command = notice.state === 'sign_in' ? notice.command : notice.install
  return (
    <Banner
      status="warning"
      container="card"
      isDismissable
      onDismiss={() => setDismissed((before) => [...before, key])}
      title={notice.state === 'not_installed' ? `${name} is not installed` : `${name} needs you to sign in: run ${notice.command} in a terminal`}
      endContent={notice.state === 'not_installed' && command !== undefined ? <HStack gap={1} vAlign="center"><Text type="supporting">{command}</Text><CopyButton text={command} label="Copy install command" /></HStack> : undefined}
    />
  )
}
