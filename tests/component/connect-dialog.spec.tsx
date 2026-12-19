// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MCP_CATALOG } from '@/connectors/mcp-catalog'
import type { DirectoryItem } from '@/connectors/directory'
import { ConnectDialog } from '@/ui/settings/ConnectDialog'

const connectMcp = vi.hoisted(() => vi.fn())
vi.mock('@/connectors/use-registry', () => ({ connectMcp, disconnectMcp: vi.fn() }))

afterEach(() => { cleanup(); connectMcp.mockReset() })

const linear = MCP_CATALOG.find((e) => e.id === 'linear')!
const item: DirectoryItem = { id: 'linear', name: 'Linear', category: 'project management', ways: ['composio', 'mcp'], composioSlug: 'linear', mcp: linear, connectedVia: [] }

describe('ConnectDialog', () => {
  it('offers both ways with Composio preselected and shows the MCP fields on choosing MCP', async () => {
    render(<ConnectDialog item={item} onClose={() => {}} onConnected={() => {}} />)
    expect(screen.getByRole('radio', { name: /Connect with Composio/ })).toBeChecked()
    expect(screen.queryByLabelText('Linear API key')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('radio', { name: /Add as MCP server/ }))
    expect(screen.getByLabelText('Linear API key')).toHaveAttribute('type', 'password')
  })

  it('connects the MCP server with the typed values', async () => {
    connectMcp.mockResolvedValue({})
    const onConnected = vi.fn()
    render(<ConnectDialog item={{ ...item, ways: ['mcp'] }} onClose={() => {}} onConnected={onConnected} />)
    await userEvent.type(screen.getByLabelText('Linear API key'), 'k123')
    await userEvent.click(screen.getByRole('button', { name: 'Connect' }))
    await waitFor(() => expect(onConnected).toHaveBeenCalled())
    expect(connectMcp).toHaveBeenCalledWith(linear, { Authorization: 'k123' })
  })

  it('shows the error and stays open when connecting fails', async () => {
    connectMcp.mockRejectedValue(new Error('Linear API key is required.'))
    render(<ConnectDialog item={{ ...item, ways: ['mcp'] }} onClose={() => {}} onConnected={() => {}} />)
    await userEvent.click(screen.getByRole('button', { name: 'Connect' }))
    expect(await screen.findByText('Linear API key is required.')).toBeInTheDocument()
  })
})
