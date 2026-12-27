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
import { windowName } from '@/ui/computers/window-screen'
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
  const windows = (list?.data ?? []).filter((computer) => computer.connected).flatMap((computer) => computer.windows.map((window) => ({ computer, window })))
  const after = usedScreen?.key ?? null
  const used = usedScreen?.screen.kind === 'window' ? usedScreen.screen.window : undefined
  const chosen = choice !== undefined && choice.after === after ? windows.find(({ window }) => window.id === choice.id) : undefined
  const current = chosen ?? windows.find(({ window }) => window.id === used) ?? windows.find(({ window }) => window.minimized !== true) ?? windows[0]
  const go = (id: string, withControl = false) => {
    const next = { id, after }
    choices.set(chat, next)
    setTake(withControl)
    setChoice(next)
  }
  if (list === null) return <Spinner label="Looking for your computers…" aria-label="Looking for your computers" />
  if (current === undefined) {
    return <EmptyState title={list.data.length === 0 ? 'No computer connected' : 'No window shared'} description={list.data.length === 0 ? 'Connect one under Sandboxes.' : 'Tick a window in Agentry Link on your computer.'} headingLevel={2} />
  }
  return (
    <VStack gap={3} data-testid="window-view">
      {windows.length > 1 && (
        <Selector label="Window" isLabelHidden value={current.window.id} onChange={(id) => { if (id != null) go(id) }} options={windows.map(({ computer, window }) => ({ value: window.id, label: `${computer.name} · ${windowName(window)}` }))} />
      )}
      <WindowStage key={current.window.id} computer={current.computer} shown={current.window} take={take} onOpen={(next, withControl) => go(next.id, withControl)} />
    </VStack>
  )
}
