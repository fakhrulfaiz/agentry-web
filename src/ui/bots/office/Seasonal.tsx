'use client'

/** Decoration for the time of year: a lit tree over the holidays, pumpkins in October. `?month=12` shows another month. */
import { toWorld } from './layout'

export type Season = 'winter' | 'autumn' | null

export function seasonAt(month: number, day: number): Season {
  if ((month === 12 && day >= 1) || (month === 1 && day <= 6)) return 'winter'
  if (month === 10) return 'autumn'
  return null
}

export function currentSeason(): Season {
  const now = new Date()
  const forced = typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('month')
  const month = forced !== null && Number(forced) >= 1 && Number(forced) <= 12 ? Number(forced) : now.getMonth() + 1
  return seasonAt(month, forced !== null ? 15 : now.getDate())
}

const BULBS: Array<[number, number, number, string]> = [
  [0.45, 0.9, 0.2, '#ff5a5f'], [-0.4, 1.3, 0.25, '#ffd166'], [0.2, 1.7, -0.3, '#4f8cff'],
  [-0.2, 2.1, 0.2, '#ff5a5f'], [0.25, 2.5, 0.1, '#ffd166'], [-0.1, 2.9, -0.15, '#4f8cff'],
]

function Tree({ x, y }: { x: number; y: number }) {
  const [wx, , wz] = toWorld(x, y)
  return (
    <group position={[wx, 0, wz]}>
      <mesh position={[0, 0.25, 0]} castShadow><cylinderGeometry args={[0.18, 0.22, 0.5, 8]} /><meshStandardMaterial color="#6b4f3a" /></mesh>
      {[1.0, 1.7, 2.35].map((h, i) => (
        <mesh key={h} position={[0, h, 0]} castShadow><coneGeometry args={[1.0 - i * 0.28, 1.2, 12]} /><meshStandardMaterial color="#2d6a3f" roughness={0.9} /></mesh>
      ))}
      <mesh position={[0, 3.15, 0]}><sphereGeometry args={[0.14, 12, 12]} /><meshBasicMaterial color="#ffd166" toneMapped={false} /></mesh>
      {BULBS.map(([bx, by, bz, color]) => (
        <mesh key={`${bx}${by}`} position={[bx, by, bz]}><sphereGeometry args={[0.07, 8, 8]} /><meshBasicMaterial color={color} toneMapped={false} /></mesh>
      ))}
      <pointLight position={[0, 1.8, 0.6]} intensity={6} distance={6} color="#ffd9a0" />
    </group>
  )
}

function Pumpkin({ x, y }: { x: number; y: number }) {
  const [wx, , wz] = toWorld(x, y)
  return (
    <group position={[wx, 0, wz]}>
      <mesh position={[0, 0.32, 0]} scale={[1, 0.8, 1]} castShadow><sphereGeometry args={[0.38, 14, 12]} /><meshStandardMaterial color="#e8731a" roughness={0.7} /></mesh>
      <mesh position={[0, 0.66, 0]}><cylinderGeometry args={[0.04, 0.06, 0.14, 6]} /><meshStandardMaterial color="#3f5a22" /></mesh>
    </group>
  )
}

export function Seasonal({ season }: { season: Season }) {
  if (season === 'winter') return <Tree x={1850} y={790} />
  if (season === 'autumn') {
    return (
      <>
        <Pumpkin x={1445} y={1180} /><Pumpkin x={1500} y={1195} /><Pumpkin x={1395} y={1170} /><Pumpkin x={1390} y={60} />
      </>
    )
  }
  return null
}
