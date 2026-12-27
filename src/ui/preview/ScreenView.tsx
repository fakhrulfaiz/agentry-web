'use client'

/**
 * This computer's screen beside a chat (desktop app only): a picture of the main screen about once a second while the
 * view is shown and the window is visible, so the person sees what a bot sees when it uses the screen. The app takes the
 * picture itself and hands it only to its own local page. Stop pauses every bot's use of the screen (the tray's switch).
 */
import { Button } from '@astryxdesign/core/Button'
import { Center } from '@astryxdesign/core/Center'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { HStack } from '@astryxdesign/core/HStack'
import { StatusDot } from '@astryxdesign/core/StatusDot'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { colorVars } from '@astryxdesign/core/theme/tokens.stylex'
import * as stylex from '@stylexjs/stylex'
import { useEffect, useState } from 'react'
import { SharedScreen } from '@/ui/preview/SharedScreen'
import { ScreenActivity } from '@/ui/preview/ScreenActivity'
import { desktopCall } from '@/ui/shared/choose-folder'

export const SCREEN_VIEW = 'screen'
export const SCREEN_TITLE = 'Screen'

const FRAME_MS = 1_000

interface Frame { image: string; width: number; height: number; busy: boolean; stopped: boolean }
type Shot = Frame | { error: string }

const styles = stylex.create({
  tab: { flexGrow: 1, minBlockSize: 0, blockSize: '100%' },
  row: { minWidth: 0 },
  fill: { flexGrow: 1, minWidth: 0 },
  // A player at the top, as tall as the screen's shape asks; the activity list has the room below.
  stage: { flexShrink: 0, inlineSize: '100%', backgroundColor: colorVars['--color-background-muted'], overflow: 'hidden' },
  shape: (ratio: string) => ({ aspectRatio: ratio }),
  frame: { display: 'block', inlineSize: '100%', blockSize: '100%', objectFit: 'contain', userSelect: 'none' },
})

export function ScreenView() {
  const [shot, setShot] = useState<Shot | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let alive = true
    let timer: number | undefined
    const take = async () => {
      if (document.visibilityState === 'visible') {
        const next = await desktopCall<Shot>('screen-frame').catch(() => undefined)
        if (alive && next !== undefined) setShot(next)
      }
      if (alive) timer = window.setTimeout(() => void take(), FRAME_MS)
    }
    void take()
    return () => { alive = false; if (timer !== undefined) window.clearTimeout(timer) }
  }, [])
  if (shot !== null && 'error' in shot) {
    return (
      <VStack gap={2} xstyle={styles.tab}>
        {shot.error === 'unsupported' ? <SharedScreen /> : <EmptyState title="No screen to show" headingLevel={2} />}
        <ScreenActivity />
      </VStack>
    )
  }
  const stopped = shot?.stopped === true
  const status = stopped ? 'Bots are stopped from using it' : shot?.busy === true ? 'A bot is using it' : 'Your screen'
  const toggle = () => {
    setBusy(true)
    void desktopCall<{ stopped?: boolean }>('screen-stop', !stopped).then((answer) => {
      if (answer && shot !== null && !('error' in shot)) setShot({ ...shot, stopped: answer.stopped === true })
    }).finally(() => setBusy(false))
  }
  return (
    <VStack gap={2} data-testid="screen-view" xstyle={styles.tab}>
      <HStack gap={2} vAlign="center" wrap="nowrap" padding={1} xstyle={styles.row}>
        <StatusDot variant={stopped ? 'neutral' : shot?.busy === true ? 'success' : 'neutral'} label={status} isPulsing={shot?.busy === true && !stopped} />
        <Text type="supporting" color="secondary" maxLines={1} xstyle={styles.fill}>{status}</Text>
        <Button label={stopped ? 'Let bots use it' : 'Stop bots'} size="sm" variant="secondary" isLoading={busy} onClick={toggle} />
      </HStack>
      <VStack xstyle={[styles.stage, styles.shape(shot === null ? '16 / 9' : `${String(shot.width)} / ${String(shot.height)}`)]}>
        {shot === null ? (
          <Center padding={0} xstyle={styles.frame}><Text type="supporting" color="secondary">Loading your screen…</Text></Center>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- a picture the desktop app took; next/image does not apply
          <img src={shot.image} alt="This computer's screen" draggable={false} {...stylex.props(styles.frame)} />
        )}
      </VStack>
      <ScreenActivity />
    </VStack>
  )
}
