// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import '../helpers/dom'
import { api } from '@/api/client'
import type { ModelProvider, ModelProviderList } from '@/api/types'
import { ModelProviderDialog } from '@/ui/settings/ModelProviderDialog'

afterEach(() => { cleanup(); vi.restoreAllMocks() })

const provider: ModelProvider = { id: 'openrouter', name: 'openrouter', custom: false, has_key: true, base_url: null, api: null, models: [{ id: 'a/chat', available: true }, { id: 'typesafe/jev-1.13', available: true }], model_kinds: { 'typesafe/jev-1.13': 'decision' }, error: null }
const list: ModelProviderList = { data: [provider], available: [], protocols: [], can_configure: true }

describe('the kind of each model', () => {
  it('saves the kinds it was given, chat for the rest', async () => {
    const save = vi.spyOn(api, 'saveModelProvider').mockResolvedValue(undefined as never)
    const user = userEvent.setup()
    render(<ModelProviderDialog provider={provider} list={list} onClose={vi.fn()} onSaved={vi.fn()} />)
    await user.click(await screen.findByRole('button', { name: 'Save' }))
    expect(save).toHaveBeenCalledWith('openrouter', expect.objectContaining({ models: ['a/chat', 'typesafe/jev-1.13'], kinds: { 'a/chat': 'chat', 'typesafe/jev-1.13': 'decision' } }))
  })

  it('changes a model to a decision model', async () => {
    const save = vi.spyOn(api, 'saveModelProvider').mockResolvedValue(undefined as never)
    const user = userEvent.setup()
    render(<ModelProviderDialog provider={provider} list={list} onClose={vi.fn()} onSaved={vi.fn()} />)
    await user.click(await screen.findByRole('combobox', { name: /kind of a\/chat/i }))
    await user.click(await screen.findByRole('option', { name: 'Decision' }))
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(save).toHaveBeenCalledWith('openrouter', expect.objectContaining({ kinds: { 'a/chat': 'decision', 'typesafe/jev-1.13': 'decision' } }))
  })
})

describe('model check', () => {
  const custom: ModelProvider = { ...provider, id: 'local', name: 'local', custom: true, base_url: 'http://h/v1', api: 'openai-completions', models: [{ id: 'qwen', available: true, images: false }], model_kinds: {} }
  const customList: ModelProviderList = { ...list, data: [custom], protocols: ['openai-completions'] }

  it('shows what the check found with the reason of a failure, and turns on Sees images when images pass', async () => {
    vi.spyOn(api, 'checkProviderModel').mockResolvedValue({ model: 'qwen', text: { ok: true }, images: { ok: true }, tools: { ok: false, reason: 'It did not call the tool.' } })
    const user = userEvent.setup()
    render(<ModelProviderDialog provider={custom} list={customList} onClose={vi.fn()} onSaved={vi.fn()} />)
    await user.click(await screen.findByRole('button', { name: 'Check' }))
    expect(await screen.findByText('Text ✓ · Images ✓ · Tools ✗')).toBeTruthy()
    expect(screen.getByText('Tools: It did not call the tool.')).toBeTruthy()
    expect((screen.getByRole('switch', { name: 'Sees images' }) as HTMLInputElement).checked).toBe(true)
  })

  it('saves the Sees images switch', async () => {
    const save = vi.spyOn(api, 'saveModelProvider').mockResolvedValue(undefined as never)
    const user = userEvent.setup()
    render(<ModelProviderDialog provider={custom} list={customList} onClose={vi.fn()} onSaved={vi.fn()} />)
    await user.click(await screen.findByRole('switch', { name: 'Sees images' }))
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(save).toHaveBeenCalledWith('local', expect.objectContaining({ images: ['qwen'], no_images: [] }))
  })
})
