/** Reading a `show_app` tool call (a mini app in the chat) from a tool view. Pure; no UI. */
import type { MessageView } from './reducer'

type ToolView = Extract<MessageView, { kind: 'tool' }>

export const SHOW_APP = 'show_app'

export interface MiniApp {
  /** The id a later call uses to replace this app; absent until the tool answered (or the call named one). */
  appId: string | undefined
  title: string
  html: string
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

/** The app of a finished or running call, or null when the arguments carry no usable HTML (show the normal tool card). */
export function miniAppOf(view: ToolView): MiniApp | null {
  if (view.status === 'failed') return null
  const args = object(view.args)
  if (args === undefined || typeof args.html !== 'string' || args.html.trim() === '') return null
  const out = object(view.output)
  const appId = typeof out?.app_id === 'string' ? out.app_id : typeof args.app_id === 'string' ? args.app_id : undefined
  const title = typeof args.title === 'string' && args.title.trim() !== '' ? args.title.trim() : 'Mini app'
  return { appId, title, html: args.html }
}

/** The title of a call whose arguments are still arriving (the JSON text is cut off), for "Building <title>…". */
export function buildingTitle(view: ToolView): string {
  const args = object(view.args)
  if (typeof args?.title === 'string' && args.title.trim() !== '') return args.title.trim()
  if (typeof view.args === 'string') {
    const m = /"title"\s*:\s*"((?:[^"\\]|\\.)*)"/u.exec(view.args)
    if (m?.[1]) return m[1]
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
    title: typeof data.title === 'string' && data.title.trim() !== '' ? data.title.trim() : 'Mini app',
    html: data.html,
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
