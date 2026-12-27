'use client'

/**
 * The microphone of a message box. A click records, Done turns the recording into words for `onWords`; nothing is sent by
 * itself. Shows nothing where this Agentry has no voice. Generic: no bot imports.
 */
import { ChatDictationButton } from '@astryxdesign/core/Chat'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Text } from '@astryxdesign/core/Text'
import { useToast } from '@astryxdesign/core/Toast'
import { CheckIcon, MicrophoneIcon, XMarkIcon } from '@heroicons/react/24/outline'
import { useEffect, useRef, useState, type RefObject } from 'react'
import { api } from '@/api/client'
import type { VoiceState } from '@/api/types'
import { FormDialog } from '@/ui/shared/FormDialog'
import { VoiceSetup } from '@/ui/shared/VoiceSetup'
import { stopReading } from '@/voice/read-aloud'
import { useRecorder } from '@/voice/use-recorder'
import { refreshVoice, useVoice } from '@/voice/use-voice'

const clock = (seconds: number) => `${String(Math.floor(seconds / 60))}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`

interface Props {
  onWords(text: string): void
  /** A recording began or ended. */
  onRecording?(on: boolean): void
  /** Gets how loud the voice is now (0 to 1). */
  level?: RefObject<number>
  isDisabled?: boolean
}

export function VoiceInput(props: Props) {
  const voice = useVoice()
  return voice === null ? null : <Microphone voice={voice} {...props} />
}

function Microphone({ voice, onWords, onRecording, level, isDisabled = false }: Props & { voice: VoiceState }) {
  const toast = useToast()
  const [isSettingUp, setSettingUp] = useState(false)
  const [isWriting, setWriting] = useState(false)
  const controls = useRef<HTMLDivElement | null>(null)
  const gone = useRef(new AbortController())
  useEffect(() => {
    const mine = new AbortController()
    gone.current = mine
    return () => mine.abort()
  }, [])
  const problem = (body: string) => toast({ type: 'error', body })

  const done = async () => {
    const { signal } = gone.current
    const recording = await recorder.finish()
    if (recording === null) return
    setWriting(true)
    try {
      const text = (await api.transcribe(recording, signal)).trim()
      if (text === '') problem('No words were heard.')
      else onWords(text)
    } catch (error) {
      if (signal.aborted) return
      problem(error instanceof Error ? error.message : 'The recording could not be turned into text.')
      void refreshVoice()
    } finally {
      setWriting(false)
    }
  }
  const recorder = useRecorder({ maxSeconds: voice.max_seconds, onFull: () => void done(), onProblem: problem })
  const { phase, volume } = recorder
  useEffect(() => { if (level) level.current = volume }, [level, volume])
  const tell = useRef(onRecording)
  tell.current = onRecording
  useEffect(() => {
    if (phase !== 'recording') return
    tell.current?.(true)
    return () => tell.current?.(false)
  }, [phase])
  // The microphone button is gone while recording: Enter is then Done.
  useEffect(() => { if (phase === 'recording') controls.current?.querySelector<HTMLElement>('[data-voice-done] button, button[data-voice-done]')?.focus() }, [phase])

  const click = () => {
    if (!window.isSecureContext) return problem('Voice needs an https address, or Agentry opened on its own computer.')
    if (voice.status !== 'ready') { setSettingUp(true); void refreshVoice(); return }
    stopReading()
    void recorder.start()
  }

  if (phase === 'recording') {
    const finish = () => void done()
    return (
      <HStack ref={controls} gap={1} vAlign="center" wrap="nowrap" role="group" aria-label="Recording" onKeyDown={(event) => {
        if (event.key !== 'Escape') return
        event.stopPropagation()
        recorder.cancel()
      }}>
        <IconButton label="Cancel recording" tooltip="Cancel" size="sm" variant="ghost" icon={<Icon icon={XMarkIcon} />} onClick={recorder.cancel} />
        <ChatDictationButton
          size="sm"
          label="Stop recording"
          dictation={{
            isSupported: true, isListening: true, isSpeaking: recorder.volume > 0.02, volume: recorder.volume, bands: recorder.bands, rawBands: recorder.bands,
            interimTranscript: '', start: () => undefined, stop: finish, abort: recorder.cancel, toggle: finish,
          }}
        />
        <Text type="supporting" hasTabularNumbers>{clock(recorder.seconds)}</Text>
        <IconButton label="Done" tooltip="Done" size="sm" variant="ghost" icon={<Icon icon={CheckIcon} />} onClick={finish} data-voice-done="" />
      </HStack>
    )
  }
  return (
    <>
      <IconButton
        label={isWriting ? 'Writing your words' : 'Speak'}
        tooltip="Speak"
        size="sm"
        variant="ghost"
        icon={<Icon icon={MicrophoneIcon} />}
        isLoading={isWriting || phase === 'asking'}
        isDisabled={isDisabled}
        onClick={click}
      />
      <FormDialog isOpen={isSettingUp} onClose={() => setSettingUp(false)} title="Voice" hideCancel action={{ label: 'Close', onClick: () => setSettingUp(false) }}>
        <VoiceSetup voice={voice} />
      </FormDialog>
    </>
  )
}
