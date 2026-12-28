'use client'

/**
 * The windows of the person's own computers beside a chat, live. It shows the one the agent worked on last, until the person
 * picks another; when the agent goes to a new one, it follows. No bot imports (a bot's chat has `WatchPanel`).
 */
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { Selector } from '@astryxdesign/core/Selector'
import { Spinner } from '@astryxdesign/core/Spinner'
import { VStack } from '@astryxdesign/core/VStack'
import { useState } from 'react'
import { usePanelConversation } from '@/chat/panel-data'
import { useOwnComputers } from '@/computers/use-own-computers'
import { allShared, sharedName } from '@/ui/computers/window-screen'
import { WindowStage } from '@/ui/computers/WindowStage'

export const WINDOW_VIEW = 'window'
export const WINDOW_TITLE = 'Your computers'
const EVERY_MS = 3_000

/** The choice of each chat, while the page is open. */
const choices = new Map<string, { id: string; after: string | null }>()

export function WindowView({ sessionId }: { sessionId: string | null }) {
  const { list } = useOwnComputers(EVERY_MS)
  const { usedScreen = null } = usePanelConversation()
  const chat = sessionId ?? ''
  const [choice, setChoice] = useState(() => choices.get(chat))
  /** Keep control when a dialog of the window in control opens. */
  const [take, setTake] = useState(false)
  const windows = (list?.data ?? []).filter((computer) => computer.connected).flatMap((computer) => allShared(computer).map((window) => ({ computer, window })))
  /** What shows by itself; a whole screen only when the person picks it. */
  const own = windows.filter(({ window }) => window.isScreen !== true)
  const after = usedScreen?.key ?? null
  const used = usedScreen?.screen.kind === 'window' ? usedScreen.screen.window : undefined
  const picked = windows.find(({ window }) => window.id === choice?.id)
  // The whole screen stays while the agent works in windows of that computer: they show there already.
  const isOnIt = picked?.window.isScreen === true && used !== undefined && (own.find(({ window }) => window.id === used)?.computer.id ?? picked.computer.id) === picked.computer.id
  const chosen = choice?.after === after || isOnIt ? picked : undefined
  const current = chosen ?? own.find(({ window }) => window.id === used) ?? own.find(({ window }) => window.minimized !== true) ?? own[0]
  const go = (id: string, withControl = false) => {
    const next = { id, after }
    choices.set(chat, next)
    setTake(withControl)
    setChoice(next)
  }
  if (list === null) return <Spinner label="Looking for your computers…" aria-label="Looking for your computers" />
  if (windows.length === 0) {
    return <EmptyState title={list.data.length === 0 ? 'No computer connected' : 'No window shared'} description={list.data.length === 0 ? 'Connect one under Sandboxes.' : 'Tick a window in Agentry Link on your computer.'} headingLevel={2} />
  }
  return (
    <VStack gap={3} data-testid="window-view">
      {(windows.length > 1 || current === undefined) && (
        <Selector label="Window" isLabelHidden value={current?.window.id} placeholder="Choose a screen" onChange={(id) => { if (id != null) go(id) }} options={windows.map(({ computer, window }) => ({ value: window.id, label: sharedName(computer, window) }))} />
      )}
      {current !== undefined && <WindowStage key={current.window.id} computer={current.computer} shown={current.window} take={take} onOpen={(next, withControl) => go(next.id, withControl)} />}
    </VStack>
  )
}
