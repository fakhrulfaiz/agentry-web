'use client'

/**
 * Agentry's own bot mascot: a glossy, softly shaded body (one of seven silhouettes) in the bot's colour with a face
 * (one of six expressions). At rest it only blinks now and then, each mascot on its own beat. When the pointer is over
 * it, or over the row or button that holds it, it hops, sways, blinks faster and looks at the pointer. The selected
 * one perks up once and then breathes slowly. With reduced motion on it stays still.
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

const BOX = { xs: 20, sm: 28, md: 40, lg: 56, xl: 88 } as const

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
  '91%': { transform: 'scaleY(1)' },
  '94%': { transform: 'scaleY(0.1)' },
  '97%': { transform: 'scaleY(1)' },
  '100%': { transform: 'scaleY(1)' },
})
// The selected bot: a small squash, a hop and a settle, then a slow breath.
const perk = stylex.keyframes({
  '0%': { transform: 'translateY(0) scale(1, 1)' },
  '22%': { transform: 'translateY(0.6px) scale(1.07, 0.9)' },
  '52%': { transform: 'translateY(-3px) scale(0.95, 1.08)' },
  '78%': { transform: 'translateY(0.2px) scale(1.03, 0.97)' },
  '100%': { transform: 'translateY(0) scale(1, 1)' },
})
const breathe = stylex.keyframes({
  '0%': { transform: 'scale(1, 1)' },
  '50%': { transform: 'scale(1.025, 1.04)' },
  '100%': { transform: 'scale(1, 1)' },
})

// One small gesture per face, made now and then (a short move, then a long rest), so the six do not all feel alike.
const widen = stylex.keyframes({ '0%, 14%, 100%': { transform: 'scale(1, 1)' }, '7%': { transform: 'scale(1.18, 1.35)' } })
const sigh = stylex.keyframes({ '0%, 30%, 100%': { transform: 'translateY(0) scale(1, 1)' }, '15%': { transform: 'translateY(0.7px) scale(1.12, 1.3)' } })
const browUp = stylex.keyframes({ '0%, 14%, 100%': { transform: 'translateY(0)' }, '7%': { transform: 'translateY(-1px)' } })
const cheeky = stylex.keyframes({ '0%, 14%, 100%': { transform: 'rotate(0deg) scale(1, 1)' }, '7%': { transform: 'rotate(-7deg) scale(1.1, 1.2)' } })
const gasp = stylex.keyframes({ '0%, 12%, 100%': { transform: 'scale(1, 1)' }, '5%': { transform: 'scale(1.45, 1.35)' }, '9%': { transform: 'scale(0.9, 0.95)' } })
const glance = stylex.keyframes({
  '0%, 40%, 100%': { transform: 'translate(0, 0)' },
  '10%, 30%': { transform: 'translate(1.3px, -0.9px)' },
})
const tilt = stylex.keyframes({ '0%, 20%, 100%': { transform: 'rotate(0deg)' }, '8%, 14%': { transform: 'rotate(-5deg)' } })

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
  selected: {
    animationName: `${perk}, ${breathe}`,
    animationDuration: '640ms, 4.2s',
    animationDelay: '0s, 640ms',
    animationTimingFunction: 'cubic-bezier(.25,1.2,.4,1), ease-in-out',
    animationIterationCount: '1, infinite',
  },
  gesture: { transformBox: 'fill-box', transformOrigin: 'center', animationIterationCount: 'infinite', animationTimingFunction: 'ease-in-out' },
  gFriendly: { animationName: widen },
  gCalm: { animationName: sigh },
  gCurious: { animationName: browUp },
  gWink: { animationName: cheeky },
  gSurprised: { animationName: gasp },
  gThoughtful: { animationName: glance },
  gTilt: { animationName: tilt },
  eye: { transformBox: 'fill-box', transformOrigin: 'center' },
  blinking: { animationName: blink, animationIterationCount: 'infinite' },
  gaze: { transitionProperty: 'transform', transitionDuration: '120ms', transitionTimingFunction: 'ease-out' },
})

const MARK_GESTURE = { friendly: styles.gFriendly, calm: styles.gCalm, curious: styles.gCurious, wink: styles.gWink, surprised: styles.gSurprised } as const
const EYE_GESTURE = { thoughtful: styles.gThoughtful, curious: styles.gTilt } as const

/** The element whose hover wakes the mascot: the row, link or button around it, or the mascot itself. */
function hoverHost(el: HTMLElement): HTMLElement {
  return el.closest<HTMLElement>('a, button, [role="button"], [role="link"], [role="menuitem"], [role="option"], li') ?? el
}

export function BotAvatar({
  body = 'orb', face = 'friendly', color, size = 'md', label, isStill = false, isSelected = false,
}: {
  body?: BotMascotBody | undefined
  face?: BotMascotFace | undefined
  color: HueName
  size?: keyof typeof BOX
  label?: string | undefined
  /** Never moves, for example in a picker of many mascots. */
  isStill?: boolean
  /** The bot whose chat is open: perks up once, then breathes slowly. */
  isSelected?: boolean
}) {
  const box = BOX[size]
  const id = useId().replace(/:/g, '')
  const frame = useRef<HTMLSpanElement>(null)
  const gazeRef = useRef<SVGGElement>(null)
  const [awake, setAwake] = useState(false)
  const reduced = usePrefersReducedMotion()
  const moves = !isStill && !reduced
  // Every mascot blinks on its own beat, from its own id so the server and the browser agree.
  const beat = [...id].reduce((sum, ch) => (sum * 31 + ch.charCodeAt(0)) % 9973, 7) / 9973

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

  // Its gesture comes every nine to fourteen seconds, from its own point in the cycle.
  // Names stored before the faces were renamed.
  const kind = ({ focused: 'thoughtful', sleepy: 'calm', playful: 'wink' } as Record<string, string>)[face] ?? face
  const rhythm = { animationDuration: `${(9 + beat * 5).toFixed(1)}s`, animationDelay: `-${(beat * 14).toFixed(1)}s` }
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
            <stop offset="0" style={{ stopColor: `color-mix(in srgb, ${hue} 62%, white)` }} />
            <stop offset="0.5" style={{ stopColor: hue }} />
            <stop offset="1" style={{ stopColor: `color-mix(in srgb, ${hue} 66%, black)` }} />
          </linearGradient>
          {/* Volume: the edges turn away from the light, the middle stays clear. */}
          <radialGradient id={`${id}-turn`} cx="0.42" cy="0.36" r="0.72">
            <stop offset="0.55" stopColor="black" stopOpacity="0" />
            <stop offset="1" stopColor="black" stopOpacity="0.2" />
          </radialGradient>
          {/* Light from the top left that falls off softly. */}
          <radialGradient id={`${id}-sheen`} cx="0.5" cy="0.5" r="0.5">
            <stop offset="0" stopColor="white" stopOpacity="0.5" />
            <stop offset="1" stopColor="white" stopOpacity="0" />
          </radialGradient>
          {/* The body as it is drawn, with its rounded stroke, so the shading reaches the very edge. */}
          <mask id={`${id}-body`}>
            <g fill="white" stroke="white" strokeWidth="3" strokeLinejoin="round">{shape}</g>
          </mask>
        </defs>
        <g {...stylex.props(styles.body, moves && isSelected && styles.selected, lively && styles.lively)}>
          {/* The stroke in the body's own fill rounds every corner. */}
          <g fill={`url(#${id}-fill)`} stroke={`url(#${id}-fill)`} strokeWidth="3" strokeLinejoin="round">{shape}</g>
          <g mask={`url(#${id}-body)`}>
            <rect width="40" height="40" fill={`url(#${id}-turn)`} />
            <ellipse cx="13.5" cy="10" rx="11.5" ry="7.5" fill={`url(#${id}-sheen)`} transform="rotate(-24 13.5 10)" />
            {/* The glint of a glossy surface: one small, crisp highlight. */}
            <ellipse cx="11" cy="8.4" rx="2.6" ry="1.35" fill="white" opacity="0.55" transform="rotate(-28 11 8.4)" />
          </g>
          <g transform={`translate(${fx} ${fy}) scale(${(fs * 1.22).toFixed(3)})`}>
            <g ref={gazeRef} {...stylex.props(moves && styles.gaze)}>
              <g {...stylex.props(styles.gesture, moves && EYE_GESTURE[kind as keyof typeof EYE_GESTURE])} style={moves ? rhythm : undefined}>
              <g
                fill="white"
                {...stylex.props(styles.eye, moves && styles.blinking)}
                style={moves ? { animationDuration: lively ? '3.2s' : `${(5 + beat * 3).toFixed(2)}s`, animationDelay: lively ? '0s' : `-${(beat * 8).toFixed(2)}s` } : undefined}
              >
                {eyes.map((eye, i) => eye.kind === 'open'
                  ? <ellipse key={i} cx={eye.x} cy={eye.y} rx={eye.rx} ry={eye.ry} />
                  : <path key={i} d={eye.d} fill="none" stroke="white" strokeWidth="1.9" strokeLinecap="round" />)}
              </g>
              </g>
              <g
                fill="none"
                stroke="white"
                strokeWidth="1.7"
                strokeLinecap="round"
                {...stylex.props(styles.gesture, moves && MARK_GESTURE[kind as keyof typeof MARK_GESTURE])}
                style={moves ? rhythm : undefined}
              >
                {marks.map((mark) => <path key={mark.d} d={mark.d} {...(mark.filled ? { fill: 'white', stroke: 'none' } : {})} />)}
              </g>
            </g>
          </g>
        </g>
      </svg>
    </span>
  )
}
