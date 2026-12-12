'use client'

/**
 * An image that refreshes itself about once a second while `isActive` and the tab is visible
 * (a live screen). The next picture loads off-screen and swaps in, so it never flashes; before
 * the first picture it says it is waiting, and after `failAfterMs` without one it says it failed.
 */
import { Spinner } from '@astryxdesign/core/Spinner'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import * as stylex from '@stylexjs/stylex'
import { useEffect, useState } from 'react'

const styles = stylex.create({
  image: { display: 'block', inlineSize: '100%', blockSize: 'auto' },
})

export function LiveImage({ url, alt, isActive = true, intervalMs = 1000, failAfterMs = 30_000, waitingText, failedText }: {
  /** The picture's address; a `t=` stamp is added to every request. */
  url: string
  alt: string
  isActive?: boolean
  intervalMs?: number
  failAfterMs?: number
  waitingText: string
  failedText: string
}) {
  const [shown, setShown] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!isActive) return
    let alive = true
    let timer: ReturnType<typeof setTimeout> | undefined
    let loading = false
    const startedAt = Date.now()
    let lastGoodAt = startedAt

    const tick = () => {
      timer = undefined
      if (!alive || loading || document.visibilityState !== 'visible') return
      loading = true
      const next = `${url}${url.includes('?') ? '&' : '?'}t=${Date.now()}`
      const probe = new Image()
      const done = (good: boolean) => {
        loading = false
        if (!alive) return
        if (good) {
          lastGoodAt = Date.now()
          setShown(next)
          setFailed(false)
        } else if (Date.now() - lastGoodAt >= failAfterMs) {
          setFailed(true)
        }
        timer = setTimeout(tick, intervalMs)
      }
      probe.onload = () => done(true)
      probe.onerror = () => done(false)
      probe.src = next
    }
    // A tab that comes back to the front picks up straight away; a hidden one just stops asking.
    const onVisible = () => { if (document.visibilityState === 'visible' && timer === undefined && !loading) tick() }
    document.addEventListener('visibilitychange', onVisible)
    tick()
    return () => {
      alive = false
      if (timer !== undefined) clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [url, isActive, intervalMs, failAfterMs])

  if (shown !== null) return <img src={shown} alt={alt} {...stylex.props(styles.image)} />
  return failed
    ? <Text type="supporting" color="secondary">{failedText}</Text>
    : <VStack gap={2} hAlign="center" paddingBlock={4}><Spinner size="sm" label={waitingText} /></VStack>
}
