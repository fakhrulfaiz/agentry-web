// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { VoiceState } from '@/api/types'

const apiMock = vi.hoisted(() => ({ voice: vi.fn(), setUpVoice: vi.fn(), transcribe: vi.fn() }))
vi.mock('@/api/client', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/api/client')>()), api: apiMock }))
const mic = vi.hoisted(() => ({ start: vi.fn(), stop: vi.fn(), dispose: vi.fn() }))
vi.mock('@/voice/recorder', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/voice/recorder')>()
  return { ...real, Recording: class { start = mic.start; stop = mic.stop; dispose = mic.dispose; amplitude = () => 0.1; bands = () => [0, 0, 0, 0, 0] } }
})

const { VoiceInput } = await import('@/ui/chat/VoiceInput')
const { setVoice } = await import('@/voice/use-voice')
const { RecordingError } = await import('@/voice/recorder')

const state = (over: Partial<VoiceState> = {}): VoiceState => ({ object: 'agent.voice', status: 'ready', place: 'here', places: ['here'], progress: null, problem: null, max_seconds: 120, can_set_up: true, ...over })
const show = (over?: Partial<VoiceState>) => {
  const onWords = vi.fn()
  act(() => setVoice(state(over)))
  render(<VoiceInput onWords={onWords} />)
  return { onWords, user: userEvent.setup() }
}

beforeEach(() => {
  Object.defineProperty(window, 'isSecureContext', { value: true, configurable: true })
  apiMock.voice.mockImplementation(async () => state())
  mic.start.mockResolvedValue(undefined)
  mic.stop.mockResolvedValue(new Uint8Array(46))
  mic.dispose.mockResolvedValue(undefined)
})
afterEach(() => { cleanup(); act(() => setVoice(null)); vi.clearAllMocks() })

describe('the microphone', () => {
  it('gives the spoken words after Done', async () => {
    apiMock.transcribe.mockResolvedValue(' Open the file. ')
    const { onWords, user } = show()
    await user.click(screen.getByRole('button', { name: 'Speak' }))
    await user.click(await screen.findByRole('button', { name: 'Done' }))
    await waitFor(() => expect(onWords).toHaveBeenCalledWith('Open the file.'))
    expect(screen.getByRole('button', { name: 'Speak' })).toBeInTheDocument()
  })

  it('sends nothing after Cancel or Escape', async () => {
    const { onWords, user } = show()
    await user.click(screen.getByRole('button', { name: 'Speak' }))
    await user.click(await screen.findByRole('button', { name: 'Cancel recording' }))
    await user.click(screen.getByRole('button', { name: 'Speak' }))
    await screen.findByRole('button', { name: 'Done' })
    await user.keyboard('{Escape}')
    expect(await screen.findByRole('button', { name: 'Speak' })).toBeInTheDocument()
    expect(mic.dispose).toHaveBeenCalledTimes(2)
    expect(apiMock.transcribe).not.toHaveBeenCalled()
    expect(onWords).not.toHaveBeenCalled()
  })

  it('offers the download first, and sends others to their admin', async () => {
    apiMock.voice.mockImplementation(async () => state({ status: 'setup' }))
    apiMock.setUpVoice.mockResolvedValue(state({ status: 'preparing', progress: { done: 50_000_000, total: 239_000_000 } }))
    const { user } = show({ status: 'setup' })
    await user.click(screen.getByRole('button', { name: 'Speak' }))
    await user.click(await screen.findByRole('button', { name: /Download the speech model/ }))
    expect(await screen.findByText('50 of 239 MB')).toBeInTheDocument()
    expect(mic.start).not.toHaveBeenCalled()
    act(() => setVoice(state({ status: 'setup', can_set_up: false })))
    expect(screen.getByText('Ask your admin to set up voice.')).toBeInTheDocument()
  })

  it('comes back after a blocked microphone, and is absent without voice', async () => {
    mic.start.mockRejectedValue(new RecordingError('permission'))
    const { user } = show()
    await user.click(screen.getByRole('button', { name: 'Speak' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Speak' })).not.toHaveAttribute('aria-busy', 'true'))
    expect(apiMock.transcribe).not.toHaveBeenCalled()
    act(() => setVoice(null))
    expect(screen.queryByRole('button', { name: 'Speak' })).toBeNull()
  })
})
