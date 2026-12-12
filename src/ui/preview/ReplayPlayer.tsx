'use client'

/**
 * A screen recording with the things done on it: the video, speed 1x / 2x / 4x, and a step list (time and plain
 * words) beside it. Clicking a step jumps the video there; the step now playing is highlighted and, for a click,
 * the pointer is drawn over the video (`BrowserCursor`). Generic: it takes a video address and the steps.
 */
import { Banner } from '@astryxdesign/core/Banner'
import { HStack } from '@astryxdesign/core/HStack'
import { List, ListItem } from '@astryxdesign/core/List'
import { Text } from '@astryxdesign/core/Text'
import { ToggleButton } from '@astryxdesign/core/ToggleButton'
import { VStack } from '@astryxdesign/core/VStack'
import * as stylex from '@stylexjs/stylex'
import { useEffect, useRef, useState } from 'react'
import type { ReplayStep } from '@/api/types'
import { pageRect } from '@/preview/cursor-track'
import { clockText, currentStepIndex, pointerAt, REPLAY_SPEEDS } from '@/preview/replay'
import { BrowserCursor } from './BrowserCursor'

const styles = stylex.create({
  layout: { display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'flex-start' },
  stage: { position: 'relative', flex: '2 1 320px', minInlineSize: 0 },
  video: { display: 'block', inlineSize: '100%', objectFit: 'contain' },
  overlay: { position: 'absolute', pointerEvents: 'none' },
  steps: { flex: '1 1 220px', minInlineSize: 0, maxBlockSize: 420, overflowY: 'auto' },
})

export function ReplayPlayer({ videoUrl, steps, title }: { videoUrl: string; steps: readonly ReplayStep[]; title: string }) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [time, setTime] = useState(0)
  const [speed, setSpeed] = useState<number>(1)
  const [failed, setFailed] = useState(false)
  const [box, setBox] = useState({ width: 0, height: 0 })
  const [intrinsic, setIntrinsic] = useState({ width: 0, height: 0 })

  // The video's time drives the highlight and the pointer.
  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    const read = () => { setTime(video.currentTime) }
    video.addEventListener('timeupdate', read)
    video.addEventListener('seeked', read)
    return () => {
      video.removeEventListener('timeupdate', read)
      video.removeEventListener('seeked', read)
    }
  }, [])

  useEffect(() => {
    if (videoRef.current) videoRef.current.playbackRate = speed
  }, [speed])

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    const measure = () => {
      const r = video.getBoundingClientRect()
      setBox((prev) => (prev.width === r.width && prev.height === r.height ? prev : { width: r.width, height: r.height }))
    }
    measure()
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(measure)
    observer?.observe(video)
    return () => { observer?.disconnect() }
  }, [])

  const seek = (step: ReplayStep) => {
    const video = videoRef.current
    if (!video) return
    video.currentTime = step.t
    setTime(step.t)
    void video.play?.()?.catch?.(() => undefined)
  }

  const current = currentStepIndex(steps, time)
  const pointer = pointerAt(steps, time)
  const rect = intrinsic.width > 0 ? pageRect(box, intrinsic, intrinsic) : undefined

  if (failed) return <Banner status="error" title="Could not play this replay." description="It may have been cleaned up." />
  return (
    <div {...stylex.props(styles.layout)}>
      <VStack gap={2} xstyle={styles.stage}>
        <div style={{ position: 'relative' }}>
          <video
            ref={videoRef}
            data-testid="replay-video"
            aria-label={title}
            src={videoUrl}
            controls
            preload="metadata"
            playsInline
            onLoadedMetadata={(e) => { setIntrinsic({ width: e.currentTarget.videoWidth, height: e.currentTarget.videoHeight }); e.currentTarget.playbackRate = speed }}
            onError={() => { setFailed(true) }}
            {...stylex.props(styles.video)}
          />
          {pointer !== undefined && rect !== undefined && (
            <div data-testid="replay-pointer" {...stylex.props(styles.overlay)} style={{ left: rect.left, top: rect.top, width: rect.width, height: rect.height }}>
              <BrowserCursor pointer={pointer} focus={undefined} page={intrinsic} inControl={false} clock={time * 1000} />
            </div>
          )}
        </div>
        <HStack gap={1} vAlign="center" role="group" aria-label="Playback speed">
          {REPLAY_SPEEDS.map((value) => (
            <ToggleButton key={value} label={`${String(value)}×`} size="sm" isPressed={speed === value} onPressedChange={() => setSpeed(value)} />
          ))}
        </HStack>
      </VStack>
      <div {...stylex.props(styles.steps)}>
        {steps.length === 0 ? (
          <Text type="supporting" color="secondary">No steps were written down for this recording.</Text>
        ) : (
          <List density="compact" aria-label="What it did">
            {steps.map((step, index) => (
              <ListItem
                key={`${String(step.t)}-${String(index)}`}
                label={<Text maxLines={2}>{step.text}</Text>}
                startContent={<Text type="supporting" color="secondary" hasTabularNumbers>{clockText(step.t)}</Text>}
                isSelected={index === current}
                onClick={() => seek(step)}
              />
            ))}
          </List>
        )}
      </div>
    </div>
  )
}
