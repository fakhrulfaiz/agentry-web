'use client'

/**
 * One bot as a rigged human (Hermes-style) driven by the movement sim:
 * sits at its desk while working, rests on a beanbag while idle, and walks
 * between them when its status changes. Clicking opens the bot's chat.
 */
import { Html } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useRef, type RefObject } from 'react'
import type { Group } from 'three'
import type { RoomStatus } from '../room-status'
import { HumanRig, type AnimRequest } from './HumanRig'
import { toWorld } from './layout'
import type { BotSimState } from './sim'

export interface OfficeBot {
  id: string
  name: string
  status: RoomStatus
  /** The crowned Agentry bot: sits at the CEO desk in a dark suit tint. */
  isCeo?: boolean
  /** Shirt tint for the rig (per-bot colour). */
  tint: string
  onSelect(): void
}

const STATUS_COLOR: Record<RoomStatus, string> = {
  available: '#8a93a3',
  working: '#4f8cff',
  queued: '#ff9f0a',
  'needs you': '#ff9f0a',
  paused: '#7a7a7a',
}

// Hermes AgentModel sit drops (world units): settle into chair / beanbag.
const DESK_SIT_DROP = -0.03
const REST_SIT_DROP = -0.01

export function BotAvatar({
  bot,
  simRef,
}: {
  bot: OfficeBot
  simRef: RefObject<Map<string, BotSimState> | null>
}) {
  const groupRef = useRef<Group>(null)
  const animRef = useRef<AnimRequest>({ clip: 'sit' })

  useFrame(() => {
    const sim = simRef.current?.get(bot.id)
    const g = groupRef.current
    if (!sim || !g) return
    const [wx, , wz] = toWorld(sim.x, sim.y)
    const drop = sim.anim === 'sit' ? (sim.goal === 'desk' ? DESK_SIT_DROP : REST_SIT_DROP) : 0
    g.position.set(wx, drop, wz)
    g.rotation.y = sim.facing
    if (animRef.current.clip !== sim.anim) animRef.current.clip = sim.anim
  })

  const dim = bot.status === 'paused'
  return (
    <group
      ref={groupRef}
      onClick={(e) => {
        e.stopPropagation()
        bot.onSelect()
      }}
      onPointerOver={(e) => {
        e.stopPropagation()
        document.body.style.cursor = 'pointer'
      }}
      onPointerOut={() => {
        document.body.style.cursor = 'auto'
      }}
    >
      <group>
        <HumanRig tint={bot.tint} animRef={animRef} />
      </group>
      {/* status ring underfoot */}
      <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.4, 0.5, 32]} />
        <meshBasicMaterial color={STATUS_COLOR[bot.status]} transparent opacity={dim ? 0.3 : 0.85} />
      </mesh>
      {/* No distanceFactor: nameplates keep a constant screen size, so they
          stay readable in orbit view without ballooning in walk-mode close-up. */}
      <Html center position={[0, 2.0, 0]} style={{ pointerEvents: 'none' }}>
        <div style={{ fontSize: 11, fontFamily: 'Inter, sans-serif', color: '#223', background: 'rgba(255,255,255,0.88)', padding: '2px 7px', borderRadius: 6, whiteSpace: 'nowrap', border: '1px solid rgba(0,0,0,0.08)' }}>
          {bot.name}
          {bot.isCeo ? ' · CEO' : ''}
        </div>
      </Html>
    </group>
  )
}
