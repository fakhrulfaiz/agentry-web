/** Tool-group modes of an agent or bot: the preset (or server default) as the base, the agent's own changes on top. Client-safe and pure. */
import type { AgentPreset, ToolGroupInfo, ToolGroupMode, ToolGroupModes } from '@/api/types'

/** Wave 1 offers two modes; `listed` and `searchable` (later) count as loaded for the switch. */
export type SimpleMode = 'loaded' | 'off'
export const simple = (mode: ToolGroupMode | undefined): SimpleMode => (mode === 'off' ? 'off' : 'loaded')

/** The mode each group has before the agent changes anything: the preset's, else the server default for this kind. */
export function baseModes(groups: ToolGroupInfo[], preset: AgentPreset | null, kind: 'agent' | 'bot' | 'builtin' = 'agent'): Record<string, SimpleMode> {
  return Object.fromEntries(groups.map((g) => [g.name, simple(preset?.tool_groups[g.name] ?? g.defaults[kind] ?? g.defaults.agent)]))
}

/** Base plus the agent's own changes. */
export function effectiveModes(base: Record<string, SimpleMode>, overrides: ToolGroupModes): Record<string, SimpleMode> {
  return Object.fromEntries(Object.entries(base).map(([name, mode]) => [name, overrides[name] ? simple(overrides[name]) : mode]))
}

/** Sets one group; a mode equal to the base drops the override, so only real changes are stored. */
export function withMode(base: Record<string, SimpleMode>, overrides: ToolGroupModes, group: string, mode: SimpleMode): ToolGroupModes {
  const { [group]: _drop, ...rest } = overrides
  return base[group] === mode ? rest : { ...rest, [group]: mode }
}

/** Overrides that still differ from the base (an override for a group the server no longer has is ignored). */
export function changedGroups(base: Record<string, SimpleMode>, overrides: ToolGroupModes): string[] {
  return Object.keys(overrides).filter((g) => g in base && simple(overrides[g]) !== base[g])
}

/** Tokens a first message carries for the groups that are loaded. */
export function loadedTokens(groups: ToolGroupInfo[], modes: Record<string, SimpleMode>): number {
  return groups.reduce((sum, g) => sum + (modes[g.name] === 'loaded' ? g.tokens : 0), 0)
}

/** "about 1.4k tokens a message", "under 100 tokens a message". */
export function tokenWords(tokens: number): string {
  if (tokens < 100) return 'under 100 tokens a message'
  return `about ${tokens >= 1000 ? `${(tokens / 1000).toFixed(1).replace(/\.0$/, '')}k` : String(Math.round(tokens / 10) * 10)} tokens a message`
}

/** "19.8k" or "850": a token count for a line of text. */
export function compactTokens(tokens: number): string {
  const n = Math.abs(tokens)
  return n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k` : String(Math.round(n / 10) * 10)
}
