// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({ usePathname: () => '/plugins' }))

import { api } from '@/api/client'
import type { McpServer, VaultSecret } from '@/api/types'
import { McpServersPanel } from '@/ui/plugins/McpServersPanel'

beforeEach(() => {
  vi.spyOn(api, 'listMcpServers').mockResolvedValue({ object: 'list', data: [] })
  vi.spyOn(api, 'listAgents').mockResolvedValue({ object: 'list', data: [] } as never)
  vi.spyOn(api, 'listVaultSecrets').mockResolvedValue({ object: 'list', data: [] } as never)
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

async function paste(config: object) {
  render(<McpServersPanel />)
  await userEvent.click(await screen.findByRole('button', { name: 'Add MCP server' }))
  const box = screen.getByLabelText('Paste it here')
  fireEvent.change(box, { target: { value: JSON.stringify(config) } })
  fireEvent.blur(box)
}

describe('Add MCP server', () => {
  it('saves keys from pasted JSON under names the Vault accepts, and references them', async () => {
    const save = vi.spyOn(api, 'saveVaultSecret').mockResolvedValue({} as VaultSecret)
    const create = vi.spyOn(api, 'createMcpServer').mockResolvedValue({} as McpServer)
    await paste({ mcpServers: { linear: { url: 'https://mcp.example.com/mcp', headers: { Authorization: 'Bearer sk-fake-value-123456' } } } })
    await userEvent.click(await screen.findByRole('button', { name: 'Add server' }))
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1))
    const name = save.mock.calls[0]![0]
    expect(name).toMatch(/^[A-Z][A-Z0-9_]{0,63}$/)
    expect(create.mock.calls[0]![0].transport).toMatchObject({ headers: { Authorization: expect.stringContaining(`{{vault.${name}}}`) } })
  })

  it('says so instead of saving only the first of several servers', async () => {
    const create = vi.spyOn(api, 'createMcpServer').mockResolvedValue({} as McpServer)
    await paste({ mcpServers: { one: { url: 'https://one.example.com/mcp' }, two: { url: 'https://two.example.com/mcp' } } })
    expect(await screen.findByText(/This has 2 servers/)).toBeInTheDocument()
    expect(create).not.toHaveBeenCalled()
  })
})
