// The agent's own browser on this computer, as an MCP server the API connects to (streamable HTTP, JSON replies).
// This file is the protocol and the tool list; it knows nothing about Electron. `browser-host.mjs` supplies the pages.
// Tool names and inputs follow Playwright MCP's, so the guidance an agent already has applies.
import { createServer } from 'node:http'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { fileAddress, isFileAddress } from './browser-files.mjs'

/** The folder the chat works in, from the API with each request (percent-encoded). */
export const FOLDER_HEADER = 'x-agentry-folder'

/** A web page. Files are another matter (browser-files.mjs); chrome:, devtools: and data: addresses are never opened. */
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
  { name: 'browser_navigate', description: 'Navigate to a URL, or to an HTML file in the working folder by its full path', inputSchema: { type: 'object', properties: { url: { type: 'string', description: 'The URL to navigate to, or the full path of a file in the working folder' } }, required: ['url'] } },
  { name: 'browser_navigate_back', description: 'Go back to the previous page', inputSchema: { type: 'object', properties: {} } },
  { name: 'browser_snapshot', description: 'Capture an accessibility-style snapshot of the current page; better than a screenshot for acting on it', inputSchema: { type: 'object', properties: {} } },
  { name: 'browser_click', description: 'Click an element on the page', inputSchema: { type: 'object', properties: { element: { type: 'string', description: 'Human-readable element description' }, ref: REF }, required: ['ref'] } },
  { name: 'browser_type', description: 'Type text into an editable element', inputSchema: { type: 'object', properties: { element: { type: 'string', description: 'Human-readable element description' }, ref: REF, text: { type: 'string' }, submit: { type: 'boolean', description: 'Press Enter after typing' } }, required: ['ref', 'text'] } },
  { name: 'browser_select_option', description: 'Choose options in a drop-down list', inputSchema: { type: 'object', properties: { element: { type: 'string', description: 'Human-readable element description' }, ref: REF, values: { type: 'array', items: { type: 'string' }, description: 'The options to choose, by text or value' } }, required: ['ref', 'values'] } },
  { name: 'browser_press_key', description: 'Press a key, such as Enter, Tab, ArrowDown, PageDown, a single letter or Control+A', inputSchema: { type: 'object', properties: { key: { type: 'string' } }, required: ['key'] } },
  { name: 'browser_take_screenshot', description: 'Take a screenshot of the current page', inputSchema: { type: 'object', properties: {} } },
  { name: 'browser_wait_for', description: 'Wait for text to appear or for some seconds to pass', inputSchema: { type: 'object', properties: { time: { type: 'number', description: 'Seconds to wait (at most 30)' }, text: { type: 'string', description: 'Text to wait for' } } } },
]

const text = (value) => ({ content: [{ type: 'text', text: value }] })

/**
 * @param {{ page(id: string, profile?: string, folder?: string): { navigate(url: string): Promise<string>, back(): Promise<string>, snapshot(): Promise<string>, click(ref: string): Promise<string>, type(ref: string, value: string, submit: boolean): Promise<string>, select(ref: string, values: string[]): Promise<string>, key(key: string): Promise<string>, screenshot(): Promise<string>, wait(input: { time?: number, text?: string }): Promise<string> } }} host
 */
export function createToolRunner(host, { limitMs = 75_000 } = {}) {
  const act = async (id, name, args, profile, folder) => {
    const page = host.page(id, profile, folder)
    try {
      switch (name) {
        case 'browser_navigate': {
          const url = typeof args.url !== 'string' ? undefined : allowedUrl(args.url) ? args.url : fileAddress(args.url, folder)
          if (url === undefined) return { ...text(isFileAddress(args.url) ? 'This browser opens only pages, pictures and PDFs that are in the folder this chat works in. Copy the file there first.' : 'Only http and https addresses, and files in the working folder, can be opened.'), isError: true }
          return text(await page.navigate(url))
        }
        case 'browser_navigate_back': return text(await page.back())
        case 'browser_snapshot': return text(await page.snapshot())
        case 'browser_click': return text(await page.click(String(args.ref)))
        case 'browser_type': return text(await page.type(String(args.ref), String(args.text ?? ''), args.submit === true))
        case 'browser_select_option': return text(await page.select(String(args.ref), (Array.isArray(args.values) ? args.values : [args.values]).map(String)))
        case 'browser_press_key': return text(await page.key(String(args.key)))
        case 'browser_take_screenshot': return { content: [{ type: 'image', data: await page.screenshot(), mimeType: 'image/png' }] }
        case 'browser_wait_for': return text(await page.wait({ time: typeof args.time === 'number' ? Math.min(30, Math.max(0, args.time)) : undefined, text: typeof args.text === 'string' ? args.text : undefined }))
        default: return { ...text(`Unknown tool ${name}.`), isError: true }
      }
    } catch (error) {
      return { ...text(`${error instanceof Error ? error.message : String(error)}`), isError: true }
    }
  }
  // A page that never answers must not hold the agent's turn.
  return async function run(id, name, args = {}, profile = id, folder = undefined) {
    let timer
    const late = new Promise((resolve) => { timer = setTimeout(() => resolve({ ...text('The page did not answer in time. Try again or open another page.'), isError: true }), limitMs) })
    try { return await Promise.race([act(id, name, args, profile, folder), late]) } finally { clearTimeout(timer) }
  }
}

/** One JSON-RPC message in, the reply out (`undefined` for a notification). */
export async function answer(message, id, run, profile = id, folder = undefined) {
  const reply = (result) => ({ jsonrpc: '2.0', id: message.id, result })
  const fail = (code, msg) => ({ jsonrpc: '2.0', id: message.id, error: { code, message: msg } })
  if (message.id === undefined) return undefined
  switch (message.method) {
    case 'initialize': return reply({ protocolVersion: message.params?.protocolVersion ?? '2025-03-26', capabilities: { tools: {} }, serverInfo: { name: 'agentry-browser', version: '1' } })
    case 'ping': return reply({})
    case 'tools/list': return reply({ tools: TOOLS })
    case 'tools/call': return reply(await run(id, String(message.params?.name), message.params?.arguments ?? {}, profile, folder))
    default: return fail(-32601, 'Method not found')
  }
}

const folderOf = (value) => { try { return typeof value === 'string' && value !== '' ? decodeURIComponent(value) : undefined } catch { return undefined } }

const SAFE_ID = /^[A-Za-z0-9_-]{1,80}$/

/** @returns {Promise<string | undefined>} the body, or `undefined` when it is too large */
const bodyOf = (req) => new Promise((resolve) => {
  let body = ''
  req.setEncoding('utf8')
  req.on('data', (chunk) => { body += chunk; if (body.length > 1_000_000) { resolve(undefined); req.destroy() } })
  req.on('end', () => resolve(body))
  req.on('error', () => resolve(undefined))
})

/**
 * Starts the server on a free loopback port. Requests need `Authorization: Bearer <token>`.
 *   POST /mcp/<profile>/<chat>   the tools: each chat has its own page, with the sign-ins of `profile` (a bot, or the chat itself)
 *   GET  /view/<chat>            one picture of that page for the chat's Browser tab (204 until it has opened one)
 *   POST /input/<chat>           the person's mouse and keys while they have control: `{ commands: [{ method, params }] }`
 * @returns {Promise<{ url: string, token: string, close(): Promise<void> }>}
 */
export async function startBrowserServer(host) {
  const token = randomBytes(32).toString('hex')
  const want = Buffer.from(`Bearer ${token}`)
  const run = createToolRunner(host)
  const json = (res, value) => res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(value))
  async function handle(req, res) {
    const given = Buffer.from(String(req.headers.authorization ?? ''))
    if (given.length !== want.length || !timingSafeEqual(given, want)) return res.writeHead(401).end()
    const [kind, ...ids] = (req.url ?? '').split('?')[0].slice(1).split('/')
    if (!['mcp', 'view', 'input'].includes(kind) || ids.length !== (kind === 'mcp' ? 2 : 1) || !ids.every((id) => SAFE_ID.test(id))) return res.writeHead(404).end()
    if (req.method !== (kind === 'view' ? 'GET' : 'POST')) return res.writeHead(405).end()
    if (kind === 'view') {
      const frame = await Promise.resolve(host.view?.(ids[0])).catch(() => null)
      return frame ? json(res, frame) : res.writeHead(204).end()
    }
    const body = await bodyOf(req)
    if (body === undefined) return res.destroy()
    let parsed
    try { parsed = JSON.parse(body) } catch { return res.writeHead(400).end() }
    if (kind === 'input') {
      const done = Array.isArray(parsed?.commands) && await Promise.resolve(host.input?.(ids[0], parsed.commands)).catch(() => false)
      return res.writeHead(done ? 204 : 409).end()
    }
    const [profile, chat] = ids
    const folder = folderOf(req.headers[FOLDER_HEADER])
    const batch = Array.isArray(parsed) ? parsed : [parsed]
    const replies = (await Promise.all(batch.map((m) => answer(m, chat, run, profile, folder)))).filter((r) => r !== undefined)
    if (replies.length === 0) return res.writeHead(202).end()
    return json(res, Array.isArray(parsed) ? replies : replies[0])
  }
  const server = createServer((req, res) => { handle(req, res).catch(() => { if (!res.headersSent) res.writeHead(400); res.end() }) })
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve) })
  const { port } = server.address()
  return { url: `http://127.0.0.1:${port}/mcp`, token, close: () => new Promise((resolve) => { server.close(() => resolve()); server.closeAllConnections?.() }) }
}
