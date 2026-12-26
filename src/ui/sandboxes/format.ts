import type { CreateTemplateParams, DesktopBrowserId, SandboxProgress, SandboxEnvironment, SandboxPlace, SandboxProvider, SandboxTemplate } from '@/api/types'

/** The separate browser-enabled sandbox image, used by the built-in Web browser template and the editor preset. */
export const BROWSER_SANDBOX_IMAGE = 'ghcr.io/fakhrulfaiz/agentry-sandbox-browser:1'

/** The sandbox image with a screen and a browser (the built-in Desktop template's image). */
export const DESKTOP_IMAGE = 'ghcr.io/fakhrulfaiz/agentry-sandbox-desktop:1'

/** Status dot variant and the word shown beside it. */
export function statusLook(status: SandboxEnvironment['status']): { variant: 'success' | 'warning' | 'error' | 'neutral'; text: string } {
  switch (status) {
    case 'connected': return { variant: 'success', text: 'Ready' }
    case 'pending': return { variant: 'warning', text: 'Starting' }
    case 'failed': return { variant: 'error', text: 'Failed' }
    case 'expired': return { variant: 'neutral', text: 'Expired' }
    default: return { variant: 'neutral', text: 'Disconnected' }
  }
}

type Look = { variant: 'success' | 'warning' | 'error' | 'neutral'; text: string }

/** An environment's state: the sandbox's live state when it has one, else its status. */
export function environmentLook(env: SandboxEnvironment): Look {
  switch (env.sandbox?.state) {
    case undefined: return statusLook(env.status)
    case 'running': return { variant: 'success', text: 'Running' }
    case 'stopped': return { variant: 'neutral', text: 'Stopped' }
    case 'provisioning': return { variant: 'warning', text: 'Setting up' }
    case 'deleting': return { variant: 'warning', text: 'Deleting' }
    case 'failed': return { variant: 'error', text: 'Failed' }
    case 'gone': return { variant: 'error', text: 'Gone' }
    case 'unknown': return { variant: 'warning', text: 'Unreachable' }
  }
}

/** The name people see: the given name, else "Unnamed sandbox". */
export const environmentName = (env: Pick<SandboxEnvironment, 'id' | 'name'>): string => env.name || 'Unnamed sandbox'

/** A short form of an id for secondary text: `env_6784…3a`. */
export const shortId = (id: string): string => (id.length > 14 ? `${id.slice(0, 8)}…${id.slice(-3)}` : id)

/** Whether a chat can be started in this environment (a stopped sandbox starts on send). */
export function canChatIn(env: SandboxEnvironment): boolean {
  if (env.sandbox) return env.sandbox.state === 'running' || env.sandbox.state === 'stopped'
  return env.status === 'connected'
}

/** The composer's environment menu entry: name and state, with its service when there are several, e.g. "Data box (stopped)". */
export function environmentMenuLabel(env: SandboxEnvironment, service?: string): string {
  // A folder is always ready; its name says enough.
  if (env.provider === 'host') return environmentName(env)
  const state = environmentLook(env).text.toLowerCase()
  return `${environmentName(env)} (${service === undefined ? state : `${service}, ${state}`})`
}

/** A provider in the words people use. */
export function providerTitle(name: string): string {
  return name === 'local' ? 'Plain folder' : name === 'host' ? 'This computer' : name === 'sandbox' ? 'Isolated sandbox' : name
}

/** A place's kind in plain words. */
export function placeKindTitle(kind: string): string {
  if (kind === 'docker') return 'Docker'
  if (kind === 'docker-ssh') return 'Docker over SSH'
  if (kind === 'e2b') return 'E2B (hosted)'
  return kind === 'ssh-machine' ? 'Machine over SSH (no isolation)' : kind
}

/** A machine's kind in the words the Machines tab uses. */
export function machineKindTitle(kind: string): string {
  if (kind === 'docker') return 'The sandbox service, in Docker'
  if (kind === 'docker-ssh') return 'Your server, in Docker over SSH'
  if (kind === 'ssh-machine') return 'Your machine over SSH, no containers'
  return kind === 'e2b' ? 'E2B, hosted' : kind
}

/**
 * Why a machine cannot be reached, in plain words. The sandbox service reports SSH and Docker errors as they come;
 * the common ones are turned into what to check, anything else is kept as it is.
 */
export function machineReason(reason: string): string {
  const text = reason.trim()
  const timeout = /no answer within (\d+)\s*ms/i.exec(text)
  if (timeout) return `It did not answer within ${Math.round(Number(timeout[1]) / 1000)} seconds. Check the address and that the machine is on.`
  if (/parse privateKey|malformed .*private key|unsupported key/i.test(text)) return 'That private key could not be read. Paste the whole key, including its BEGIN and END lines.'
  if (/all configured authentication methods failed|permission denied|authentication/i.test(text)) return 'The machine refused the key. Check the user name and that the public key is in that user\'s authorized_keys.'
  if (/ECONNREFUSED|connection refused/i.test(text)) return 'Nothing is listening for SSH at that address and port.'
  if (/ENOTFOUND|EAI_AGAIN|getaddrinfo/i.test(text)) return 'That address could not be found. Check the machine name.'
  if (/EHOSTUNREACH|ENETUNREACH|ETIMEDOUT|timed out/i.test(text)) return 'The machine could not be reached from the sandbox service. Check the address and the network.'
  if (/docker.*(permission denied|not found|command not found)|cannot connect to the docker daemon/i.test(text)) return 'Docker is not ready for that user. Install Docker and add the user to the docker group.'
  return text.replace(/^Docker is not reachable:\s*/i, '')
}

/** "2 GPUs", "1 GPU", or null for a place without any. */
export function gpuLabel(count: number | undefined): string | null {
  return count ? `${count} ${count === 1 ? 'GPU' : 'GPUs'}` : null
}

/** The place a dialog starts on: the default one when available, else the first available. */
export function initialPlace(places: SandboxPlace[] | undefined): string {
  const usable = (places ?? []).filter((p) => p.available)
  return (usable.find((p) => p.default) ?? usable[0])?.id ?? ''
}

/** Where a new sandbox can run. With "This computer" offered the server is this computer, so it is not listed twice. */
export const placesToRun = <T extends { name: string }>(providers: readonly T[]): T[] => (providers.some((p) => p.name === 'host') ? providers.filter((p) => p.name !== 'local') : [...providers])

/** One line on what running there means. */
export function providerBlurb(name: string): string {
  if (name === 'local') return 'A plain folder. Fast to start, with the software that is already there.'
  if (name === 'sandbox') return 'Its own Linux container with the software you choose. Reaches the internet, never your network.'
  if (name === 'host') return 'A folder on this computer, with the software it already has.'
  return 'A registered sandbox provider.'
}

const FIELD_WORDS: Record<string, string> = {
  image: 'image', packages: 'packages', setup_commands: 'setup commands', env: 'environment variables',
  network: 'internet access', isolation: 'strong isolation', files: 'starter files', resources: 'CPU and memory', plugins: 'plugins', skills: 'skills',
  capability_directories: 'capability folders',
}
/** Template fields in plain words, as one sentence fragment: "image, packages and starter files". */
export function fieldWords(fields: string[]): string {
  const words = fields.map((f) => FIELD_WORDS[f] ?? f)
  return words.length <= 1 ? (words[0] ?? 'nothing') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`
}

/** "Used 3 min ago", "Used Nov 2", or null when never used. */
export function lastUsed(seconds: number | null | undefined, now = Date.now()): string | null {
  if (!seconds) return null
  const minutes = Math.floor((now - seconds * 1000) / 60_000)
  if (minutes < 1) return 'Used just now'
  if (minutes < 60) return `Used ${minutes} min ago`
  if (minutes < 24 * 60) return `Used ${Math.floor(minutes / 60)} h ago`
  return `Used ${shortDate(seconds)}`
}

/** `1.2 KB`, `340 B`, `4 MB`. */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const units = ['KB', 'MB', 'GB']
  let value = bytes / 1024
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  return `${value >= 10 ? Math.round(value) : Math.round(value * 10) / 10} ${units[unit]}`
}

/** `a, b ,, c` to `['a', 'b', 'c']`. */
export function splitList(text: string): string[] {
  return text.split(/[\n,]/u).map((item) => item.trim()).filter(Boolean)
}

/** What a provider can do, in the words a person would use. */
export function providerAbilities(provider: SandboxProvider): string[] {
  const out: string[] = []
  if (provider.capabilities.exec) out.push('Runs agent tools')
  if (provider.capabilities.files) out.push('Files')
  return out
}

/** One line describing what a template sets up: the package names when there are few, else their count. */
export function templateSummary(template: SandboxTemplate): string {
  const parts: string[] = []
  const names = [...template.packages.system, ...template.packages.python, ...template.packages.npm]
  if (template.image === BROWSER_SANDBOX_IMAGE) parts.push('Chromium and Playwright MCP')
  else if (template.image) parts.push(template.image)
  if (template.files.length > 0) parts.push(`${template.files.length} ${template.files.length === 1 ? 'file' : 'files'}`)
  if (names.length > 0) parts.push(names.length <= 4 ? names.join(', ') : `${names.slice(0, 3).join(', ')} and ${names.length - 3} more`)
  if (template.network.access !== 'enabled') parts.push(`network ${template.network.access}`)
  if (template.isolation === 'strong') parts.push('strong isolation')
  return parts.length > 0 ? parts.join('; ') : 'Empty workspace'
}

/** Seconds since epoch as a short local date. */
export function shortDate(seconds: number): string {
  return new Date(seconds * 1000).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

/** Base64 of a file's bytes, in chunks so a large file does not overflow the call stack. */
export async function toBase64(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(binary)
}

export type NetworkMode = 'open' | 'sites' | 'off'
export type Isolation = 'standard' | 'strong'

/** The internet choice of a template as the API reports it (older APIs only send `network.access`). */
export function templateNetworkMode(t: Pick<SandboxTemplate, 'network' | 'network_mode'>): NetworkMode {
  return t.network_mode ?? (t.network.access === 'disabled' ? 'off' : t.network.access === 'restricted' ? 'sites' : 'open')
}

/** Site lines from the editor: trimmed, blanks and comments dropped, duplicates removed. */
export function parseSites(text: string): string[] {
  return [...new Set(text.split(/[\n,]/u).map((l) => l.trim()).filter((l) => l && !l.startsWith('#')))]
}

/** The template editor's fields as typed. */
export interface TemplateForm {
  name: string
  provider: string
  image: string
  system: string
  python: string
  npm: string
  setup: string
  env: string
  /** Internet: open, only the `sites` list, or off. */
  networkMode: NetworkMode
  /** The sites for `sites` mode, one per line. */
  sites: string
  /** Standard, or strong (gVisor). */
  isolation: Isolation
  /** CPU cores; empty uses the service default. */
  cpus: string
  /** Memory in GB; empty uses the service default. */
  memoryGb: string
  /** Agentry Sandbox place id; empty for providers without places. */
  place?: string
  /** GPU count as typed, or `all`; empty for none. */
  gpus?: string
  /** A desktop template's browser (default Chromium) and Firefox extra; only sent when the image is the desktop image. */
  browser?: DesktopBrowserId
  firefox?: boolean
}

/** `KEY=value` lines to an object; returns the first bad line instead when one has no valid name. */
export function parseEnvLines(text: string): Record<string, string> | { bad: string } {
  const out: Record<string, string> = {}
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const at = line.indexOf('=')
    const key = at < 0 ? '' : line.slice(0, at).trim()
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/u.test(key)) return { bad: line }
    out[key] = line.slice(at + 1).trim()
  }
  return out
}

/**
 * The create-template body for the fields the provider applies (others are left out, so a
 * template never carries a field its provider would refuse). Errors name the field to fix.
 */
export function templateBody(form: TemplateForm, fields: string[]): { body: Omit<CreateTemplateParams, 'files'> } | { error: string } {
  const has = (f: string) => fields.includes(f)
  const body: Omit<CreateTemplateParams, 'files'> = { name: form.name.trim(), ...(form.provider ? { provider: form.provider } : {}) }
  if (!body.name) return { error: 'Give the template a name.' }
  if (has('image') && form.image.trim()) {
    if (/\s/u.test(form.image.trim())) return { error: 'The image is one name, such as python:3.13.' }
    body.image = form.image.trim()
  }
  if (has('packages')) {
    const packages = { system: splitList(form.system), python: splitList(form.python), npm: splitList(form.npm) }
    if (packages.system.length + packages.python.length + packages.npm.length > 0) body.packages = packages
  }
  if (has('setup_commands')) {
    const commands = form.setup.split('\n').map((c) => c.trim()).filter(Boolean)
    if (commands.length > 0) body.setup_commands = commands.map((command) => ({ command }))
  }
  if (has('env')) {
    const env = parseEnvLines(form.env)
    if ('bad' in env) return { error: `Environment variables are NAME=value lines; fix "${env.bad}".` }
    if (Object.keys(env).length > 0) body.env = env as Record<string, string>
  }
  if (has('network') && form.networkMode !== 'open') {
    if (form.networkMode === 'sites') {
      const sites = parseSites(form.sites)
      if (sites.length === 0) return { error: 'Add at least one site, or choose Open or Off.' }
      if (sites.length > 200) return { error: 'A template can allow at most 200 sites.' }
      const bad = sites.find((s) => /\s|\/\//u.test(s) || s.includes('/'))
      if (bad) return { error: `"${bad}" is not a site. Write just the name, such as github.com or *.github.com.` }
      body.network = 'sites'
      body.allowed_sites = sites
    } else body.network = 'off'
  }
  if (has('isolation') && form.isolation === 'strong') body.isolation = 'strong'
  if (has('resources')) {
    const cpus = form.cpus.trim() === '' ? undefined : Number(form.cpus)
    const gb = form.memoryGb.trim() === '' ? undefined : Number(form.memoryGb)
    if (cpus !== undefined && !(cpus >= 0.1 && cpus <= 64)) return { error: 'CPU cores go from 0.1 to 64.' }
    if (gb !== undefined && !(gb >= 0.125 && gb <= 256)) return { error: 'Memory goes from 0.125 to 256 GB.' }
    if (cpus !== undefined || gb !== undefined) body.resources = { ...(cpus !== undefined ? { cpus } : {}), ...(gb !== undefined ? { memory_mb: Math.round(gb * 1024) } : {}) }
  }
  if (form.place) body.place = form.place
  if (has('env') && body.image === DESKTOP_IMAGE) {
    body.desktop_browser = form.browser ?? 'chromium'
    body.desktop_firefox = form.firefox === true
  }
  if (has('gpus') && form.place) {
    const raw = (form.gpus ?? '').trim().toLowerCase()
    if (raw === 'all') body.gpus = 'all'
    else if (raw !== '' && raw !== '0') body.gpus = Number(raw)
  }
  return { body }
}

/**
 * The editor form for an existing template (edit or duplicate). The API never returns setup commands,
 * variables or starter file contents, so those start empty unless the response happens to carry them.
 */
export function formFromTemplate(t: SandboxTemplate): TemplateForm {
  const gb = t.resources?.memory_mb !== undefined ? String(Math.round((t.resources.memory_mb / 1024) * 1000) / 1000) : ''
  return {
    name: t.name ?? '',
    provider: t.provider,
    image: t.image ?? '',
    system: t.packages.system.join(', '),
    python: t.packages.python.join(', '),
    npm: t.packages.npm.join(', '),
    setup: (t.setup_commands ?? []).map((c) => c.command).join('\n'),
    env: Object.entries(t.env ?? {}).map(([k, v]) => `${k}=${v}`).join('\n'),
    networkMode: templateNetworkMode(t),
    sites: (t.allowed_sites ?? t.network.allowed_domains).join('\n'),
    isolation: t.isolation ?? 'standard',
    cpus: t.resources?.cpus !== undefined ? String(t.resources.cpus) : '',
    memoryGb: gb,
    place: t.place ?? '',
    gpus: t.gpus === undefined ? '' : String(t.gpus),
    browser: t.desktop_browser ?? 'chromium',
    firefox: t.desktop_firefox === true,
  }
}

/**
 * The update body: the create body plus the fields a create leaves out when they are empty or default, sent
 * explicitly so that clearing the image, emptying a package list or turning the internet back on takes
 * effect (an update replaces the fields it carries and keeps the rest). Setup commands, variables and
 * starter files are only sent when filled in, so leaving them empty keeps what is stored.
 */
export function templateUpdateBody(form: TemplateForm, fields: string[], body: Omit<CreateTemplateParams, 'files'>, original: SandboxTemplate): Omit<CreateTemplateParams, 'files'> {
  const has = (f: string) => fields.includes(f)
  const out = { ...body }
  if (has('image') && out.image === undefined) out.image = ''
  if (has('packages') && out.packages === undefined) out.packages = { system: [], python: [], npm: [] }
  // An update replaces only what it carries: going back to Open or Standard must be sent explicitly.
  if (has('network') && form.networkMode === 'open' && templateNetworkMode(original) !== 'open') out.network = 'open'
  if (has('isolation') && form.isolation === 'standard' && original.isolation === 'strong') out.isolation = 'standard'
  return out
}

/** Environment-menu values that ask for a fresh sandbox for the chat: `new:` (empty) or `new:<template id>`. */
export const NEW_SANDBOX = 'new:'

/**
 * The session's `environment` for an environment-menu choice: nothing (the default workspace), an
 * existing environment, or a fresh sandbox (from a template, or empty) that belongs to the chat.
 */
export function sessionEnvironment(choice: string): Record<string, string> | undefined {
  if (!choice) return undefined
  if (choice === NEW_SANDBOX) return { type: 'openai_hosted', provider: 'sandbox' }
  if (choice.startsWith(NEW_SANDBOX)) return { type: 'sandbox', template_id: choice.slice(NEW_SANDBOX.length) }
  return { type: 'sandbox', environment_id: choice }
}

const STAGE_TEXT: Record<SandboxProgress['stage'], string> = {
  pulling_image: 'Downloading the image…',
  starting: 'Starting…',
  preparing: 'Preparing the sandbox…',
  installing_packages: 'Installing packages…',
  copying_runtime: 'Copying the agent runtime…',
  writing_files: 'Adding files…',
  running_setup: 'Running setup…',
  finishing: 'Finishing…',
}

/** Plain words for a setup stage; `Setting up…` when the server sent none (or a stage this app does not know). */
export function setupProgressText(progress: SandboxProgress | undefined): string {
  if (!progress) return 'Setting up…'
  if (progress.stage === 'running_setup' && progress.step !== undefined && progress.steps !== undefined) {
    return `Running setup (${progress.step} of ${progress.steps})${progress.detail ? `: ${progress.detail}` : '…'}`
  }
  return STAGE_TEXT[progress.stage] ?? 'Setting up…'
}
