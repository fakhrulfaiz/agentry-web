/** The settings pages and the words that find them in the settings search. */
export type SettingsPageId = 'general' | 'models' | 'vault' | 'channels' | 'usage' | 'notifications' | 'storage' | 'monitoring'

export interface SettingsPage {
  label: string
  synonyms: string[]
  /** A page inside the Settings dialog. */
  id?: SettingsPageId
  /** A page elsewhere in the app (listed under "Elsewhere"). */
  href?: string
}

export const SETTINGS_PAGES: SettingsPage[] = [
  { id: 'general', label: 'General', synonyms: ['theme', 'appearance', 'name', 'account', 'dark', 'light', 'workspace', 'folder', 'server', 'tailscale', 'voice', 'microphone', 'speech', 'read aloud'] },
  { id: 'models', label: 'Models', synonyms: ['llm', 'provider', 'openrouter', 'anthropic', 'openai', 'claude', 'api key', 'endpoint', 'model key'] },
  { id: 'vault', label: 'Vault', synonyms: ['password', 'secret', 'key', 'token', 'credential', 'api key'] },
  { id: 'usage', label: 'Usage', synonyms: ['limits', 'spending', 'cost', 'budget', 'limit', 'price', 'tokens', 'money', 'dollars'] },
  { id: 'notifications', label: 'Notifications', synonyms: ['notify', 'alert', 'message', 'quiet hours', 'push', 'needs you', 'problems'] },
  { id: 'channels', label: 'Channels', synonyms: ['telegram', 'slack', 'messaging'] },
  { id: 'storage', label: 'Storage', synonyms: ['disk', 'space', 'clean up', 'cleanup', 'delete old chats', 'auto delete', 'retention', 'leftovers', 'free'] },
  { id: 'monitoring', label: 'Monitoring', synonyms: ['logs', 'errors', 'tracing', 'langfuse', 'opentelemetry', 'otlp', 'grafana', 'prometheus', 'metrics', 'health', 'status'] },
  { href: '/plugins', label: 'Connectors & plugins', synonyms: ['connector', 'app', 'mcp', 'skill', 'plugin', 'composio'] },
  { href: '/sandboxes', label: 'Sandboxes', synonyms: ['sandbox', 'environment', 'machine', 'template', 'snapshot', 'sandbox service', 'docker'] },
]

export const SETTINGS_PARAM = 'settings'

/** The page id in a `?settings=` value; unknown values open General. */
export function settingsPageId(value: string | null): SettingsPageId | null {
  if (value === null) return null
  return SETTINGS_PAGES.some(page => page.id === value) ? (value as SettingsPageId) : 'general'
}

/** `path?…` with the Settings dialog on `page` (or closed for null), keeping the other query values. */
export function settingsHref(pathname: string, search: string, page: SettingsPageId | null): string {
  const query = new URLSearchParams(search)
  if (page === null) query.delete(SETTINGS_PARAM)
  else query.set(SETTINGS_PARAM, page)
  const text = query.toString()
  return text === '' ? pathname : `${pathname}?${text}`
}

/**
 * Opens (`push`, so Back closes it), switches or closes (`replace`) the Settings dialog on the page that is open. The
 * native history call is followed by Next's router (`useSearchParams`) without asking the server for the page again,
 * which a `router.push` of a new query does: that made every pick wait. Browser only.
 */
export function showSettings(page: SettingsPageId | null, mode: 'push' | 'replace' = 'replace'): void {
  const href = settingsHref(window.location.pathname, window.location.search, page)
  if (mode === 'push') window.history.pushState(null, '', href)
  else window.history.replaceState(null, '', href)
}

/** Pages whose label or a synonym contains the query (case-insensitive); all pages for an empty query. */
export function filterSettingsPages(query: string, pages: readonly SettingsPage[] = SETTINGS_PAGES): SettingsPage[] {
  const q = query.trim().toLowerCase()
  if (q === '') return [...pages]
  return pages.filter(page => page.label.toLowerCase().includes(q) || page.synonyms.some(word => word.includes(q)))
}
