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

const props = { identity: { owner: 'o', roles: [], displayName: 'O' }, theme: 'system' as const, canConfigureChannels: false }

// Settings moves with the native history API (no server round trip): the page's own address is what it reads.
const at = (search: string) => {
  nav.search = search
  window.history.replaceState(null, '', `/chat/s1${search === '' ? '' : `?${search}`}`)
  return vi.spyOn(window.history, 'replaceState')
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('Settings dialog', () => {
  it('stays closed without ?settings', () => {
    nav.search = ''
    render(<SettingsDialog {...props} />)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('shows the page from the address, switches pages and closes', async () => {
    const user = userEvent.setup()
    const moved = at('x=1&settings=vault')
    render(<SettingsDialog {...props} />)
    const dialog = screen.getByRole('dialog', { name: 'Settings' })
    expect(within(dialog).getByText('vault page')).toBeInTheDocument()
    expect(within(dialog).getByRole('link', { name: 'Sandboxes' })).toHaveAttribute('href', '/sandboxes')
    await user.click(within(dialog).getByText('Channels'))
    expect(moved).toHaveBeenLastCalledWith(null, '', '/chat/s1?x=1&settings=channels')
    expect(nav.replace).not.toHaveBeenCalled()
    await user.click(within(dialog).getByRole('button', { name: 'Close settings' }))
    expect(moved).toHaveBeenLastCalledWith(null, '', '/chat/s1?x=1')
  })

  it('search narrows the list and Enter opens the first match', async () => {
    const user = userEvent.setup()
    const moved = at('settings=general')
    render(<SettingsDialog {...props} />)
    await user.type(screen.getByRole('searchbox', { name: 'Search settings' }), 'password{Enter}')
    expect(screen.queryByText('Channels')).toBeNull()
    expect(moved).toHaveBeenLastCalledWith(null, '', '/chat/s1?settings=vault')
  })
})
