'use client'

/** Settings, General, Voice: where speech becomes text, and the voice and speed that read replies aloud. */
import { Heading } from '@astryxdesign/core/Heading'
import { Selector } from '@astryxdesign/core/Selector'
import { Text } from '@astryxdesign/core/Text'
import { useToast } from '@astryxdesign/core/Toast'
import { VStack } from '@astryxdesign/core/VStack'
import { useEffect, useState } from 'react'
import { api } from '@/api/client'
import type { VoiceState } from '@/api/types'
import { SettingList, SettingRow } from '@/ui/shared/SettingList'
import { VoiceSetup } from '@/ui/shared/VoiceSetup'
import { pickVoice, readChoice, saveChoice, SPEEDS, stopReading, useVoices, type ReadingChoice } from '@/voice/read-aloud'
import { VoiceWords } from './VoiceWords'
import { refreshVoice, setVoice, useVoice } from '@/voice/use-voice'

const PLACES: Record<VoiceState['place'], string> = { here: 'This Agentry', deepseek: 'DeepSeek cloud' }

export function VoiceSetting() {
  const voice = useVoice()
  const voices = useVoices()
  const toast = useToast()
  const [choice, setChoice] = useState<ReadingChoice>({ voice: null, speed: 1 })
  useEffect(() => { setChoice(readChoice()); void refreshVoice() }, [])
  const change = (next: ReadingChoice) => { setChoice(next); saveChoice(next); stopReading() }
  const hasReading = voices.length > 0
  if (voice === null && !hasReading) return null

  const usePlace = async (place: string | null) => {
    try {
      setVoice(await api.chooseVoicePlace(place as VoiceState['place']))
    } catch (error) {
      toast({ type: 'error', body: error instanceof Error ? error.message : 'That did not work.' })
    }
  }
  return (
    <VStack gap={2}>
      <Heading level={3}>Voice</Heading>
      <SettingList label="Voice">
        {voice !== null && (
          <SettingRow
            title="Speech to text"
            {...(voice.place === 'deepseek' ? { description: 'Paid. Your recordings go to DeepSeek.' } : {})}
            control={voice.can_set_up && voice.places.length > 1 ? (
              <Selector
                label="Speech to text"
                isLabelHidden
                value={voice.place}
                options={[{ value: 'here', label: PLACES.here }, { value: 'deepseek', label: PLACES.deepseek, description: 'Paid. Your recordings go to DeepSeek.' }]}
                changeAction={usePlace}
              />
            ) : <Text color="secondary">{PLACES[voice.place]}</Text>}
          >
            {voice.status !== 'ready' && <VoiceSetup voice={voice} />}
          </SettingRow>
        )}
        {voice !== null && <VoiceWords />}
        {hasReading && (
          <SettingRow
            title="Reading voice"
            control={(
              <Selector
                label="Reading voice"
                isLabelHidden
                value={pickVoice(voices, choice.voice)?.voiceURI ?? ''}
                placeholder="The browser's own"
                options={voices.map((one) => ({ value: one.voiceURI, label: one.name, ...(one.localService ? {} : { description: 'Online: the text goes to the maker of your browser.' }) }))}
                onChange={(next) => change({ ...choice, voice: next })}
              />
            )}
          />
        )}
        {hasReading && (
          <SettingRow
            title="Reading speed"
            control={<Selector label="Reading speed" isLabelHidden value={String(choice.speed)} options={SPEEDS.map((speed) => ({ value: String(speed), label: `${String(speed)}×` }))} onChange={(next) => change({ ...choice, speed: Number(next) })} />}
          />
        )}
      </SettingList>
    </VStack>
  )
}
