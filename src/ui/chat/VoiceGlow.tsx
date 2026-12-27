'use client'

/**
 * Light along the bottom of a message box while somebody speaks into it, as high as the voice is loud. It lies over
 * `target`, inside its corners, and takes no clicks. Only transforms and opacity move, so it is cheap. Off with reduced motion.
 */
import { colorVars } from '@astryxdesign/core/theme/tokens.stylex'
import * as stylex from '@stylexjs/stylex'
import { type RefObject, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { HUES } from '@/ui/brand/palette'
import { usePrefersReducedMotion } from './use-reduced-motion'

// The message box itself is on layer 2.
const styles = stylex.create({
  over: { position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none', zIndex: 3 },
  lobe: { position: 'absolute', insetBlockEnd: '-55%', blockSize: '110%', inlineSize: '46%', transformOrigin: '50% 50%', willChange: 'transform, opacity', opacity: 0 },
  edge: { position: 'absolute', insetInline: '8%', insetBlockEnd: 0, blockSize: 2, backgroundImage: `linear-gradient(90deg, transparent, ${colorVars['--color-accent']}, transparent)`, opacity: 0 },
})

/** Where each light sits (percent), its colour, and how quickly it follows the voice. */
const LOBES = [
  { at: 4, hue: HUES.violet, follow: 0.1 },
  { at: 27, hue: HUES.blue, follow: 0.24 },
  { at: 50, hue: HUES.teal, follow: 0.14 },
] as const
/** Speech at a normal distance is about 0.05 to 0.1. */
const GAIN = 9

export function VoiceGlow({ target, level }: { target: HTMLElement; level: RefObject<number> }) {
  const isStill = usePrefersReducedMotion()
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = box.current
    if (el === null) return
    const parts = [...el.children] as HTMLElement[]
    const now = parts.map(() => 0)
    let frame = 0
    const draw = (time: number) => {
      const loud = Math.min(1, level.current * GAIN)
      parts.forEach((part, i) => {
        now[i]! += (loud - now[i]!) * (LOBES[i]?.follow ?? 0.3)
        const calm = 0.18 + 0.05 * Math.sin(time / 700 + i * 2)
        const high = calm + now[i]! * 0.82
        part.style.opacity = (0.25 + high * 0.6).toFixed(3)
        if (i < LOBES.length) part.style.transform = `translateX(${(Math.sin(time / 1300 + i * 1.7) * 9).toFixed(1)}%) scale(${(0.9 + high * 0.35).toFixed(3)}, ${(0.35 + high * 0.85).toFixed(3)})`
      })
      frame = requestAnimationFrame(draw)
    }
    frame = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(frame)
  }, [level, isStill])
  if (isStill) return null
  // The box draws its corners on an element inside.
  const radius = [target, ...target.children].map((el) => getComputedStyle(el).borderBottomLeftRadius).find((r) => parseFloat(r) > 0)
  return createPortal(
    <div ref={box} aria-hidden="true" data-testid="voice-glow" {...stylex.props(styles.over)} style={{ borderRadius: radius }}>
      {LOBES.map((lobe) => (
        <span key={lobe.at} {...stylex.props(styles.lobe)} style={{ insetInlineStart: `${lobe.at}%`, backgroundImage: `radial-gradient(closest-side, color-mix(in srgb, ${lobe.hue} 75%, transparent), transparent)` }} />
      ))}
      <span {...stylex.props(styles.edge)} />
    </div>,
    target,
  )
}
