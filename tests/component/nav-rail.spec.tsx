// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { BotIcon } from '@/ui/icons/BotIcon'
import { NavRail } from '@/ui/shell/NavRail'

describe('NavRail', () => {
  it('names each section and marks the current one', () => {
    render(<NavRail items={[{ id: 'chats', label: 'Chats', href: '/', icon: BotIcon, isCurrent: false }, { id: 'bots', label: 'Bots', href: '/bots', icon: BotIcon, isCurrent: true }]} />)
    expect(screen.getByRole('link', { name: 'Bots' }).getAttribute('aria-current')).toBe('page')
    expect(screen.getByRole('link', { name: 'Chats' }).getAttribute('aria-current')).toBeNull()
  })
})
