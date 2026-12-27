// @vitest-environment jsdom
import '../helpers/dom'
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { replace, listeners } = vi.hoisted(() => ({ replace: vi.fn(), listeners: new Set<() => void>() }))
// Next keeps useSearchParams in step with history.replaceState; this stand-in does the same.
vi.mock('next/navigation', async () => {
  const { useSyncExternalStore } = await import('react')
  return {
  useSearchParams: () => {
    const search = useSyncExternalStore((l: () => void) => { listeners.add(l); return () => listeners.delete(l) }, () => window.location.search)
    return new URLSearchParams(search)
  },
  useRouter: () => ({ replace, refresh: vi.fn(), push: vi.fn() }),
  usePathname: () => '/settings',
} })

import { PluginsPage } from '@/ui/plugins/PluginsPage'
import { pluginsTabOf } from '@/ui/plugins/tab'

beforeEach(() => {
  replace.mockClear()
  window.history.replaceState(null, '', '/plugins?tab=connectors')
  const real = window.history.replaceState.bind(window.history)
  vi.spyOn(window.history, 'replaceState').mockImplementation((state, unused, url) => { real(state, unused, url); replace(url); listeners.forEach((l) => l()) })
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('PluginsPage', () => {
  it('renders Connectors tab by default', () => {
    render(<PluginsPage tab="connectors" connectors={<p>dir</p>} addons={<p>ADDONS</p>} mcp={<p>mcp</p>} tools={<p>tools</p>} skills={<p>sk</p>} />)
    expect(screen.getByRole('button', { name: 'Connectors' })).toHaveAttribute('aria-current', 'true')
    expect(screen.getByText('dir')).toBeInTheDocument()
    expect(screen.queryByText('sk')).toBeNull()
  })

  it('opens Tools for no tab and for the old app-tools link', () => {
    expect(pluginsTabOf(undefined)).toBe('tools')
    expect(pluginsTabOf('app-tools')).toBe('tools')
    expect(screen.queryByRole('button', { name: 'App tools' })).toBeNull()
  })

  it('switching to Skills updates the URL', async () => {
    const user = userEvent.setup()
    render(<PluginsPage tab="connectors" connectors={<p>dir</p>} addons={<p>ADDONS</p>} mcp={<p>mcp</p>} tools={<p>tools</p>} skills={<p>sk</p>} />)
    await user.click(screen.getByRole('button', { name: 'Skills' }))
    expect(replace).toHaveBeenCalledWith('/plugins?tab=skills')
    expect(screen.getByText('sk')).toBeInTheDocument()
  })

  it('has an MCP servers tab', async () => {
    const user = userEvent.setup()
    render(<PluginsPage tab="connectors" connectors={<p>dir</p>} addons={<p>ADDONS</p>} mcp={<p>mcp</p>} tools={<p>tools</p>} skills={<p>sk</p>} />)
    await user.click(screen.getByRole('button', { name: 'MCP servers' }))
    expect(replace).toHaveBeenCalledWith('/plugins?tab=mcp')
  })

  it('has a Tools tab', async () => {
    const user = userEvent.setup()
    render(<PluginsPage tab="connectors" connectors={<p>dir</p>} addons={<p>ADDONS</p>} mcp={<p>mcp</p>} tools={<p>tools</p>} skills={<p>sk</p>} />)
    await user.click(screen.getByRole('button', { name: 'Tools' }))
    expect(replace).toHaveBeenCalledWith('/plugins?tab=tools')
  })
})