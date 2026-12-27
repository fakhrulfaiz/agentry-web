'use client'

/**
 * The screen beside a bot's chat, live: its own desktop or browser, or a window of one of the person's own computers. The
 * picker at the top changes it, and the bot is told with the next message; when the bot goes to another screen, this
 * follows (`bot-screen.ts`).
 */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { HStack } from '@astryxdesign/core/HStack'
import { StackItem } from '@astryxdesign/core/Layout'
import { Selector } from '@astryxdesign/core/Selector'
import { Text } from '@astryxdesign/core/Text'
import { radiusVars } from '@astryxdesign/core/theme/tokens.stylex'
import { VStack } from '@astryxdesign/core/VStack'
import * as stylex from '@stylexjs/stylex'
import { useEffect, useState } from 'react'
import { api } from '@/api/client'
import type { Bot, BotComputerState, OwnComputer, Room, SharedWindow } from '@/api/types'
import { useWindowScreen, windowName } from '@/ui/computers/window-screen'
import { BrowserTab } from '@/ui/preview/BrowserView'
import { DesktopScreen } from '@/ui/shared/DesktopScreen'
import { FullscreenFrame } from '@/ui/shared/FullscreenFrame'
import { BROWSER, DESKTOP, useBotScreen } from './bot-screen'
import { computerOf } from './computer'

const RECHECK_MS = 5_000
const WINDOWS_MS = 3_000

const styles = stylex.create({
  panel: { minBlockSize: 0, blockSize: '100%' },
  picker: { minInlineSize: 0 },
  browser: { display: 'flex', flexDirection: 'column', flexGrow: 1, minBlockSize: 320 },
  stage: { position: 'relative', inlineSize: '100%', overflow: 'hidden', backgroundColor: '#000' },
  beside: { aspectRatio: '16 / 10', borderRadius: radiusVars['--radius-container'] },
  full: { blockSize: '100%' },
})

export function WatchPanel({ bot, room, sessionId }: { bot: Bot; room: Room | null; sessionId: string | null }) {
  const { options, without, current, pick } = useBotScreen(bot, room, sessionId !== null, WINDOWS_MS)
  /** Keep control when a dialog of the window in control opens. */
  const [take, setTake] = useState(false)
  const go = (id: string, withControl = false) => { setTake(withControl); pick(id) }
  return (
    <VStack gap={3} xstyle={styles.panel}>
      {options.length + without.length > 1 && (
        <Selector
          label={`Screen for ${bot.name}`}
          isLabelHidden
          value={current?.id}
          onChange={(id) => { if (id != null) go(id) }}
          options={[
            ...options.map((one) => ({
              value: one.id,
              label: one.window === undefined ? (one.id === DESKTOP ? `${bot.name}’s desktop` : `${bot.name}’s browser`) : `${one.computer!.name} · ${windowName(one.window)}`,
            })),
            ...without.map((computer) => ({ value: computer.id, label: computer.name, description: computer.connected ? 'Shares no window' : 'Not connected', disabled: true })),
          ]}
        />
      )}
      {current?.window !== undefined
        ? <OwnWindow key={current.id} bot={bot} computer={current.computer!} shown={current.window} take={take} onOpen={(next, withControl) => go(next.id, withControl)} />
        : current?.id === BROWSER
          ? <div {...stylex.props(styles.browser)}><BrowserTab sessionId={sessionId} /></div>
          : current?.id === DESKTOP
            ? <OwnDesktop bot={bot} />
            : <Text type="supporting" color="secondary">Tick a window in Agentry Link on your computer.</Text>}
    </VStack>
  )
}

/** The bot's desktop. When it is not running it says so instead of waiting: a message to the bot is what starts it. */
function OwnDesktop({ bot: { id: botId, name }, bot }: { bot: Bot }) {
  const [state, setState] = useState<BotComputerState | null>(null)
  useEffect(() => {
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
    return <Text type="supporting" color="secondary">{`${name}’s desktop isn’t running. Send ${name} a message and it starts (about a minute the first time); then watch here.`}</Text>
  }
  return (
    <DesktopScreen
      environmentId={computerOf(bot).environment_id}
      name={name}
      waitingText={`${name}’s desktop is made when it first needs it. Send a message, then watch.`}
      watchingText={`You are watching. ${name} is the one using it.`}
      controllingText={`You are in control. ${name}’s mouse and keyboard wait until you stop; its browser tools can still act.`}
    />
  )
}

function OwnWindow({ bot, computer, shown, take, onOpen }: { bot: Bot; computer: OwnComputer; shown: SharedWindow; take: boolean; onOpen(next: SharedWindow, withControl: boolean): void }) {
  const screen = useWindowScreen({ computer, shown, take, onOpen })
  const controls = <>{screen.dialogButtons}{screen.keyboardButton}{screen.controlButton}</>
  return (
    <VStack gap={3}>
      <MayUse bot={bot} />
      {screen.problem !== '' && <Banner status="warning" title={screen.problem} />}
      <FullscreenFrame stretch lockKeys={screen.isOn} bar={controls} note={<Text type="supporting" color="secondary" role="status">{screen.words}</Text>}>
        {(isFull) => <div {...stylex.props(styles.stage, isFull ? styles.full : styles.beside)}>{screen.stage}</div>}
      </FullscreenFrame>
    </VStack>
  )
}

/** The person chose their own computer for a bot that may not use one: one press instead of a way through its settings. */
function MayUse({ bot }: { bot: Bot }) {
  const [may, setMay] = useState<boolean | null>(null)
  const [problem, setProblem] = useState(false)
  useEffect(() => {
    let over = false
    void Promise.resolve().then(() => api.getAgent(bot.id)).then((agent) => { if (!over) setMay(agent.computers === 'use') }, () => undefined)
    return () => { over = true }
  }, [bot.id])
  if (may !== false) return null
  const allow = () => {
    setProblem(false)
    api.updateAgent(bot.id, { computers: 'use' }).then(() => setMay(true), () => setProblem(true))
  }
  return (
    <HStack gap={2} vAlign="center">
      <StackItem size="fill" xstyle={styles.picker}><Text type="supporting" color="secondary">{problem ? 'That could not be saved. Try again.' : `${bot.name} may not use your computers yet.`}</Text></StackItem>
      <Button label={`Let ${bot.name} use them`} size="sm" variant="primary" onClick={allow} />
    </HStack>
  )
}
