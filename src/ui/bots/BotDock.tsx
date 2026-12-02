'use client'

/**
 * The docked column beside a bot page: the bot's details or the inbox. The page
 * stays usable while it is open (below 768px it covers the page instead).
 */
import { type ReactNode, useEffect } from 'react'
import type { Bot } from '@/api/types'
import { SidePanelLayout } from '@/ui/shell/SidePanel'
import { BotDetails } from './BotDetails'
import { InboxBody } from './InboxPanel'
import { botPanel, useBotPanelView } from './panel-store'

export function BotDock({ bot, bots = [], model, onSaved, children }: {
  /** The bot whose chat is open; without one only the inbox can show. */
  bot?: Bot | undefined
  bots?: Bot[]
  model?: string | undefined
  onSaved?(next: Bot | null): void
  children: ReactNode
}) {
  const view = useBotPanelView()
  const showing = view === 'inbox' ? 'inbox' : view === 'details' && bot !== undefined ? 'details' : null
  // Leaving the bot pages closes the panel, so it does not reappear unasked.
  useEffect(() => () => {
    if (!window.location.pathname.startsWith('/bots')) botPanel.close()
  }, [])
  return (
    <SidePanelLayout
      title={showing === 'inbox' ? 'Inbox' : 'Bot details'}
      isTitleHidden={showing === 'details'}
      isOpen={showing !== null}
      onOpenChange={(open) => { if (!open) botPanel.close() }}
      panel={showing === 'details' && bot !== undefined
        ? <BotDetails key={bot.id} bot={bot} bots={bots} model={model} onClose={botPanel.close} onSaved={(next) => { if (next === null) botPanel.close(); onSaved?.(next) }} />
        : <InboxBody onClose={botPanel.close} />}
    >
      {children}
    </SidePanelLayout>
  )
}
