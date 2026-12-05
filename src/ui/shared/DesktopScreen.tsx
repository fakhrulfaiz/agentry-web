'use client'

/**
 * A desktop's live screen with Take control (the screen server's control lease) and Full screen in one toolbar row.
 * Real VNC first, the MJPEG stream when the socket does not work. Control is renewed while held and given
 * back when the view closes. Generic: the caller says whose desktop it is (`name`) and the surrounding words.
 */
import { Button } from '@astryxdesign/core/Button'
import { Text } from '@astryxdesign/core/Text'
import { useCallback, useEffect, useRef, useState } from 'react'
import { api, ApiError } from '@/api/client'
import type { ScreenInput } from '@/api/types'
import { FullscreenFrame } from './FullscreenFrame'
import { screenControlRequest } from './screen-control-request'
import { RemoteScreen } from './RemoteScreen'
import { VncScreen, type VncStatus } from './VncScreen'

/** The desktop image's screen (Xvfb :99). */
/** The address of a desktop's screen picture, through the web app's proxy. */
export const screenUrl = (environmentId: string) => `/api/agentry/agents/environments/${encodeURIComponent(environmentId)}/ports/6081/screen.png`

/** The live MJPEG stream of a desktop's screen, through the web app's proxy. */
export const streamUrl = (environmentId: string) => `/api/agentry/agents/environments/${encodeURIComponent(environmentId)}/ports/6081/stream.mjpg`

/** The WebSocket (VNC) address of a desktop's screen on this app's own origin; browser only. */
export const screenSocketUrl = (environmentId: string) =>
  `${window.location.protocol === 'https:' ? 'wss' : 'ws'}://${window.location.host}/api/agentry-ws/screen?environment=${encodeURIComponent(environmentId)}`

const SCREEN = { width: 1280, height: 800 }
/** Control is renewed this often while held (the screen server ends it after 120 s without input). */
const RENEW_MS = 60_000
const POLL_MS = 5_000
const ENDED = 'Control ended after 2 minutes without input.'

export function DesktopScreen({ environmentId, name, waitingText, watchingText, controllingText, label = 'Screen' }: {
  environmentId: string | null
  /** Whose desktop: used in the screen's accessible label ("Ada’s screen"). */
  name: string
  /** Shown while there is no desktop yet. */
  waitingText: string
  /** Under the screen while only watching. */
  watchingText: string
  /** Under the screen while you are in control. */
  controllingText: string
  /** Accessible name of the screen area, without the owner. */
  label?: string
}) {
  const [controlling, setControlling] = useState(false)
  const [failed, setFailed] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  // Real VNC first; the MJPEG stream (and screenshots) when the socket does not work.
  const [vnc, setVnc] = useState<'try' | 'failed'>('try')
  const held = useRef(false)
  held.current = controlling
  const lastActive = useRef(0)

  const take = useCallback(async (id: string): Promise<boolean> => {
    try { await api.setScreenControl(id, 'take'); return true } catch { return false }
  }, [])

  const start = async () => {
    if (environmentId === null) return
    setNotice(null)
    setFailed(false)
    lastActive.current = Date.now()
    if (await take(environmentId)) setControlling(true)
    else setNotice('Could not take control. This desktop may be older than control, or not answering.')
  }
  const stop = useCallback((message: string | null = null) => {
    if (environmentId !== null && held.current) void api.setScreenControl(environmentId, 'release').catch(() => undefined)
    held.current = false
    setControlling(false)
    setNotice(message)
  }, [environmentId])

  // While controlling: renew, notice when it ended by itself, and let go when the tab is hidden.
  useEffect(() => {
    if (!controlling || environmentId === null) return
    // Held while you act: renew only if there was input in the last minute (the screen server ends it after 120 s idle).
    const renew = setInterval(() => { if (Date.now() - lastActive.current < RENEW_MS) void take(environmentId) }, RENEW_MS / 2)
    const poll = setInterval(() => {
      api.getScreenControl(environmentId).then((state) => {
        if (held.current && state.holder !== 'person') { held.current = false; setControlling(false); setNotice(ENDED) }
      }).catch(() => undefined)
    }, POLL_MS)
    const onHidden = () => { if (document.visibilityState === 'hidden') stop() }
    document.addEventListener('visibilitychange', onHidden)
    return () => { clearInterval(renew); clearInterval(poll); document.removeEventListener('visibilitychange', onHidden) }
  }, [controlling, environmentId, take, stop])
  // A sign-in card asked for control: take it as soon as this screen is there (now, or when it opens).
  const startRef = useRef(start)
  startRef.current = start
  useEffect(() => {
    if (environmentId === null) return
    const answer = () => { if (!held.current && screenControlRequest.consume()) void startRef.current() }
    answer()
    return screenControlRequest.subscribe(answer)
  }, [environmentId])
  // Leaving the panel (it closing unmounts it) gives control back.
  useEffect(() => () => {
    if (environmentId !== null && held.current) void api.setScreenControl(environmentId, 'release').catch(() => undefined)
  }, [environmentId])

  const sendInput = async (id: string, input: ScreenInput) => {
    lastActive.current = Date.now()
    try {
      await api.sendScreenInput(id, input)
      setFailed(false)
    } catch (error) {
      if (error instanceof ApiError && error.status === 409 && error.code === 'not_in_control') {
        // Control lapsed between renewals: take it again once, then say so if it still does not work.
        if (await take(id)) {
          try { await api.sendScreenInput(id, input); setFailed(false); return } catch { /* falls through */ }
        }
        held.current = false
        setControlling(false)
        setNotice(ENDED)
        return
      }
      setFailed(true)
    }
  }

  if (environmentId === null) {
    return <Text type="supporting" color="secondary">{waitingText}</Text>
  }
  const controlButton = (
    <Button
      label={controlling ? 'Stop control' : 'Take control'}
      size="sm"
      variant={controlling ? 'primary' : 'secondary'}
      onClick={() => (controlling ? stop() : void start())}
    />
  )
  const note = (
    <Text type="supporting" color="secondary">
      {failed
        ? 'Your last input did not reach the desktop. This desktop may be older than control; a new one supports it.'
        : controlling
          ? controllingText
          : notice ?? watchingText}
      {vnc === 'failed' ? ' Live remote view is not available here, so this is a simpler view.' : ''}
    </Text>
  )
  return (
    <FullscreenFrame lockKeys={controlling} bar={controlButton} note={note}>
      {vnc === 'try'
        ? (
          <VncScreen
            url={screenSocketUrl(environmentId)}
            isViewOnly={!controlling}
            label={`${name}’s ${label.toLowerCase()}${controlling ? '. You are in control' : ''}`}
            onStatus={(status: VncStatus) => { if (status === 'failed') setVnc('failed') }}
            onActivity={() => { lastActive.current = Date.now() }}
          />
        )
        : (
          <RemoteScreen
            url={screenUrl(environmentId)}
            streamUrl={streamUrl(environmentId)}
            isLive
            alt={`${name}’s ${label.toLowerCase()}`}
            width={SCREEN.width}
            height={SCREEN.height}
            isControlling={controlling}
            label={`${name}’s ${label.toLowerCase()}. You are in control: move, click, drag, scroll, type and paste here.`}
            onInput={(input) => sendInput(environmentId, input)}
            waitingText="Starting the desktop…"
            failedText="The desktop is not answering. It may be asleep or can’t be reached; send a message to wake it."
          />
        )}
    </FullscreenFrame>
  )
}
