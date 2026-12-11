'use client'

/**
 * Agentry's own bot mascot: a shaded body (one of seven silhouettes) in the bot's colour with a face (one of six
 * expressions). At rest it holds still. When the pointer is over it, or over the row or button that holds it, it
 * hops, sways, blinks and looks at the pointer. With reduced motion on it stays still.
 */
import * as stylex from '@stylexjs/stylex'
import { useEffect, useId, useRef, useState } from 'react'
import type { Bot, BotMascotBody, BotMascotFace } from '@/api/types'
import { avatarOf } from '@/agents/avatar'
import { HUES, type HueName } from '@/ui/brand/palette'
import { usePrefersReducedMotion } from '@/ui/chat/use-reduced-motion'
import { BODIES, FACES } from './mascot-shapes'

export const BOT_MASCOT_BODIES: readonly { id: BotMascotBody; name: string }[] = [
  { id: 'pointer', name: 'Pointer' },
  { id: 'orb', name: 'Orb' },
  { id: 'tile', name: 'Soft square' },
  { id: 'capsule', name: 'Capsule' },
  { id: 'drop', name: 'Drop' },
  { id: 'prism', name: 'Prism' },
  { id: 'comet', name: 'Comet' },
]

export const BOT_MASCOT_FACES: readonly { id: BotMascotFace; name: string }[] = [
  { id: 'friendly', name: 'Soft smile' },
  { id: 'calm', name: 'Calm' },
  { id: 'curious', name: 'Curious' },
  { id: 'wink', name: 'Wink' },
  { id: 'thoughtful', name: 'Thoughtful' },
  { id: 'surprised', name: 'Surprised' },
]

const BOX = { sm: 28, md: 40, lg: 56, xl: 88 } as const

export function botMascotOf(bot: Pick<Bot, 'id' | 'icon' | 'color' | 'mascot_body' | 'mascot_face'>) {
  return {
    body: bot.mascot_body ?? 'orb',
    face: bot.mascot_face ?? 'friendly',
    color: avatarOf(bot).color,
  } as const
}

const hop = stylex.keyframes({
  '0%': { transform: 'translateY(0) rotate(0deg)' },
  '35%': { transform: 'translateY(-2.2px) rotate(-5deg)' },
  '70%': { transform: 'translateY(0.4px) rotate(2deg)' },
  '100%': { transform: 'translateY(0) rotate(0deg)' },
})
const sway = stylex.keyframes({
  '0%': { transform: 'translateY(0) rotate(0deg)' },
  '50%': { transform: 'translateY(-0.8px) rotate(2.5deg)' },
  '100%': { transform: 'translateY(0) rotate(0deg)' },
})
const blink = stylex.keyframes({
  '0%': { transform: 'scaleY(1)' },
  '90%': { transform: 'scaleY(1)' },
  '94%': { transform: 'scaleY(0.12)' },
  '98%': { transform: 'scaleY(1)' },
  '100%': { transform: 'scaleY(1)' },
})

const styles = stylex.create({
  frame: { display: 'inline-grid', placeItems: 'center', flexShrink: 0 },
  svg: { overflow: 'visible' },
  body: { transformBox: 'fill-box', transformOrigin: '50% 90%' },
  lively: {
    animationName: `${hop}, ${sway}`,
    animationDuration: '520ms, 2.4s',
    animationDelay: '0s, 520ms',
    animationTimingFunction: 'cubic-bezier(.3,1.4,.5,1), ease-in-out',
    animationIterationCount: '1, infinite',
  },
  eye: { transformBox: 'fill-box', transformOrigin: 'center' },
  blinking: { animationName: blink, animationDuration: '3.2s', animationIterationCount: 'infinite' },
  gaze: { transitionProperty: 'transform', transitionDuration: '120ms', transitionTimingFunction: 'ease-out' },
})

/** The element whose hover wakes the mascot: the row, link or button around it, or the mascot itself. */
function hoverHost(el: HTMLElement): HTMLElement {
  return el.closest<HTMLElement>('a, button, [role="button"], [role="link"], [role="menuitem"], [role="option"], li') ?? el
}

export function BotAvatar({
  body = 'orb', face = 'friendly', color, size = 'md', label, isStill = false,
}: {
  body?: BotMascotBody | undefined
  face?: BotMascotFace | undefined
  color: HueName
  size?: keyof typeof BOX
  label?: string | undefined
  /** Never moves, for example in a picker of many mascots. */
  isStill?: boolean
}) {
  const box = BOX[size]
  const id = useId().replace(/:/g, '')
  const frame = useRef<HTMLSpanElement>(null)
  const gazeRef = useRef<SVGGElement>(null)
  const [awake, setAwake] = useState(false)
  const reduced = usePrefersReducedMotion()
  const moves = !isStill && !reduced

  useEffect(() => {
    const el = frame.current
    if (!moves || el === null) return
    const host = hoverHost(el)
    let raf = 0
    const look = (x: number, y: number) => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        const r = el.getBoundingClientRect()
        const dx = x - (r.left + r.width / 2)
        const dy = y - (r.top + r.height / 2)
        const far = Math.max(1, Math.hypot(dx, dy))
        const reach = Math.min(1, far / 160) * 1.8
        gazeRef.current?.setAttribute('transform', `translate(${((dx / far) * reach).toFixed(2)} ${((dy / far) * reach).toFixed(2)})`)
      })
    }
    const enter = (e: PointerEvent) => { setAwake(true); look(e.clientX, e.clientY) }
    const move = (e: PointerEvent) => look(e.clientX, e.clientY)
    const leave = () => { setAwake(false); cancelAnimationFrame(raf); gazeRef.current?.setAttribute('transform', 'translate(0 0)') }
    host.addEventListener('pointerenter', enter)
    host.addEventListener('pointermove', move)
    host.addEventListener('pointerleave', leave)
    return () => {
      cancelAnimationFrame(raf)
      host.removeEventListener('pointerenter', enter)
      host.removeEventListener('pointermove', move)
      host.removeEventListener('pointerleave', leave)
    }
  }, [moves])

  const hue = HUES[color]
  const { d, face: [fx, fy, fs] } = BODIES[body] ?? BODIES.orb
  const shape = <path d={d} />
  const { eyes, marks } = FACES[face] ?? FACES.friendly!
  const lively = moves && awake
  return (
    <span ref={frame} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} {...stylex.props(styles.frame)}>
      <svg width={box} height={box} viewBox="0 0 40 40" aria-hidden="true" {...stylex.props(styles.svg)}>
        <defs>
          <linearGradient id={`${id}-fill`} x1="0.15" y1="0" x2="0.85" y2="1">
            <stop offset="0" style={{ stopColor: `color-mix(in srgb, ${hue} 58%, white)` }} />
            <stop offset="0.55" style={{ stopColor: hue }} />
            <stop offset="1" style={{ stopColor: `color-mix(in srgb, ${hue} 68%, black)` }} />
          </linearGradient>
          <clipPath id={`${id}-clip`}>{shape}</clipPath>
        </defs>
        <g {...stylex.props(styles.body, lively && styles.lively)}>
          {/* The stroke in the body's own fill rounds every corner. */}
          <g fill={`url(#${id}-fill)`} stroke={`url(#${id}-fill)`} strokeWidth="3" strokeLinejoin="round">{shape}</g>
          <ellipse cx="13" cy="9" rx="11" ry="7" fill="white" opacity="0.22" clipPath={`url(#${id}-clip)`} />
          <g transform={`translate(${fx} ${fy}) scale(${(fs * 1.22).toFixed(3)})`}>
            <g ref={gazeRef} {...stylex.props(moves && styles.gaze)}>
              <g fill="white" {...stylex.props(styles.eye, lively && styles.blinking)}>
                {eyes.map((eye, i) => eye.kind === 'open'
                  ? <ellipse key={i} cx={eye.x} cy={eye.y} rx={eye.rx} ry={eye.ry} />
                  : <path key={i} d={eye.d} fill="none" stroke="white" strokeWidth="1.9" strokeLinecap="round" />)}
              </g>
              <g fill="none" stroke="white" strokeWidth="1.7" strokeLinecap="round">
                {marks.map((mark) => <path key={mark.d} d={mark.d} {...(mark.filled ? { fill: 'white', stroke: 'none' } : {})} />)}
              </g>
            </g>
          </g>
        </g>
      </svg>
    </span>
  )
}
