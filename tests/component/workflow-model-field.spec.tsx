// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import '../helpers/dom'
import { api } from '@/api/client'
import { ModelField } from '@/ui/workflows/ModelField'

afterEach(() => { cleanup(); vi.restoreAllMocks() })

describe('a step\'s model field', () => {
  it('keeps a typed model id that is not in the list', async () => {
    vi.spyOn(api, 'models').mockResolvedValue([{ id: 'deepseek-flash', available: true }])
    render(<ModelField value="typesafe/jev-1.13" onChange={vi.fn()} />)
    expect(await screen.findByDisplayValue('typesafe/jev-1.13')).toBeTruthy()
  })

  it('offers the model list, and the default when empty', async () => {
    vi.spyOn(api, 'models').mockResolvedValue([{ id: 'deepseek-flash', available: true }, { id: 'other-model', available: true }])
    const user = userEvent.setup()
    const change = vi.fn()
    render(<ModelField value="" onChange={change} />)
    await user.click(await screen.findByRole('button', { name: /model/i }))
    await user.click(await screen.findByRole('option', { name: 'other-model' }))
    expect(change).toHaveBeenCalledWith('other-model')
  })

  it('asks for the kinds of model it is given', async () => {
    const models = vi.spyOn(api, 'models').mockResolvedValue([{ id: 'm', available: true }])
    render(<ModelField value="" onChange={vi.fn()} kinds={['chat', 'decision']} />)
    await screen.findByRole('button', { name: /model/i })
    expect(models).toHaveBeenCalledWith(['chat', 'decision'])
  })
})
