/**
 * This computer's screen tool calls (DSH computer use: `cua_run_code`, an agent brain's `mcp__screen__*`, the Linux
 * `mcp__cua-driver-mcp__*`) as readable titles: the description the model wrote, never the program.
 */

const NAMED = /^mcp__(?:screen|cua-driver-mcp)__(.+)$/u

function descriptionOf(args: unknown): string {
  let value = args
  if (typeof value === 'string') {
    try { value = JSON.parse(value) } catch { return '' }
  }
  const words = (value as { description?: unknown } | null | undefined)?.description
  return typeof words === 'string' ? words.trim() : ''
}

/** A title for a screen tool call, or `null` for other tools. */
export function screenToolTitle(name: string, args: unknown): string | null {
  const tool = NAMED.exec(name)?.[1] ?? (name === 'cua_run_code' || name === 'cua' ? name : null)
  if (tool === null) return null
  if (tool === 'cua_get_api_reference') return 'Reading how to use your screen'
  const words = descriptionOf(args)
  if (words !== '') return words
  return tool.startsWith('cua') ? 'Using your screen' : `Screen: ${tool.replaceAll('_', ' ')}`
}

/** A tool's name as shown: an agent brain reaches Agentry's own tools and apps as `mcp__agentry__<name>`. */
export const shownToolName = (name: string): string => name.replace(/^mcp__agentry__/u, '')
