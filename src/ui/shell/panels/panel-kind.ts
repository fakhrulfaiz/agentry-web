/** Which second panel the rail's section shows; `null` is a page that uses the full width. */
export type PanelKind = 'chats' | 'artifacts' | 'agents' | 'sandboxes' | 'plugins'

/** Pages that are a canvas or a board: the panel closes and the page takes the whole width. */
const FULL_WIDTH = ['/workflows', '/kanban', '/scheduled', '/published', '/memory', '/bots/office', '/bots/kanban']

const under = (pathname: string, base: string): boolean => pathname === base || pathname.startsWith(`${base}/`)

/** @returns the panel for a page, or `null` for a full-width page. */
export function panelKindOf(pathname: string): PanelKind | null {
  if (FULL_WIDTH.some((base) => under(pathname, base))) return null
  if (under(pathname, '/artifacts')) return 'artifacts'
  if (under(pathname, '/agents')) return 'agents'
  if (under(pathname, '/sandboxes')) return 'sandboxes'
  if (under(pathname, '/plugins')) return 'plugins'
  return 'chats'
}
