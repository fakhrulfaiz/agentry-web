'use client'

/**
 * A bot that needs you, is working or has a message waiting, as the Overview's hero card. Top: its live screen
 * (its own labelled control) or, with no screen, a calm panel tinted in the bot's own colour with its avatar and one
 * line. Below: the name (the card's one link, stretched over it), its state in weight and colour, the last line as plain
 * text and when it was last active.
 */
import { HStack } from '@astryxdesign/core/HStack'
import { Link } from '@astryxdesign/core/Link'
import { StatusDot } from '@astryxdesign/core/StatusDot'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { colorVars, radiusVars } from '@astryxdesign/core/theme/tokens.stylex'
import * as stylex from '@stylexjs/stylex'
import type { ReactNode } from 'react'
import { HUES, tint, type HueName } from '@/ui/brand/palette'
import type { RoomStatus } from '@/ui/bots/room-status'
import { statusVariant, statusWords } from '@/ui/bots/BotStatusMark'
import { liftStyles } from '@/ui/shared/lift'

const styles = stylex.create({
  card: {
    position: 'relative',
    display: 'flex',
    flexDirection: 'column',
    gap: 12,
    padding: 12,
    margin: 0,
    listStyle: 'none',
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: colorVars['--color-border'],
    borderRadius: radiusVars['--radius-container'],
    backgroundColor: colorVars['--color-background-card'],
  },
  stretch: { '::after': { content: '""', position: 'absolute', inset: 0, borderRadius: radiusVars['--radius-container'] } },
  screen: { position: 'relative', zIndex: 1, minWidth: 0 },
  panel: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    flexGrow: 1,
    aspectRatio: '16 / 7',
    borderRadius: radiusVars['--radius-container'],
  },
  panelTint: (background: string, ring: string) => ({ backgroundColor: background, boxShadow: `inset 0 0 0 1px ${ring}` }),
  body: { paddingInline: 4, paddingBlockEnd: 4 },
  warningWord: { color: colorVars['--color-text-warning'] },
})

/** A bot's state as a word in its state's colour (working accent, needs you warning, otherwise quiet). */
export function StateWord({ status, weight = 'semibold' }: { status: RoomStatus; weight?: 'medium' | 'semibold' }) {
  const variant = statusVariant(status)
  return (
    <Text
      type="supporting"
      weight={weight}
      {...(variant === 'accent' ? { color: 'accent' as const } : {})}
      xstyle={status === 'needs you' ? styles.warningWord : undefined}
    >
      {statusWords(status)}
    </Text>
  )
}

export function ActiveBotCard({ href, name, status, avatar, panelAvatar, hue, panelText, line, lastActive, screen }: {
  href: string
  name: string
  status: RoomStatus
  /** The small avatar beside the name. */
  avatar: ReactNode
  /** The large avatar for the no-screen panel. */
  panelAvatar: ReactNode
  /** The bot's own colour, tinting the no-screen panel. */
  hue: HueName
  /** One line for the no-screen panel ("Computer off"). */
  panelText: string
  line: string
  /** Already worded, e.g. "Last active 3h ago"; empty when unknown. */
  lastActive: string
  screen: ReactNode | null
}) {
  const variant = statusVariant(status)
  return (
    <li {...stylex.props(styles.card, liftStyles.card)}>
      {screen !== null
        ? <div {...stylex.props(styles.screen)}>{screen}</div>
        : (
          <div {...stylex.props(styles.panel, styles.panelTint(tint(HUES[hue], 14), tint(HUES[hue], 22)))}>
            {panelAvatar}
            <Text type="supporting">{panelText}</Text>
          </div>
        )}
      <VStack gap={1} xstyle={styles.body}>
        <HStack gap={2} align="center">
          {avatar}
          <Link href={href}><span {...stylex.props(styles.stretch)}><Text type="large" weight="semibold" maxLines={1}>{name}</Text></span></Link>
        </HStack>
        <HStack gap={2} align="center">
          {variant !== null && <StatusDot variant={variant} isPulsing={status === 'working' || status === 'queued'} label={statusWords(status)} />}
          <StateWord status={status} />
        </HStack>
        {line !== '' && <Text type="supporting" maxLines={2}>{line}</Text>}
        {lastActive !== '' && <Text type="supporting" color="secondary">{lastActive}</Text>}
      </VStack>
    </li>
  )
}

const tileStyles = stylex.create({
  tile: {
    position: 'relative',
    display: 'flex',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    margin: 0,
    listStyle: 'none',
    minWidth: 0,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: colorVars['--color-border'],
    borderRadius: radiusVars['--radius-container'],
    backgroundColor: colorVars['--color-background-card'],
  },
  mascot: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    inlineSize: 64,
    blockSize: 64,
    borderRadius: radiusVars['--radius-container'],
  },
  body: { minWidth: 0, flexGrow: 1 },
})

/** An idle bot on the Overview: its mascot on its own colour, name (the tile's link), its last line and when it last worked. */
export function ReadyBotTile({ href, name, avatar, hue, line, lastActive }: {
  href: string
  name: string
  avatar: ReactNode
  hue: HueName
  line: string
  lastActive: string
}) {
  return (
    <li {...stylex.props(tileStyles.tile, liftStyles.card)}>
      <div {...stylex.props(tileStyles.mascot, styles.panelTint(tint(HUES[hue], 14), tint(HUES[hue], 22)))}>{avatar}</div>
      <VStack gap={0} xstyle={tileStyles.body}>
        <Link href={href}><span {...stylex.props(styles.stretch)}><Text weight="semibold" maxLines={1}>{name}</Text></span></Link>
        <Text type="supporting" maxLines={1}>{line !== '' ? line : 'Ready'}</Text>
        {lastActive !== '' && <Text type="supporting" color="secondary" maxLines={1}>{lastActive}</Text>}
      </VStack>
    </li>
  )
}
