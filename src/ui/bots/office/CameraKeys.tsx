'use client'

/**
 * The office camera from the keyboard, so no mouse is needed: arrows turn and
 * tilt, + and − zoom. When you are not walking, WASD slides the view.
 */
import { OrbitControls } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef, type ComponentRef, type RefObject } from 'react'
import * as THREE from 'three'
import { isTypingTarget } from './keys'
import { frontZ, toWorld, WORLD_H, WORLD_W } from './layout'
import type { BotSimState } from './sim'

const TURN = 1.8
const TILT = 1.1
const ZOOM = 1.4
const PAN = 12
const MAX_POLAR = Math.PI / 2.15
const CAMERA_CODES = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Equal', 'Minus', 'NumpadAdd', 'NumpadSubtract', 'KeyW', 'KeyA', 'KeyS', 'KeyD'])

/** The part of OrbitControls the keys drive. */
type Controls = Pick<ComponentRef<typeof OrbitControls>, 'target' | 'enabled' | 'update' | 'maxDistance'>

export function CameraKeys({ depth, controlsRef, walkMode, visit, focus, botsRef }: {
  /** The room's depth, canvas units. */
  depth: number
  controlsRef: RefObject<Controls | null>
  walkMode: boolean
  /** When not walking, the view moves to this bot. */
  visit: { botId: string; seq: number } | null
  /** When not walking, the view moves to this spot (canvas space). */
  focus: { x: number; y: number; seq: number } | null
  botsRef: RefObject<Map<string, BotSimState> | null>
}) {
  const camera = useThree((s) => s.camera)
  const keysRef = useRef(new Set<string>())

  useEffect(() => {
    const keys = keysRef.current
    const down = (e: KeyboardEvent) => {
      if (!CAMERA_CODES.has(e.code) || isTypingTarget(e.target) || e.metaKey || e.ctrlKey || e.altKey) return
      keys.add(e.code)
      if (e.code.startsWith('Arrow')) e.preventDefault()
    }
    const up = (e: KeyboardEvent) => keys.delete(e.code)
    const clear = () => keys.clear()
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', clear)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', clear)
      keys.clear()
    }
  }, [])

  const walkRef = useRef(walkMode)
  walkRef.current = walkMode
  useEffect(() => {
    const controls = controlsRef.current
    const bot = visit && botsRef.current?.get(visit.botId)
    if (!controls || !bot || walkRef.current) return
    const [x, , z] = toWorld(bot.x, bot.y)
    const offset = camera.position.clone().sub(controls.target).setLength(14)
    controls.target.set(x, 0, z)
    camera.position.copy(controls.target).add(offset)
    controls.update()
  }, [visit, botsRef, controlsRef, camera])

  useEffect(() => {
    const controls = controlsRef.current
    if (!controls || !focus || walkRef.current) return
    const [x, , z] = toWorld(focus.x, focus.y)
    const offset = camera.position.clone().sub(controls.target)
    controls.target.set(x, 0, z)
    camera.position.copy(controls.target).add(offset)
    controls.update()
  }, [focus, controlsRef, camera])

  useFrame((_, delta) => {
    const controls = controlsRef.current
    const keys = keysRef.current
    if (!controls || !controls.enabled || keys.size === 0) return
    const dt = Math.min(delta, 0.05)
    const axis = (plus: string, minus: string) => (keys.has(plus) ? 1 : 0) - (keys.has(minus) ? 1 : 0)
    const target = controls.target

    const orbit = new THREE.Spherical().setFromVector3(camera.position.clone().sub(target))
    // The camera orbits the point it looks at, so to look left it swings right.
    orbit.theta += axis('ArrowLeft', 'ArrowRight') * TURN * dt
    orbit.phi = THREE.MathUtils.clamp(orbit.phi + axis('ArrowDown', 'ArrowUp') * TILT * dt, 0.15, MAX_POLAR)
    const closer = axis('Equal', 'Minus') + axis('NumpadAdd', 'NumpadSubtract')
    orbit.radius = THREE.MathUtils.clamp(orbit.radius * Math.exp(-closer * ZOOM * dt), walkMode ? 2.2 : 4, controls.maxDistance)
    camera.position.setFromSpherical(orbit).add(target)

    if (!walkMode) {
      const forward = target.clone().sub(camera.position).setY(0).normalize()
      const side = new THREE.Vector3(-forward.z, 0, forward.x)
      const move = forward.multiplyScalar(axis('KeyW', 'KeyS')).add(side.multiplyScalar(axis('KeyD', 'KeyA')))
      move.multiplyScalar(PAN * dt)
      // Keep the point looked at inside the room.
      move.x = THREE.MathUtils.clamp(target.x + move.x, -WORLD_W / 2, WORLD_W / 2) - target.x
      move.z = THREE.MathUtils.clamp(target.z + move.z, -WORLD_H / 2, frontZ(depth)) - target.z
      target.add(move)
      camera.position.add(move)
    }
    controls.update()
  })
  return null
}
