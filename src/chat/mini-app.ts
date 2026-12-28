/** Reading a `show_app` tool call (a mini app in the chat) from a tool view. Pure; no UI. */
import type { LiveCall, MessageView } from './reducer'

type ToolView = Extract<MessageView, { kind: 'tool' }>

export const SHOW_APP = 'show_app'
/** Changes part of an app's current HTML; its result carries the new whole app like a `show_app` result. */
export const EDIT_APP = 'edit_app'
/** Changes cells of a spreadsheet. Its result only says it saved: the workbook is read from the API. */
export const EDIT_CELLS = 'edit_cells'
export const EDIT_DOC = 'edit_doc'
export const RUN_SHEET = 'run_sheet'
export const RUN_DOC = 'run_doc'

/** A title is plain text, but models often write it as HTML: `&amp;` becomes `&`. */
export function plainTitle(title: string): string {
  return title.trim().replace(/&(amp|lt|gt|quot|apos|#39);/gu, (_, name: string) => ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'" })[name]!)
}

/** `app`: inline in the chat; `slides`, `page`, `doc` (an editable document) and `sheet` (a spreadsheet) open in the canvas. */
export type AppKind = 'app' | 'slides' | 'page' | 'doc' | 'sheet' | 'deck'

const kindOf = (value: unknown): AppKind | undefined => (value === 'app' || value === 'slides' || value === 'page' || value === 'doc' || value === 'sheet' || value === 'deck' ? value : undefined)

export interface MiniApp {
  /** The id a later call uses to replace this app; absent until the tool answered (or the call named one). */
  appId: string | undefined
  title: string
  html: string
  kind: AppKind
}

function object(value: unknown): Record<string, unknown> | undefined {
  let v = value
  if (typeof v === 'string') {
    try { v = JSON.parse(v) } catch { return undefined }
  }
  return v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined
}

/** Whether this tool view is a mini-app call (whatever its state). */
export function isMiniApp(view: MessageView): view is ToolView {
  return view.kind === 'tool' && view.name === SHOW_APP
}

/** The id of an app that an agent brain showed (`mcp__agentry__show_app`), once the call has answered. */
export function brainAppId(view: MessageView): string | undefined {
  if (view.kind !== 'tool' || view.name !== `mcp__agentry__${SHOW_APP}` || view.status !== 'done') return undefined
  const id = object(view.output)?.app_id
  return typeof id === 'string' ? id : undefined
}

/** The app of a finished or running call, or null when the arguments carry no usable HTML (show the normal tool card). */
export function miniAppOf(view: ToolView): MiniApp | null {
  if (view.status === 'failed') return null
  const args = object(view.args)
  if (args === undefined || typeof args.html !== 'string' || args.html.trim() === '') return null
  const out = object(view.output)
  const appId = typeof out?.app_id === 'string' ? out.app_id : typeof args.app_id === 'string' ? args.app_id : undefined
  const title = typeof args.title === 'string' && args.title.trim() !== '' ? plainTitle(args.title) : 'Mini app'
  return { appId, title, html: args.html, kind: kindOf(out?.kind) ?? kindOf(args.kind) ?? 'app' }
}

/** The app a finished `edit_app` or `edit_cells` call made (its result), or null for a running, failed or unreadable call. */
export function editedAppOf(view: MessageView): MiniApp | null {
  if (view.kind !== 'tool' || (view.name !== EDIT_APP && view.name !== EDIT_CELLS && view.name !== EDIT_DOC && view.name !== RUN_SHEET && view.name !== RUN_DOC) || view.status === 'failed') return null
  const out = object(view.output)
  if (out === undefined || typeof out.app_id !== 'string') return null
  // `saved` without HTML: the change is stored, and the canvas reads it from the API. An inline app has nothing to draw then.
  const html = typeof out.html === 'string' && out.html.trim() !== '' ? out.html : ''
  if (html === '' && (out.saved !== true || (kindOf(out.kind) ?? 'app') === 'app')) return null
  return {
    appId: out.app_id,
    title: typeof out.title === 'string' && out.title.trim() !== '' ? plainTitle(out.title) : 'Mini app',
    html,
    kind: kindOf(out.kind) ?? 'app',
  }
}

/** The title of a call whose arguments are still arriving (the JSON text is cut off), for "Building <title>…". */
export function buildingTitle(view: ToolView): string {
  const args = object(view.args)
  if (typeof args?.title === 'string' && args.title.trim() !== '') return plainTitle(args.title)
  if (typeof view.args === 'string') {
    const m = /"title"\s*:\s*"((?:[^"\\]|\\.)*)"/u.exec(view.args)
    if (m?.[1]) return plainTitle(m[1])
  }
  return 'your app'
}

/** The ids of mini-app views a later view with the same app id replaces. */
export function replacedApps(views: readonly MessageView[]): Set<string> {
  const replaced = new Set<string>()
  const latest = new Map<string, string>()
  for (const view of views) {
    if (!isMiniApp(view)) continue
    const app = miniAppOf(view)
    if (app?.appId === undefined) continue
    const earlier = latest.get(app.appId)
    if (earlier !== undefined) replaced.add(earlier)
    latest.set(app.appId, view.id)
  }
  return replaced
}

/**
 * Views of finished `edit_app` / `edit_cells` calls that get no card of their own: a turn shows one card for each app,
 * so a turn that showed the app with `show_app` already has it, and of several edits only the last one is the card.
 */
export function hiddenEditCards(items: readonly MessageView[], turnOf: ReadonlyMap<string, string>): Set<string> {
  const shown = new Set<string>()
  for (const view of items) {
    if (!isMiniApp(view)) continue
    const id = miniAppOf(view)?.appId
    if (id !== undefined) shown.add(`${turnOf.get(view.id) ?? ''}|${id}`)
  }
  const hidden = new Set<string>()
  const last = new Map<string, string>()
  for (const view of items) {
    const app = editedAppOf(view)
    if (app === null || app.appId === undefined) continue
    const key = `${turnOf.get(view.id) ?? ''}|${app.appId}`
    if (shown.has(key)) { hidden.add(view.id); continue }
    const earlier = last.get(key)
    if (earlier !== undefined) hidden.add(earlier)
    last.set(key, view.id)
  }
  return hidden
}

/** A safe file name for a downloaded app: the title with anything odd turned into a dash. */
export function appFileName(title: string): string {
  const base = title.replace(/[^\p{L}\p{N}._ -]+/gu, '-').replace(/\s+/gu, ' ').trim().slice(0, 80)
  return `${base === '' ? 'app' : base}.html`
}

/** The app a stored chat line holds (`role: 'app'`, text `{ app_id, title, html }`), or null when it does not parse. */
export function miniAppFromLine(text: string): MiniApp | null {
  const data = object(text)
  if (data === undefined || typeof data.html !== 'string' || data.html.trim() === '') return null
  return {
    appId: typeof data.app_id === 'string' ? data.app_id : undefined,
    title: typeof data.title === 'string' && data.title.trim() !== '' ? plainTitle(data.title) : 'Mini app',
    html: data.html,
    kind: kindOf(data.kind) ?? 'app',
  }
}

/** The ids of app lines a later app line with the same app id replaces. */
export function replacedAppLines(lines: readonly { id: string; role: string; text: string }[]): Set<string> {
  const replaced = new Set<string>()
  const latest = new Map<string, string>()
  for (const line of lines) {
    if (line.role !== 'app') continue
    const appId = miniAppFromLine(line.text)?.appId
    if (appId === undefined) continue
    const earlier = latest.get(appId)
    if (earlier !== undefined) replaced.add(earlier)
    latest.set(appId, line.id)
  }
  return replaced
}

/** The JSON string that starts after the quote at `from - 1`, decoded as far as it is complete. */
function readString(json: string, from: number): { value: string; end: number; closed: boolean } {
  let value = ''
  let i = from
  while (i < json.length) {
    const c = json[i]!
    if (c === '"') return { value, end: i + 1, closed: true }
    if (c !== '\\') { value += c; i += 1; continue }
    const next = json[i + 1]
    if (next === undefined) break
    if (next === 'u') {
      const hex = json.slice(i + 2, i + 6)
      if (!/^[0-9a-fA-F]{4}$/u.test(hex)) break
      value += String.fromCharCode(Number.parseInt(hex, 16))
      i += 6
    } else {
      value += ({ n: '\n', t: '\t', r: '\r', b: '\b', f: '\f' } as Record<string, string>)[next] ?? next
      i += 2
    }
  }
  // Half of a surrogate pair waits for the other half, so the text only ever grows.
  return { value: value.replace(/[\uD800-\uDBFF]$/u, ''), end: json.length, closed: false }
}

/**
 * Reads `show_app` arguments from JSON text that may be cut off anywhere: the top-level `title`, `kind` and `app_id`
 * once their strings are complete, and `html` as far as it has arrived.
 */
export function parsePartialApp(json: string): { title?: string; kind?: AppKind; appId?: string; html: string } {
  const out: { title?: string; kind?: AppKind; appId?: string; html: string } = { html: '' }
  let depth = 0
  let key: string | undefined
  let isValue = false
  let i = 0
  while (i < json.length) {
    const c = json[i]!
    if (c === '"') {
      const s = readString(json, i + 1)
      i = s.end
      if (depth !== 1) continue
      if (!isValue) { key = s.closed ? s.value : undefined; continue }
      if (key === 'html') out.html = s.value
      else if (s.closed && key === 'title' && s.value.trim() !== '') out.title = plainTitle(s.value)
      else if (s.closed && key === 'app_id') out.appId = s.value
      else if (s.closed && key === 'kind') { const kind = kindOf(s.value); if (kind) out.kind = kind }
      continue
    }
    if (c === '{' || c === '[') depth += 1
    else if (c === '}' || c === ']') depth -= 1
    else if (depth === 1 && c === ':') isValue = true
    else if (depth === 1 && c === ',') isValue = false
    i += 1
  }
  return out
}
