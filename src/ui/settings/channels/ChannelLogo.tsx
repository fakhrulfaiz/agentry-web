'use client'

import { Avatar } from '@astryxdesign/core/Avatar'
import * as stylex from '@stylexjs/stylex'
import { AppLogo } from '@/ui/shared/AppLogo'
import { CHANNEL_LOGOS } from './channel-view'

// One width for logo tiles and avatars, so the names beside them line up.
const styles = stylex.create({
  list: { display: 'inline-flex', flexShrink: 0, justifyContent: 'center', inlineSize: 26 },
  header: { display: 'inline-flex', flexShrink: 0, justifyContent: 'center', inlineSize: 40 },
})

export function ChannelLogo({ id, name, size }: { id: string; name: string; size: 20 | 32 }) {
  const slug = CHANNEL_LOGOS[id]
  return (
    <span {...stylex.props(size === 20 ? styles.list : styles.header)}>
      {slug ? <AppLogo slug={slug} name={name} size={size} /> : <Avatar name={name} size={size === 20 ? 24 : 40} tooltip={false} />}
    </span>
  )
}
