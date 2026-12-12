'use client'

/**
 * Watch: the bot's desktop screen, live, refreshed while this panel is open. Take control turns clicks,
 * scrolling and typing on the picture into input on the desktop. The screen itself is the shared DesktopScreen.
 * When the computer is not running (never made yet, or made again after a delete or reset) it says so instead of
 * waiting: a message to the bot is what starts it.
 */
import { Text } from '@astryxdesign/core/Text'
import { useEffect, useState } from 'react'
import { api } from '@/api/client'
import type { BotComputerState } from '@/api/types'
import { DesktopScreen } from '@/ui/shared/DesktopScreen'

const RECHECK_MS = 5_000

export function WatchPanel({ environmentId, botName, botId }: { environmentId: string | null; botName: string; botId?: string }) {
  const [state, setState] = useState<BotComputerState | null>(null)

  useEffect(() => {
    if (botId === undefined) return
    let alive = true
    const check = () => {
      void api.listBotComputers().then((list) => {
        if (!alive) return
        const row = list.data.find((computer) => computer.bot_id === botId && computer.room_id === undefined)
        setState(row?.state ?? null)
      }, () => undefined)
    }
    check()
    const timer = setInterval(check, RECHECK_MS)
    return () => { alive = false; clearInterval(timer) }
  }, [botId])

  if (state === 'none') {
    return <Text type="supporting" color="secondary">{`${botName}’s computer isn’t running. Send ${botName} a message and it starts (about a minute the first time); then watch here.`}</Text>
  }
  return (
    <DesktopScreen
      environmentId={environmentId}
      name={botName}
      waitingText={`${botName}’s desktop is made when it first needs it. Send a message, then watch.`}
      watchingText={`You are watching. ${botName} is the one using it.`}
      controllingText={`You are in control. ${botName}’s mouse and keyboard wait until you stop; its browser tools can still act.`}
    />
  )
}
