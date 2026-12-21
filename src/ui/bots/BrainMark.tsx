'use client'

/**
 * Which agent thinks for a bot, as its icon: a small mark on the corner of the avatar, and a button beside the name.
 * Nothing for a bot on Agentry's own loop, so the mark only shows when it says something.
 */
import { IconButton } from '@astryxdesign/core/IconButton'
import * as stylex from '@stylexjs/stylex'
import type { ReactNode } from 'react'
import { codingToolName } from '@/chat/delegation'
import type { Brain } from '@/coding/brain'
import { codingLogo } from '@/coding/tools'
import { AppLogo } from '@/ui/shared/AppLogo'

const styles = stylex.create({
  wrap: { position: 'relative', display: 'inline-flex', flexShrink: 0 },
  // The other corner from the status dot; logos are drawn for light pages, so the tile is white in both themes.
  mark: { position: 'absolute', insetBlockEnd: -2, insetInlineStart: -2, width: 14, height: 14, padding: 2, borderRadius: '50%', backgroundColor: 'white', objectFit: 'contain' },
})

export function WithBrainMark({ brain, children }: { brain: Brain | null | undefined; children: ReactNode }) {
  if (brain == null) return <>{children}</>
  return (
    <span {...stylex.props(styles.wrap)}>
      {children}
      {/* eslint-disable-next-line @next/next/no-img-element -- a small local SVG */}
      <img src={`/logos/${codingLogo(brain.tool)}.svg`} alt={`Brain: ${codingToolName(brain.tool)}`} {...stylex.props(styles.mark)} />
    </span>
  )
}

export function BrainButton({ brain, onClick }: { brain: Brain | null | undefined; onClick(): void }) {
  if (brain == null) return null
  const name = codingToolName(brain.tool)
  const words = `Brain: ${name}${brain.model == null ? '' : `, ${brain.model}`}`
  return <IconButton label={words} tooltip={words} size="sm" variant="ghost" icon={<AppLogo slug={codingLogo(brain.tool)} name={name} size={16} />} onClick={onClick} />
}
