/**
 * Reads what a person pastes to add an MCP server: a URL, a `claude mcp add` line, an npx/uvx/docker command or a
 * JSON config. Pure; nothing here touches the network. Every header and env value comes back as a `PastedSecret`,
 * and a value the paste could not give (a `$VAR`, `<KEY>`, `YOUR_KEY`, empty) is marked as a gap to fill.
 */

export interface PastedSecret {
  name: string
  /** The value as pasted; empty for a gap. */
  value: string
  /** The paste did not give the value (`$VAR`, `${VAR}`, `<…>`, `YOUR_…`, empty). */
  gap?: boolean
  /** Text around a gap that is kept (`Bearer $TOKEN` → before `Bearer `). */
  before?: string
  after?: string
  /** The variable a gap named (`$GITHUB_TOKEN` → `GITHUB_TOKEN`), a good Vault name. */
  variable?: string
}

export interface PastedServer {
  /** Lowercase `[a-z0-9_-]`, at most 32 characters. */
  name: string
  transport: 'http' | 'stdio'
  /** http only. */
  url: string
  /** stdio only. */
  command: string
  args: string[]
  headers: PastedSecret[]
  env: PastedSecret[]
  /** Something the person should know (SSE saved as HTTP). */
  note?: string
}

export type McpPasteResult =
  | { ok: true; servers: PastedServer[] }
  | { ok: false; error: 'not_recognized' | 'bad_json' | 'incomplete' }

type Fail = 'not_recognized' | 'bad_json' | 'incomplete'

class PasteError extends Error {
  constructor(readonly code: Fail) {
    super(code)
  }
}

const URL_RE = /^https?:\/\//i
const ENV_ASSIGN = /^[A-Za-z_][A-Za-z0-9_]*=/
const SSE_NOTE = 'SSE servers are saved as streamable HTTP.'

/** A server name from any text: lowercase, `[a-z0-9_-]`, at most 32 characters. */
export function sanitizeServerName(raw: string): string {
  const name = raw.toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32).replace(/-+$/g, '')
  return name === '' ? 'server' : name
}

function nameFromUrl(url: string): string {
  try {
    const labels = new URL(url).hostname.split('.').filter((l) => l !== '')
    if (labels.every((l) => /^\d+$/.test(l))) return 'server'
    while (labels.length > 2 && ['mcp', 'www', 'api', 'app'].includes(labels[0])) labels.shift()
    return sanitizeServerName(labels[0] ?? 'server')
  } catch {
    return 'server'
  }
}

function nameFromPackage(spec: string): string {
  let base = spec.replace(/^.*\//, '')
  base = base.replace(/@[^@]*$/, '').replace(/:[^:]*$/, '')
  const trimmed = base
    .replace(/^(mcp-server-|server-|mcp-)/, '')
    .replace(/(-mcp-server|-mcp|-server)$/, '')
  return sanitizeServerName(trimmed === '' ? base : trimmed)
}

/** Split shell-ish text into tokens: single and double quotes, backslash escapes. */
export function tokenize(line: string): string[] {
  const out: string[] = []
  let cur = ''
  let has = false
  let quote: '"' | "'" | null = null
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i]
    if (quote === "'") {
      if (ch === "'") quote = null
      else cur += ch
    } else if (quote === '"') {
      if (ch === '"') quote = null
      else if (ch === '\\' && i + 1 < line.length && '"\\$`'.includes(line[i + 1])) { i += 1; cur += line[i] }
      else cur += ch
    } else if (ch === "'" || ch === '"') {
      quote = ch
      has = true
    } else if (ch === '\\' && i + 1 < line.length) {
      i += 1
      cur += line[i]
      has = true
    } else if (/\s/.test(ch)) {
      if (cur !== '' || has) out.push(cur)
      cur = ''
      has = false
    } else {
      cur += ch
      has = true
    }
  }
  if (cur !== '' || has) out.push(cur)
  return out
}

const PLACEHOLDER_REST = /^(your[_-]|x{3,}|\*{3,}|<)/i
const PLACEHOLDER_END = /([_-]here|\.\.\.)$/i

/** A header or env value as a secret, marking the parts the paste could not give. */
export function toSecret(name: string, raw: string): PastedSecret {
  const value = raw.trim()
  if (value === '') return { name, value: '', gap: true, before: '', after: '' }
  const ref = /\$\{[A-Za-z_][A-Za-z0-9_]*\}|\$[A-Za-z_][A-Za-z0-9_]*|<[^<>\n]+>/.exec(value)
  if (ref) {
    const variable = /^\$\{?([A-Za-z_][A-Za-z0-9_]*)\}?$/.exec(ref[0])?.[1]
    return { name, value: '', gap: true, before: value.slice(0, ref.index), after: value.slice(ref.index + ref[0].length), ...(variable ? { variable } : {}) }
  }
  const prefix = /^(Bearer|Basic|Token)\s+/i.exec(value)
  const rest = prefix ? value.slice(prefix[0].length) : value
  if (PLACEHOLDER_REST.test(rest) || PLACEHOLDER_END.test(rest)) {
    return { name, value: '', gap: true, before: prefix ? prefix[0] : '', after: '' }
  }
  return { name, value: raw }
}

function addSecret(list: PastedSecret[], secret: PastedSecret) {
  const at = list.findIndex((s) => s.name.toLowerCase() === secret.name.toLowerCase())
  if (at >= 0) list[at] = secret
  else list.push(secret)
}

function httpServer(name: string, url: string, headers: PastedSecret[], note?: string): PastedServer {
  return { name, transport: 'http', url, command: '', args: [], headers, env: [], ...(note ? { note } : {}) }
}

function stdioServer(name: string, command: string, args: string[], env: PastedSecret[]): PastedServer {
  return { name, transport: 'stdio', url: '', command, args, headers: [], env }
}

function headerFrom(text: string): PastedSecret | null {
  const at = text.indexOf(':')
  if (at <= 0) return null
  return toSecret(text.slice(0, at).trim(), text.slice(at + 1))
}

/** `claude mcp add …` (tokens after `add`). */
function parseClaudeAdd(tokens: string[]): PastedServer {
  let transport: string | null = null
  const headers: PastedSecret[] = []
  const env: PastedSecret[] = []
  const positional: string[] = []
  let command: string[] | null = null
  const valueFlags = new Set(['-s', '--scope', '--callback-port', '--client-id', '--client-secret'])
  for (let i = 0; i < tokens.length; i += 1) {
    const t = tokens[i]
    if (t === '--') {
      command = tokens.slice(i + 1)
      break
    }
    if (t === '-t' || t === '--transport') {
      transport = (tokens[i + 1] ?? '').toLowerCase()
      i += 1
    } else if (t.startsWith('--transport=')) {
      transport = t.slice('--transport='.length).toLowerCase()
    } else if (t === '-e' || t === '--env') {
      while (i + 1 < tokens.length && ENV_ASSIGN.test(tokens[i + 1])) {
        i += 1
        const eq = tokens[i].indexOf('=')
        addSecret(env, toSecret(tokens[i].slice(0, eq), tokens[i].slice(eq + 1)))
      }
    } else if (t === '-H' || t === '--header') {
      while (i + 1 < tokens.length && headerFrom(tokens[i + 1]) !== null && !URL_RE.test(tokens[i + 1])) {
        i += 1
        addSecret(headers, headerFrom(tokens[i])!)
      }
    } else if (valueFlags.has(t)) {
      i += 1
    } else if (t.startsWith('-') && t.length > 1) {
      // an unknown flag: skipped
    } else {
      positional.push(t)
    }
  }
  const name = positional[0]
  if (name === undefined) throw new PasteError('incomplete')
  if (command !== null) {
    if (command.length === 0) throw new PasteError('incomplete')
    return stdioServer(sanitizeServerName(name), command[0], command.slice(1), env)
  }
  const target = positional[1]
  if (target === undefined) throw new PasteError('incomplete')
  if (transport !== 'stdio' && URL_RE.test(target)) {
    return httpServer(sanitizeServerName(name), target, headers, transport === 'sse' ? SSE_NOTE : undefined)
  }
  if (transport === 'http' || transport === 'sse') throw new PasteError('incomplete')
  return stdioServer(sanitizeServerName(name), target, positional.slice(2), env)
}

const DOCKER_VALUE_FLAGS = new Set(['-v', '--volume', '-p', '--publish', '--name', '-w', '--workdir', '-u', '--user', '--network', '--net', '--entrypoint', '--mount', '-l', '--label', '--env-file', '--platform', '-h', '--hostname', '--add-host', '--memory', '-m', '--cpus'])

/** `docker run …` (tokens after `run`): `-e K=V` becomes `-e K` plus a process env value, so no secret sits in the args. */
function parseDockerRun(tokens: string[], env: PastedSecret[]): PastedServer {
  const args: string[] = ['run']
  let i = 0
  let image = ''
  for (; i < tokens.length; i += 1) {
    const t = tokens[i]
    if (t === '-e' || t === '--env') {
      const spec = tokens[i + 1] ?? ''
      i += 1
      const eq = spec.indexOf('=')
      if (eq < 0) {
        args.push('-e', spec)
        addSecret(env, { name: spec, value: '', gap: true, before: '', after: '' })
      } else {
        args.push('-e', spec.slice(0, eq))
        addSecret(env, toSecret(spec.slice(0, eq), spec.slice(eq + 1)))
      }
    } else if (DOCKER_VALUE_FLAGS.has(t)) {
      args.push(t, tokens[i + 1] ?? '')
      i += 1
    } else if (t.startsWith('-')) {
      args.push(t)
    } else {
      image = t
      args.push(...tokens.slice(i))
      break
    }
  }
  if (image === '') throw new PasteError('incomplete')
  return stdioServer(nameFromPackage(image), 'docker', args, env)
}

/** One command line: `[K=V…] npx|uvx|bunx|pnpm dlx|docker run …`. */
function parseRunner(tokens: string[]): PastedServer {
  const env: PastedSecret[] = []
  let at = 0
  while (at < tokens.length && ENV_ASSIGN.test(tokens[at])) {
    const eq = tokens[at].indexOf('=')
    addSecret(env, toSecret(tokens[at].slice(0, eq), tokens[at].slice(eq + 1)))
    at += 1
  }
  const rest = tokens.slice(at)
  const [cmd, second] = rest
  if (cmd === 'docker' && second === 'run') return parseDockerRun(rest.slice(2), env)
  const isRunner = cmd === 'npx' || cmd === 'uvx' || cmd === 'bunx' || (cmd === 'pnpm' && second === 'dlx') || (cmd === 'bun' && second === 'x')
  if (!isRunner) throw new PasteError('not_recognized')
  const skip = cmd === 'pnpm' || cmd === 'bun' ? 2 : 1
  const pkg = rest.slice(skip).find((t) => !t.startsWith('-'))
  if (pkg === undefined) throw new PasteError('incomplete')
  return stdioServer(nameFromPackage(pkg), cmd, rest.slice(1), env)
}

function parseLine(line: string): PastedServer {
  const tokens = tokenize(line)
  if (tokens.length === 0) throw new PasteError('not_recognized')
  if (tokens.length === 1 && URL_RE.test(tokens[0])) return httpServer(nameFromUrl(tokens[0]), tokens[0], [])
  if (tokens[0] === 'claude' && tokens[1] === 'mcp' && tokens[2] === 'add') return parseClaudeAdd(tokens.slice(3))
  if (tokens[0] === 'claude' && tokens[1] === 'mcp' && tokens[2] === 'add-json') {
    const pos = tokens.slice(3).filter((t, i, all) => !t.startsWith('-') && !(i > 0 && ['-s', '--scope'].includes(all[i - 1])))
    if (pos.length < 2) throw new PasteError('incomplete')
    let parsed: unknown
    try {
      parsed = JSON.parse(pos[1])
    } catch {
      throw new PasteError('bad_json')
    }
    return fromObject(sanitizeServerName(pos[0]), parsed)
  }
  return parseRunner(tokens)
}

function asStringMap(value: unknown): PastedSecret[] {
  const out: PastedSecret[] = []
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v === null || v === undefined) addSecret(out, toSecret(k, ''))
      else addSecret(out, toSecret(k, String(v)))
    }
  }
  return out
}

/** One server object from JSON (`url`/`serverUrl`/`httpUrl` + `headers`, or `command` + `args` + `env`). */
function fromObject(name: string | null, raw: unknown): PastedServer {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) throw new PasteError('incomplete')
  const o = raw as Record<string, unknown>
  const type = String(o.type ?? o.transport ?? '').toLowerCase()
  const url = [o.url, o.serverUrl, o.httpUrl].find((v): v is string => typeof v === 'string' && v.trim() !== '')
  if (url !== undefined && type !== 'stdio') {
    return httpServer(name ?? nameFromUrl(url), url.trim(), asStringMap(o.headers), type === 'sse' ? SSE_NOTE : undefined)
  }
  if (typeof o.command === 'string' && o.command.trim() !== '') {
    let command = o.command.trim()
    let args = Array.isArray(o.args) ? o.args.map((a) => String(a)) : []
    if (!Array.isArray(o.args) && /\s/.test(command)) {
      const parts = tokenize(command)
      command = parts[0]
      args = parts.slice(1)
    }
    const env = asStringMap(o.env)
    if (command === 'docker' && args[0] === 'run') {
      return stdioServer(name ?? nameFromPackage(args.slice(1).find((a, i, all) => !a.startsWith('-') && !(i > 0 && (all[i - 1] === '-e' || DOCKER_VALUE_FLAGS.has(all[i - 1]))) ) ?? 'docker'), command, args, env)
    }
    const pkg = args.find((a) => !a.startsWith('-')) ?? command
    return stdioServer(name ?? nameFromPackage(pkg), command, args, env)
  }
  throw new PasteError('incomplete')
}

function uniqueNames(servers: PastedServer[]): PastedServer[] {
  const seen = new Map<string, number>()
  return servers.map((s) => {
    const n = (seen.get(s.name) ?? 0) + 1
    seen.set(s.name, n)
    return n === 1 ? s : { ...s, name: `${s.name.slice(0, 29)}-${n}` }
  })
}

function parseJson(text: string): PastedServer[] {
  let body = text.trim()
  // A fragment copied from docs: `"linear": { … }` without the outer braces.
  if (body.startsWith('"')) body = `{${body.replace(/,\s*$/, '')}}`
  let data: unknown
  try {
    data = JSON.parse(body)
  } catch {
    throw new PasteError('bad_json')
  }
  if (data === null || typeof data !== 'object' || Array.isArray(data)) throw new PasteError('not_recognized')
  const root = data as Record<string, unknown>
  const wrapped = [root.mcpServers, root.servers].find((v) => v !== null && typeof v === 'object' && !Array.isArray(v)) as Record<string, unknown> | undefined
  const looksLikeServer = (v: unknown) => v !== null && typeof v === 'object' && ['url', 'serverUrl', 'httpUrl', 'command'].some((k) => k in (v as object))
  let entries: [string | null, unknown][]
  if (wrapped) entries = Object.entries(wrapped)
  else if (looksLikeServer(root)) entries = [[null, root]]
  else {
    entries = Object.entries(root)
    if (entries.length === 0 || !entries.every(([, v]) => v !== null && typeof v === 'object' && !Array.isArray(v))) throw new PasteError('not_recognized')
  }
  if (entries.length === 0) throw new PasteError('not_recognized')
  return entries.map(([key, value]) => fromObject(key === null ? null : sanitizeServerName(key), value))
}

/** Joins `\` continuations and drops blank, comment and prompt-only lines. */
function commandLines(text: string): string[] {
  return text
    .replace(/\\\r?\n/g, ' ')
    .split(/\r?\n/)
    .map((l) => l.trim().replace(/^\$\s+/, ''))
    .filter((l) => l !== '' && !l.startsWith('#'))
}

export function parseMcpPaste(text: string): McpPasteResult {
  const body = text.trim()
  if (body === '') return { ok: false, error: 'not_recognized' }
  try {
    const servers = body.startsWith('{') || body.startsWith('"') ? parseJson(body) : commandLines(body).map(parseLine)
    if (servers.length === 0) return { ok: false, error: 'not_recognized' }
    return { ok: true, servers: uniqueNames(servers) }
  } catch (e) {
    if (e instanceof PasteError) return { ok: false, error: e.code }
    return { ok: false, error: 'not_recognized' }
  }
}

/** True when the value must go to the Vault: a gap, or a name that looks secret (every header counts). */
export function needsVault(kind: 'header' | 'env', secret: PastedSecret): boolean {
  return secret.gap === true || kind === 'header' || /key|token|secret|password|auth|bearer|cookie/i.test(secret.name)
}
