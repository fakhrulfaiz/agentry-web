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
import { useEffect, useRef, type RefObject } from 'react'
import type { Group } from 'three'
import { PERSON_RADIUS, resolveStaticColliders, type StaticCollider } from './colliders'
import { HumanRig, type AnimRequest } from './HumanRig'
import { WORLD_H, WORLD_W, toWorld } from './layout'
import type { BotSimState } from './sim'

/**
 * Where walk mode drops the avatar: just inside the HQ's south doorway,
 * deep enough that the chase camera behind it (z + CAMERA_BEHIND) stays
 * inside the south wall instead of clipping through it.
 */
export const PLAYER_SPAWN: [number, number] = [0, WORLD_H / 2 - 4.5]
/** The chase camera looks at the avatar's chest, not its feet. */
export const PLAYER_LOOK_Y = 1.15
/** Initial chase-camera offset behind the avatar when walk mode engages. */
const CAMERA_BEHIND = 3.2
const CAMERA_HEIGHT = 2.6

const WALK_SPEED = 2.1
const RUN_SPEED = 4.6
const TURN_RATE = 14
const ROOM_HALF_W = WORLD_W / 2 - 0.45
const ROOM_HALF_D = WORLD_H / 2 - 0.45

function isEditableTarget(t: EventTarget | null): boolean {
  return (
    t instanceof HTMLElement &&
    (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)
  )
}

/** The subset of OrbitControls the follow-camera needs. */
export interface FollowControls {
  target: { x: number; y: number; z: number; set: (x: number, y: number, z: number) => void }
  enabled: boolean
}

export function Player({
  controlsRef,
  colliders,
  botsRef,
  label = 'You',
}: {
  controlsRef: RefObject<FollowControls | null>
  colliders: StaticCollider[]
  botsRef: RefObject<Map<string, BotSimState> | null>
  label?: string
}) {
  const camera = useThree((s) => s.camera)
  const groupRef = useRef<Group>(null)
  const animRef = useRef<AnimRequest>({ clip: 'idle' })
  const collidersRef = useRef(colliders)
  collidersRef.current = colliders
  const botsRefLocal = botsRef

  const stateRef = useRef({
    x: PLAYER_SPAWN[0],
    z: PLAYER_SPAWN[1],
    facing: Math.PI, // face north into the office
  })

  // Snapped on the first frame with live controls (see chase block below):
  // on mount the controls ref/target may not be ready yet, and translating
  // from a stale target would fling the camera outside the room.
  const snappedRef = useRef(false)

  const keysRef = useRef(new Set<string>())
  useEffect(() => {
    const keys = keysRef.current
    const down = (e: KeyboardEvent): void => {
      if (isEditableTarget(e.target) || e.metaKey || e.ctrlKey) return
      keys.add(e.code)
      if (e.code.startsWith('Arrow')) e.preventDefault()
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
      (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) -
      (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0)
    const ix =
      (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) -
      (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0)
    const running = keys.has('ShiftLeft') || keys.has('ShiftRight')
    let moving = false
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
    resolveStaticColliders(collidersRef.current, p)
    const bots = botsRefLocal.current
    if (bots) {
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
    p.z = Math.min(ROOM_HALF_D, Math.max(-ROOM_HALF_D, p.z))
    s.x = p.x
    s.z = p.z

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
    animRef.current.clip = moving ? (running ? 'run' : 'walk') : 'idle'
  })

  return (
    <group ref={groupRef} position={[PLAYER_SPAWN[0], 0, PLAYER_SPAWN[1]]} rotation={[0, Math.PI, 0]}>
      <HumanRig tint="#f4b41f" animRef={animRef} />
      {/* No distanceFactor: the chase camera sits ~3m away, where a
          distance-scaled label would balloon to fill the screen. */}
      <Html center position={[0, 2.1, 0]} style={{ pointerEvents: 'none' }}>
        <div style={{ fontSize: 11, fontFamily: 'Inter, sans-serif', color: '#f4b41f', background: 'rgba(8,12,20,0.85)', padding: '2px 7px', borderRadius: 6, whiteSpace: 'nowrap' }}>
          {label}
        </div>
      </Html>
    </group>
  )
}
