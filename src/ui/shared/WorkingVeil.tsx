'use client'

/**
 * Says that something is being made, on the surface it is being made on. `veil` blurs an empty surface under a moving
 * highlight, with a line of text that changes and counts the seconds; `line` is a thin moving bar for a surface that
 * already shows content. Place it inside a positioned box.
 */
import { HStack } from '@astryxdesign/core/HStack'
import { Spinner } from '@astryxdesign/core/Spinner'
import { Text } from '@astryxdesign/core/Text'
import { colorVars, radiusVars, shadowVars } from '@astryxdesign/core/theme/tokens.stylex'
import * as stylex from '@stylexjs/stylex'
import { useEffect, useState } from 'react'

const sweep = stylex.keyframes({ from: { transform: 'translateX(-100%)' }, to: { transform: 'translateX(250%)' } })
const still = '@media (prefers-reduced-motion: reduce)'

const styles = stylex.create({
  veil: {
    position: 'absolute', inset: 0, zIndex: 10, overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center',
    backdropFilter: 'blur(3px)',
    backgroundColor: `color-mix(in srgb, ${colorVars['--color-background-card']} 55%, transparent)`,
  },
  band: {
    position: 'absolute', insetBlock: 0, insetInlineStart: 0, inlineSize: '40%',
    backgroundImage: `linear-gradient(90deg, transparent, color-mix(in srgb, ${colorVars['--color-accent']} 9%, transparent), transparent)`,
    animationName: { default: sweep, [still]: 'none' }, animationDuration: '1.8s', animationIterationCount: 'infinite',
    animationTimingFunction: 'cubic-bezier(0.45, 0, 0.55, 1)',
  },
  chip: {
    position: 'relative', paddingBlock: 8, paddingInline: 14, borderRadius: radiusVars['--radius-container'],
    backgroundColor: colorVars['--color-background-card'], boxShadow: shadowVars['--shadow-med'],
  },
  line: { position: 'absolute', insetBlockStart: 0, insetInline: 0, zIndex: 10, blockSize: 2, overflow: 'hidden', pointerEvents: 'none' },
  bar: {
    blockSize: '100%', inlineSize: '40%', backgroundColor: colorVars['--color-accent'],
    animationName: { default: sweep, [still]: 'none' }, animationDuration: '1.4s', animationIterationCount: 'infinite',
    animationTimingFunction: 'cubic-bezier(0.45, 0, 0.55, 1)',
  },
})

/** Seconds each phrase stays; the last one stays until the work shows. */
const PHRASE_SECONDS = 8

export function WorkingVeil({ kind, phrases }: { kind: 'veil' | 'line'; phrases: readonly string[] }) {
  const [seconds, setSeconds] = useState(0)
  useEffect(() => {
    const timer = window.setInterval(() => setSeconds((n) => n + 1), 1000)
    return () => window.clearInterval(timer)
  }, [])
  if (kind === 'line') return <div {...stylex.props(styles.line)} data-testid="working-line" aria-hidden><div {...stylex.props(styles.bar)} /></div>
  return (
    <div {...stylex.props(styles.veil)} data-testid="working-veil">
      <div {...stylex.props(styles.band)} aria-hidden />
      <div {...stylex.props(styles.chip)}>
        <HStack gap={2} vAlign="center">
          <Spinner size="sm" />
          <Text type="supporting">{phrases[Math.min(Math.floor(seconds / PHRASE_SECONDS), phrases.length - 1)]}</Text>
          {seconds >= 3 && <Text type="supporting" color="secondary" hasTabularNumbers>{`${String(seconds)}s`}</Text>}
        </HStack>
      </div>
    </div>
  )
}
