import { describe, expect, it } from 'vitest'
import { isAllowed } from '@/server/allowlist'
import { pickVoice } from '@/voice/read-aloud'
import { encodeWave } from '@/voice/recorder'
import { speechText } from '@/voice/speech-text'

describe('a reply read aloud', () => {
  it('leaves out code, tables, pictures and addresses', () => {
    expect(speechText('## Done\n\nI fixed **two** files. See [the notes](https://a.b/c) or https://x.y/z.\n\n```ts\nconst a = 1\n```\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n![chart](x.png)\n\n---\n\n- `npm test` passes\n- One left')).toEqual([
      'Done', 'I fixed two files.', 'See the notes or link', 'npm test passes', 'One left',
    ])
  })
  it('cuts a long sentence and loses no word', () => {
    const long = Array.from({ length: 90 }, (_, i) => `word${String(i)}`).join(' ')
    const parts = speechText(long)
    expect(parts.every((part) => part.length <= 220)).toBe(true)
    expect(parts.join(' ')).toBe(long)
  })
  it('stops at code that never closes', () => {
    expect(speechText('Look:\n```\nrm -rf /tmp/x')).toEqual(['Look:'])
  })
  it('takes a voice of this device unless another is chosen', () => {
    const voices = [{ voiceURI: 'cloud', lang: 'en-US', localService: false }, { voiceURI: 'mine', lang: 'en_GB', localService: true }] as SpeechSynthesisVoice[]
    expect(pickVoice(voices, null)?.voiceURI).toBe('mine')
    expect(pickVoice(voices, 'cloud')?.voiceURI).toBe('cloud')
    expect(pickVoice(voices.slice(0, 1), null)).toBeUndefined()
  })
})

it('makes the WAV the API takes', () => {
  const wav = Buffer.from(encodeWave(new Float32Array([0, 1, -1, 2])))
  expect(wav.length).toBe(52)
  expect([wav.toString('latin1', 0, 4), wav.readUInt32LE(24), wav.readUInt16LE(22), wav.readUInt32LE(40)]).toEqual(['RIFF', 16_000, 1, 8])
  expect([44, 46, 48, 50].map((at) => wav.readInt16LE(at))).toEqual([0, 32_767, -32_768, 32_767])
})

it('lets the browser reach the voice routes only', () => {
  expect(isAllowed('POST', '/audio/transcriptions')).toBe(true)
  expect(isAllowed('DELETE', '/agents/voice/setup')).toBe(true)
  expect(isAllowed('GET', '/audio/transcriptions')).toBe(false)
  expect(isAllowed('POST', '/audio/speech')).toBe(false)
})
