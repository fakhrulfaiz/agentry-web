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
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Suspense, useEffect, useMemo, useRef, useState, type ComponentRef, type RefObject } from 'react'
import * as THREE from 'three'
import type { KanbanCard } from '@/api/types'
import { usePrefersReducedMotion } from '@/ui/chat/use-reduced-motion'
import { buildOfficeColliders } from './colliders'
import { BotAvatar, STATUS_COLOR, type OfficeBot } from './BotAvatar'
import type { MapSnapshot } from './office-map'
import { Seasonal, type Season } from './Seasonal'
import { isDragEnd } from './keys'
import { CameraKeys } from './CameraKeys'
import { Decor } from './Decor'
import { BOARD, BOARD_SPOT, standPosition, standSpot, TRAY, TRAY_SPOT } from './decor-layout'
import { deskGroups, planDesks, withoutBot } from './desk-plan'
import { DepartmentAreas } from './DepartmentAreas'
import { CAMERA_FOV, fitCamera, maxCameraDistance } from './camera-fit'
import { useIsDark } from '@/ui/shared/use-is-dark'
import { currentHour, daylightAt } from './daylight'
import { KanbanWall, ReviewTray } from './KanbanWall'
import { cardWalks, type WallColumn } from './kanban-wall'
import { Showroom, type OfficeSite } from './Showroom'
import { Stations, type OfficeStation } from './Stations'
import { DeskScreen } from './DeskScreen'
import { FurniturePieces, Workstations } from './furniture'
import {
  EXECUTIVE_DECOR,
  REST_FURNITURE,
  restSeats,
  CANVAS_W,
  SCALE,
  WORLD_H,
  WORLD_W,
  buildWorkstations,
  frontZ,
  middleZ,
  toWorld,
} from './layout'
import { CeoOfficeExtras, GlassWalls, InteriorWalls, Room } from './OfficeShell'
import { Player, type FollowControls } from './Player'
import { SceneEnvironment } from './SceneEnvironment'
import { rackPosition } from './racks'
import { ServerRoom, type OfficeRack } from './ServerRoom'
import { createBotSim, goalKeyFor, MAX_STROLLERS, sendOnErrand, settleBotSim, stepBotSim, type BotGoal, type BotSeat, type BotSimState } from './sim'

const OPENING = fitCamera(1.7)

/** The key light's shadow reaches this far from the room's middle: its half-diagonal, in steps of 5. */
const shadowReach = (depthWorld: number) => Math.max(30, Math.ceil((Math.hypot(WORLD_W, depthWorld) / 2 + 2) / 5) * 5)

/** Fits the camera to the room on mount and on resize, until the person moves it. */
function CameraFit({ controlsRef, walkMode, depth }: { controlsRef: RefObject<ComponentRef<typeof OrbitControls> | null>; walkMode: boolean; depth: number }) {
  const camera = useThree((s) => s.camera)
  const size = useThree((s) => s.size)
  const fitted = useRef<THREE.Vector3 | null>(null)
  const walkRef = useRef(walkMode)
  useEffect(() => {
    // Leaving walk mode, the view fits the room again.
    if (walkRef.current && !walkMode) fitted.current = null
    walkRef.current = walkMode
  }, [walkMode])
  useEffect(() => {
    const controls = controlsRef.current
    if (!controls) return
    const aspect = size.width / Math.max(size.height, 1)
    controls.maxDistance = walkMode ? 16 : maxCameraDistance(aspect, depth)
    if (walkMode) return
    const moved = fitted.current !== null && camera.position.distanceTo(fitted.current) > 0.01
    if (moved) return
    const { position, target } = fitCamera(aspect, depth)
    camera.position.set(...position)
    controls.target.set(...target)
    controls.update()
    fitted.current = camera.position.clone()
  }, [size.width, size.height, camera, controlsRef, walkMode, depth])
  return null
}

interface SeatAssignment {
  seat: BotSeat
  goal: BotGoal
}

/** Advances every bot's sim one frame toward its assigned seat. */
function SimDriver({
  botsRef,
  simRef,
  seatsRef,
  isMoving,
  mapRef,
  youRef,
  onCardStop,
}: {
  onCardStop(cardId: string, kind: 'take' | 'drop'): void
  /** Off with reduced motion: everyone is simply at their seat. */
  isMoving: boolean
  mapRef: RefObject<MapSnapshot>
  youRef: RefObject<{ x: number; z: number } | null>
  botsRef: RefObject<OfficeBot[]>
  simRef: RefObject<Map<string, BotSimState> | null>
  seatsRef: RefObject<Map<string, SeatAssignment>>
}) {
  const othersRef = useRef<BotSimState[]>([])
  useFrame((_, delta) => {
    const sims = simRef.current
    const seats = seatsRef.current
    if (!sims || !seats) return
    mapRef.current = {
      dots: botsRef.current.flatMap((bot) => {
        const sim = sims.get(bot.id)
        return sim && sim.wait <= 0 ? [{ id: bot.id, x: sim.x, y: sim.y, color: STATUS_COLOR[bot.status] }] : []
      }),
      you: youRef.current ? { x: (youRef.current.x + WORLD_W / 2) / SCALE, y: (youRef.current.z + WORLD_H / 2) / SCALE } : null,
    }
    let strollers = 0
    // Everyone who is in the room, listed once a frame and shared by every bot's step.
    const others = othersRef.current
    others.length = 0
    for (const sim of sims.values()) {
      if (sim.stroll) strollers++
      if (sim.wait <= 0) others.push(sim)
    }
    for (const bot of botsRef.current) {
      const sim = sims.get(bot.id)
      const assignment = seats.get(bot.id)
      if (!sim || !assignment) continue
      if (!isMoving) {
        settleBotSim(sim, assignment.seat, assignment.goal)
        continue
      }
      const canStroll = bot.status === 'available' && !bot.isCeo && strollers < MAX_STROLLERS
      const wasStrolling = sim.stroll !== null
      stepBotSim(sim, assignment.seat, assignment.goal, delta, others, canStroll)
      if (!wasStrolling && sim.stroll) strollers++
      if (sim.arrived) {
        onCardStop(sim.arrived.cardId, sim.arrived.then)
        sim.arrived = undefined
      }
    }
  })
  return null
}

export default function BotsOfficeScene({ depth, bots, departments, walkMode, racks, visit, sites, errand, stations, mapRef, spot, season, cards, wall, reviewCount, onOpenCard, onCardStop, onOpenKanban, onOpenReview }: {
  /** How deep the room is (canvas units): it grows with the desks, servers and sites it holds. */
  depth: number
  bots: OfficeBot[]
  departments: readonly { id: string; name: string; position: number }[]
  walkMode: boolean
  racks: OfficeRack[]
  /** Go to this bot (walk there, or point the camera at it); a new `seq` goes again. */
  visit: { botId: string; seq: number } | null
  sites: OfficeSite[]
  stations: OfficeStation[]
  /** The scene writes where everyone stands here, for the minimap. */
  mapRef: RefObject<MapSnapshot>
  /** Go to this spot (canvas space): walk there, or point the camera at it. */
  spot: { x: number; y: number; seq: number } | null
  season: Season
  /** A bot that just published: it walks to that site's stand. */
  errand: { botId: string; siteId: string; seq: number } | null
  /** The current bots' cards (null until loaded): a card that changes hands sends its bot across the room. */
  cards: readonly KanbanCard[] | null
  /** The wall's columns. */
  wall: readonly WallColumn[]
  /** Cards waiting in Review: the tray's sheets. */
  reviewCount: number
  onOpenCard(cardId: string): void
  /** A bot picked a card up or put it down: the wall changes then. */
  onCardStop(cardId: string, kind: 'take' | 'drop'): void
  onOpenKanban(): void
  onOpenReview(): void
}) {
  const reducedMotion = usePrefersReducedMotion()
  const controlsRef = useRef<ComponentRef<typeof OrbitControls>>(null)
  const ceoId = useMemo(() => bots.find((b) => b.isCeo)?.id ?? null, [bots])
  const groups = useMemo(() => deskGroups(bots.map((b) => ({ id: b.id, departmentId: b.departmentId ?? null })), departments), [bots, departments])
  const workstations = useMemo(() => buildWorkstations(groups, ceoId), [groups, ceoId])
  const areas = useMemo(() => planDesks(withoutBot(groups, ceoId)).areas, [groups, ceoId])
  const [hoveredDeskBot, setHoveredDeskBot] = useState<string | null>(null)
  const colliders = useMemo(
    () => buildOfficeColliders(workstations, ceoId != null, racks.length, sites.length, depth),
    [workstations, ceoId, racks.length, sites.length, depth],
  )
  const places = [
    ...racks.map((rack, i) => ({ ...rack, ...rackPosition(i) })),
    ...sites.map((site, i) => ({ ...site, ...standPosition(i, depth) })),
    ...stations,
    { id: 'kanban-wall', name: 'Kanban', x: BOARD.x, y: 110, onSelect: onOpenKanban },
    { id: 'review-tray', name: 'Review tray', x: TRAY.x, y: TRAY.y, onSelect: onOpenReview },
  ]
  const seats = useMemo(() => restSeats(depth), [depth])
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
        const seat = seats[restNext++ % seats.length] ?? seats[0]!
        map.set(bot.id, { seat: { x: seat.x, y: seat.y, facing: seat.facing }, goal: 'rest' })
      }
    }
    return map
  }, [bots, workstations, seats])

  const botsRef = useRef(bots)
  botsRef.current = bots
  const seatsRef = useRef(seatByBotId)
  seatsRef.current = seatByBotId

  // Sim states persist across status flips and roster changes (bots walk to
  // new seats); newcomers come in through the entrance one after another.
  const simRef = useRef<Map<string, BotSimState> | null>(null)
  // Who holds a running card, for bots that arrive after the cards were read.
  const runningRef = useRef(new Set<string>())
  const simKeyRef = useRef('')
  const idsKey = bots.map((b) => b.id).join('|')
  if (simRef.current === null || simKeyRef.current !== idsKey) {
    const next = new Map<string, BotSimState>()
    let entering = 0
    for (const bot of bots) {
      const assignment = seatByBotId.get(bot.id)
      if (!assignment) continue
      const enterAfter = reducedMotion || bot.isCeo ? undefined : entering * 0.7
      const known = simRef.current?.get(bot.id)
      if (!known && enterAfter !== undefined) entering++
      next.set(bot.id, known ?? createBotSim(bot.id, assignment.seat, assignment.goal, enterAfter, runningRef.current.has(bot.id), depth))
    }
    simRef.current = next
    simKeyRef.current = idsKey
  }

  // A card that changes hands sends its bot to the wall or the tray. The first look, and reduced motion, just
  // put cards in hands: a bot holds a card while one of its own is running.
  const lastCards = useRef<readonly KanbanCard[] | null>(null)
  useEffect(() => {
    if (cards === null) return
    const before = lastCards.current
    lastCards.current = cards
    runningRef.current = new Set(cards.filter((c) => c.status === 'running' && c.assignee !== null).map((c) => c.assignee!))
    const sims = simRef.current
    if (!sims) return
    if (before === null || reducedMotion) {
      for (const sim of sims.values()) sim.isCarrying = runningRef.current.has(sim.id)
      return
    }
    for (const walk of cardWalks(before, cards)) {
      const sim = sims.get(walk.botId)
      if (!sim) continue
      if (walk.kind === 'take') sendOnErrand(sim, BOARD_SPOT, 1.2, { then: 'take', cardId: walk.cardId })
      else sendOnErrand(sim, walk.kind === 'review' ? TRAY_SPOT : BOARD_SPOT, 1.2, { then: 'drop', cardId: walk.cardId })
    }
  }, [cards, reducedMotion])

  const depthRef = useRef(depth)
  depthRef.current = depth
  const sitesRef = useRef(sites)
  sitesRef.current = sites
  useEffect(() => {
    const sim = errand && simRef.current?.get(errand.botId)
    const index = errand ? sitesRef.current.findIndex((site) => site.id === errand.siteId) : -1
    if (!sim || index < 0) return
    // In front of the stand, facing it.
    sendOnErrand(sim, standSpot(index, depthRef.current))
  }, [errand])

  const clampTarget = (controls: { target: THREE.Vector3 }) => {
    const t = controls.target
    const x = THREE.MathUtils.clamp(t.x, -WORLD_W / 2, WORLD_W / 2)
    const y = THREE.MathUtils.clamp(t.y, 0, 6)
    const z = THREE.MathUtils.clamp(t.z, -WORLD_H / 2, frontZ(depthRef.current))
    if (x !== t.x || y !== t.y || z !== t.z) t.set(x, y, z)
  }

  // The light follows the clock; reread every 10 minutes.
  const [hour, setHour] = useState(() => currentHour())
  useEffect(() => {
    const timer = setInterval(() => setHour(currentHour()), 600_000)
    return () => clearInterval(timer)
  }, [])
  const isDark = useIsDark()
  const light = useMemo(() => daylightAt(hour, isDark), [hour, isDark])
  // Click the floor in walk mode to walk there.
  const [goto, setGoto] = useState<{ x: number; y: number; seq: number } | null>(null)
  const youRef = useRef<{ x: number; z: number } | null>(null)
  const walkingRef = useRef(walkMode)
  walkingRef.current = walkMode
  useEffect(() => {
    if (spot && walkingRef.current) setGoto(spot)
  }, [spot])

  return (
    <Canvas
      shadows="percentage"
      dpr={[1, 2]}
      camera={{ position: OPENING.position, fov: CAMERA_FOV, near: 1, far: 1000 }}
      gl={{
        antialias: true,
        toneMapping: THREE.NeutralToneMapping,
        toneMappingExposure: 1,
      }}
      style={{ width: '100%', height: '100%' }}
    >
      {/* Keyed by the light level: the reflections are baked once, so a new level rebuilds them. */}
      <SceneEnvironment key={`${light.level}-${isDark}`} palette={light.palette} sun={light.sun} fog={light.fog} shadowHalfExtent={shadowReach(depth * SCALE)} centerZ={middleZ(depth)} />
      <Room palette={light.palette} depth={depth} />
      <DepartmentAreas areas={areas} palette={light.palette} />
      <ServerRoom racks={racks} />
      <KanbanWall columns={wall} onOpenCard={onOpenCard} onOpenPanel={onOpenKanban} />
      <ReviewTray count={reviewCount} onSelect={onOpenReview} />
      <Showroom sites={sites} depth={depth} />
      <Stations stations={stations} />
      <Suspense fallback={null}>
        <Decor team={bots} depth={depth} />
      </Suspense>
      <InteriorWalls palette={light.palette} depth={depth} />
      {ceoId && (
        <>
          <GlassWalls palette={light.palette} />
          <CeoOfficeExtras palette={light.palette} />
        </>
      )}
      <CameraFit controlsRef={controlsRef} walkMode={walkMode} depth={depth} />
      <CameraKeys depth={depth} controlsRef={controlsRef} walkMode={walkMode} visit={visit} focus={spot} botsRef={simRef} />
      <Seasonal season={season} />
      {walkMode && (
        <mesh
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0, 0.02, middleZ(depth)]}
          onClick={(e) => {
            if (isDragEnd(e)) return
            // Only when the floor itself is what was clicked.
            if (e.intersections[0]?.object !== e.object) return
            const x = (e.point.x + WORLD_W / 2) / SCALE
            const y = (e.point.z + WORLD_H / 2) / SCALE
            setGoto((last) => ({ x: Math.min(CANVAS_W - 40, Math.max(40, x)), y: Math.min(depth - 60, Math.max(60, y)), seq: (last?.seq ?? 0) + 1 }))
          }}
        >
          <planeGeometry args={[WORLD_W, depth * SCALE]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      )}
      <SimDriver onCardStop={onCardStop} botsRef={botsRef} simRef={simRef} seatsRef={seatsRef} isMoving={!reducedMotion} mapRef={mapRef} youRef={youRef} />
      <Suspense fallback={null}>
        <Workstations
          workstations={workstations}
          onDeskActivate={(agentId) => byId.get(agentId)?.onSelect()}
          onDeskHover={setHoveredDeskBot}
        />
        <FurniturePieces pieces={REST_FURNITURE} />
        {ceoId && <FurniturePieces pieces={EXECUTIVE_DECOR} />}
        {bots.map((bot) => (
          <BotAvatar key={bot.id} bot={bot} simRef={simRef} isDeskHovered={hoveredDeskBot === bot.id} />
        ))}
        {workstations.map((station) => {
          const bot = byId.get(station.agentId)
          if (!bot?.screen) return null
          const [x, , z] = toWorld(station.seatX, station.seatY)
          return (
            <DeskScreen
              key={station.id}
              screen={bot.screen}
              position={[x + 1.65, 1.35, z]}
              onOpen={() => bot.onWatch?.()}
            />
          )
        })}
        {walkMode && (
          <Player
            controlsRef={controlsRef as unknown as RefObject<FollowControls | null>}
            colliders={colliders}
            depth={depth}
            botsRef={simRef}
            people={bots}
            places={places}
            visit={visit}
            goto={goto}
            youRef={youRef}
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
        maxPolarAngle={Math.PI / 2.15}
        target={OPENING.target}
        onChange={(e) => {
          if (e) clampTarget(e.target as unknown as { target: THREE.Vector3 })
        }}
      />
    </Canvas>
  )
}
