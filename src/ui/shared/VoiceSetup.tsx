'use client'

/** Gets speech to text ready: downloads the speech model, with its progress. Used by the microphone's first click and by Settings. */
import { Button } from '@astryxdesign/core/Button'
import { HStack } from '@astryxdesign/core/HStack'
import { ProgressBar } from '@astryxdesign/core/ProgressBar'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { useState } from 'react'
import { api } from '@/api/client'
import type { VoiceState } from '@/api/types'
import { setVoice } from '@/voice/use-voice'

const megabytes = (bytes: number) => Math.round(bytes / 1_000_000)

export function VoiceSetup({ voice }: { voice: VoiceState }) {
  const [problem, setProblem] = useState<string | null>(null)
  const ask = async (work: () => Promise<VoiceState>) => {
    setProblem(null)
    try {
      setVoice(await work())
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'That did not work.')
    }
  }
  if (voice.status === 'ready') return <Text>Voice is ready.</Text>
  if (voice.status === 'sign_in') return <Text>{voice.can_set_up ? 'DeepSeek has no key here. Add one under Models.' : 'Ask your admin to set up voice.'}</Text>
  if (voice.status === 'preparing') {
    const { progress } = voice
    return (
      <VStack gap={3}>
        <ProgressBar
          label={progress === null ? 'Getting the speech model ready' : 'Downloading the speech model'}
          isIndeterminate={progress === null || progress.total === null}
          value={progress?.done ?? 0}
          max={progress?.total ?? 1}
          hasValueLabel
          formatValueLabel={(value, max) => `${String(megabytes(value))} of ${String(megabytes(max))} MB`}
        />
        {voice.can_set_up && <HStack><Button label="Cancel download" variant="secondary" size="sm" clickAction={() => ask(() => api.cancelVoiceSetup())} /></HStack>}
      </VStack>
    )
  }
  if (!voice.can_set_up) return <Text>Ask your admin to set up voice.</Text>
  return (
    <VStack gap={3}>
      {(problem ?? voice.problem) !== null && <Text role="alert">{problem ?? voice.problem}</Text>}
      <HStack>
        <Button label={voice.status === 'failed' ? 'Try again' : 'Download the speech model (239 MB)'} variant="primary" clickAction={() => ask(() => api.setUpVoice())} />
      </HStack>
    </VStack>
  )
}
