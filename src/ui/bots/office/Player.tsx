'use client'

/**
 * The user's own walkable avatar, ported from Hermes desktop (MIT,
 * github.com/fathah/hermes-desktop, office3d/objects/Player.tsx): WASD/arrows
 * move camera-relative, Shift runs, and the orbit camera chases the avatar
 * (its target glued to the player's chest) so the mouse still orbits/zooms.
 * Adapted to the office interior only: spawn inside the south door, collide
 * with office walls/furniture and push around bots.
 */
import { Html } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef, useState, type RefObject } from 'react'
import type { Group } from 'three'
import { PERSON_RADIUS, resolveStaticColliders, type StaticCollider } from './colliders'
import { SCALE, WORLD_H, WORLD_W, frontZ, toWorld } from './layout'
import { isTypingTarget } from './keys'
import { officeRoute, visitRoute } from './routing'
import { MASCOT_SCALE } from './BotAvatar'
import { MascotRig, type AnimRequest, type MascotLook } from './MascotRig'
import type { BotSimState } from './sim'

/**
 * Where walk mode drops the avatar: just inside the HQ's south doorway,
 * deep enough that the chase camera behind it (z + CAMERA_BEHIND) stays
 * inside the south wall instead of clipping through it.
 */
const PLAYER_LOOK: MascotLook = { body: 'tile', face: 'friendly', color: 'amber' }

/** How close (world units) you must stand to talk to a bot; wide enough to reach across a desk. */
const TALK_REACH = 1.9

export const PLAYER_SPAWN: [number, number] = [toWorld(830, 480)[0], toWorld(830, 480)[2]]
/** The chase camera looks a little above the avatar's head, so the avatar sits low in the view and the room shows ahead. */
export const PLAYER_LOOK_Y = 2.6
/** Initial chase-camera offset behind the avatar when walk mode engages: far and low, looking towards the horizon. */
const CAMERA_BEHIND = 12.5
const CAMERA_HEIGHT = 4

const WALK_SPEED = 2.1
const RUN_SPEED = 4.6
const TURN_RATE = 14
const ROOM_HALF_W = WORLD_W / 2 - 0.45
const ROOM_NORTH = -WORLD_H / 2 + 0.45


/** The subset of OrbitControls the follow-camera needs. */
export interface FollowControls {
  target: { x: number; y: number; z: number; set: (x: number, y: number, z: number) => void }
  enabled: boolean
}

export function Player({
  controlsRef,
  colliders,
  botsRef,
  people,
  places,
  visit,
  goto,
  youRef,
  depth,
  label = 'You',
}: {
  /** The room's depth, canvas units. */
  depth: number
  /** Fixed things you can use with E, in canvas space (the server racks). */
  places: ReadonlyArray<{ id: string; name: string; x: number; y: number; onSelect(): void }>
  /** Walk to this bot; a new `seq` starts a new walk. */
  visit: { botId: string; seq: number } | null
  /** Walk to this spot (canvas space); a new `seq` starts a new walk. */
  goto: { x: number; y: number; seq: number } | null
  /** Filled with where you stand (world units), for the minimap. */
  youRef?: RefObject<{ x: number; z: number } | null>
  /** Who can be talked to: standing next to one offers E (chat) and, with a desktop, V (watch). */
  people: ReadonlyArray<{ id: string; name: string; onSelect(): void; screen?: unknown; onWatch?(): void }>
  controlsRef: RefObject<FollowControls | null>
  colliders: StaticCollider[]
  botsRef: RefObject<Map<string, BotSimState> | null>
  label?: string
}) {
  const camera = useThree((s) => s.camera)
  const groupRef = useRef<Group>(null)
  const animRef = useRef<AnimRequest>({ clip: 'idle' })
  const depthRef = useRef(depth)
  depthRef.current = depth
  const collidersRef = useRef(colliders)
  collidersRef.current = colliders
  const botsRefLocal = botsRef

  const stateRef = useRef({
    x: PLAYER_SPAWN[0],
    z: PLAYER_SPAWN[1],
    facing: Math.PI, // face north into the office
  })

  useEffect(() => {
    if (youRef) youRef.current = stateRef.current
    return () => {
      if (youRef) youRef.current = null
    }
  }, [youRef])

  // Snapped on the first frame with live controls (see chase block below):
  // on mount the controls ref/target may not be ready yet, and translating
  // from a stale target would fling the camera outside the room.
  const snappedRef = useRef(false)

  const [nearbyId, setNearbyId] = useState<string | null>(null)
  const nearbyPlace = places.find((p) => p.id === nearbyId)
  const nearby = people.find((p) => p.id === nearbyId)
    ?? (nearbyPlace && { ...nearbyPlace, screen: undefined, onWatch: undefined })
  const pathRef = useRef<Array<[number, number]>>([])
  const placesRef = useRef(places)
  placesRef.current = places
  useEffect(() => {
    const bot = visit && botsRef.current?.get(visit.botId)
    if (!bot) return
    const s = stateRef.current
    const from = { x: (s.x + WORLD_W / 2) / SCALE, y: (s.z + WORLD_H / 2) / SCALE }
    pathRef.current = visitRoute(from, bot).map((p) => {
      const [x, , z] = toWorld(p.x, p.y)
      return [x, z]
    })
  }, [visit, botsRef])
  useEffect(() => {
    if (!goto) return
    const s = stateRef.current
    const from = { x: (s.x + WORLD_W / 2) / SCALE, y: (s.z + WORLD_H / 2) / SCALE }
    pathRef.current = officeRoute(from, goto).map((p) => {
      const [x, , z] = toWorld(p.x, p.y)
      return [x, z]
    })
  }, [goto])
  const nearbyRef = useRef(nearby)
  nearbyRef.current = nearby

  const keysRef = useRef(new Set<string>())
  useEffect(() => {
    const keys = keysRef.current
    const down = (e: KeyboardEvent): void => {
      if (isTypingTarget(e.target) || e.metaKey || e.ctrlKey) return
      keys.add(e.code)
      if (e.code === 'KeyE' && !e.repeat && nearbyRef.current) {
        // The chat box takes focus at once; the E must not land in it.
        e.preventDefault()
        nearbyRef.current.onSelect()
      }
      if (e.code === 'KeyV' && !e.repeat && nearbyRef.current?.screen) nearbyRef.current.onWatch?.()
    }
    const up = (e: KeyboardEvent): void => {
      keys.delete(e.code)
    }
    const clear = (): void => {
      keys.clear()
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', clear)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', clear)
      keys.clear()
      document.body.style.cursor = 'auto'
    }
  }, [])

  useFrame((_, delta) => {
    const g = groupRef.current
    if (!g) return
    const s = stateRef.current
    const step = Math.min(delta, 0.05)
    const keys = keysRef.current
    const controls = controlsRef.current

    // ── Input → camera-relative move vector ─────────────────────────────
    const iz =
      (keys.has('KeyW') ? 1 : 0) -
      (keys.has('KeyS') ? 1 : 0)
    const ix =
      (keys.has('KeyD') ? 1 : 0) -
      (keys.has('KeyA') ? 1 : 0)
    const running = keys.has('ShiftLeft') || keys.has('ShiftRight')
    let moving = false
    // Any step of your own takes over from the walk to a bot.
    if (ix !== 0 || iz !== 0) pathRef.current = []
    const next = pathRef.current[0]
    if (next) {
      const dx = next[0] - s.x
      const dz = next[1] - s.z
      const away = Math.hypot(dx, dz)
      const stride = Math.min(away, RUN_SPEED * step)
      if (away > 0) {
        s.x += (dx / away) * stride
        s.z += (dz / away) * stride
        s.facing = Math.atan2(dx, dz)
        moving = true
      }
      if (away - stride < 0.05) pathRef.current.shift()
    }
    if (ix !== 0 || iz !== 0) {
      const lookX = controls ? controls.target.x : s.x
      const lookZ = controls ? controls.target.z : s.z
      let fx = lookX - camera.position.x
      let fz = lookZ - camera.position.z
      const fl = Math.hypot(fx, fz) || 1
      fx /= fl
      fz /= fl
      let mx = fx * iz + -fz * ix
      let mz = fz * iz + fx * ix
      const ml = Math.hypot(mx, mz) || 1
      mx /= ml
      mz /= ml
      const speed = running ? RUN_SPEED : WALK_SPEED
      s.x += mx * speed * step
      s.z += mz * speed * step
      const target = Math.atan2(mx, mz)
      let diff = target - s.facing
      while (diff > Math.PI) diff -= Math.PI * 2
      while (diff < -Math.PI) diff += Math.PI * 2
      s.facing += diff * Math.min(1, TURN_RATE * step)
      moving = true
    }

    // ── Collision: office statics, then push around people ──────────────
    const p = { x: s.x, z: s.z }
    // The walk to a bot goes through the doorways, so it needs no collisions.
    if (!next) resolveStaticColliders(collidersRef.current, p)
    const bots = botsRefLocal.current
    if (bots && !next) {
      for (const sim of bots.values()) {
        const [bx, , bz] = toWorld(sim.x, sim.y)
        const dx = p.x - bx
        const dz = p.z - bz
        const rsum = PERSON_RADIUS * 2
        const d2 = dx * dx + dz * dz
        if (d2 >= rsum * rsum || d2 < 1e-8) continue
        const d = Math.sqrt(d2)
        p.x = bx + (dx / d) * rsum
        p.z = bz + (dz / d) * rsum
      }
    }
    // Interior-only world: stay inside the room shell.
    p.x = Math.min(ROOM_HALF_W, Math.max(-ROOM_HALF_W, p.x))
    p.z = Math.min(frontZ(depthRef.current) - 0.45, Math.max(ROOM_NORTH, p.z))
    s.x = p.x
    s.z = p.z

    let closest: string | null = null
    let reach = TALK_REACH
    for (const sim of bots?.values() ?? []) {
      if (sim.wait > 0) continue
      const [bx, , bz] = toWorld(sim.x, sim.y)
      const away = Math.hypot(s.x - bx, s.z - bz)
      if (away < reach) {
        reach = away
        closest = sim.id
      }
    }
    for (const place of placesRef.current) {
      const [px, , pz] = toWorld(place.x, place.y)
      const away = Math.hypot(s.x - px, s.z - pz)
      if (away < reach) {
        reach = away
        closest = place.id
      }
    }
    if (closest !== nearbyId) setNearbyId(closest)

    // ── Chase camera: snap behind the avatar once, then translate ───────
    if (controls && controls.enabled) {
      const t = controls.target
      if (!snappedRef.current) {
        snappedRef.current = true
        camera.position.set(s.x, CAMERA_HEIGHT, s.z + CAMERA_BEHIND)
        t.set(s.x, PLAYER_LOOK_Y, s.z)
      } else {
        const dx = s.x - t.x
        const dy = PLAYER_LOOK_Y - t.y
        const dz = s.z - t.z
        camera.position.x += dx
        camera.position.y += dy
        camera.position.z += dz
        t.set(s.x, PLAYER_LOOK_Y, s.z)
      }
    }

    g.position.set(s.x, 0, s.z)
    g.rotation.y = s.facing
    animRef.current.clip = moving ? (running || next ? 'run' : 'walk') : 'idle'
  })

  return (
    <group ref={groupRef} position={[PLAYER_SPAWN[0], 0, PLAYER_SPAWN[1]]} rotation={[0, Math.PI, 0]}>
      <group scale={MASCOT_SCALE}>
        <MascotRig look={PLAYER_LOOK} animRef={animRef} />
      </group>
      {/* No distanceFactor: the chase camera sits ~3m away, where a
          distance-scaled label would balloon to fill the screen. */}
      <Html center position={[0, 2, 0]} style={{ pointerEvents: 'none' }}>
        <div style={{ fontSize: 11, fontFamily: 'Inter, sans-serif', color: '#ffd666', background: 'rgba(8,12,20,0.85)', padding: '2px 7px', borderRadius: 6, whiteSpace: 'nowrap' }}>
          {label}
        </div>
      </Html>
      {nearby && (
        <Html center position={[0, 2.5, 0]} style={{ pointerEvents: 'none' }}>
          <div role="status" style={{ fontSize: 12, fontFamily: 'Inter, sans-serif', color: 'var(--color-text-primary)', background: 'var(--color-background-surface)', padding: '4px 10px', borderRadius: 8, whiteSpace: 'nowrap', border: '1px solid var(--color-border)' }}>
            <b>E</b> · {nearbyPlace ? 'Open' : 'Chat with'} {nearby.name}
            {Boolean(nearby.screen) && <> &nbsp; <b>V</b> · Computer</>}
          </div>
        </Html>
      )}
    </group>
  )
}
