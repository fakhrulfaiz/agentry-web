'use client'

/**
 * This computer's screen where the app cannot take one picture at a time (Linux on Wayland): the person asks, the system
 * asks which screen to share, and it plays live until the view goes.
 */
import { Button } from '@astryxdesign/core/Button'
import { Center } from '@astryxdesign/core/Center'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import * as stylex from '@stylexjs/stylex'
import { useEffect, useRef, useState } from 'react'

const styles = stylex.create({
  stage: { flexShrink: 0, inlineSize: '100%' },
  video: { display: 'block', inlineSize: '100%' },
})

export function SharedScreen() {
  const [stream, setStream] = useState<MediaStream | null>(null)
  const [refused, setRefused] = useState(false)
  const video = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    if (stream === null) return
    if (video.current !== null) video.current.srcObject = stream
    // The system's own "stop sharing" ends the track.
    for (const track of stream.getTracks()) track.addEventListener('ended', () => setStream(null))
    return () => { for (const track of stream.getTracks()) track.stop() }
  }, [stream])
  if (stream !== null) {
    return (
      <VStack xstyle={styles.stage}>
        <video ref={video} aria-label="This computer's screen" autoPlay muted playsInline {...stylex.props(styles.video)} />
      </VStack>
    )
  }
  const show = () => {
    setRefused(false)
    void navigator.mediaDevices.getDisplayMedia({ video: true, audio: false }).then(setStream, () => setRefused(true))
  }
  return (
    <Center padding={4}>
      <VStack gap={2} hAlign="center">
        <Button label="Show my screen" variant="secondary" onClick={show} />
        {refused && <Text type="supporting" color="secondary">The screen was not shared</Text>}
      </VStack>
    </Center>
  )
}
