/** A tool's name in words: `load_workspace_dependencies` → "Load workspace dependencies"; MCP-style names keep their server prefix readable. */
export function toolTitle(name: string): string {
  const words = name.replace(/^mcp__/, '').replace(/__/g, ': ').replace(/[_-]+/g, ' ').trim()
  return words.charAt(0).toUpperCase() + words.slice(1)
}
