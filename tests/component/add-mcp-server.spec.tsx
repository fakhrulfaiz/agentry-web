// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AddMcpServerDialog } from '@/ui/agents/AddMcpServerDialog'

const { apiMock } = vi.hoisted(() => ({
  apiMock: {
    listVaultSecrets: vi.fn(async () => ({ object: 'list', enabled: true, data: [] })),
    saveVaultSecret: vi.fn(async (name: string) => ({ name })),
    addMcpServer: vi.fn(async () => ({ id: 'agent_1', tools: [] })),
    testMcpServer: vi.fn(async () => ({ ok: true, tools: [{ name: 'a' }, { name: 'b' }] })),
  },
}))
vi.mock('@/api/client', async (orig) => ({ ...(await orig<object>()), api: apiMock }))

afterEach(() => { cleanup(); vi.clearAllMocks() })

describe('AddMcpServerDialog', () => {
  it('saves the pasted gap to the Vault, then adds the server with a reference', async () => {
    const onAdded = vi.fn()
    render(<AddMcpServerDialog agentId="agent_1" usedLabels={[]} onClose={() => undefined} onAdded={onAdded} />)
    await userEvent.click(screen.getByRole('textbox', { name: /Paste it here/ }))
    await userEvent.paste('claude mcp add --transport http example https://mcp.example.com/mcp -H "Authorization: Bearer $EXAMPLE_TOKEN"')
    const add = screen.getByRole('button', { name: 'Add' })
    expect(add).toHaveAttribute('aria-disabled', 'true')
    await userEvent.type(await screen.findByLabelText(/Value for EXAMPLE_TOKEN/), 'fake-token-123')
    await userEvent.click(screen.getByRole('button', { name: 'Test connection' }))
    expect(await screen.findByText('Connected: 2 tools')).toBeInTheDocument()
    expect(apiMock.testMcpServer).toHaveBeenCalledWith({ type: 'http', server_url: 'https://mcp.example.com/mcp', headers: { Authorization: 'Bearer fake-token-123' } }, 'agent_1')
    await userEvent.click(add)
    await waitFor(() => expect(apiMock.addMcpServer).toHaveBeenCalled())
    expect(apiMock.saveVaultSecret).toHaveBeenCalledWith('EXAMPLE_TOKEN', { value: 'fake-token-123', agents: ['agent_1'], note: 'For the example MCP server' })
    expect(apiMock.addMcpServer).toHaveBeenCalledWith('agent_1', {
      server_label: 'example',
      transport: { type: 'http', server_url: 'https://mcp.example.com/mcp', headers: { Authorization: 'Bearer {{vault.EXAMPLE_TOKEN}}' } },
    })
    expect(onAdded).toHaveBeenCalled()
  })

  it('keeps a typed value when the paste is edited', async () => {
    render(<AddMcpServerDialog agentId="agent_1" usedLabels={[]} onClose={() => undefined} onAdded={() => undefined} />)
    const paste = screen.getByRole('textbox', { name: /Paste it here/ })
    await userEvent.click(paste)
    await userEvent.paste('claude mcp add --transport http example https://mcp.example.com/mcp -H "Authorization: Bearer $EXAMPLE_TOKEN"')
    await userEvent.type(await screen.findByLabelText(/Value for EXAMPLE_TOKEN/), 'fake-token-123')
    await userEvent.type(paste, ' ')
    expect(screen.getByLabelText(/Value for EXAMPLE_TOKEN/)).toHaveValue('fake-token-123')
  })
})
