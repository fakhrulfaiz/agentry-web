/** The Plugins page tabs; shared by the server route and the client tabs, so it is not a client module. */

export type PluginsTab = 'tools' | 'connectors' | 'addons' | 'mcp' | 'skills' | 'connect-agents'

/** @returns the tab named by that query value, else `'tools'` (app tools are part of it). */
export function pluginsTabOf(value: string | string[] | undefined): PluginsTab {
  return value === 'connectors' || value === 'addons' || value === 'mcp' || value === 'skills' || value === 'connect-agents' ? value : 'tools'
}
