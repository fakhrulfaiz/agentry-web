// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import '../helpers/dom'
import { api } from '@/api/client'
import { ModelsPage } from '@/ui/settings/ModelsPage'

afterEach(() => { cleanup(); vi.restoreAllMocks() })

const side = (model: string | null, can_configure = true) => ({ model, provider: model === null ? null : 'openrouter', can_configure })

function models() {
  vi.spyOn(api, 'listModelProviders').mockResolvedValue({ data: [], available: [], protocols: [], can_configure: true })
  // The second one runs on somebody's own computer: not for everybody's chats.
  vi.spyOn(api, 'models').mockResolvedValue([{ id: 'cheap/one', available: true }, { id: '0123456789ab/ollama/qwen', available: true }])
}

it('picks a model for side jobs, and goes back to the chat\'s own when it cannot be saved', async () => {
  models()
  vi.spyOn(api, 'sideModel').mockResolvedValue(side(null))
  const save = vi.spyOn(api, 'setSideModel').mockResolvedValueOnce(side('cheap/one')).mockRejectedValueOnce(new Error('Not now.'))
  const user = userEvent.setup()
  render(<ModelsPage />)
  const box = await screen.findByRole('combobox', { name: /side jobs/i })
  await user.click(box)
  expect(screen.queryByRole('option', { name: /qwen/ })).toBeNull()
  await user.click(await screen.findByRole('option', { name: 'cheap/one' }))
  expect(save).toHaveBeenLastCalledWith('cheap/one')
  await user.click(box)
  await user.click(await screen.findByRole('option', { name: 'Same model as the chat' }))
  expect(save).toHaveBeenLastCalledWith(null)
  expect(await screen.findByText('Not now.')).toBeTruthy()
  expect(box.textContent).toContain('cheap/one')
})

it('is not there with an API that has no such choice', async () => {
  models()
  vi.spyOn(api, 'sideModel').mockRejectedValue(new Error('404'))
  render(<ModelsPage />)
  await screen.findByRole('heading', { name: 'Default model' })
  expect(screen.queryByRole('combobox', { name: /side jobs/i })).toBeNull()
})
