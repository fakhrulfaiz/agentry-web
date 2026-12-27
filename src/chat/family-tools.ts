/** Agentry's tools that stand for many (`agentry_workflows` with `tool: "run_step"`), in words. */
const FAMILY: Record<string, string> = { workflows: 'Workflows', kanban: 'Kanban', bots: 'Bots' }

/** Single tools of Agentry whose own name says less than a few words. */
const SINGLE: Record<string, string> = { project_file_save: 'Save to the project' }

/** "Workflows: run step"; `null` when the name is not one of them. `inner` is the tool it ran, absent while it only looked. */
export function familyTitle(name: string, inner?: unknown): string | null {
  if (Object.hasOwn(SINGLE, name)) return SINGLE[name]
  const family = name.startsWith('agentry_') ? FAMILY[name.slice('agentry_'.length)] : undefined
  if (family === undefined) return null
  return typeof inner === 'string' && inner !== '' ? `${family}: ${inner.replaceAll('_', ' ')}` : family
}

/** The same for a tool call, whose arguments may still be arriving as text. */
export function familyToolTitle(name: string, args: unknown): string | null {
  if (typeof args !== 'string') return familyTitle(name, (args as { tool?: unknown } | null | undefined)?.tool)
  return familyTitle(name, /"tool"\s*:\s*"([a-z_]+)"/u.exec(args)?.[1])
}
