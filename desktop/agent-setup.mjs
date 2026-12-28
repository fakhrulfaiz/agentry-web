// Installing an agent (Claude Code, Codex, OpenCode, Gemini CLI), updating it and signing it in, from a button in the app. Nothing runs
// unless the person presses it. An agent is installed into the app's own folder (`<userData>/agents`), with the npm the app
// ships on the app's own runtime, so the computer needs no Node.js and no administrator. Signing in is the agent's own
// sign-in: its page opens in the person's browser and the login stays where the agent keeps it, in their home folder.
import { spawn as nodeSpawn } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { createLatest, installedBy, isNewer, versionIn } from './agent-versions.mjs'

/**
 * The agents this app can set up. `signIn` are the arguments of a sign-in that works without a terminal; an agent
 * without one asks in a terminal of its own. The newest version is installed. `ownPath` is where its own installer puts it and
 * `update` what its own updater is called.
 */
export const AGENTS = {
  'claude-code': { name: 'Claude Code', command: 'claude', pkg: '@anthropic-ai/claude-code', ownPath: /\/\.local\/bin\/claude\.exe$|\/\.local\/share\/claude\/|\/claude\/versions\//iu, update: ['update'], signIn: ['auth', 'login'], check: ['auth', 'status'], hosts: ['claude.ai', 'claude.com', 'console.anthropic.com', 'platform.claude.com'] },
  codex: { name: 'Codex', command: 'codex', pkg: '@openai/codex', ownPath: /\/\.codex\/packages\/standalone\//iu, update: ['update'], signIn: ['login'], check: ['login', 'status'], hosts: ['auth.openai.com', 'chatgpt.com'] },
  opencode: { name: 'OpenCode', command: 'opencode', pkg: 'opencode-ai', ownPath: /\/\.opencode\/bin\//iu, update: ['upgrade'], terminal: ['auth', 'login'] },
  gemini: { name: 'Gemini CLI', command: 'gemini', pkg: '@google/gemini-cli', terminal: [] },
}

const SIGN_IN_MS = 10 * 60_000
const INSTALL_MS = 10 * 60_000
const plain = (text) => text.replace(/\u001b\[[0-9;?]*[A-Za-z]|\u001b\][^\u0007]*\u0007/gu, '')

/** The sign-in page in what an agent printed: https, on one of its own hosts; anything else is ignored. */
export function signInLink(text, hosts) {
  for (const [link] of plain(text).matchAll(/https:\/\/[^\s"'<>]+/gu)) {
    try { const url = new URL(link); if (hosts.includes(url.hostname) && /oauth|authorize|login|device/iu.test(url.pathname)) return url.href } catch { /* not an address */ }
  }
  return undefined
}

/** Where agents go and what must be on the PATH to run them: the person's own programs always come first. */
export function agentPaths(userData, platform = process.platform) {
  const prefix = join(userData, 'agents')
  return { prefix, bin: platform === 'win32' ? prefix : join(prefix, 'bin'), runtime: join(prefix, 'runtime') }
}

/**
 * Makes the folders and, off Windows, a `node` that runs the app's own runtime (agents installed by npm start with `node`).
 * @returns {string[]} the folders to add at the end of the PATH
 */
export function prepareAgentPaths({ userData, runtime, platform = process.platform, nodeDir }) {
  const { bin, runtime: shim } = agentPaths(userData, platform)
  mkdirSync(bin, { recursive: true })
  if (platform === 'win32') return [bin, ...(nodeDir ? [nodeDir] : [])]
  mkdirSync(shim, { recursive: true })
  const file = join(shim, 'node')
  writeFileSync(file, `#!/bin/sh\nELECTRON_RUN_AS_NODE=1 exec '${runtime.replaceAll("'", `'\\''`)}' "$@"\n`)
  chmodSync(file, 0o755)
  return [bin, shim]
}

/** A command for the system's own terminal window, for the agents that ask their questions there. */
export function terminalCommand(platform, file, args, exists = existsSync) {
  if (platform === 'win32') return { command: process.env.ComSpec ?? 'cmd.exe', args: ['/d', '/c', 'start', '""', 'cmd.exe', '/k', file, ...args] }
  if (platform === 'darwin') return { command: 'osascript', args: ['-e', `tell application "Terminal" to do script ${JSON.stringify([file, ...args].map((a) => `'${a.replaceAll("'", `'\\''`)}'`).join(' '))}`, '-e', 'tell application "Terminal" to activate'] }
  for (const [name, lead] of [['ptyxis', ['--']], ['gnome-terminal', ['--']], ['konsole', ['-e']], ['kgx', ['--']], ['xfce4-terminal', ['-x']], ['kitty', []], ['alacritty', ['-e']], ['x-terminal-emulator', ['-e']], ['xterm', ['-e']]]) {
    for (const dir of ['/usr/bin', '/usr/local/bin', '/bin']) if (exists(`${dir}/${name}`)) return { command: `${dir}/${name}`, args: [...lead, file, ...args] }
  }
  return undefined
}

/**
 * @param {{ userData: string, npm: { command: string, args: string[] } | undefined, env(): Record<string, string>, find(command: string): string | undefined,
 *   openExternal(url: string): void, changed(): void | Promise<unknown>, home?: string, fetch?: typeof fetch, platform?: NodeJS.Platform, spawn?: typeof nodeSpawn }} deps
 *   `env` is what an agent runs with (the person's home and PATH, nothing of Agentry's); `changed` tells the API to look again.
 */
export function createAgentSetup(deps) {
  const platform = deps.platform ?? process.platform
  const spawn = deps.spawn ?? nodeSpawn
  const latest = createLatest({ home: deps.home ?? homedir(), ...(deps.fetch ? { fetch: deps.fetch } : {}) })
  /** @type {Map<string, { doing: 'installing' | 'updating' | 'signing-in', link?: string, wantsCode?: boolean, child?: any }>} */
  const busy = new Map()
  const problems = new Map()
  const known = (id) => (Object.hasOwn(AGENTS, id) ? AGENTS[id] : undefined)

  // An npm launcher on Windows is a `.cmd`: it needs the shell, and everything given to it here is a fixed word of ours.
  const start = (file, args, env) => (platform === 'win32' && /\.(?:cmd|bat)$/iu.test(file)
    ? spawn(env.ComSpec ?? 'cmd.exe', ['/d', '/s', '/c', `""${file}" ${args.join(' ')}"`], { env, windowsHide: true, windowsVerbatimArguments: true, stdio: ['pipe', 'pipe', 'pipe'] })
    : spawn(file, args, { env, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] }))

  /** Runs a program to its end. @returns {Promise<{ code: number | null, text: string }>} code null: it did not start or took too long */
  function run(id, file, args, { env, limitMs, onText }) {
    return new Promise((resolve) => {
      let text = ''
      let done = false
      const child = start(file, args, env)
      const entry = busy.get(id)
      if (entry) entry.child = child
      const end = (code) => { if (done) return; done = true; clearTimeout(timer); resolve({ code, text: plain(text) }) }
      const timer = setTimeout(() => { child.kill(); end(null) }, limitMs)
      for (const stream of [child.stdout, child.stderr]) stream?.on('data', (chunk) => { text = (text + chunk).slice(-16_000); onText?.(text) })
      child.stdin?.on('error', () => {})
      child.once('error', () => end(null))
      child.once('close', (code) => end(code))
    })
  }

  async function work(id, doing, fn) {
    if (!known(id)) return { error: 'unknown' }
    if (busy.has(id)) return { ok: true } // already going: the page follows it
    problems.delete(id)
    busy.set(id, { doing })
    Promise.resolve().then(fn).then((problem) => { if (problem) problems.set(id, problem) }, () => problems.set(id, 'Something went wrong. Try again.')).finally(async () => { try { await deps.changed() } catch { /* the lists are read again later */ } busy.delete(id) })
    return { ok: true }
  }

  /** The agent as it is now: its program, how it came here and its version. */
  async function found(id) {
    const file = deps.find(AGENTS[id].command)
    if (file === undefined) return undefined
    const { text } = await run(undefined, file, ['--version'], { env: deps.env(), limitMs: 15_000 })
    return { file, version: versionIn(text), ...installedBy(AGENTS[id], file, { prefix: agentPaths(deps.userData, platform).prefix }) }
  }

  /** Puts the newest version of a package into `prefix`, with the npm this app ships. @returns what went wrong, for a person */
  async function npmInstall(id, prefix, words) {
    if (deps.npm === undefined) return 'This build cannot install agents.'
    const { name, pkg } = AGENTS[id]
    const cache = join(agentPaths(deps.userData, platform).prefix, 'cache')
    const env = { ...deps.env(), npm_config_cache: cache, npm_config_update_notifier: 'false', ELECTRON_RUN_AS_NODE: '1' }
    const result = await run(id, deps.npm.command, [...deps.npm.args, 'install', '-g', '--prefix', prefix, '--no-fund', '--no-audit', '--loglevel=error', `--allow-scripts=${pkg}`, `${pkg}@latest`], { env, limitMs: INSTALL_MS })
    if (result.code === 0 && deps.find(AGENTS[id].command)) return undefined
    return problemOf(result.text, name, words)
  }

  function problemOf(text, name, words) {
    if (/ENOTFOUND|EAI_AGAIN|ETIMEDOUT|ECONNREFUSED|ECONNRESET/u.test(text)) return 'No connection to the download server. Check the internet, then try again.'
    if (/ENOSPC/u.test(text)) return 'There is not enough free space on this computer.'
    if (/EBUSY|ETXTBSY/u.test(text) || (platform === 'win32' && /EPERM/u.test(text))) return `${name} is in use. Close it, then try again.`
    if (/EACCES|EPERM/u.test(text)) return `${name} was installed by an administrator. Update it the same way.`
    return `${name} could not be ${words}. Try again.`
  }

  return {
    /**
     * The version of every agent that is here and the newest one: `{ [id]: { version, latest?, canUpdate? } }`. `latest` only when
     * it is newer; `canUpdate` when Update can do it.
     */
    async versions() {
      const all = await Promise.all(Object.keys(AGENTS).map(async (id) => {
        const now = await found(id)
        if (now?.version === undefined) return undefined
        const newest = await latest.of(id, AGENTS[id], now.by)
        const isOld = newest !== undefined && isNewer(newest, now.version)
        return [id, { version: now.version, ...(isOld ? { latest: newest, canUpdate: now.by !== 'other' } : {}) }]
      }))
      return Object.fromEntries(all.filter((one) => one !== undefined))
    },
    /** Brings an agent to its newest version, the way it was installed. */
    update: (id) => work(id, 'updating', async () => {
      const agent = known(id)
      const before = await found(id)
      if (before === undefined) return `${agent.name} is not installed.`
      latest.forget()
      const { prefix } = agentPaths(deps.userData, platform)
      let problem
      if (before.by === 'app') problem = await npmInstall(id, prefix, 'updated')
      else if (before.by === 'npm') problem = await npmInstall(id, before.prefix, 'updated')
      else {
        const [file, args] = before.by === 'own' ? [before.file, agent.update] : before.by === 'other' ? [] : [deps.find(before.by), ['add', '-g', `${agent.pkg}@latest`]]
        if (file === undefined) return `Update ${agent.name} the way you installed it.`
        const result = await run(id, file, args, { env: deps.env(), limitMs: INSTALL_MS })
        if (result.code !== 0) problem = problemOf(result.text, agent.name, 'updated')
      }
      if (problem !== undefined) return problem
      const [after, newest] = [await found(id), await latest.of(id, agent, before.by)]
      return after?.version !== undefined && newest !== undefined && isNewer(newest, after.version) ? `${agent.name} is still ${after.version}. Close it everywhere, then try again.` : undefined
    }),
    /** What is going on with each agent: `{ [id]: { doing?, link?, wantsCode?, problem?, can: { signIn } } }`. Never a credential. */
    state() {
      return Object.fromEntries(Object.entries(AGENTS).map(([id, agent]) => {
        const now = busy.get(id)
        return [id, { installed: deps.find(agent.command) !== undefined, signIn: agent.signIn ? 'here' : 'terminal', ...(now ? { doing: now.doing } : {}), ...(now?.link ? { link: true } : {}), ...(now?.wantsCode ? { wantsCode: true } : {}), ...(problems.has(id) ? { problem: problems.get(id) } : {}) }]
      }))
    },
    install: (id) => work(id, 'installing', async () => {
      const { prefix } = agentPaths(deps.userData, platform)
      mkdirSync(prefix, { recursive: true })
      return npmInstall(id, prefix, 'installed')
    }),
    /** Its own sign-in. Without a terminal where it can; else a terminal window opens with it. */
    signIn(id) {
      const agent = known(id)
      const file = agent && deps.find(agent.command)
      if (!agent) return Promise.resolve({ error: 'unknown' })
      if (!file) return Promise.resolve({ error: 'not-installed' })
      if (!agent.signIn) {
        const window = terminalCommand(platform, file, agent.terminal)
        if (!window) return Promise.resolve({ error: 'no-terminal', message: `Run ${[agent.command, ...agent.terminal].join(' ')} in a terminal.` })
        try { spawn(window.command, window.args, { env: { ...process.env, PATH: deps.env().PATH }, detached: true, stdio: 'ignore', windowsVerbatimArguments: platform === 'win32' }).unref() } catch { return Promise.resolve({ error: 'no-terminal', message: 'The terminal did not open.' }) }
        return Promise.resolve({ ok: true, terminal: true })
      }
      return work(id, 'signing-in', async () => {
        // It would open the browser itself; one page is enough, so the app opens it (BROWSER points at a program that does nothing).
        const env = { ...deps.env(), ...(platform === 'win32' ? {} : { BROWSER: '/bin/true' }) }
        const result = await run(id, file, agent.signIn, { env, limitMs: SIGN_IN_MS, onText: (text) => {
          const now = busy.get(id)
          if (!now) return
          if (!now.link) {
            now.link = signInLink(text, agent.hosts)
            if (now.link && platform !== 'win32') deps.openExternal(now.link)
          }
          if (/paste (?:the |your )?code/iu.test(plain(text))) now.wantsCode = true
        } })
        if (busy.get(id)?.cancelled) return undefined
        const checked = await run(id, file, agent.check, { env, limitMs: 20_000 })
        if (checked.code === 0) return undefined
        return result.code === null ? 'The sign-in took too long. Try again.' : `${agent.name} did not finish signing in. Try again.`
      })
    },
    /** Opens the sign-in page again (it was closed). The address itself never goes to a page. */
    openLink(id) {
      const link = busy.get(id)?.link
      if (link) deps.openExternal(link)
      return { ok: link !== undefined }
    },
    /** The code the sign-in page showed, for the agent that asks for one. */
    giveCode(id, code) {
      const entry = busy.get(id)
      const clean = String(code ?? '').trim()
      if (!entry?.child?.stdin || !/^[\w#\-.~+/=]{4,2000}$/u.test(clean)) return { error: 'bad-code' }
      entry.child.stdin.write(`${clean}\n`)
      entry.wantsCode = false
      return { ok: true }
    },
    cancel(id) {
      const entry = busy.get(id)
      if (entry) { entry.cancelled = true; entry.child?.kill() }
      return { ok: true }
    },
    stop() { for (const entry of busy.values()) { entry.cancelled = true; entry.child?.kill() } },
  }
}
