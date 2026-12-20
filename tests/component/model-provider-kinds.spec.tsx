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
