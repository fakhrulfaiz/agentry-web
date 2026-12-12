'use client'

/**
 * Office shell (floor, rug, perimeter walls with windows, interior partition,
 * CEO glass walls) ported from Hermes desktop (MIT, github.com/fathah/
 * hermes-desktop, office3d/objects/OfficeShell.tsx). The south-wall logo is
 * our own "AGENTRY HQ" canvas decal instead of the Hermes HQ image.
 */
import { memo, useMemo } from 'react'
import * as THREE from 'three'
import {
  CEO_OFFICE,
  GLASS_WALLS,
  INTERIOR_WALLS,
  OFFICE_DOOR_W,
  OFFICE_DOOR_X,
  SCALE,
  WORLD_H,
  WORLD_W,
  toWorld,
  type WorldPalette,
} from './layout'

// Perimeter walls match the 3.6 north wall so every wall meets the same roof
// line. Interiors read as one tall storey (~2.2 person heights).
const ROOM_WALL_H = 3.6
const ROOM_WALL_T = 0.2
// Doorway opening height; the wall above it is solid up to the roof.
const DOOR_TOP = 2.2

/** North wall — 3.6 m tall with three window openings and glass panels. */
function NorthWall({ palette }: { palette: WorldPalette }) {
  const halfW = WORLD_W / 2
  const z = -WORLD_H / 2
  const wallT = 0.2
  const wallH = 3.6
  const windowW = 5.0
  const windowH = 1.4
  const windowY = 2.2
  const numWindows = 3

  const gap = (WORLD_W - numWindows * windowW) / (numWindows + 1)
  const winBottom = windowY - windowH / 2
  const winTop = windowY + windowH / 2

  return (
    <group>
      {/* Bottom solid strip */}
      <mesh position={[0, winBottom / 2, z]}>
        <boxGeometry args={[WORLD_W, winBottom, wallT]} />
        <meshStandardMaterial color={palette.wallNS} />
      </mesh>
      {/* Top solid strip */}
      <mesh position={[0, winTop + (wallH - winTop) / 2, z]}>
        <boxGeometry args={[WORLD_W, wallH - winTop, wallT]} />
        <meshStandardMaterial color={palette.wallNS} />
      </mesh>
      {/* Vertical pillars between windows */}
      {Array.from({ length: numWindows + 1 }).map((_, i) => {
        const x = -halfW + gap * (i + 0.5) + windowW * i
        return (
          <mesh key={`p-${i}`} position={[x, windowY, z]}>
            <boxGeometry args={[gap, windowH, wallT]} />
            <meshStandardMaterial color={palette.wallNS} />
          </mesh>
        )
      })}
      {/* Window glass */}
      {Array.from({ length: numWindows }).map((_, i) => {
        const x = -halfW + gap * (i + 1) + windowW * (i + 0.5)
        return (
          <mesh key={`g-${i}`} position={[x, windowY, z + wallT / 2 + 0.02]}>
            <planeGeometry args={[windowW - 0.2, windowH - 0.2]} />
            <meshStandardMaterial
              color="#c8dae8"
              roughness={0.05}
              metalness={0.4}
              envMapIntensity={1.0}
              side={THREE.DoubleSide}
            />
          </mesh>
        )
      })}
    </group>
  )
}

/** "AGENTRY HQ" logo decal on the office's south wall (drawn on a canvas). */
function OfficeLogo() {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 1024
    canvas.height = 238
    const ctx = canvas.getContext('2d')
    if (ctx) {
      ctx.fillStyle = 'rgba(0,0,0,0)'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.fillStyle = '#39445a'
      ctx.font = '700 118px Inter, Arial, sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText('AGENTRY HQ', canvas.width / 2, canvas.height / 2)
    }
    const tex = new THREE.CanvasTexture(canvas)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.anisotropy = 4
    return tex
  }, [])
  // Logo aspect ratio ≈ 4.3 : 1
  const logoW = 8.0
  const logoH = logoW / 4.3
  const halfH = WORLD_H / 2
  const wallT = 0.2
  const z = halfH + wallT / 2 + 0.01
  return (
    <mesh position={[0, 1.5, z]}>
      <planeGeometry args={[logoW, logoH]} />
      <meshStandardMaterial
        map={texture}
        roughness={0.4}
        metalness={0.0}
        envMapIntensity={2.5}
        emissiveIntensity={0.6}
        transparent
        alphaTest={0.05}
      />
    </mesh>
  )
}

/** Floor, rug and perimeter walls — a clean, minimal office shell. */
export const Room = memo(function Room({ palette }: { palette: WorldPalette }) {
  const halfW = WORLD_W / 2
  const halfH = WORLD_H / 2
  const wallH = ROOM_WALL_H
  const wallT = ROOM_WALL_T
  return (
    <group>
      {/* Floor — slightly glossy so the IBL adds a soft sheen + grounding. */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
        <planeGeometry args={[WORLD_W, WORLD_H]} />
        <meshStandardMaterial color={palette.floor} roughness={0.78} metalness={0} envMapIntensity={0.6} />
      </mesh>
      {/* Center rug for a bit of warmth (matte). */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]} receiveShadow>
        <planeGeometry args={[WORLD_W * 0.42, WORLD_H * 0.42]} />
        <meshStandardMaterial color={palette.rug} roughness={0.95} metalness={0} envMapIntensity={0.4} />
      </mesh>
      <NorthWall palette={palette} />
      {/* South wall — split around the entrance doorway. */}
      {(() => {
        const doorMin = OFFICE_DOOR_X - OFFICE_DOOR_W / 2
        const doorMax = OFFICE_DOOR_X + OFFICE_DOOR_W / 2
        const westW = doorMin + halfW
        const eastW = halfW - doorMax
        return (
          <>
            <mesh position={[-halfW + westW / 2, wallH / 2, halfH]}>
              <boxGeometry args={[westW, wallH, wallT]} />
              <meshStandardMaterial color={palette.wallNS} />
            </mesh>
            <mesh position={[doorMax + eastW / 2, wallH / 2, halfH]}>
              <boxGeometry args={[eastW, wallH, wallT]} />
              <meshStandardMaterial color={palette.wallNS} />
            </mesh>
            {/* Header above the doorway so the gap reads as an entrance. */}
            <mesh position={[OFFICE_DOOR_X, (DOOR_TOP + wallH) / 2, halfH]}>
              <boxGeometry args={[OFFICE_DOOR_W, wallH - DOOR_TOP, wallT]} />
              <meshStandardMaterial color={palette.wallNS} />
            </mesh>
          </>
        )
      })()}
      <OfficeLogo />
      <mesh position={[-halfW, wallH / 2, 0]}>
        <boxGeometry args={[wallT, wallH, WORLD_H]} />
        <meshStandardMaterial color={palette.wallEW} />
      </mesh>
      <mesh position={[halfW, wallH / 2, 0]}>
        <boxGeometry args={[wallT, wallH, WORLD_H]} />
        <meshStandardMaterial color={palette.wallEW} />
      </mesh>
    </group>
  )
})

/** Interior partition walls (the work-area / rest-room divider). */
export const InteriorWalls = memo(function InteriorWalls({ palette }: { palette: WorldPalette }) {
  const wallH = ROOM_WALL_H
  return (
    <group>
      {INTERIOR_WALLS.map((wall) => {
        const [cx, , cz] = toWorld(wall.x + wall.w / 2, wall.y + wall.h / 2)
        return (
          <mesh key={wall.id} position={[cx, wallH / 2, cz]} castShadow>
            <boxGeometry args={[wall.w * SCALE, wallH, wall.h * SCALE]} />
            <meshStandardMaterial color={palette.wallEW} />
          </mesh>
        )
      })}
    </group>
  )
})

/**
 * Clear glass partitions enclosing the CEO's corner office, with a slim metal
 * cap rail so the pane edges read from above. No shadows — clear glass casting
 * a solid shadow looks wrong.
 */
export const GlassWalls = memo(function GlassWalls() {
  const glassH = 2.2
  return (
    <group>
      {GLASS_WALLS.map((wall) => {
        const [cx, , cz] = toWorld(wall.x + wall.w / 2, wall.y + wall.h / 2)
        const w = wall.w * SCALE
        const d = wall.h * SCALE
        return (
          <group key={wall.id}>
            <mesh position={[cx, glassH / 2, cz]}>
              <boxGeometry args={[w, glassH, d]} />
              <meshStandardMaterial
                color="#cfe2ee"
                roughness={0.05}
                metalness={0.2}
                transparent
                opacity={0.22}
                envMapIntensity={1.2}
              />
            </mesh>
            <mesh position={[cx, glassH + 0.03, cz]}>
              <boxGeometry args={[w, 0.06, d]} />
              <meshStandardMaterial color="#9aa4b0" roughness={0.4} metalness={0.3} />
            </mesh>
          </group>
        )
      })}
    </group>
  )
})

/**
 * Extra set dressing inside the CEO's glass office: a wall-mounted LED TV,
 * a dark executive rug, and a wooden coffee table between the desk and the
 * visitor couch (built from primitives; Hermes uses a wooden_table.glb).
 */
export const CeoOfficeExtras = memo(function CeoOfficeExtras() {
  const [rugX, , rugZ] = toWorld(
    (CEO_OFFICE.minX + CEO_OFFICE.maxX) / 2,
    (CEO_OFFICE.minY + CEO_OFFICE.maxY) / 2,
  )
  const rugW = (CEO_OFFICE.maxX - CEO_OFFICE.minX - 90) * SCALE
  const rugD = (CEO_OFFICE.maxY - CEO_OFFICE.minY - 110) * SCALE
  // Between the desk (south edge) and the couch — the lounge centrepiece.
  const [tableX, , tableZ] = toWorld(300, 1475)
  // Wall-mounted LED TV on the west perimeter wall, facing the lounge.
  const tvX = -WORLD_W / 2 + 0.1 + 0.05
  const [, , tvZ] = toWorld(0, 1450)

  return (
    <group>
      {/* LED TV: dark frame + softly glowing panel */}
      <group position={[tvX, 1.45, tvZ]} rotation={[0, Math.PI / 2, 0]}>
        <mesh castShadow>
          <boxGeometry args={[2.4, 1.35, 0.07]} />
          <meshStandardMaterial color="#11151c" roughness={0.35} metalness={0.4} />
        </mesh>
        <mesh position={[0, 0, 0.045]}>
          <planeGeometry args={[2.24, 1.2]} />
          <meshStandardMaterial
            color="#0c1118"
            emissive="#3b82c4"
            emissiveIntensity={0.45}
            roughness={0.15}
            metalness={0.1}
          />
        </mesh>
      </group>
      {/* Executive rug — above the main office rug (0.01) to avoid z-fights */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[rugX, 0.02, rugZ]} receiveShadow>
        <planeGeometry args={[rugW, rugD]} />
        <meshStandardMaterial color="#46536b" roughness={0.95} metalness={0} envMapIntensity={0.4} />
      </mesh>
      {/* Wooden coffee table (primitives, ~1.6 world units long like Hermes') */}
      <group position={[tableX, 0, tableZ]}>
        <mesh position={[0, 0.38, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.6, 0.07, 0.8]} />
          <meshStandardMaterial color="#8b5e32" roughness={0.6} metalness={0} />
        </mesh>
        {([
          [-0.72, -0.32],
          [0.72, -0.32],
          [-0.72, 0.32],
          [0.72, 0.32],
        ] as const).map(([lx, lz], i) => (
          <mesh key={i} position={[lx, 0.19, lz]} castShadow>
            <boxGeometry args={[0.07, 0.38, 0.07]} />
            <meshStandardMaterial color="#6f4a26" roughness={0.65} metalness={0} />
          </mesh>
        ))}
      </group>
    </group>
  )
})
