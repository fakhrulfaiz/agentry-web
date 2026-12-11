'use client'

import { Html } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import type { Group } from 'three'
import type { RoomStatus } from '../room-status'
import { botShapeFor } from './bot-shape'

export interface OfficeBot {
  id: string
  name: string
  status: RoomStatus
  /** The crowned Agentry bot: sits at the CEO desk with a crown. */
  isCeo?: boolean
  onSelect(): void
}

const STATUS_COLOR: Record<RoomStatus, string> = {
  available: '#8a93a3',
  working: '#4f8cff',
  queued: '#ff9f0a',
  'needs you': '#ff9f0a',
  paused: '#7a7a7a',
}

// Crown base height (shape-local Y where the crown band sits).
const CROWN_Y: Record<string, number> = { box: 0.35, sphere: 0.4, capsule: 0.52 }

export function BotMarker({ bot, position, facing }: { bot: OfficeBot; position: [number, number, number]; facing: number }) {
  const ref = useRef<Group>(null)
  const spec = botShapeFor(bot.id, bot.name)
  const statusColor = STATUS_COLOR[bot.status]

  useFrame(({ clock }) => {
    const g = ref.current
    if (!g) return
    if (bot.status === 'working') {
      g.position.y = position[1] + Math.sin(clock.elapsedTime * 3 + position[0]) * 0.05
    } else {
      g.position.y = position[1]
    }
  })

  const dim = bot.status === 'paused'
  const crownY = CROWN_Y[spec.shape] ?? 0.4
  return (
    <group ref={ref} position={position} rotation={[0, facing, 0]} onClick={(e) => { e.stopPropagation(); bot.onSelect() }}>
      <mesh castShadow receiveShadow>
        {spec.shape === 'box' && <boxGeometry args={[0.62, 0.7, 0.62]} />}
        {spec.shape === 'sphere' && <sphereGeometry args={[0.42, 24, 24]} />}
        {spec.shape === 'capsule' && <capsuleGeometry args={[0.32, 0.45, 8, 16]} />}
        <meshStandardMaterial color={spec.color} transparent={dim} opacity={dim ? 0.45 : 1} />
      </mesh>
      {/* Crown for the CEO bot */}
      {bot.isCeo && (
        <group position={[0, crownY, 0]}>
          <mesh position={[0, 0.07, 0]} castShadow>
            <cylinderGeometry args={[0.3, 0.34, 0.14, 16]} />
            <meshStandardMaterial color="#f5c542" roughness={0.35} metalness={0.6} />
          </mesh>
          {[-0.2, 0, 0.2].map((x, i) => (
            <mesh key={i} position={[x, 0.24, 0]} castShadow>
              <coneGeometry args={[0.09, 0.22, 8]} />
              <meshStandardMaterial color="#f5c542" roughness={0.35} metalness={0.6} />
            </mesh>
          ))}
        </group>
      )}
      {/* status ring */}
      <mesh position={[0, -0.48, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.42, 0.52, 32]} />
        <meshBasicMaterial color={statusColor} transparent opacity={dim ? 0.3 : 0.9} />
      </mesh>
      <Html center distanceFactor={20} position={[0, 0.8, 0]} style={{ pointerEvents: 'none' }}>
        <div style={{ fontSize: 12, fontFamily: 'Inter, sans-serif', color: '#223', background: 'rgba(255,255,255,0.88)', padding: '2px 7px', borderRadius: 6, whiteSpace: 'nowrap', border: '1px solid rgba(0,0,0,0.08)' }}>
          {bot.name}
        </div>
      </Html>
    </group>
  )
}
