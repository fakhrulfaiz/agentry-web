'use client'

/**
 * One bot as its own 3D mascot, driven by the movement sim:
 * sits at its desk while working, rests on a beanbag while idle (strolling
 * off now and then), and walks between them when its status changes. Clicking opens the bot's chat.
 */
import { Html } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useRef, useState, type RefObject } from 'react'
import type { Group } from 'three'
import { moodOf } from '../BotAvatar'
import { statusWords } from '../BotStatusMark'
import type { RoomStatus } from '../room-status'
import { isDragEnd } from './keys'
import type { ComputerScreen } from './DeskScreen'
import { MascotRig, type AnimRequest, type MascotLook } from './MascotRig'
import { toWorld } from './layout'
import type { BotSimState } from './sim'

export interface OfficeBot {
  id: string
  name: string
  status: RoomStatus
  /** The crowned Agentry bot: sits at the CEO desk. */
  isCeo?: boolean
  /** Its department, if it has one. */
  departmentId?: string | null
  /** The bot's mascot body, face and colour, as everywhere else in the app. */
  look: MascotLook
  onSelect(): void
  /** Speech bubble above the name: what needs you or what it is working on. */
  bubble?: string | null
  isCalling?: boolean
  computerNote?: string | null
  /** Its computer, shown beside its desk. */
  screen?: ComputerScreen | null
  onWatch?(): void
}

export const STATUS_COLOR: Record<RoomStatus, string> = {
  available: '#8a93a3',
  working: '#4f8cff',
  queued: '#ff9f0a',
  'needs you': '#ff9f0a',
  paused: '#7a7a7a',
}

// Sitting height against the mascot's standing hover: onto a chair / beanbag.
const DESK_SIT_DROP = 0.42
const REST_SIT_DROP = 0.02

/** Mascots stand bigger than the furniture's human scale so they read from the opening view. */
export const MASCOT_SCALE = 1.35

export function BotAvatar({
  bot,
  simRef,
  isDeskHovered = false,
}: {
  bot: OfficeBot
  simRef: RefObject<Map<string, BotSimState> | null>
  /** Its desk is under the pointer. */
  isDeskHovered?: boolean
}) {
  const groupRef = useRef<Group>(null)
  const cardRef = useRef<Group>(null)
  const animRef = useRef<AnimRequest>({ clip: 'sit' })
  const [isHovered, setIsHovered] = useState(false)

  useFrame(() => {
    const sim = simRef.current?.get(bot.id)
    const g = groupRef.current
    if (!sim || !g) return
    const [wx, , wz] = toWorld(sim.x, sim.y)
    const drop = sim.anim === 'sit' ? (sim.goal === 'desk' ? DESK_SIT_DROP : REST_SIT_DROP) : 0
    g.position.set(wx, drop, wz)
    g.rotation.y = sim.facing
    g.visible = sim.wait <= 0
    if (cardRef.current) cardRef.current.visible = sim.isCarrying
    if (animRef.current.clip !== sim.anim) animRef.current.clip = sim.anim
  })

  const dim = bot.status === 'paused'
  const isCalling = bot.isCalling ?? false
  const showMore = isHovered || isDeskHovered || isCalling
  return (
    <group
      ref={groupRef}
      onClick={(e) => {
        if (isDragEnd(e)) return
        e.stopPropagation()
        bot.onSelect()
      }}
      onPointerOver={(e) => {
        e.stopPropagation()
        setIsHovered(true)
        document.body.style.cursor = 'pointer'
      }}
      onPointerOut={() => {
        setIsHovered(false)
        document.body.style.cursor = 'auto'
      }}
    >
      <group scale={MASCOT_SCALE}>
        <MascotRig look={bot.look} animRef={animRef} mood={moodOf(bot.status)} isCalling={isCalling} isActive={isHovered || isDeskHovered} />
      </group>
      {/* The Kanban card it carries, held in front of its body. */}
      <group ref={cardRef} visible={false} position={[0, 0.42, 0.5]} rotation={[-0.35, 0, 0]} scale={MASCOT_SCALE}>
        <mesh castShadow>
          <boxGeometry args={[0.5, 0.36, 0.03]} />
          <meshStandardMaterial color="#ffffff" roughness={0.6} />
        </mesh>
        <mesh position={[-0.2, 0, 0.02]}>
          <boxGeometry args={[0.06, 0.36, 0.01]} />
          <meshStandardMaterial color="#19398d" />
        </mesh>
      </group>
      {/* status ring underfoot */}
      <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.5, 0.62, 32]} />
        <meshBasicMaterial color={STATUS_COLOR[bot.status]} transparent opacity={dim ? 0.3 : 0.85} />
      </mesh>
      {/* Constant screen size, so tags stay readable in orbit view. A hovered or calling tag is above the rest. */}
      <Html center position={[0, 2.2, 0]} zIndexRange={showMore ? [40_000_000, 30_000_000] : undefined} style={{ pointerEvents: 'none' }}>
        <div style={{ position: 'relative', fontSize: 11, fontWeight: 500, fontFamily: 'Inter, sans-serif', color: 'var(--color-text-primary)', background: 'var(--color-background-surface)', padding: '2px 8px', borderRadius: 999, whiteSpace: 'nowrap', border: '1px solid var(--color-border)' }}>
          {/* Grows upwards from the name tag, so it never covers it. */}
          {showMore && bot.bubble && (
            <div style={{ position: 'absolute', bottom: 'calc(100% + 5px)', left: '50%', transform: 'translateX(-50%)', color: isCalling ? '#3a2500' : 'var(--color-text-primary)', background: isCalling ? '#ffd27a' : 'var(--color-background-surface)', padding: '4px 8px', borderRadius: 8, width: 'max-content', maxWidth: 190, whiteSpace: 'normal', lineHeight: 1.35, border: '1px solid var(--color-border)' }}>
              {bot.bubble}
            </div>
          )}
          <span style={{ display: 'inline-block', width: 7, height: 7, borderRadius: 4, marginRight: 5, verticalAlign: 'middle', background: STATUS_COLOR[bot.status] }} />
          {bot.name}
          {showMore && bot.status !== 'available' && <span style={{ color: 'var(--color-text-secondary)' }}> · {statusWords(bot.status)}</span>}
          {showMore && bot.computerNote && <span style={{ color: 'var(--color-text-secondary)' }}> · {bot.computerNote}</span>}
        </div>
      </Html>
    </group>
  )
}
