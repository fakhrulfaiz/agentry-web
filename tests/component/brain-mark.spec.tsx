// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BrainButton } from '@/ui/bots/BrainMark'

afterEach(() => cleanup())

describe('the brain button beside a bot\'s name', () => {
  it('shows the agent\'s icon, names it and its model, and opens on click', async () => {
    const onClick = vi.fn()
    const { container } = render(<BrainButton brain={{ tool: 'codex', model: 'gpt-5' }} onClick={onClick} />)
    expect(container.querySelector('img')).toHaveAttribute('src', '/logos/openai.svg')
    await userEvent.click(screen.getByRole('button', { name: 'Brain: Codex, gpt-5' }))
    expect(onClick).toHaveBeenCalled()
  })

  it('is not there for a bot on Agentry\'s own loop', () => {
    render(<BrainButton brain={null} onClick={vi.fn()} />)
    expect(screen.queryByRole('button')).toBeNull()
  })
})
