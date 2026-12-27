// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { api } from '@/api/client'
import { useChatBrain } from '@/ui/chat/use-chat-brain'

afterEach(() => { vi.restoreAllMocks(); window.localStorage.clear() })

it('takes the brain kept with the chat, and keeps a new choice there', async () => {
  const save = vi.spyOn(api, 'updateMetadata').mockResolvedValue({})
  // A choice from before it was kept with the chat.
  window.localStorage.setItem('agentry.brain.s1', 'codex')
  const { result, rerender } = renderHook(({ saved }: { saved: string | undefined }) => useChatBrain('s1', saved, 'claude-code'), { initialProps: { saved: undefined as string | undefined } })
  await waitFor(() => expect(result.current[0]).toBe('codex'))
  rerender({ saved: 'agentry' })
  expect(result.current[0]).toBeNull()
  act(() => result.current[1]('claude-code'))
  expect(result.current[0]).toBe('claude-code')
  await waitFor(() => expect(save).toHaveBeenCalledWith('s1', { chat_brain: 'claude-code' }))
  await waitFor(() => expect(window.localStorage.getItem('agentry.brain.s1')).toBeNull())
})
