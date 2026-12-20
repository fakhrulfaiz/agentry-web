// The agent's own browser on this computer, as an MCP server the API connects to (streamable HTTP, JSON replies).
// This file is the protocol and the tool list; it knows nothing about Electron. `browser-host.mjs` supplies the pages.
// Tool names and inputs follow Playwright MCP's, so the guidance an agent already has applies.
import { createServer } from 'node:http'
import { randomBytes, timingSafeEqual } from 'node:crypto'

/** Only web pages: no file:, chrome:, devtools: or data: addresses for an agent to open. */
export function allowedUrl(text) {
  try {
    const url = new URL(text)
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

const REF = { type: 'string', description: 'Exact target element reference from the page snapshot' }
export const TOOLS = [
  { name: 'browser_navigate', description: 'Navigate to a URL', inputSchema: { type: 'object', properties: { url: { type: 'string', description: 'The URL to navigate to' } }, required: ['url'] } },
  { name: 'browser_navigate_back', description: 'Go back to the previous page', inputSchema: { type: 'object', properties: {} } },
  { name: 'browser_snapshot', description: 'Capture an accessibility-style snapshot of the current page; better than a screenshot for acting on it', inputSchema: { type: 'object', properties: {} } },
  { name: 'browser_click', description: 'Click an element on the page', inputSchema: { type: 'object', properties: { element: { type: 'string', description: 'Human-readable element description' }, ref: REF }, required: ['ref'] } },
  { name: 'browser_type', description: 'Type text into an editable element', inputSchema: { type: 'object', properties: { element: { type: 'string', description: 'Human-readable element description' }, ref: REF, text: { type: 'string' }, submit: { type: 'boolean', description: 'Press Enter after typing' } }, required: ['ref', 'text'] } },
  { name: 'browser_press_key', description: 'Press a key, such as Enter, Tab, ArrowDown or a single letter', inputSchema: { type: 'object', properties: { key: { type: 'string' } }, required: ['key'] } },
  { name: 'browser_take_screenshot', description: 'Take a screenshot of the current page', inputSchema: { type: 'object', properties: {} } },
  { name: 'browser_wait_for', description: 'Wait for text to appear or for some seconds to pass', inputSchema: { type: 'object', properties: { time: { type: 'number', description: 'Seconds to wait (at most 30)' }, text: { type: 'string', description: 'Text to wait for' } } } },
]

const text = (value) => ({ content: [{ type: 'text', text: value }] })

/**
 * @param {{ page(id: string): { navigate(url: string): Promise<string>, back(): Promise<string>, snapshot(): Promise<string>, click(ref: string): Promise<string>, type(ref: string, value: string, submit: boolean): Promise<string>, key(key: string): Promise<string>, screenshot(): Promise<string>, wait(input: { time?: number, text?: string }): Promise<string> } }} host
 */
export function createToolRunner(host) {
  return async function run(id, name, args = {}) {
    const page = host.page(id)
    try {
      switch (name) {
        case 'browser_navigate':
          if (typeof args.url !== 'string' || !allowedUrl(args.url)) return { ...text('Only http and https addresses can be opened.'), isError: true }
          return text(await page.navigate(args.url))
        case 'browser_navigate_back': return text(await page.back())
        case 'browser_snapshot': return text(await page.snapshot())
        case 'browser_click': return text(await page.click(String(args.ref)))
        case 'browser_type': return text(await page.type(String(args.ref), String(args.text ?? ''), args.submit === true))
        case 'browser_press_key': return text(await page.key(String(args.key)))
        case 'browser_take_screenshot': return { content: [{ type: 'image', data: await page.screenshot(), mimeType: 'image/png' }] }
        case 'browser_wait_for': return text(await page.wait({ time: typeof args.time === 'number' ? Math.min(30, Math.max(0, args.time)) : undefined, text: typeof args.text === 'string' ? args.text : undefined }))
        default: return { ...text(`Unknown tool ${name}.`), isError: true }
      }
    } catch (error) {
      return { ...text(`${error instanceof Error ? error.message : String(error)}`), isError: true }
    }
  }
}

/** One JSON-RPC message in, the reply out (`undefined` for a notification). */
export async function answer(message, id, run) {
  const reply = (result) => ({ jsonrpc: '2.0', id: message.id, result })
  const fail = (code, msg) => ({ jsonrpc: '2.0', id: message.id, error: { code, message: msg } })
  if (message.id === undefined) return undefined
  switch (message.method) {
    case 'initialize': return reply({ protocolVersion: message.params?.protocolVersion ?? '2025-03-26', capabilities: { tools: {} }, serverInfo: { name: 'agentry-browser', version: '1' } })
    case 'ping': return reply({})
    case 'tools/list': return reply({ tools: TOOLS })
    case 'tools/call': return reply(await run(id, String(message.params?.name), message.params?.arguments ?? {}))
    default: return fail(-32601, 'Method not found')
  }
}

const SAFE_ID = /^[A-Za-z0-9_-]{1,80}$/

/**
 * Starts the server on a free loopback port. Requests need `Authorization: Bearer <token>`; the path is `/mcp/<id>`
 * and each id (a bot or chat) gets its own pages.
 * @returns {Promise<{ url: string, token: string, close(): Promise<void> }>}
 */
export async function startBrowserServer(host) {
  const token = randomBytes(32).toString('hex')
  const want = Buffer.from(`Bearer ${token}`)
  const run = createToolRunner(host)
  const server = createServer((req, res) => {
    const given = Buffer.from(String(req.headers.authorization ?? ''))
    const match = /^\/mcp\/([^/?]+)$/.exec(req.url ?? '')
    const view = /^\/view\/([^/?]+)$/.exec(req.url ?? '')
    if (given.length !== want.length || !timingSafeEqual(given, want)) { res.writeHead(401).end(); return }
    // The picture of one bot's page for the chat's Browser tab: 204 until it has opened one.
    if (view && SAFE_ID.test(view[1]) && req.method === 'GET') {
      Promise.resolve(host.view?.(view[1])).then((frame) => {
        if (!frame) res.writeHead(204).end()
        else res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(frame))
      }, () => res.writeHead(204).end())
      return
    }
    if (!match || !SAFE_ID.test(match[1])) { res.writeHead(404).end(); return }
    if (req.method !== 'POST') { res.writeHead(405).end(); return }
    let body = ''
    req.setEncoding('utf8')
    req.on('data', (chunk) => { body += chunk; if (body.length > 1_000_000) req.destroy() })
    req.on('end', async () => {
      try {
        const parsed = JSON.parse(body)
        const batch = Array.isArray(parsed) ? parsed : [parsed]
        const replies = (await Promise.all(batch.map((m) => answer(m, match[1], run)))).filter((r) => r !== undefined)
        if (replies.length === 0) { res.writeHead(202).end(); return }
        res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(Array.isArray(parsed) ? replies : replies[0]))
      } catch {
        res.writeHead(400).end()
      }
    })
  })
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve) })
  const { port } = server.address()
  return { url: `http://127.0.0.1:${port}/mcp`, token, close: () => new Promise((resolve) => { server.close(() => resolve()); server.closeAllConnections?.() }) }
}
