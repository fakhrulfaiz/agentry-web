/**
 * One window that a computer of the person shares: its live picture (`stage`), and the controls that go around it. The page
 * of the computer and a bot's panel put them in a layout of their own.
 */
import { Button } from '@astryxdesign/core/Button'
import { Icon } from '@astryxdesign/core/Icon'
import { Spinner } from '@astryxdesign/core/Spinner'
import { CursorArrowRaysIcon, WindowIcon } from '@heroicons/react/24/outline'
import * as stylex from '@stylexjs/stylex'
import { useCallback, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import type { OwnComputer, SharedWindow } from '@/api/types'
import { type ControlState, type EndedWhy, takeControl, type WindowControl, windowSocketUrl } from '@/computers/window-control'
import { canShowVideo, type VideoNow, watchWindow } from '@/computers/window-video'
import { useIsPhone } from '@/ui/shell/use-is-phone'
import { WindowHands } from './WindowHands'

const TURN_ON = 'First allow it on that computer: “May be controlled from the page” in Agentry Link, or on Linux “Allow Remote Interaction” when GNOME asks.'

/** Why control ended, in words; empty when the person gave it back. */
export const ENDED_WORDS: Record<EndedWhy, string> = {
  off: TURN_ON,
  screen: 'On Linux only the whole screen can be controlled, not one window.',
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

/** The same for a whole screen, where the person asked to see it. */
const SCREEN_WORDS: Partial<Record<EndedWhy, string>> = {
  busy: 'That computer is asked already, or it was refused a moment ago. Try again in a minute.',
  refused: 'It was not allowed on that computer.',
  closed: 'This screen is not shared any more.',
  stopped: 'Sharing was stopped on that computer.',
  lost: 'The connection was lost.',
  unable: 'It did not start. Try again.',
}

const styles = stylex.create({
  canvas: { position: 'absolute', inset: 0, inlineSize: '100%', blockSize: '100%', objectFit: 'contain' },
  cover: { position: 'absolute', inset: 0, display: 'grid', placeContent: 'center', justifyItems: 'center', gap: 12, padding: 16, textAlign: 'center', color: '#fff', backgroundColor: 'rgba(0, 0, 0, 0.7)' },
  number: { fontSize: 36, letterSpacing: '0.1em', fontVariantNumeric: 'tabular-nums' },
})

export const windowName = (window: Pick<SharedWindow, 'title' | 'app'>): string => window.title || window.app || 'Window'

/** What a computer shares: its windows, then its whole screens. A whole screen is for the person alone, never for an agent. */
export const allShared = (computer: OwnComputer): SharedWindow[] => [
  ...computer.windows,
  ...(computer.screens ?? []).map((one) => ({ id: one.id, title: one.title, app: '', minimized: false, isScreen: true })),
]

/** Its name in a list of screens beside a chat. */
export const sharedName = (computer: OwnComputer, shared: SharedWindow): string => `${computer.name} · ${windowName(shared)}${shared.isScreen === true ? ' (only you)' : ''}`

/** Give the component that calls this the window's id as its `key`: another window starts anew. */
export function useWindowScreen({ computer, shown, take, onOpen }: {
  computer: OwnComputer
  shown: SharedWindow
  /** Take control at once: the person had it in the window this one belongs to. */
  take: boolean
  onOpen(next: SharedWindow, withControl: boolean): void
}) {
  const isPhone = useIsPhone()
  const canvas = useRef<HTMLCanvasElement>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  const [now, setNow] = useState<VideoNow>('connecting')
  // Asked in an effect: the server does not know the browser.
  const [able, setAble] = useState(true)
  const [canFill, setCanFill] = useState(false)
  useEffect(() => { setAble(canShowVideo()); setCanFill(document.fullscreenEnabled === true) }, [])
  const isScreen = shown.isScreen === true
  /** Opens the picture of a whole screen; there once the person allowed this browser on that computer. */
  const [screenKey, setScreenKey] = useState<string>()
  const [hands, setHands] = useState<WindowControl | null>(null)
  const [state, setState] = useState<Exclude<ControlState, { is: 'over' | 'watching' }> | null>(null)
  const [problem, setProblem] = useState('')
  const [hasKeyboard, setKeyboard] = useState(false)
  /** Was in control until its window closed. */
  const had = useRef(false)
  const begin = useCallback(() => {
    setProblem('')
    setKeyboard(false)
    setHands(takeControl(windowSocketUrl(computer.id, shown.id, 'control'), shown.id, (next) => {
      if (next.is === 'watching') {
        setScreenKey(next.key)
        setProblem(next.why === undefined ? '' : ENDED_WORDS[next.why])
        return setState(null)
      }
      if (next.is !== 'over') {
        if (next.is === 'on') had.current = true
        return setState(next)
      }
      setState(null)
      setHands(null)
      if (isScreen) {
        // Nothing of the screen stays on the page.
        setScreenKey(undefined)
        setNow('connecting')
        canvas.current?.getContext('2d')?.clearRect(0, 0, canvas.current.width, canvas.current.height)
        return setProblem(SCREEN_WORDS[next.why] ?? ENDED_WORDS[next.why])
      }
      setProblem(ENDED_WORDS[next.why])
      if (next.why !== 'closed' && next.why !== 'lost') had.current = false
    }))
  }, [computer.id, shown.id, isScreen])
  useEffect(() => () => hands?.end(), [hands])
  useEffect(() => {
    if (!canShowVideo() || canvas.current === null || (isScreen && screenKey === undefined)) return
    return watchWindow(windowSocketUrl(computer.id, shown.id, 'live'), canvas.current, setNow, screenKey)
  }, [computer.id, shown.id, isScreen, screenKey])
  // A whole screen is asked for at once: without that there is nothing to see.
  useEffect(() => { if (isScreen && canShowVideo()) begin() }, [isScreen, begin])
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
    const isSeen = isScreen && state === null && hands !== null
    if (isScreen && hands === null) return begin()
    if (hands !== null && !isSeen) {
      hands.end()
      setHands(null)
      return setState(null)
    }
    if (computer.control === undefined) return setProblem('Agentry Link on that computer does not offer control. It needs the newest version, and on Linux your whole screen shared (type w there).')
    if (!computer.control) return setProblem(TURN_ON)
    if (isSeen) {
      setProblem('')
      return hands.send({ k: 'take' })
    }
    begin()
  }
  const controlButton = (
    <Button
      label={isOn ? 'Give back' : isScreen && hands === null ? 'Ask to see it' : hands !== null && (state !== null || !isScreen) ? 'Cancel' : 'Take control'}
      icon={<Icon icon={CursorArrowRaysIcon} size="sm" />}
      size="sm"
      variant={isOn ? 'primary' : 'secondary'}
      isDisabled={isScreen ? hands !== null && state === null && now !== 'live' : now !== 'live' && hands === null}
      onClick={press}
    />
  )
  const dialogs = computer.windows.filter((one) => one.parent === shown.id)
  const dialogButtons = dialogs.map((one) => (
    <Button key={one.id} label={windowName(one)} icon={<Icon icon={WindowIcon} size="sm" />} size="sm" variant="secondary" onClick={() => onOpen(one, hands !== null)} />
  ))
  const words = isOn ? (state.waiting ? 'Somebody uses that computer. Wait a moment.' : isPhone ? 'You have control.' : 'You have control. Hold Esc to give it back.') : now === 'live' ? 'You are watching.' : ''
  const cover = !able ? 'Live video needs an https address.'
    : now === 'unable' ? 'This browser cannot show this video. Try Chrome or Edge.'
      : now === 'none' ? 'No live picture of this window. On Linux, GNOME asks first on that computer. Your bots can still use the window.'
      : now === 'minimized' ? 'This window is minimized. Open it on that computer to see it.'
        : now === 'closed' ? `This ${isScreen ? 'screen' : 'window'} is not shared any more.`
          : isScreen && hands === null ? 'You are not watching this screen.'
            : now === 'connecting' ? null : undefined

  const stage = (
    <>
      <canvas ref={canvas} role="img" aria-label={`${windowName(shown)}, live`} {...stylex.props(styles.canvas)} />
      {isOn && hands !== null && now === 'live' && <WindowHands control={hands} canvas={canvas} field={field} hasKeyboard={hasKeyboard || !isPhone} onBack={giveBack} />}
      {state?.is === 'asking' && (
        <div role="status" {...stylex.props(styles.cover)}>
          {state.number === undefined ? <Spinner label="Asking that computer" /> : (
            <>
              {isScreen && 'You ask to see the whole screen. '}Allow this on that computer, if it shows the same number:
              <strong {...stylex.props(styles.number)}>{state.number}</strong>
            </>
          )}
        </div>
      )}
      {cover !== undefined && state?.is !== 'asking' && <div role="status" {...stylex.props(styles.cover)}>{cover ?? <><Spinner />{isScreen ? 'Connecting to the screen…' : 'Connecting to the window…'}</>}</div>}
    </>
  )
  const keyboardButton = isPhone && isOn ? (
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
  ) : null
  return { stage, words, problem, isOn, isLive: now === 'live', canFill, controlButton, dialogButtons, keyboardButton }
}
