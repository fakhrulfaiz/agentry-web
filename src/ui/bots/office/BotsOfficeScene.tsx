'use client'

/**
 * The Bots Office interior, ported from Hermes desktop's office location
 * (MIT, github.com/fathah/hermes-desktop, office3d/Office3D.tsx): same room
 * shell, furniture, glass CEO office, rest room and lighting rig. Bots are
 * rigged humans driven by a movement sim (working → desk, idle → beanbag,
 * walking through the door when status flips; the crowned Agentry bot sits
 * at the CEO desk). Walk mode adds the player's own controllable avatar
 * (WASD + chase camera), like Hermes. Clicking a bot or its desk opens chat.
 */
import { OrbitControls } from '@react-three/drei'
import { Canvas, useFrame } from '@react-three/fiber'
import { Suspense, useMemo, useRef, type ComponentRef, type RefObject } from 'react'
import * as THREE from 'three'
import { buildOfficeColliders } from './colliders'
import { BotAvatar, type OfficeBot } from './BotAvatar'
import { FurniturePieces, Workstations } from './furniture'
import {
  DAY_PALETTE,
  EXECUTIVE_DECOR,
  REST_FURNITURE,
  REST_SEATS,
  WORLD_H,
  WORLD_W,
  buildWorkstations,
} from './layout'
import { CeoOfficeExtras, GlassWalls, InteriorWalls, Room } from './OfficeShell'
import { Player, type FollowControls } from './Player'
import { SceneEnvironment } from './SceneEnvironment'
import { createBotSim, goalKeyFor, stepBotSim, type BotGoal, type BotSeat, type BotSimState } from './sim'

// Hermes office-interior camera preset (LOCATIONS.office).
const CAMERA_POSITION: [number, number, number] = [0, 20, 24]
const CAMERA_TARGET: [number, number, number] = [0, 0, 0]
const CAMERA_TARGET_REF: [number, number, number] = CAMERA_TARGET

interface SeatAssignment {
  seat: BotSeat
  goal: BotGoal
}

/** Advances every bot's sim one frame toward its assigned seat. */
function SimDriver({
  botsRef,
  simRef,
  seatsRef,
}: {
  botsRef: RefObject<OfficeBot[]>
  simRef: RefObject<Map<string, BotSimState> | null>
  seatsRef: RefObject<Map<string, SeatAssignment>>
}) {
  useFrame((_, delta) => {
    const sims = simRef.current
    const seats = seatsRef.current
    if (!sims || !seats) return
    for (const bot of botsRef.current) {
      const sim = sims.get(bot.id)
      const assignment = seats.get(bot.id)
      if (!sim || !assignment) continue
      const others: { x: number; y: number }[] = []
      for (const other of sims.values()) {
        if (other.id !== sim.id) others.push({ x: other.x, y: other.y })
      }
      stepBotSim(sim, assignment.seat, assignment.goal, delta, others)
    }
  })
  return null
}

export default function BotsOfficeScene({ bots, walkMode }: { bots: OfficeBot[]; walkMode: boolean }) {
  const controlsRef = useRef<ComponentRef<typeof OrbitControls>>(null)
  const ceoId = useMemo(() => bots.find((b) => b.isCeo)?.id ?? null, [bots])
  const workstations = useMemo(
    () => buildWorkstations(bots.map((b) => b.id), ceoId),
    [bots, ceoId],
  )
  const colliders = useMemo(
    () => buildOfficeColliders(workstations, ceoId != null),
    [workstations, ceoId],
  )
  const byId = useMemo(() => new Map(bots.map((b) => [b.id, b])), [bots])

  // Desired seat per bot: desk seat while working (CEO always), else the next
  // beanbag round-robin among resting bots (Hermes AgentsLayer rule).
  const seatByBotId = useMemo(() => {
    const stationByBotId = new Map(workstations.map((w) => [w.agentId, w]))
    const map = new Map<string, SeatAssignment>()
    let restNext = 0
    for (const bot of bots) {
      const goal = goalKeyFor(bot.status, Boolean(bot.isCeo))
      const station = stationByBotId.get(bot.id)
      if (goal === 'desk' && station) {
        map.set(bot.id, {
          seat: { x: station.seatX, y: station.seatY, facing: station.seatFacing },
          goal,
        })
      } else {
        const seat = REST_SEATS[restNext++ % REST_SEATS.length] ?? REST_SEATS[0]!
        map.set(bot.id, { seat: { x: seat.x, y: seat.y, facing: seat.facing }, goal })
      }
    }
    return map
  }, [bots, workstations])

  const botsRef = useRef(bots)
  botsRef.current = bots
  const seatsRef = useRef(seatByBotId)
  seatsRef.current = seatByBotId

  // Sim states persist across status flips (bots walk to new seats); rebuilt
  // only when the roster's id set changes, placing everyone at their seat.
  const simRef = useRef<Map<string, BotSimState> | null>(null)
  const simKeyRef = useRef('')
  const idsKey = bots.map((b) => b.id).join('|')
  if (simRef.current === null || simKeyRef.current !== idsKey) {
    const next = new Map<string, BotSimState>()
    for (const bot of bots) {
      const assignment = seatByBotId.get(bot.id)
      if (assignment) next.set(bot.id, createBotSim(bot.id, assignment.seat, assignment.goal))
    }
    simRef.current = next
    simKeyRef.current = idsKey
  }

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
      <SimDriver botsRef={botsRef} simRef={simRef} seatsRef={seatsRef} />
      <Suspense fallback={null}>
        <Workstations
          workstations={workstations}
          onDeskActivate={(agentId) => byId.get(agentId)?.onSelect()}
        />
        <FurniturePieces pieces={REST_FURNITURE} />
        {ceoId && <FurniturePieces pieces={EXECUTIVE_DECOR} />}
        {bots.map((bot) => (
          <BotAvatar key={bot.id} bot={bot} simRef={simRef} />
        ))}
        {walkMode && (
          <Player
            controlsRef={controlsRef as unknown as RefObject<FollowControls | null>}
            colliders={colliders}
            botsRef={simRef}
          />
        )}
      </Suspense>
      <OrbitControls
        ref={controlsRef}
        makeDefault
        enablePan={!walkMode}
        enableDamping
        dampingFactor={0.08}
        rotateSpeed={0.75}
        panSpeed={0.9}
        zoomSpeed={0.65}
        screenSpacePanning={false}
        zoomToCursor={!walkMode}
        minDistance={walkMode ? 2.2 : 4}
        maxDistance={walkMode ? 11 : 46}
        maxPolarAngle={Math.PI / 2.15}
        target={CAMERA_TARGET_REF}
        onChange={(e) => {
          if (e) clampTarget(e.target as unknown as { target: THREE.Vector3 })
        }}
      />
    </Canvas>
  )
}
