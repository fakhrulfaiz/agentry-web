/**
 * Work in a window of the person's own computer (`mcp__computer__computer_*`), in words that begin with the place:
 * "On Work laptop · Budget.xlsx: clicked". The place comes from the first line of the answer.
 */
const NAMED = /^mcp__computer(?:_\d+)?__computer_(\w+)$/u
const PLACE = /\bOn ([^\n:]{1,80}): ([^\n]{1,300}) \(([^()\n]{1,80})\)/u

const DONE: Record<string, string> = { read: 'read', click: 'clicked', type: 'typed', key: 'pressed a key', scroll: 'scrolled', steps: 'did several things', zoom: 'looked closer' }
const DOING: Record<string, string> = { read: 'reading', click: 'clicking', type: 'typing', key: 'pressing a key', scroll: 'scrolling', steps: 'doing several things', zoom: 'looking closer' }

/** A title for a call, or `null` for other tools. */
export function computerToolTitle(name: string, output?: unknown, args?: unknown): string | null {
  const what = NAMED.exec(name)?.[1]
  if (what === undefined) return null
  if (what === 'list') return 'Looked at which computers you share'
  if (what === 'app') {
    const app = /"app"\s*:\s*"([^"\\]{1,80})"/u.exec(typeof args === 'string' ? args : JSON.stringify(args) ?? '')?.[1]
    return app === undefined ? 'Looked at the programs on your computer' : `Your computer: ${app}`
  }
  if (output === undefined) return `Your computer: ${DOING[what] ?? 'working'}`
  const place = PLACE.exec(typeof output === 'string' ? output : JSON.stringify(output) ?? '')
  return place === null ? `Your computer: ${what}` : `On ${place[1]!} · ${place[2]!}: ${DONE[what] ?? what}`
}
