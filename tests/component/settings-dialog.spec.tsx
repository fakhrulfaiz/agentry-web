// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

const nav = vi.hoisted(() => ({ search: '', replace: vi.fn(), push: vi.fn() }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: nav.push, replace: nav.replace, refresh: vi.fn() }),
  usePathname: () => '/chat/s1',
  useSearchParams: () => new URLSearchParams(nav.search),
}))
vi.mock('@/ui/settings/VaultPage', () => ({ VaultPage: () => <p>vault page</p> }))
vi.mock('@/ui/settings/ChannelsPage', () => ({ ChannelsPage: () => <p>channels page</p> }))
vi.mock('@/ui/settings/SettingsForm', () => ({ SettingsForm: () => <p>general page</p> }))

import { SettingsDialog } from '@/ui/settings/SettingsDialog'

const props = { identity: { owner: 'o', roles: [], displayName: 'O' }, theme: 'system' as const, model: null, canConfigureChannels: false }

afterEach(() => {
  cleanup()
  nav.replace.mockReset()
})

describe('Settings dialog', () => {
  it('stays closed without ?settings', () => {
    nav.search = ''
    render(<SettingsDialog {...props} />)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('shows the page from the address, switches pages and closes', async () => {
    const user = userEvent.setup()
    nav.search = 'x=1&settings=vault'
    render(<SettingsDialog {...props} />)
    const dialog = screen.getByRole('dialog', { name: 'Settings' })
    expect(within(dialog).getByText('vault page')).toBeInTheDocument()
    expect(within(dialog).getByRole('link', { name: 'Sandboxes' })).toHaveAttribute('href', '/sandboxes')
    await user.click(within(dialog).getByText('Channels'))
    expect(nav.replace).toHaveBeenLastCalledWith('/chat/s1?x=1&settings=channels', { scroll: false })
    await user.click(within(dialog).getByRole('button', { name: 'Close settings' }))
    expect(nav.replace).toHaveBeenLastCalledWith('/chat/s1?x=1', { scroll: false })
  })

  it('search narrows the list and Enter opens the first match', async () => {
    const user = userEvent.setup()
    nav.search = 'settings=general'
    render(<SettingsDialog {...props} />)
    await user.type(screen.getByRole('searchbox', { name: 'Search settings' }), 'password{Enter}')
    expect(screen.queryByText('Channels')).toBeNull()
    expect(nav.replace).toHaveBeenLastCalledWith('/chat/s1?settings=vault', { scroll: false })
  })
})
