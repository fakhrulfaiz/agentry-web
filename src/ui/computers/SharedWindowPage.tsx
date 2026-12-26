'use client'

/** One of the person's own computers: a window it shares, live, with Take control. */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { StackItem } from '@astryxdesign/core/Layout'
import { Selector } from '@astryxdesign/core/Selector'
import { Spinner } from '@astryxdesign/core/Spinner'
import { Text } from '@astryxdesign/core/Text'
import { colorVars, radiusVars } from '@astryxdesign/core/theme/tokens.stylex'
import { VStack } from '@astryxdesign/core/VStack'
import { ArrowsPointingOutIcon, ChevronLeftIcon, ComputerDesktopIcon, CursorArrowRaysIcon, WindowIcon } from '@heroicons/react/24/outline'
import * as stylex from '@stylexjs/stylex'
import { useCallback, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { api, isSignedOut } from '@/api/client'
import type { OwnComputer, OwnComputerList, SharedWindow } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { type ControlState, type EndedWhy, takeControl, type WindowControl, windowSocketUrl } from '@/computers/window-control'
import { canShowVideo, type VideoNow, watchWindow } from '@/computers/window-video'
import { useCachedState } from '@/ui/page-cache'
import { useSectionHref } from '@/ui/shell/section-href'
import { TopBar } from '@/ui/shell/TopBar'
import { useIsPhone } from '@/ui/shell/use-is-phone'
import { FullscreenFrame } from '@/ui/shared/FullscreenFrame'
import { WindowHands } from './WindowHands'

const POLL_MS = 3_000
const TURN_ON = 'First turn on “May be controlled from the page” in Agentry Link on that computer.'

/** Why control ended, in words; empty when the person gave it back. */
export const ENDED_WORDS: Record<EndedWhy, string> = {
  off: TURN_ON,
  busy: 'Control is taken, or was refused a moment ago. Try again in a minute.',
  refused: 'Control was not allowed on that computer.',
  closed: 'Control ended: the window is not shared any more.',
  minimized: 'Control ended: the window is minimized.',
  idle: 'Control ended after 2 minutes without use.',
  locked: 'Control ended: that computer is locked.',
  stopped: 'Control was stopped on that computer.',
  back: '',
  lost: 'The connection was lost. Take control again.',
  unable: 'Control did not start. Try again. If it stays like this, the sandbox service needs an update, or was connected without its service key.',
}

const styles = stylex.create({
  page: { blockSize: '100%', minBlockSize: 0 },
  frame: { minBlockSize: 0 },
  stage: { position: 'relative', flexGrow: 1, minBlockSize: 0, blockSize: '100%', overflow: 'hidden', backgroundColor: '#000' },
  inset: { marginInline: { default: 16, '@media (width < 768px)': 0 }, marginBlockEnd: { default: 16, '@media (width < 768px)': 0 }, borderRadius: { default: radiusVars['--radius-container'], '@media (width < 768px)': 0 } },
  canvas: { position: 'absolute', inset: 0, inlineSize: '100%', blockSize: '100%', objectFit: 'contain' },
  cover: { position: 'absolute', inset: 0, display: 'grid', placeContent: 'center', justifyItems: 'center', gap: 12, padding: 16, textAlign: 'center', color: '#fff', backgroundColor: 'rgba(0, 0, 0, 0.7)' },
  number: { fontSize: 36, letterSpacing: '0.1em', fontVariantNumeric: 'tabular-nums' },
  picker: { minInlineSize: 0, maxInlineSize: 420 },
  bottom: { borderBlockStartWidth: 1, borderBlockStartStyle: 'solid', borderBlockStartColor: colorVars['--color-border'] },
})

const nameOf = (window: Pick<SharedWindow, 'title' | 'app'>): string => window.title || window.app || 'Window'

export function SharedWindowPage({ computerId }: { computerId: string }) {
  const href = useSectionHref()
  const [list, setList] = useCachedState<OwnComputerList>('sandboxes.computers')
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let over = false
    const load = () => {
      if (document.visibilityState !== 'visible') return
      api.listOwnComputers().then((next) => { if (!over) { setList(next); setFailed(false) } }, (error: unknown) => {
        if (isSignedOut(error)) goToLogin()
        else if (!over) setFailed(true)
      })
    }
    load()
    const timer = setInterval(load, POLL_MS)
    return () => { over = true; clearInterval(timer) }
  }, [setList])

  const computer = list?.data.find((one) => one.id === computerId)
  if (computer !== undefined && computer.connected && computer.windows.length > 0) return <Windows computer={computer} />
  return (
    <VStack xstyle={styles.page}>
      <TopBar title={computer?.name ?? 'Your computer'} menu={[]} />
      <VStack vAlign="center" hAlign="center" height="100%" padding={4}>
        {list === null && !failed ? <Spinner label="Loading" /> : (
          <EmptyState
            icon={<Icon icon={ComputerDesktopIcon} />}
            title={computer === undefined ? (failed ? 'Agentry does not answer' : 'This computer is not connected') : computer.connected ? 'Shares no window' : 'Not connected'}
            description={computer === undefined ? undefined : computer.connected ? 'Tick a window in Agentry Link on that computer.' : 'Open Agentry Link on that computer.'}
            actions={<Button label="Back to Sandboxes" href={href('/sandboxes')} />}
          />
        )}
      </VStack>
    </VStack>
  )
}

function Windows({ computer }: { computer: OwnComputer }) {
  const first = computer.windows.find((one) => !one.minimized && one.parent === undefined) ?? computer.windows[0]!
  const [picked, setPicked] = useState<SharedWindow>(first)
  /** Take control at once: the person had it in the window this one belongs to. */
  const [take, setTake] = useState(false)
  const shown = computer.windows.find((one) => one.id === picked.id) ?? picked
  const open = useCallback((next: SharedWindow, withControl: boolean) => { setTake(withControl); setPicked(next) }, [])
  return <LiveWindow key={shown.id} computer={computer} shown={shown} take={take} onOpen={open} />
}

function LiveWindow({ computer, shown, take, onOpen }: { computer: OwnComputer; shown: SharedWindow; take: boolean; onOpen(next: SharedWindow, withControl: boolean): void }) {
  const href = useSectionHref()
  const isPhone = useIsPhone()
  const canvas = useRef<HTMLCanvasElement>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  const [now, setNow] = useState<VideoNow>('connecting')
  // Asked in an effect: the server does not know the browser.
  const [able, setAble] = useState(true)
  const [canFill, setCanFill] = useState(false)
  useEffect(() => { setAble(canShowVideo()); setCanFill(document.fullscreenEnabled === true) }, [])
  useEffect(() => {
    if (!canShowVideo() || canvas.current === null) return
    return watchWindow(windowSocketUrl(computer.id, shown.id, 'live'), canvas.current, setNow)
  }, [computer.id, shown.id])

  const [hands, setHands] = useState<WindowControl | null>(null)
  const [state, setState] = useState<Exclude<ControlState, { is: 'over' }> | null>(null)
  const [problem, setProblem] = useState('')
  const [hasKeyboard, setKeyboard] = useState(false)
  /** Was in control until its window closed. */
  const had = useRef(false)
  const begin = useCallback(() => {
    setProblem('')
    setKeyboard(false)
    setHands(takeControl(windowSocketUrl(computer.id, shown.id, 'control'), shown.id, (next) => {
      if (next.is !== 'over') {
        if (next.is === 'on') had.current = true
        return setState(next)
      }
      setState(null)
      setHands(null)
      setProblem(ENDED_WORDS[next.why])
      if (next.why !== 'closed' && next.why !== 'lost') had.current = false
    }))
  }, [computer.id, shown.id])
  useEffect(() => () => hands?.end(), [hands])
  const wanted = useRef(take)
  useEffect(() => {
    if (!wanted.current || now !== 'live') return
    wanted.current = false
    begin()
  }, [now, begin])
  const giveBack = () => { had.current = false; hands?.send({ k: 'back' }) }

  // A dialog that is done leads back to its window.
  const opener = computer.windows.find((one) => one.id === shown.parent)
  useEffect(() => { if (now === 'closed' && opener !== undefined) onOpen(opener, had.current) }, [now, opener, onOpen])

  const isOn = state?.is === 'on'
  const press = () => {
    if (isOn) return giveBack()
    if (hands !== null) {
      hands.end()
      setHands(null)
      return setState(null)
    }
    if (computer.control === undefined) return setProblem('Agentry Link on that computer does not offer control. It needs the newest version, on Windows.')
    if (!computer.control) return setProblem(TURN_ON)
    begin()
  }
  const controlButton = (
    <Button
      label={isOn ? 'Give back' : hands !== null ? 'Cancel' : 'Take control'}
      icon={<Icon icon={CursorArrowRaysIcon} size="sm" />}
      size="sm"
      variant={isOn ? 'primary' : 'secondary'}
      isDisabled={now !== 'live' && hands === null}
      onClick={press}
    />
  )
  const dialogs = computer.windows.filter((one) => one.parent === shown.id)
  const dialogButtons = dialogs.map((one) => (
    <Button key={one.id} label={nameOf(one)} icon={<Icon icon={WindowIcon} size="sm" />} size="sm" variant="secondary" onClick={() => onOpen(one, hands !== null)} />
  ))
  const words = isOn ? (state.waiting ? 'Somebody uses that computer. Wait a moment.' : isPhone ? 'You have control.' : 'You have control. Hold Esc to give it back.') : now === 'live' ? 'You are watching.' : ''
  const status = <Text type="supporting" color="secondary" role="status">{words}</Text>
  const picker = (
    <Selector
      label={`Window of ${computer.name}`}
      isLabelHidden
      size="sm"
      value={shown.id}
      options={(computer.windows.some((one) => one.id === shown.id) ? computer.windows : [shown, ...computer.windows]).map((one) => ({ value: one.id, label: nameOf(one) }))}
      onChange={(id) => { const next = computer.windows.find((one) => one.id === id); if (next !== undefined) onOpen(next, false) }}
    />
  )
  const back = <IconButton label="Back to Sandboxes" icon={<Icon icon={ChevronLeftIcon} size="sm" />} size="sm" variant="ghost" href={href('/sandboxes')} />
  const cover = !able ? 'Live video needs an https address.'
    : now === 'unable' ? 'This browser cannot show this video. Try Chrome or Edge.'
      : now === 'minimized' ? 'This window is minimized. Open it on that computer to see it.'
        : now === 'closed' ? 'This window is not shared any more.'
          : now === 'connecting' ? null : undefined

  return (
    <VStack xstyle={styles.page}>
      <FullscreenFrame
        fill
        stretch
        lockKeys={isOn}
        bar={<>{dialogButtons}{controlButton}</>}
        header={(fill) => (
          <>
            <TopBar
              title={isPhone ? picker : (
                <HStack gap={2} vAlign="center">
                  {back}
                  <Text weight="medium" maxLines={1}>{computer.name}</Text>
                  <StackItem size="fill" xstyle={styles.picker}>{picker}</StackItem>
                </HStack>
              )}
              end={(
                <>
                  {status}
                  {dialogButtons}
                  {controlButton}
                  {canFill && <IconButton label="Full screen" tooltip="Full screen" icon={<Icon icon={ArrowsPointingOutIcon} size="sm" />} size="sm" variant="ghost" isDisabled={now !== 'live'} onClick={fill} />}
                </>
              )}
              menu={[{ label: 'All computers', href: href('/sandboxes') }]}
            />
            {problem !== '' && <Banner status="warning" title={problem} />}
          </>
        )}
      >
        {(isFull) => (
          <div {...stylex.props(styles.stage, !isFull && styles.inset)}>
            <canvas ref={canvas} role="img" aria-label={`${nameOf(shown)}, live`} {...stylex.props(styles.canvas)} />
            {isOn && hands !== null && now === 'live' && <WindowHands control={hands} canvas={canvas} field={field} hasKeyboard={hasKeyboard || !isPhone} onBack={giveBack} />}
            {state?.is === 'asking' && (
              <div role="status" {...stylex.props(styles.cover)}>
                {state.number === undefined ? <Spinner label="Asking that computer" /> : (
                  <>
                    Allow this on that computer, if it shows the same number:
                    <strong {...stylex.props(styles.number)}>{state.number}</strong>
                  </>
                )}
              </div>
            )}
            {cover !== undefined && <div role="status" {...stylex.props(styles.cover)}>{cover ?? <><Spinner />Connecting to the window…</>}</div>}
          </div>
        )}
      </FullscreenFrame>
      {isPhone && (
        <HStack gap={2} vAlign="center" padding={2} xstyle={styles.bottom}>
          <StackItem size="fill">{status}</StackItem>
          {dialogButtons}
          {isOn && (
            <Button
              label={hasKeyboard ? 'Hide keyboard' : 'Keyboard'}
              size="sm"
              variant="secondary"
              onClick={() => {
                // The field needs its new kind before the focus, inside the tap, or a phone opens no keyboard.
                flushSync(() => setKeyboard(!hasKeyboard))
                field.current?.blur()
                if (!hasKeyboard) field.current?.focus({ preventScroll: true })
              }}
            />
          )}
          {controlButton}
        </HStack>
      )}
    </VStack>
  )
}
