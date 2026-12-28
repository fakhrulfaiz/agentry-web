'use client'

/**
 * Cards for the chat's documents, spreadsheets, decks and pages that no call in the chat shows (made by hand, such as a
 * draft that became a chat): the chat's apps list says they exist, and each gets the same card with Open as a `show_app`
 * turn, so the app is reachable from any chat, panel open or not. Apps a call already shows are left to that card.
 */
import { useEffect, useState } from 'react'
import { api } from '@/api/client'
import type { SessionApp } from '@/api/types'
import type { CanvasGroup } from '@/chat/canvas'
import { displayTitle } from '@/chat/display-title'
import { usePreviewPanel } from '@/preview/store'
import { appViewKey } from '@/ui/preview/CanvasView'
import { CanvasCard } from './AppCard'
import { useStandingApps } from './BrainApp'

export function OpenApps({ sessionId, canvas, place, startedAt }: { sessionId: string | undefined; canvas: CanvasGroup[] | undefined; /** `before` the messages: what was there when the chat began; `after` them: what an agent made since, until its step shows it. */ place: 'before' | 'after'; /** When the first message was sent, epoch seconds. */ startedAt: number | undefined }) {
  const { actions } = usePreviewPanel()
  const [apps, setApps] = useState<SessionApp[]>([])
  const standing = useStandingApps()
  const known = (canvas ?? []).map((g) => g.appId).filter(Boolean).join(',')
  useEffect(() => {
    if (sessionId === undefined) return
    let gone = false
    api.listSessionApps(sessionId).then((list) => { if (!gone) setApps(list.data) }, () => undefined)
    return () => { gone = true }
  }, [sessionId, known])
  const shown = apps.filter((a) => (startedAt === undefined || a.updated_at < startedAt || a.edited === true ? 'before' : 'after') === place && a.kind !== 'app' && !standing.includes(a.app_id) && !(canvas ?? []).some((g) => g.appId === a.app_id))
  return (
    <>
      {shown.map((a) => {
        const title = displayTitle(a.kind, a.title, a.html)
        return <CanvasCard key={a.app_id} title={title} kind={a.kind} onOpen={() => actions.openView(appViewKey(a.app_id), title)} />
      })}
    </>
  )
}
