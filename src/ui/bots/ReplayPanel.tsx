'use client'

/** The docked replay: loads a replay's steps and shows the player. A replay that is gone (410) says so plainly. */
import { Banner } from '@astryxdesign/core/Banner'
import { Heading } from '@astryxdesign/core/Heading'
import { Spinner } from '@astryxdesign/core/Spinner'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { useEffect, useState } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { ReplayStep } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { clockText } from '@/preview/replay'
import { ReplayPlayer } from '@/ui/preview/ReplayPlayer'
import type { OpenReplay } from './panel-store'

export function ReplayPanel({ open }: { open: OpenReplay }) {
  const { botId, botName, replay } = open
  const [steps, setSteps] = useState<ReplayStep[] | null>(null)
  const [error, setError] = useState<{ gone: boolean; message: string } | null>(null)

  useEffect(() => {
    let live = true
    setSteps(null)
    setError(null)
    api.getReplaySteps(botId, replay.id).then(
      (list) => { if (live) setSteps([...list.data].sort((a, b) => a.t - b.t)) },
      (err: unknown) => {
        if (isSignedOut(err)) return goToLogin()
        if (!live) return
        const gone = err instanceof ApiError && (err.status === 410 || err.code === 'replay_gone')
        setError({ gone, message: gone ? 'This replay is gone. Its computer was deleted or the recording was cleaned up.' : err instanceof ApiError ? err.message : 'Could not load this replay.' })
      },
    )
    return () => { live = false }
  }, [botId, replay.id])

  return (
    <VStack gap={3}>
      <VStack gap={0.5}>
        <Heading level={2}>What {botName} did</Heading>
        <Text type="supporting" color="secondary">{replay.title} · {clockText(replay.duration_seconds)}</Text>
      </VStack>
      {error !== null
        ? <Banner status={error.gone ? 'warning' : 'error'} title={error.message} />
        : steps === null
          ? <Spinner size="sm" label="Loading the replay…" />
          : <ReplayPlayer videoUrl={api.replayVideoUrl(botId, replay.id)} steps={steps} title={replay.title} />}
    </VStack>
  )
}
