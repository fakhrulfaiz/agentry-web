/**
 * Remote skill/MCP catalogs. Sources return entries that prefill the existing install/add flows;
 * nothing is executed from the catalog. Sources are configurable in the browser (localStorage).
 */
export type CatalogKind = 'skill' | 'mcp'

export interface CatalogEntry {
  id: string
  kind: CatalogKind
  name: string
  description: string
  tags: string[]
  author?: string
  source?: string
  /** Repo-relative path in the registry repo (for GitHub-backed registries). */
  path?: string
  icon?: string
  /** Which registry this came from. */
  registry: string
  /** GitHub repo (owner/name) to install skills from; defaults per registry. */
  repo?: string
  /** Raw base URL for manifest files (GitHub-backed registries). */
  rawBase?: string
}

export interface McpManifest {
  description?: string
  transport?: 'stdio' | 'http' | 'sse'
  command?: string
  args?: string[]
  env?: Record<string, string>
  url?: string
  headers?: Record<string, string>
}

interface IndexEntry {
  id?: string
  type?: string
  name?: string
  description?: string
  tags?: string[]
  author?: string | { name?: string }
  source?: string
  path?: string
  icon?: string
}

export interface RegistrySource {
  id: string
  label: string
  /** GitHub repo for skill installs (owner/name). */
  repo?: string
  /** Raw base URL for manifest/icon files. */
  rawBase?: string
  /** Index JSON URL returning { entries: IndexEntry[] } (Hermes-compatible). */
  indexUrl?: string
  iconBase?: string
  /** Optional custom loader for non-Hermes registries. */
  load?: () => Promise<CatalogEntry[]>
}

const STORAGE_KEY = 'agentry.registrySources'

/** Built-in sources. Empty by default; users add their own. */
const DEFAULT_SOURCES: RegistrySource[] = []

function uid(): string {
  return `reg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
}

function parseGithubRaw(url: string): { repo?: string; rawBase?: string } {
  // https://raw.githubusercontent.com/<owner>/<repo>/<branch>/...
  const m = url.match(/^https:\/\/raw\.githubusercontent\.com\/([^/]+\/[^/]+)\/([^/]+)(?:\/.*)?$/)
  if (!m) return {}
  return { repo: m[1], rawBase: `https://raw.githubusercontent.com/${m[1]}/${m[2]}` }
}

export function readRegistrySources(): RegistrySource[] {
  if (typeof window === 'undefined') return DEFAULT_SOURCES
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return DEFAULT_SOURCES
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return DEFAULT_SOURCES
    return parsed.flatMap((v) => {
      if (!v || typeof v !== 'object') return []
      const o = v as Record<string, unknown>
      const indexUrl = typeof o.indexUrl === 'string' ? o.indexUrl.trim() : ''
      if (!indexUrl) return []
      const label = typeof o.label === 'string' && o.label.trim() ? o.label.trim() : indexUrl
      const repo = typeof o.repo === 'string' && o.repo.trim() ? o.repo.trim() : parseGithubRaw(indexUrl).repo
      const rawBase = typeof o.rawBase === 'string' && o.rawBase.trim() ? o.rawBase.trim() : parseGithubRaw(indexUrl).rawBase
      const iconBase = typeof o.iconBase === 'string' && o.iconBase.trim() ? o.iconBase.trim() : undefined
      return [{ id: typeof o.id === 'string' ? o.id : uid(), label, indexUrl, ...(repo ? { repo } : {}), ...(rawBase ? { rawBase } : {}), ...(iconBase ? { iconBase } : {}) }]
    })
  } catch {
    return DEFAULT_SOURCES
  }
}

export function writeRegistrySources(sources: RegistrySource[]): void {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(sources.map((s) => ({
    id: s.id, label: s.label, indexUrl: s.indexUrl, ...(s.repo ? { repo: s.repo } : {}), ...(s.rawBase ? { rawBase: s.rawBase } : {}), ...(s.iconBase ? { iconBase: s.iconBase } : {}),
  }))))
}

export function addRegistrySource(input: { label?: string; indexUrl: string }): RegistrySource[] {
  const indexUrl = input.indexUrl.trim()
  const derived = parseGithubRaw(indexUrl)
  const source: RegistrySource = {
    id: uid(),
    label: input.label?.trim() || new URL(indexUrl).hostname,
    indexUrl,
    ...(derived.repo ? { repo: derived.repo } : {}),
    ...(derived.rawBase ? { rawBase: derived.rawBase } : {}),
  }
  const next = [...readRegistrySources().filter((s) => s.indexUrl !== indexUrl), source]
  writeRegistrySources(next)
  return next
}

export function removeRegistrySource(id: string): RegistrySource[] {
  const next = readRegistrySources().filter((s) => s.id !== id)
  writeRegistrySources(next)
  return next
}

function authorName(author: IndexEntry['author']): string | undefined {
  if (!author) return undefined
  return typeof author === 'string' ? author : author.name
}

function toEntry(e: IndexEntry, source: RegistrySource): CatalogEntry | null {
  const kind = e.type === 'skill' ? 'skill' : e.type === 'mcp' ? 'mcp' : null
  if (!kind || !e.id) return null
  return {
    id: `${source.id}:${e.id}`,
    kind,
    name: e.name || e.id,
    description: e.description || '',
    tags: Array.isArray(e.tags) ? e.tags.filter((t): t is string => typeof t === 'string') : [],
    ...(authorName(e.author) ? { author: authorName(e.author) } : {}),
    ...(e.source ? { source: e.source } : {}),
    ...(e.path ? { path: e.path } : {}),
    ...(e.icon && source.iconBase ? { icon: `${source.iconBase}/${e.icon}` } : {}),
    registry: source.label,
    ...(source.repo ? { repo: source.repo } : {}),
    ...(source.rawBase ? { rawBase: source.rawBase } : {}),
  }
}

async function loadSource(source: RegistrySource): Promise<CatalogEntry[]> {
  if (source.load) return source.load()
  if (!source.indexUrl) return []
  const res = await fetch(source.indexUrl)
  if (!res.ok) throw new Error(`Could not load ${source.label} (${res.status})`)
  const raw = (await res.json()) as { entries?: IndexEntry[] }
  return (raw.entries ?? []).map((e) => toEntry(e, source)).filter((e): e is CatalogEntry => e !== null)
}

let cache: { at: number; key: string; data: CatalogEntry[] } | null = null
const TTL_MS = 5 * 60 * 1000

function sourcesKey(sources: RegistrySource[]): string {
  return sources.map((s) => s.indexUrl ?? s.id).join('|')
}

export async function fetchCatalog(force = false): Promise<CatalogEntry[]> {
  const sources = [...DEFAULT_SOURCES, ...readRegistrySources()]
  const key = sourcesKey(sources)
  if (!force && cache && cache.key === key && Date.now() - cache.at < TTL_MS) return cache.data
  if (sources.length === 0) return []
  const results = await Promise.allSettled(sources.map(loadSource))
  const data = results.flatMap((r) => (r.status === 'fulfilled' ? r.value : []))
  if (data.length === 0) {
    const first = results.find((r): r is PromiseRejectedResult => r.status === 'rejected')
    if (first) throw (first.reason instanceof Error ? first.reason : new Error('Could not load catalog.'))
  }
  cache = { at: Date.now(), key, data }
  return data
}

export async function fetchMcpManifest(entry: CatalogEntry): Promise<McpManifest> {
  if (!entry.path || !entry.rawBase) throw new Error('This entry has no manifest.')
  const res = await fetch(`${entry.rawBase}/${entry.path}/manifest.json`)
  if (!res.ok) throw new Error(`Could not load manifest (${res.status})`)
  return (await res.json()) as McpManifest
}

/** No built-in registry by default. */
export const HERMES_SKILLS_REPO = ''
