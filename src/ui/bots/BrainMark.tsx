'use client'

/**
 * Which agent thinks for a bot, as its icon: a small mark on the corner of the avatar, and a button beside the name.
 * Nothing for a bot on Agentry's own loop, so the mark only shows when it says something.
 */
import { IconButton } from '@astryxdesign/core/IconButton'
import * as stylex from '@stylexjs/stylex'
import type { ReactNode } from 'react'
import { codingToolName } from '@/chat/delegation'
import { brainLabel, brainName, isOutside, type Brain } from '@/coding/brain'
import { codingLogo } from '@/coding/tools'
import { useHarnesses } from '@/coding/use-harnesses'
import { brainIcon } from '@/ui/agents/brain-options'
import { NameTile } from '@/ui/shared/NameTile'

const styles = stylex.create({
  wrap: { position: 'relative', display: 'inline-flex', flexShrink: 0 },
  // The other corner from the status dot; logos are drawn for light pages, so the tile is white in both themes.
  mark: { position: 'absolute', insetBlockEnd: -2, insetInlineStart: -2, width: 14, height: 14, padding: 2, borderRadius: '50%', backgroundColor: 'white', objectFit: 'contain' },
  // An external agent has no logo: its letter tile, the size of a logo tile.
  letters: { position: 'absolute', insetBlockEnd: -2, insetInlineStart: -2, display: 'inline-flex', borderRadius: 5, boxShadow: '0 0 0 2px var(--color-background-surface)' },
})

export function WithBrainMark({ brain, children }: { brain: Brain | null | undefined; children: ReactNode }) {
  const list = useHarnesses(isOutside(brain))
  if (brain == null) return <>{children}</>
  if (isOutside(brain)) {
    return (
      <span {...stylex.props(styles.wrap)}>
        {children}
        <span role="img" aria-label={`Brain: ${brainName(brain, list)}`} {...stylex.props(styles.letters)}><NameTile name={brainName(brain, list)} size={16} /></span>
      </span>
    )
  }
  return (
    <span {...stylex.props(styles.wrap)}>
      {children}
      {/* eslint-disable-next-line @next/next/no-img-element -- a small local SVG */}
      <img src={`/logos/${codingLogo(brain.tool)}.svg`} alt={`Brain: ${codingToolName(brain.tool)}`} {...stylex.props(styles.mark)} />
    </span>
  )
}

export function BrainButton({ brain, onClick }: { brain: Brain | null | undefined; onClick(): void }) {
  const list = useHarnesses(isOutside(brain))
  if (brain == null) return null
  const name = isOutside(brain) ? brainName(brain, list) : codingToolName(brain.tool)
  const words = isOutside(brain) ? `Brain: ${brainLabel(brain, list)}` : `Brain: ${name}${brain.model == null ? '' : `, ${brain.model}`}`
  return <IconButton label={words} tooltip={words} size="sm" variant="ghost" icon={brainIcon(brain, name)} onClick={onClick} />
}
