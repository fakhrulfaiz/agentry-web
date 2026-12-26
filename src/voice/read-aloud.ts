'use client'

/** Reads a reply aloud with the voices of this device (the browser's `speechSynthesis`). One reply at a time. */
import { useEffect, useState, useSyncExternalStore } from 'react'
import { speechText } from './speech-text'

const KEY = 'agentry:reading'
export const SPEEDS = [0.8, 1, 1.2, 1.5, 2]
export interface ReadingChoice { voice: string | null; speed: number }

export function readChoice(): ReadingChoice {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<ReadingChoice>
    return { voice: typeof saved.voice === 'string' ? saved.voice : null, speed: SPEEDS.includes(saved.speed ?? 0) ? saved.speed! : 1 }
  } catch {
    return { voice: null, speed: 1 }
  }
}

export function saveChoice(choice: ReadingChoice): void {
  try { localStorage.setItem(KEY, JSON.stringify(choice)) } catch { /* Blocked storage: this page only. */ }
}

const hasSpeech = (): boolean => typeof window !== 'undefined' && 'speechSynthesis' in window

// Safari has no addEventListener here in older versions.
const onVoices = (listener: () => void) => {
  if (!hasSpeech()) return () => undefined
  window.speechSynthesis.addEventListener?.('voiceschanged', listener)
  return () => window.speechSynthesis.removeEventListener?.('voiceschanged', listener)
}

/** Whether this device has a voice at all; browsers learn that a moment after the page opens. */
export function useCanRead(): boolean {
  return useSyncExternalStore(onVoices, () => hasSpeech() && window.speechSynthesis.getVoices().length > 0, () => false)
}

/** Voices for English, those of this device first; the others send the text to the browser's maker. */
export function sortVoices(voices: readonly SpeechSynthesisVoice[]): SpeechSynthesisVoice[] {
  return voices.filter((voice) => /^en\b/i.test(voice.lang.replace('_', '-')))
    .sort((a, b) => Number(b.localService) - Number(a.localService) || Number(b.default) - Number(a.default))
}

/** The chosen voice, else one that stays on this device. */
export function pickVoice(voices: readonly SpeechSynthesisVoice[], choice: string | null): SpeechSynthesisVoice | undefined {
  return voices.find((voice) => voice.voiceURI === choice) ?? sortVoices(voices).find((voice) => voice.localService)
}

export function useVoices(): SpeechSynthesisVoice[] {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([])
  useEffect(() => {
    if (!hasSpeech()) return
    const read = () => setVoices(sortVoices(window.speechSynthesis.getVoices()))
    read()
    return onVoices(read)
  }, [])
  return voices
}

let reading: string | null = null
let turn = 0
const listeners = new Set<() => void>()
const show = (id: string | null) => { reading = id; for (const listener of listeners) listener() }

export function stopReading(): void {
  turn += 1
  if (hasSpeech()) window.speechSynthesis.cancel()
  show(null)
}

export function read(id: string, markdown: string): void {
  stopReading()
  const sentences = speechText(markdown)
  if (sentences.length === 0) return
  const mine = turn
  const choice = readChoice()
  const voice = pickVoice(window.speechSynthesis.getVoices(), choice.voice)
  show(id)
  sentences.forEach((sentence, index) => {
    const line = new SpeechSynthesisUtterance(sentence)
    line.lang = voice?.lang ?? 'en-US'
    if (voice !== undefined) line.voice = voice
    line.rate = choice.speed
    const done = () => { if (turn === mine) show(null) }
    if (index === sentences.length - 1) line.onend = done
    line.onerror = done
    window.speechSynthesis.speak(line)
  })
}

/** Whether the reply `id` is being read now. Reading ends when it leaves the page. */
export function useIsReading(id: string): boolean {
  useEffect(() => () => { if (reading === id) stopReading() }, [id])
  return useSyncExternalStore((listener) => { listeners.add(listener); return () => { listeners.delete(listener) } }, () => reading === id, () => false)
}
