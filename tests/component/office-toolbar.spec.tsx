// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { OfficeToolbar } from '@/ui/bots/office/OfficeToolbar'

afterEach(cleanup)

const bar = (over: Partial<Parameters<typeof OfficeToolbar>[0]> = {}) => (
  <OfficeToolbar
    isWalking={false}
    onWalkChange={vi.fn()}
    onFind={vi.fn()}
    isSoundOn={false}
    onSoundChange={vi.fn()}
    onShortcuts={vi.fn()}
    needsCount={0}
    onNeeds={vi.fn()}
    notice={null}
    {...over}
  />
)

describe('office toolbar', () => {
  it('shows how many bots need you and goes to the next one', async () => {
    const onNeeds = vi.fn()
    render(bar({ needsCount: 2, onNeeds }))
    await userEvent.click(screen.getByRole('button', { name: '2 need you' }))
    expect(onNeeds).toHaveBeenCalledTimes(1)
  })

  it('says 1 needs you for one bot and shows nothing for none', () => {
    const { rerender } = render(bar({ needsCount: 1 }))
    expect(screen.getByRole('button', { name: '1 needs you' })).toBeInTheDocument()
    rerender(bar())
    expect(screen.queryByRole('button', { name: /need/ })).toBeNull()
  })

  it('shows Walk pressed while walking', () => {
    const { rerender } = render(bar({ isWalking: true }))
    expect(screen.getByRole('button', { name: 'Walk' })).toHaveAttribute('aria-pressed', 'true')
    rerender(bar({ isWalking: false }))
    expect(screen.getByRole('button', { name: 'Walk' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('announces a notice', () => {
    render(bar({ notice: 'Nobody needs you' }))
    expect(screen.getByText('Nobody needs you').closest('[role=status]')).not.toBeNull()
  })
})
