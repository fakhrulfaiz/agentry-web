/**
 * What the canvas panel shows: every `show_app` call of a chat grouped by app id, with the one still being written.
 * Pure; no UI.
 */
import { displayTitle } from './display-title'
import { editedAppOf, isMiniApp, miniAppOf, parsePartialApp, SHOW_APP, type AppKind } from './mini-app'
import type { LiveCall, MessageView } from './reducer'

export interface CanvasGroup {
  /** The first call's id: stays the same while versions are added. */
  key: string
  appId?: string
  title: string
  kind: AppKind
  versions: { callId: string; html: string }[]
  /** Edits whose result carried no text: the stored copy has them. */
  saves?: string[]
  /** Whether such an edit is the latest thing that happened to the app. */
  savedLast?: boolean
  /** The call being written. `html` is empty when there is nothing to preview yet, or a piece was missed. */
  live?: { callId: string; html: string }
}

export function canvasGroups(items: MessageView[], live: LiveCall[]): CanvasGroup[] {
  const groups: CanvasGroup[] = []
  const find = (appId: string | undefined) => (appId === undefined ? undefined : groups.find((g) => g.appId === appId))
  for (const view of items) {
    const app = isMiniApp(view) ? miniAppOf(view) : editedAppOf(view)
    if (app === null || view.kind !== 'tool') continue
    let group = find(app.appId)
    if (group === undefined) {
      group = { key: view.callId, ...(app.appId === undefined ? {} : { appId: app.appId }), title: app.title, kind: app.kind, versions: [] }
      groups.push(group)
    }
    group.title = app.title
    group.kind = app.kind
    if (app.html === '') group.saves = [...(group.saves ?? []), view.callId]
    else group.versions.push({ callId: view.callId, html: app.html })
    if (app.html === '') group.savedLast = true
    else delete group.savedLast
  }
  for (const call of live) {
    if (call.name !== SHOW_APP) continue
    const app = parsePartialApp(call.args)
    let group = find(app.appId)
    if (group === undefined) {
      group = { key: call.callId, ...(app.appId === undefined ? {} : { appId: app.appId }), title: 'your app', kind: 'app', versions: [] }
      groups.push(group)
    }
    group.title = app.title ?? group.title
    group.kind = app.kind ?? group.kind
    group.live = { callId: call.callId, html: call.broken ? '' : app.html }
  }
  for (const group of groups) {
    const html = group.live?.html || group.versions.at(-1)?.html
    if (html) group.title = displayTitle(group.kind, group.title, html)
  }
  return groups
}

/** The group holding a call. A tab keyed by a call finds its group even after it turned out to be a later version. */
export function canvasGroupOf(groups: readonly CanvasGroup[], callId: string): CanvasGroup | undefined {
  return groups.find((g) => g.live?.callId === callId || g.versions.some((v) => v.callId === callId) || g.saves?.includes(callId) === true)
}
