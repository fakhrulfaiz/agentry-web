'use client'

/**
 * An app that an agent brain (Claude Code, Codex) showed through Agentry's tools. Its call is cut short in the run's
 * steps, so the app is read from the chat's saved apps: a small app or page runs here, anything else opens in the canvas.
 */
import { useEffect, useState, useSyncExternalStore } from 'react'
import { api } from '@/api/client'
import type { SessionApp } from '@/api/types'
import { displayTitle } from '@/chat/display-title'
import { usePanelConversation } from '@/chat/panel-data'
import { usePreviewPanel } from '@/preview/store'
import { appViewKey } from '@/ui/preview/CanvasView'
import { AppBuilding, AppCard, CanvasCard } from './AppCard'

const INLINE: readonly SessionApp['kind'][] = ['app', 'page', 'slides']

/** Apps that stand in the chat this way, so that `OpenApps` does not list them once more. */
let standing: readonly string[] = []
const listeners = new Set<() => void>()
const change = (next: readonly string[]) => { standing = next; for (const tell of listeners) tell() }
const subscribe = (tell: () => void) => { listeners.add(tell); return () => { listeners.delete(tell) } }
const none: readonly string[] = []
export const useStandingApps = (): readonly string[] => useSyncExternalStore(subscribe, () => standing, () => none)

export function BrainApp({ viewId, appId }: { viewId: string; appId: string }) {
  const { sessionId, isWorking } = usePanelConversation()
  const { actions } = usePreviewPanel()
  const [app, setApp] = useState<SessionApp | null | undefined>(undefined)
  useEffect(() => {
    change([...standing, appId])
    return () => { const at = standing.indexOf(appId); change(standing.filter((_, i) => i !== at)) }
  }, [appId])
  // Read again when the work ends: the agent may have changed it after it showed it.
  useEffect(() => {
    if (sessionId === undefined) return
    let gone = false
    api.listSessionApps(sessionId).then((list) => { if (!gone) setApp(list.data.find((one) => one.app_id === appId) ?? null) }, () => { if (!gone) setApp((cur) => cur ?? null) })
    return () => { gone = true }
  }, [sessionId, appId, isWorking])
  if (app === null) return null
  if (app === undefined) return <AppBuilding title="app" />
  const title = displayTitle(app.kind, app.title, app.html)
  if (!INLINE.includes(app.kind)) return <CanvasCard title={title} kind={app.kind} onOpen={() => actions.openView(appViewKey(appId), title)} />
  return <AppCard viewId={viewId} app={{ appId, title, html: app.html, kind: app.kind }} />
}
