import { describe, expect, it, vi } from 'vitest'
import { connectMcp, vaultNameFor } from '@/connectors/use-registry'
import { MCP_CATALOG } from '@/connectors/mcp-catalog'

describe('connector registry', () => {
  it('vaultNameFor builds upper snake names', () => {
    expect(vaultNameFor('context7', 'api-key')).toBe('CONTEXT7_API_KEY')
    expect(vaultNameFor('stripe', 'Authorization')).toBe('STRIPE_AUTHORIZATION')
    expect(vaultNameFor('7z', 'x')).toBe('MCP_7Z_X')
  })

  it('a secret value never appears in the created server payload', async () => {
    const entry = MCP_CATALOG.find((e) => e.id === 'linear')!
    const field = entry.fields[0]!
    const create = vi.fn(async (input: unknown) => ({ id: 'srv1', ...(input as object) }))
    const save = vi.fn(async () => ({}))
    const client = {
      listVaultSecrets: vi.fn(async () => ({ data: [] })),
      saveVaultSecret: save,
      createMcpServer: create,
      testMcpServerById: vi.fn(async () => ({ ok: true })),
      deleteMcpServer: vi.fn(),
    } as never
    await connectMcp(entry, { [field.name]: 'lin_api_SECRET123' }, client)
    const payload = JSON.stringify(create.mock.calls[0])
    expect(payload).not.toContain('SECRET123')
    expect(payload).toContain('Bearer {{vault.LINEAR_AUTHORIZATION}}')
    expect(save).toHaveBeenCalledWith('LINEAR_AUTHORIZATION', { kind: 'value', value: 'lin_api_SECRET123' })
  })
})
