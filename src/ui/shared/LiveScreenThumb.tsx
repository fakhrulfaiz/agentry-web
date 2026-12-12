'use client'

/**
 * A small 16:10 picture of a desktop's screen that opens something when clicked. It refreshes about every 3 s while
 * `isLive` (and the tab is visible) and only about once a minute otherwise (a still). Generic: takes an environment id.
 */
import * as stylex from '@stylexjs/stylex'
import { colorVars, radiusVars } from '@astryxdesign/core/theme/tokens.stylex'
import { LiveImage } from './LiveImage'
import { screenUrl } from './DesktopScreen'

const styles = stylex.create({
  frame: {
    display: 'block',
    inlineSize: '100%',
    aspectRatio: '16 / 10',
    overflow: 'hidden',
    padding: 0,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: colorVars['--color-border'],
    borderRadius: radiusVars['--radius-container'],
    backgroundColor: colorVars['--color-background-muted'],
    cursor: 'pointer',
  },
})

const LIVE_MS = 3_000
const STILL_MS = 60_000

export function LiveScreenThumb({ environmentId, label, isLive, onOpen }: {
  environmentId: string
  /** What opening it does, in words ("Watch Ada’s screen"); also the picture's accessible name. */
  label: string
  isLive: boolean
  onOpen(): void
}) {
  return (
    <button type="button" data-screen-thumb aria-label={label} onClick={onOpen} {...stylex.props(styles.frame)}>
      <LiveImage
        url={screenUrl(environmentId)}
        alt=""
        intervalMs={isLive ? LIVE_MS : STILL_MS}
        waitingText="Loading the screen…"
        failedText="No picture yet."
      />
    </button>
  )
}
