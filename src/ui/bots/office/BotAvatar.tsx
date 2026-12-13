'use client'

/**
 * One bot as its own 3D mascot, driven by the movement sim:
 * sits at its desk while working, rests on a beanbag while idle (strolling
 * off now and then), and walks between them when its status changes. Clicking opens the bot's chat.
 */
import { Html } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useRef, type RefObject } from 'react'
import type { Group } from 'three'
import { statusWords } from '../BotStatusMark'
import type { RoomStatus } from '../room-status'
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
    g.visible = sim.wait <= 0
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
        <MascotRig look={bot.look} animRef={animRef} isCalling={bot.isCalling ?? false} />
      </group>
      {/* status ring underfoot */}
      <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.4, 0.5, 32]} />
        <meshBasicMaterial color={STATUS_COLOR[bot.status]} transparent opacity={dim ? 0.3 : 0.85} />
      </mesh>
      {/* No distanceFactor: nameplates keep a constant screen size, so they
          stay readable in orbit view without ballooning in walk-mode close-up. */}
      <Html center position={[0, 1.75, 0]} style={{ pointerEvents: 'none' }}>
        <div style={{ position: 'relative', fontSize: 11, fontFamily: 'Inter, sans-serif', color: '#223', background: 'rgba(255,255,255,0.88)', padding: '2px 7px', borderRadius: 6, whiteSpace: 'nowrap', border: '1px solid rgba(0,0,0,0.08)' }}>
          {/* Grows upwards from the name tag, so it never covers it. */}
          {bot.bubble && (
            <div style={{ position: 'absolute', bottom: 'calc(100% + 5px)', left: '50%', transform: 'translateX(-50%)', color: bot.isCalling ? '#7a4a00' : '#223', background: bot.isCalling ? '#ffe9bd' : '#fff', padding: '4px 8px', borderRadius: 8, width: 'max-content', maxWidth: 190, whiteSpace: 'normal', lineHeight: 1.35, border: '1px solid rgba(0,0,0,0.1)' }}>
              {bot.bubble}
            </div>
          )}
          <span style={{ display: 'inline-block', width: 6, height: 6, borderRadius: 3, marginRight: 5, verticalAlign: 'middle', background: STATUS_COLOR[bot.status] }} />
          {bot.name}
          {bot.isCeo ? ' · CEO' : ''}
          {bot.status !== 'available' && <span style={{ color: STATUS_COLOR[bot.status] }}> · {statusWords(bot.status)}</span>}
          {bot.computerNote && <span style={{ color: '#6b7280' }}> · {bot.computerNote}</span>}
        </div>
      </Html>
    </group>
  )
}
