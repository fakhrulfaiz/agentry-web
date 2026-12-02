/** Agentry's own mascot: a selectable body silhouette, face, and bot colour. */
import type { BotMascotBody, BotMascotFace } from '@/api/types'
import type { Bot } from '@/api/types'
import { avatarOf } from '@/agents/avatar'
import { HUES, tint, type HueName } from '@/ui/brand/palette'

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

const BOX = { sm: 28, md: 40, lg: 56 } as const

export function botMascotOf(bot: Pick<Bot, 'id' | 'icon' | 'color' | 'mascot_body' | 'mascot_face'>) {
  return {
    body: bot.mascot_body ?? 'orb',
    face: bot.mascot_face ?? 'friendly',
    color: avatarOf(bot).color,
  } as const
}

function Body({ body }: { body: BotMascotBody }) {
  switch (body) {
    case 'pointer':
      return <path d="M8 4 32 18 21.5 20.5 27 31 22.5 33 17 22.5 10 30Z" />
    case 'tile':
      return <rect x="3" y="3" width="34" height="34" rx="11" />
    case 'capsule':
      return <rect x="8" y="2" width="24" height="36" rx="12" />
    case 'drop':
      return <path d="M20 2C16 9 7 17 7 24a13 13 0 0 0 26 0C33 17 24 8 20 2Z" />
    case 'prism':
      return <path d="m12 3 16 0 9 11-3 17-14 6L4 30 3 14Z" />
    case 'comet':
      return <path d="M21 2c2 9 6 13 17 17-10 2-14 6-18 19-2-10-6-15-17-18C14 17 18 12 21 2Z" />
    default:
      return <circle cx="20" cy="20" r="17" />
  }
}

function Face({ face }: { face: BotMascotFace }) {
  switch (face) {
    case 'curious':
      return <><circle cx="15" cy="17" r="2.1" /><circle cx="25" cy="17" r="2.1" /><path d="M22 12q3-2 6 0M18.5 24q1.5-2 3 0" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="1.8" /></>
    case 'focused':
      return <><circle cx="15" cy="17" r="1.8" /><circle cx="25" cy="17" r="1.8" /><path d="M16 25h8" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="2" /></>
    case 'sleepy':
    case 'calm':
      return <><path d="M12.5 17q3 2 6 0M21.5 17q3 2 6 0M17 25h6" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="2" /></>
    case 'playful':
    case 'wink':
      return <><circle cx="15" cy="17" r="2.1" /><path d="M22 17q3 2 6 0M15 25q5 4 10-1" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="2" /></>
    case 'thoughtful':
      return <><circle cx="14.5" cy="17" r="2" /><circle cx="24" cy="17" r="2" /><path d="M18 25q3-2 6 0M27 11l2-2" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="1.8" /></>
    case 'surprised':
      return <><circle cx="15" cy="16.5" r="2.5" /><circle cx="25" cy="16.5" r="2.5" /><circle cx="20" cy="25" r="1.6" /></>
    default:
      return <><circle cx="15" cy="17" r="2" /><circle cx="25" cy="17" r="2" /><path d="M15 23q5 5 10 0" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="1.8" /></>
  }
}

export function BotAvatar({
  body = 'orb', face = 'friendly', color, size = 'md', label,
}: {
  body?: BotMascotBody | undefined
  face?: BotMascotFace | undefined
  color: HueName
  size?: keyof typeof BOX
  label?: string | undefined
}) {
  const box = BOX[size]
  return (
    <span
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      style={{
        inlineSize: box,
        blockSize: box,
        flexShrink: 0,
        borderRadius: size === 'sm' ? 7 : size === 'md' ? 10 : 14,
        display: 'grid',
        placeItems: 'center',
        background: tint(HUES[color], 16),
        color: HUES[color],
        boxShadow: `inset 0 0 0 1px ${tint(HUES[color], 22)}`,
      }}
    >
      <svg width={box * 0.88} height={box * 0.88} viewBox="0 0 40 40" fill="currentColor" aria-hidden="true">
        <Body body={body} />
        <path d="M10 11q2-4 6-5" fill="none" stroke="white" strokeLinecap="round" strokeOpacity=".28" strokeWidth="1.7" />
        <g fill="white" stroke="white">
          <Face face={face} />
        </g>
      </svg>
    </span>
  )
}
