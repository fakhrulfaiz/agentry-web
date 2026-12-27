'use client'

/**
 * Pick a bot's Agentry mascot: a large live preview that hops each time something changes, then tiles for the shape,
 * the texture, the face and the colour, each showing the real result. Shuffle tries a random combination.
 */
import { Button } from '@astryxdesign/core/Button'
import { HStack } from '@astryxdesign/core/HStack'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { colorVars, durationVars, easeVars, radiusVars, shadowVars } from '@astryxdesign/core/theme/tokens.stylex'
import * as stylex from '@stylexjs/stylex'
import { useState, type ReactNode } from 'react'
import { AGENT_COLORS } from '@/agents/avatar'
import { HUES, type HueName } from '@/ui/brand/palette'
import { BOT_MASCOT_BODIES, BOT_MASCOT_FACES, BOT_MASCOT_TEXTURES, BotAvatar } from './BotAvatar'
import type { BotMascotBody, BotMascotFace, BotMascotTexture } from '@/api/types'

const styles = stylex.create({
  stage: {
    display: 'grid',
    placeItems: 'center',
    paddingBlock: 20,
    borderRadius: radiusVars['--radius-container'],
    backgroundColor: colorVars['--color-background-muted'],
    position: 'relative',
  },
  shuffle: { position: 'absolute', insetBlockStart: 8, insetInlineEnd: 8 },
  tile: {
    display: 'grid',
    placeItems: 'center',
    inlineSize: 42,
    blockSize: 42,
    padding: 0,
    cursor: 'pointer',
    borderStyle: 'solid',
    borderWidth: 2,
    borderRadius: radiusVars['--radius-element'],
    borderColor: { default: 'transparent', ':hover': colorVars['--color-border-emphasized'] },
    backgroundColor: { default: colorVars['--color-background-surface'], ':hover': colorVars['--color-background-muted'] },
    transitionProperty: 'border-color, background-color, box-shadow, transform',
    transitionDuration: { default: durationVars['--duration-fast'], '@media (prefers-reduced-motion: reduce)': '0s' },
    transitionTimingFunction: easeVars['--ease-standard'],
    outlineColor: colorVars['--color-accent'],
  },
  tileOn: {
    borderColor: colorVars['--color-accent'],
    backgroundColor: colorVars['--color-background-surface'],
    boxShadow: shadowVars['--shadow-low'],
  },
  swatch: {
    inlineSize: 30,
    blockSize: 30,
    padding: 0,
    cursor: 'pointer',
    borderRadius: radiusVars['--radius-full'],
    borderStyle: 'solid',
    borderWidth: 2,
    borderColor: 'transparent',
    transitionProperty: 'transform, box-shadow',
    transitionDuration: { default: durationVars['--duration-fast'], '@media (prefers-reduced-motion: reduce)': '0s' },
    transitionTimingFunction: easeVars['--ease-standard'],
    transform: { default: 'none', ':hover': 'scale(1.1)', '@media (prefers-reduced-motion: reduce)': 'none' },
    outlineColor: colorVars['--color-accent'],
  },
})

/** A square tile for one choice; `isOn` rings it. */
function Tile({ label, isOn, onPick, children }: { label: string; isOn: boolean; onPick(): void; children: ReactNode }) {
  return (
    <button type="button" title={label} aria-label={label} aria-pressed={isOn} onClick={onPick} {...stylex.props(styles.tile, isOn && styles.tileOn)}>
      {children}
    </button>
  )
}

const pick = <T,>(items: readonly T[]): T => items[Math.floor(Math.random() * items.length)]!

export function BotMascotPicker({ body, face, texture, color, onChange }: {
  body: BotMascotBody
  face: BotMascotFace
  texture: BotMascotTexture
  color: HueName
  onChange(next: { mascot_body?: BotMascotBody; mascot_face?: BotMascotFace; mascot_texture?: BotMascotTexture; color?: HueName }): void
}) {
  // A new key makes the preview perk up again, so every choice is answered.
  const [beat, setBeat] = useState(0)
  const change: typeof onChange = (next) => { setBeat((n) => n + 1); onChange(next) }
  return (
    <VStack gap={3}>
      <div {...stylex.props(styles.stage)}>
        <BotAvatar key={beat} body={body} face={face} texture={texture} color={color} size="xl" label="Preview" isSelected />
        <span {...stylex.props(styles.shuffle)}>
          <Button
            label="Shuffle"
            size="sm"
            variant="ghost"
            onClick={() => change({ mascot_body: pick(BOT_MASCOT_BODIES).id, mascot_face: pick(BOT_MASCOT_FACES).id, mascot_texture: pick(BOT_MASCOT_TEXTURES).id, color: pick(AGENT_COLORS) })}
          />
        </span>
      </div>
      <Text type="supporting" color="secondary">Shape</Text>
      <HStack gap={1} wrap="wrap" role="group" aria-label="Mascot shape">
        {BOT_MASCOT_BODIES.map((item) => (
          <Tile key={item.id} label={item.name} isOn={body === item.id} onPick={() => change({ mascot_body: item.id })}>
            <BotAvatar body={item.id} face={face} texture={texture} color={color} size="sm" isStill />
          </Tile>
        ))}
      </HStack>
      <Text type="supporting" color="secondary">Texture</Text>
      <HStack gap={1} wrap="wrap" role="group" aria-label="Mascot texture">
        {BOT_MASCOT_TEXTURES.map((item) => (
          <Tile key={item.id} label={item.name} isOn={texture === item.id} onPick={() => change({ mascot_texture: item.id })}>
            <BotAvatar body={body} face={face} texture={item.id} color={color} size="sm" isStill />
          </Tile>
        ))}
      </HStack>
      <Text type="supporting" color="secondary">Face</Text>
      <HStack gap={1} wrap="wrap" role="group" aria-label="Mascot face">
        {BOT_MASCOT_FACES.map((item) => (
          <Tile key={item.id} label={item.name} isOn={face === item.id} onPick={() => change({ mascot_face: item.id })}>
            <BotAvatar body={body} face={item.id} texture={texture} color={color} size="sm" isStill />
          </Tile>
        ))}
      </HStack>
      <Text type="supporting" color="secondary">Colour</Text>
      <HStack gap={2} wrap="wrap" role="group" aria-label="Bot colour">
        {AGENT_COLORS.map((hue) => (
          <button
            key={hue}
            type="button"
            title={hue.charAt(0).toUpperCase() + hue.slice(1)}
            aria-label={hue.charAt(0).toUpperCase() + hue.slice(1)}
            aria-pressed={color === hue}
            onClick={() => change({ color: hue })}
            {...stylex.props(styles.swatch)}
            style={{
              background: HUES[hue],
              // A ring with a gap in the page's own colour marks the chosen one.
              boxShadow: color === hue ? `0 0 0 2px var(--color-background-surface), 0 0 0 4px ${HUES[hue]}` : undefined,
            }}
          />
        ))}
      </HStack>
    </VStack>
  )
}
