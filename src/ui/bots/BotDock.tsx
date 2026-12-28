'use client'

/**
 * The docked column beside a bot page: the bot's details, its desktop screen (Watch) or the inbox. The page
 * stays usable while it is open (below 768px it covers the page instead).
 */
import { ChatOverview } from '@/ui/chat/ChatOverview'
import { type ReactNode, useEffect } from 'react'
import type { Bot, Room } from '@/api/types'
import { SidePanelLayout } from '@/ui/shell/SidePanel'
import type { Brain } from '@/coding/brain'
import { BotDetails } from './BotDetails'
import { WatchPanel } from './WatchPanel'
import { InboxBody } from './InboxPanel'
import { ReplayPanel } from './ReplayPanel'
import { botPanel, useBotPanelView, useOpenReplay } from './panel-store'

export function BotDock({ bot, bots = [], model, chatBrain, onSaved, room = null, sessionId = null, scrollContent = false, children }: {
  /** The bot whose chat is open; without one only the inbox can show. */
  bot?: Bot | undefined
  bots?: Bot[]
  model?: string | undefined
  /** See `BotDetails`. */
  chatBrain?: Brain | null | undefined
  onSaved?(next: Bot | null): void
  /** The open chat, for the screen beside it. */
  room?: Room | null
  sessionId?: string | null
  /** Let the page scroll here (off for the chat ledger, which scrolls itself). */
  scrollContent?: boolean
  children: ReactNode
}) {
  const view = useBotPanelView()
  const replay = useOpenReplay()
  const showing = view === 'inbox' ? 'inbox' : view === 'replay' && replay !== null ? 'replay' : (view === 'details' || view === 'watch') && bot !== undefined ? view : view === 'about' && sessionId != null ? 'about' : null
  // Leaving the bot pages closes the panel, so it does not reappear unasked.
  useEffect(() => () => {
    if (!window.location.pathname.startsWith('/bots')) botPanel.close()
  }, [])
  return (
    <SidePanelLayout
      title={showing === 'inbox' ? 'Inbox' : showing === 'about' ? 'About this chat' : showing === 'watch' ? 'Screen' : showing === 'replay' ? 'Replay' : 'Bot details'}
      isTitleHidden={showing === 'details'}
      // The screen is 1280x800: a wider column keeps it readable (the drawer caps at the screen on a phone).
      width={showing === 'watch' ? 640 : showing === 'replay' ? 720 : undefined}
      sizeId={showing === 'watch' || showing === 'replay' ? `bot-${showing}` : 'bot-panel'}
      isOpen={showing !== null}
      onOpenChange={(open) => { if (!open) botPanel.close() }}
      scrollContent={scrollContent}
      panel={showing === 'replay' && replay !== null
        ? <ReplayPanel key={replay.replay.id} open={replay} />
        : showing === 'watch' && bot !== undefined
        ? <WatchPanel key={bot.id} bot={bot} room={room} sessionId={sessionId} />
        : showing === 'about' && sessionId != null
        ? <ChatOverview key={sessionId} sessionId={sessionId} isPlain />
        : showing === 'details' && bot !== undefined
        ? <BotDetails key={bot.id} bot={bot} bots={bots} model={model} chatBrain={chatBrain} onClose={botPanel.close} onSaved={(next) => { if (next === null) botPanel.close(); onSaved?.(next) }} />
        : <InboxBody />}
    >
      {children}
    </SidePanelLayout>
  )
}
