'use client'

/**
 * The Bots Office interior, ported from Hermes desktop's office location
 * (MIT, github.com/fathah/hermes-desktop, office3d/Office3D.tsx): same room
 * shell, furniture, glass CEO office, rest room and lighting rig. Bots are
 * our own shapes (no person models): working bots sit at their desks like
 * Hermes agents, idle/paused bots rest on beanbags, and the crowned Agentry
 * bot always sits at the CEO desk. Clicking a bot or its desk opens its chat.
 */
import { OrbitControls } from '@react-three/drei'
import { Canvas } from '@react-three/fiber'
import { Suspense, useMemo } from 'react'
import * as THREE from 'three'
import {
  DAY_PALETTE,
  EXECUTIVE_DECOR,
  REST_FURNITURE,
  REST_SEATS,
  WORLD_H,
  WORLD_W,
  buildWorkstations,
  toWorld,
} from './layout'
import { BotMarker, type OfficeBot } from './BotMarker'
import { FurniturePieces, Workstations } from './furniture'
import { CeoOfficeExtras, GlassWalls, InteriorWalls, Room } from './OfficeShell'
import { SceneEnvironment } from './SceneEnvironment'

// Hermes office-interior camera preset (LOCATIONS.office).
const CAMERA_POSITION: [number, number, number] = [0, 20, 24]
const CAMERA_TARGET: [number, number, number] = [0, 0, 0]

/** Hermes rule: working agents sit at their desk; idle agents rest on beanbags (round-robin). */
function botPlacement(
  bot: OfficeBot,
  station: ReturnType<typeof buildWorkstations>[number] | undefined,
  restIndex: number,
): { position: [number, number, number]; facing: number } {
  if (bot.isCeo && station) {
    const [x, , z] = toWorld(station.seatX, station.seatY)
    return { position: [x, 0.92, z], facing: station.seatFacing }
  }
  if ((bot.status === 'working' || bot.status === 'needs you' || bot.status === 'queued') && station) {
    const [x, , z] = toWorld(station.seatX, station.seatY)
    return { position: [x, 0.92, z], facing: station.seatFacing }
  }
  const seat = REST_SEATS[restIndex % REST_SEATS.length] ?? REST_SEATS[0]!
  const [x, , z] = toWorld(seat.x, seat.y)
  return { position: [x, 0.72, z], facing: seat.facing }
}

export default function BotsOfficeScene({ bots }: { bots: OfficeBot[] }) {
  const ceoId = useMemo(() => bots.find((b) => b.isCeo)?.id ?? null, [bots])
  const workstations = useMemo(
    () => buildWorkstations(bots.map((b) => b.id), ceoId),
    [bots, ceoId],
  )
  const stationByBotId = useMemo(
    () => new Map(workstations.map((w) => [w.agentId, w])),
    [workstations],
  )
  const byId = useMemo(() => new Map(bots.map((b) => [b.id, b])), [bots])

  // Idle/paused bots take beanbag seats round-robin, in roster order.
  const restIndexByBotId = useMemo(() => {
    const map = new Map<string, number>()
    let next = 0
    for (const bot of bots) {
      if (bot.isCeo) continue
      if (bot.status === 'available' || bot.status === 'paused') map.set(bot.id, next++)
    }
    return map
  }, [bots])

  const clampTarget = (controls: { target: THREE.Vector3 }) => {
    const t = controls.target
    const x = THREE.MathUtils.clamp(t.x, -WORLD_W / 2, WORLD_W / 2)
    const y = THREE.MathUtils.clamp(t.y, 0, 6)
    const z = THREE.MathUtils.clamp(t.z, -WORLD_H / 2, WORLD_H / 2)
    if (x !== t.x || y !== t.y || z !== t.z) t.set(x, y, z)
  }

  return (
    <Canvas
      shadows="percentage"
      dpr={[1, 2]}
      camera={{ position: CAMERA_POSITION, fov: 50, near: 1, far: 1000 }}
      gl={{
        antialias: true,
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: 1.05,
      }}
      style={{ width: '100%', height: '100%' }}
    >
      <SceneEnvironment palette={DAY_PALETTE} shadowHalfExtent={24} />
      <Room palette={DAY_PALETTE} />
      <InteriorWalls palette={DAY_PALETTE} />
      {ceoId && (
        <>
          <GlassWalls />
          <CeoOfficeExtras />
        </>
      )}
      <Suspense fallback={null}>
        <Workstations
          workstations={workstations}
          onDeskActivate={(agentId) => byId.get(agentId)?.onSelect()}
        />
        <FurniturePieces pieces={REST_FURNITURE} />
        {ceoId && <FurniturePieces pieces={EXECUTIVE_DECOR} />}
      </Suspense>
      {bots.map((bot) => {
        const placement = botPlacement(
          bot,
          stationByBotId.get(bot.id),
          restIndexByBotId.get(bot.id) ?? 0,
        )
        return (
          <BotMarker key={bot.id} bot={bot} position={placement.position} facing={placement.facing} />
        )
      })}
      <OrbitControls
        makeDefault
        enableDamping
        dampingFactor={0.08}
        rotateSpeed={0.75}
        panSpeed={0.9}
        zoomSpeed={0.65}
        screenSpacePanning={false}
        zoomToCursor
        minDistance={4}
        maxDistance={46}
        maxPolarAngle={Math.PI / 2.15}
        target={CAMERA_TARGET}
        onChange={(e) => {
          if (e) clampTarget(e.target as unknown as { target: THREE.Vector3 })
        }}
      />
    </Canvas>
  )
}
