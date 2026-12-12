'use client'

/** Pick a bot's Agentry mascot body, face, and colour with live previews. */
import { HStack } from '@astryxdesign/core/HStack'
import { Text } from '@astryxdesign/core/Text'
import { ToggleButton } from '@astryxdesign/core/ToggleButton'
import { VStack } from '@astryxdesign/core/VStack'
import { AGENT_COLORS } from '@/agents/avatar'
import { HUES, type HueName } from '@/ui/brand/palette'
import { BOT_MASCOT_BODIES, BOT_MASCOT_FACES, BotAvatar } from './BotAvatar'
import type { BotMascotBody, BotMascotFace } from '@/api/types'

const swatch = (hue: HueName) => (
  <span aria-hidden style={{ inlineSize: 14, blockSize: 14, borderRadius: 999, background: HUES[hue], display: 'inline-block' }} />
)

export function BotMascotPicker({ body, face, color, onChange }: {
  body: BotMascotBody
  face: BotMascotFace
  color: HueName
  onChange(next: { mascot_body?: BotMascotBody; mascot_face?: BotMascotFace; color?: HueName }): void
}) {
  return (
    <VStack gap={2}>
      <Text type="supporting" color="secondary">Body</Text>
      <HStack gap={1} wrap="wrap" role="group" aria-label="Mascot body">
        {BOT_MASCOT_BODIES.map((item) => (
          <ToggleButton
            key={item.id}
            label={item.name}
            size="sm"
            isIconOnly
            icon={<BotAvatar body={item.id} face={face} color={color} size="sm" isStill />}
            isPressed={body === item.id}
            onPressedChange={() => onChange({ mascot_body: item.id })}
          />
        ))}
      </HStack>
      <Text type="supporting" color="secondary">Face</Text>
      <HStack gap={1} wrap="wrap" role="group" aria-label="Mascot face">
        {BOT_MASCOT_FACES.map((item) => (
          <ToggleButton
            key={item.id}
            label={item.name}
            size="sm"
            isIconOnly
            icon={<BotAvatar body={body} face={item.id} color={color} size="sm" isStill />}
            isPressed={face === item.id}
            onPressedChange={() => onChange({ mascot_face: item.id })}
          />
        ))}
      </HStack>
      <Text type="supporting" color="secondary">Colour</Text>
      <HStack gap={1} wrap="wrap" role="group" aria-label="Bot colour">
        {AGENT_COLORS.map((hue) => (
          <ToggleButton
            key={hue}
            label={hue.charAt(0).toUpperCase() + hue.slice(1)}
            size="sm"
            isIconOnly
            icon={swatch(hue)}
            isPressed={color === hue}
            onPressedChange={() => onChange({ color: hue })}
          />
        ))}
      </HStack>
    </VStack>
  )
}
