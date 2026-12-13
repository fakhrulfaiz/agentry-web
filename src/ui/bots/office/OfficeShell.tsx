'use client'

/**
 * Office shell (floor, perimeter walls, partition, glass), after Hermes desktop (MIT, github.com/fathah/
 * hermes-desktop, office3d/objects/OfficeShell.tsx): tall walls with a blue skirting on three sides, a
 * low south wall with the entrance gap, a low partition and the glass around the Agentry office.
 */
import { memo } from 'react'
import {
  CEO_OFFICE,
  GLASS_WALLS,
  interiorWalls,
  frontZ,
  middleZ,
  OFFICE_DOOR_W,
  OFFICE_DOOR_X,
  SCALE,
  WORLD_H,
  WORLD_W,
  toWorld,
  type WorldPalette,
} from './layout'

export const WALL_H = 3.8
const SOUTH_H = 0.35
const WALL_T = 0.2
const SKIRT_H = 0.5
const PARTITION_H = 0.9
const GLASS_H = 1.6

/** Floor and the perimeter. */
export const Room = memo(function Room({ palette, depth }: { palette: WorldPalette; depth: number }) {
  const halfW = WORLD_W / 2
  const halfH = WORLD_H / 2
  const front = frontZ(depth)
  const mid = middleZ(depth)
  const length = depth * SCALE
  const doorMin = OFFICE_DOOR_X - OFFICE_DOOR_W / 2
  const doorMax = OFFICE_DOOR_X + OFFICE_DOOR_W / 2
  const westW = doorMin + halfW
  const eastW = halfW - doorMax
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, mid]} receiveShadow>
        <planeGeometry args={[WORLD_W, length]} />
        <meshStandardMaterial color={palette.floor} roughness={0.8} metalness={0} envMapIntensity={0.5} />
      </mesh>
      {/* North, then west and east, each with its skirting band on the inside. */}
      <mesh position={[0, WALL_H / 2, -halfH]} castShadow receiveShadow>
        <boxGeometry args={[WORLD_W + WALL_T, WALL_H, WALL_T]} />
        <meshStandardMaterial color={palette.wallNS} emissive={palette.wallNS} emissiveIntensity={palette.wallLift} />
      </mesh>
      <mesh position={[0, SKIRT_H / 2, -halfH + WALL_T / 2 + 0.01]}>
        <boxGeometry args={[WORLD_W, SKIRT_H, 0.04]} />
        <meshStandardMaterial color={palette.skirt} />
      </mesh>
      {[-1, 1].map((side) => (
        <group key={side}>
          <mesh position={[side * halfW, WALL_H / 2, mid]} castShadow receiveShadow>
            <boxGeometry args={[WALL_T, WALL_H, length]} />
            <meshStandardMaterial color={palette.wallEW} emissive={palette.wallEW} emissiveIntensity={palette.wallLift} />
          </mesh>
          <mesh position={[side * (halfW - WALL_T / 2 - 0.01), SKIRT_H / 2, mid]}>
            <boxGeometry args={[0.04, SKIRT_H, length]} />
            <meshStandardMaterial color={palette.skirt} />
          </mesh>
        </group>
      ))}
      {/* South: a low wall with the entrance gap. */}
      <mesh position={[-halfW + westW / 2, SOUTH_H / 2, front]} receiveShadow>
        <boxGeometry args={[westW, SOUTH_H, WALL_T]} />
        <meshStandardMaterial color={palette.wallNS} emissive={palette.wallNS} emissiveIntensity={palette.wallLift} />
      </mesh>
      <mesh position={[doorMax + eastW / 2, SOUTH_H / 2, front]} receiveShadow>
        <boxGeometry args={[eastW, SOUTH_H, WALL_T]} />
        <meshStandardMaterial color={palette.wallNS} emissive={palette.wallNS} emissiveIntensity={palette.wallLift} />
      </mesh>
    </group>
  )
})

/** The low partition between the work area and the lounge, with a planter's green top. */
export const InteriorWalls = memo(function InteriorWalls({ palette, depth }: { palette: WorldPalette; depth: number }) {
  return (
    <group>
      {interiorWalls(depth).map((wall) => {
        const [cx, , cz] = toWorld(wall.x + wall.w / 2, wall.y + wall.h / 2)
        const w = wall.w * SCALE
        const d = wall.h * SCALE
        return (
          <group key={wall.id}>
            <mesh position={[cx, PARTITION_H / 2, cz]} castShadow receiveShadow>
              <boxGeometry args={[w, PARTITION_H, d]} />
              <meshStandardMaterial color={palette.wallEW} emissive={palette.wallEW} emissiveIntensity={palette.wallLift} />
            </mesh>
            <mesh position={[cx, PARTITION_H + 0.03, cz]}>
              <boxGeometry args={[w + 0.12, 0.08, d]} />
              <meshStandardMaterial color={palette.glow > 1 ? '#3f7a58' : '#6aa882'} roughness={0.9} />
            </mesh>
          </group>
        )
      })}
    </group>
  )
})

/** Clear glass around the Agentry office with a slim metal rail on top. No shadows. */
export const GlassWalls = memo(function GlassWalls({ palette }: { palette: WorldPalette }) {
  return (
    <group>
      {GLASS_WALLS.map((wall) => {
        const [cx, , cz] = toWorld(wall.x + wall.w / 2, wall.y + wall.h / 2)
        const w = wall.w * SCALE
        const d = wall.h * SCALE
        // Clear glass is a thin pane along the wall's long side.
        const thinW = w < d ? 0.1 : w
        const thinD = w < d ? d : 0.1
        return (
          <group key={wall.id}>
            <mesh position={[cx, GLASS_H / 2, cz]}>
              <boxGeometry args={[thinW, GLASS_H, thinD]} />
              <meshStandardMaterial color="#cfe2ee" roughness={0.05} metalness={0.2} transparent opacity={0.22} envMapIntensity={1.2} />
            </mesh>
            <mesh position={[cx, GLASS_H + 0.03, cz]}>
              <boxGeometry args={[thinW, 0.06, thinD]} />
              <meshStandardMaterial color={palette.glow > 1 ? '#7f8fbf' : '#8c99b8'} roughness={0.4} metalness={0.3} />
            </mesh>
          </group>
        )
      })}
    </group>
  )
})

/** The Agentry office's rug. */
export const CeoOfficeExtras = memo(function CeoOfficeExtras({ palette }: { palette: WorldPalette }) {
  const [x, , z] = toWorld((CEO_OFFICE.minX + CEO_OFFICE.maxX) / 2, (CEO_OFFICE.minY + CEO_OFFICE.maxY) / 2)
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[x, 0.02, z]} receiveShadow>
      <planeGeometry args={[(CEO_OFFICE.maxX - CEO_OFFICE.minX - 60) * SCALE, (CEO_OFFICE.maxY - CEO_OFFICE.minY - 60) * SCALE]} />
      <meshStandardMaterial color={palette.glow > 1 ? '#27345c' : '#d3dcf2'} roughness={0.95} />
    </mesh>
  )
})
