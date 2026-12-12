import { describe, expect, it } from 'vitest'
import { parseMcpPaste, type PastedServer } from '@/mcp/paste'

function servers(text: string): PastedServer[] {
  const r = parseMcpPaste(text)
  if (!r.ok) throw new Error(r.error)
  return r.servers
}

describe('parseMcpPaste', () => {
  it('reads a bare URL and names it from the host', () => {
    expect(servers('https://mcp.linear.app/mcp')[0]).toMatchObject({ name: 'linear', transport: 'http', url: 'https://mcp.linear.app/mcp' })
  })

  it('reads claude mcp add for http (headers, sse note) and stdio', () => {
    const [http] = servers('claude mcp add --transport http github https://api.example.com/mcp -H "Authorization: Bearer $GITHUB_TOKEN"')
    expect(http).toMatchObject({ name: 'github', transport: 'http' })
    expect(http.headers).toEqual([{ name: 'Authorization', value: '', gap: true, before: 'Bearer ', after: '', variable: 'GITHUB_TOKEN' }])
    expect(servers('claude mcp add -t sse -s user foo https://x.example.com/sse')[0].note).toMatch(/SSE/)
    const [stdio] = servers('claude mcp add db -e API_KEY=fake-token-123 -- npx -y fake-db-mcp --flag')
    expect(stdio).toMatchObject({ name: 'db', transport: 'stdio', command: 'npx', args: ['-y', 'fake-db-mcp', '--flag'] })
    expect(stdio.env).toEqual([{ name: 'API_KEY', value: 'fake-token-123' }])
  })

  it('reads claude mcp add-json and several lines', () => {
    const [one] = servers(`claude mcp add-json weather '{"type":"http","url":"https://w.example.com/mcp"}'`)
    expect(one).toMatchObject({ name: 'weather', url: 'https://w.example.com/mcp' })
    expect(servers('https://mcp.linear.app/mcp\nhttps://mcp.notion.com/mcp')).toHaveLength(2)
  })

  it('reads npx and docker run, keeping env values out of the docker args', () => {
    expect(servers('npx -y @modelcontextprotocol/server-github')[0]).toMatchObject({ name: 'github', command: 'npx', args: ['-y', '@modelcontextprotocol/server-github'] })
    const [d] = servers('docker run -i --rm -e GITHUB_TOKEN=fake-token-123 ghcr.io/github/github-mcp-server stdio')
    expect(d).toMatchObject({ name: 'github', command: 'docker', args: ['run', '-i', '--rm', '-e', 'GITHUB_TOKEN', 'ghcr.io/github/github-mcp-server', 'stdio'] })
    expect(d.env).toEqual([{ name: 'GITHUB_TOKEN', value: 'fake-token-123' }])
  })

  it('reads mcpServers JSON, a bare name map and one server object', () => {
    const a = servers('{"mcpServers":{"fs":{"command":"npx","args":["-y","fake-fs"],"env":{"NODE_ENV":"production","API_KEY":"YOUR_API_KEY"}}}}')
    expect(a[0]).toMatchObject({ name: 'fs', command: 'npx' })
    expect(a[0].env).toEqual([{ name: 'NODE_ENV', value: 'production' }, { name: 'API_KEY', value: '', gap: true, before: '', after: '' }])
    expect(servers('{"x":{"serverUrl":"https://x.example.com/mcp"}}')[0]).toMatchObject({ name: 'x', url: 'https://x.example.com/mcp' })
    expect(servers('{"url":"https://mcp.linear.app/mcp","headers":{"X-Key":"<KEY>"}}')[0].headers[0]).toMatchObject({ name: 'X-Key', gap: true })
  })

  it('marks gaps and keeps text around them', () => {
    const [s] = servers('{"url":"https://a.example.com","headers":{"Authorization":"Bearer ${TOKEN}","X-Empty":""}}')
    expect(s.headers[0]).toMatchObject({ gap: true, before: 'Bearer ', after: '' })
    expect(s.headers[1]).toMatchObject({ gap: true })
  })

  it('answers with an error word', () => {
    expect(parseMcpPaste('hello there')).toEqual({ ok: false, error: 'not_recognized' })
    expect(parseMcpPaste('{"mcpServers": ')).toEqual({ ok: false, error: 'bad_json' })
    expect(parseMcpPaste('{"mcpServers":{"a":{}}}')).toEqual({ ok: false, error: 'incomplete' })
  })
})
