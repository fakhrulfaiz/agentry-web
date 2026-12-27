'use client'

/** One recording at a time from the microphone: start, then `finish` for the WAV or `cancel`. It ends by itself at `maxSeconds`. */
import { useCallback, useEffect, useRef, useState } from 'react'
import { Recording, RecordingError } from './recorder'

const TICK_MS = 80
const QUIET = [0, 0, 0, 0, 0]

export function recordingProblem(error: unknown): string {
  const kind = error instanceof RecordingError ? error.kind : undefined
  if (kind === 'permission') return 'The microphone is blocked. Allow it for this page in your browser.'
  if (kind === 'no_microphone') return 'No microphone was found.'
  if (kind === 'interrupted') return 'The microphone stopped.'
  if (kind === 'empty') return 'Nothing was recorded.'
  return 'This browser cannot record.'
}

export function useRecorder({ maxSeconds, onFull, onProblem }: { maxSeconds: number; onFull(): void; onProblem(message: string): void }) {
  const [phase, setPhase] = useState<'idle' | 'asking' | 'recording'>('idle')
  const [level, setLevel] = useState({ volume: 0, bands: QUIET, seconds: 0 })
  const recording = useRef<Recording | null>(null)
  const calls = useRef({ onFull, onProblem })
  calls.current = { onFull, onProblem }

  const end = useCallback(() => {
    recording.current = null
    setPhase('idle')
    setLevel({ volume: 0, bands: QUIET, seconds: 0 })
  }, [])

  const start = useCallback(async () => {
    if (recording.current !== null) return
    const mine = new Recording()
    recording.current = mine
    const failed = (error: unknown) => {
      if (recording.current !== mine) return
      end()
      calls.current.onProblem(recordingProblem(error))
    }
    setPhase('asking')
    try {
      await mine.start(failed)
      if (recording.current === mine) setPhase('recording')
    } catch (error) {
      failed(error)
    }
  }, [end])

  const cancel = useCallback(() => {
    void recording.current?.dispose().catch(() => undefined)
    end()
  }, [end])

  /** The recording, or `null` when there is none (the reason went to `onProblem`). */
  const finish = useCallback(async (): Promise<Uint8Array<ArrayBuffer> | null> => {
    const mine = recording.current
    if (mine === null) return null
    end()
    try {
      return await mine.stop(maxSeconds)
    } catch (error) {
      calls.current.onProblem(recordingProblem(error))
      return null
    }
  }, [end, maxSeconds])

  useEffect(() => {
    if (phase !== 'recording') return
    const started = Date.now()
    const timer = setInterval(() => {
      const mine = recording.current
      if (mine === null) return
      const seconds = (Date.now() - started) / 1000
      setLevel({ volume: mine.amplitude(), bands: mine.bands(), seconds })
      if (seconds >= maxSeconds) calls.current.onFull()
    }, TICK_MS)
    return () => clearInterval(timer)
  }, [phase, maxSeconds])

  // Leaving the page ends the recording.
  useEffect(() => () => { void recording.current?.dispose().catch(() => undefined); recording.current = null }, [])

  return { phase, ...level, start, cancel, finish }
}
