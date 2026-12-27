'use client'

/**
 * A bot's own Agentry mascot as a 3D office character: its silhouette puffed
 * into a body, its face on the front, and two little feet. Same shapes and
 * colour as the flat `BotAvatar`. The caller picks the motion via `animRef`.
 * At rest it breathes, looks around now and then and blinks (sometimes twice);
 * `isActive` (pointer over it) makes it perk up and look out at you. With `mood` it reads at work and sleeps while paused.
 */
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef, type RefObject } from 'react'
import * as THREE from 'three'
import { SVGLoader } from 'three/examples/jsm/loaders/SVGLoader.js'
import type { BotMascotBody, BotMascotFace, BotMascotTexture } from '@/api/types'
import { HUES, type HueName } from '@/ui/brand/palette'
import type { BotMood } from '../BotAvatar'
import { ASLEEP, BODIES, FACES } from '../mascot-shapes'
import type { RigAnim } from './sim'

export interface MascotLook {
  body: BotMascotBody
  face: BotMascotFace
  texture?: BotMascotTexture
  color: HueName
}

export interface AnimRequest {
  clip: RigAnim
}

/** World units per unit of the mascot's 40-unit box (about 1 unit tall). */
const UNIT = 0.028
const DEPTH = 7
const BEVEL = 4.5
/** Gap under the body, where the feet are (world units). */
const HOVER = 0.22

/** The silhouette extruded into a rounded body standing on y = 0; `base` is its lowest point in box units. */
function bodyGeometry(d: string) {
  const path = new SVGLoader().parse(`<svg xmlns="http://www.w3.org/2000/svg"><path d="${d}"/></svg>`).paths[0]!
  const outline = SVGLoader.createShapes(path)[0]!.getPoints(24)
  const base = Math.max(...outline.map((p) => p.y))
  const shape = new THREE.Shape(outline.map((p) => new THREE.Vector2(p.x - 20, base - p.y)))
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: DEPTH,
    bevelThickness: BEVEL,
    bevelSize: 2,
    bevelSegments: 8,
    curveSegments: 24,
  })
  geometry.translate(0, 0, -DEPTH / 2)
  return { geometry, base }
}

const FUR_LAYERS = 12
const FUR_LONG = 3
/** A small picture that repeats over the body, made once for all bots. Kept for the life of the page. */
const surfaces = new Map<string, THREE.CanvasTexture>()
function surface(kind: 'fur' | 'spots' | 'stripes'): THREE.CanvasTexture {
  const made = surfaces.get(kind)
  if (made) return made
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const ctx = canvas.getContext('2d')!
  if (kind === 'fur') {
    // Each hair is a dot; how bright it is says how long it is.
    ctx.fillStyle = '#000'
    ctx.fillRect(0, 0, 128, 128)
    for (let i = 0; i < 420; i++) {
      const tone = 90 + Math.floor(Math.random() * 165)
      ctx.fillStyle = `rgb(${tone},${tone},${tone})`
      ctx.fillRect(Math.random() * 124, Math.random() * 124, 4, 4)
    }
  } else {
    // It multiplies the bot's colour: white leaves it, grey makes it darker.
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, 128, 128)
    ctx.fillStyle = '#8c8c8c'
    if (kind === 'stripes') ctx.fillRect(0, 0, 128, 56)
    else for (const [x, y, r] of [[34, 36, 22], [98, 96, 17]] as const) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill() }
  }
  const texture = new THREE.CanvasTexture(canvas)
  if (kind !== 'fur') texture.colorSpace = THREE.SRGBColorSpace
  // Smaller, blurred copies would leave no hair from far away.
  else { texture.generateMipmaps = false; texture.minFilter = THREE.LinearFilter }
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  // The body's own coordinates are box units (about 36 wide).
  texture.repeat.setScalar(kind === 'fur' ? 1 / 11 : kind === 'stripes' ? 1 / 8 : 1 / 13)
  if (kind === 'stripes') texture.rotation = 0.45
  surfaces.set(kind, texture)
  return texture
}

/** The body a few times over, each a little larger and with fewer hairs, which together look like fur. */
function Fur({ geometry, color }: { geometry: THREE.BufferGeometry; color: string }) {
  const layers = useMemo(() => Array.from({ length: FUR_LAYERS }, (_, i) => {
    const out = geometry.clone()
    const position = out.attributes.position as THREE.BufferAttribute
    const normal = out.attributes.normal as THREE.BufferAttribute
    const far = ((i + 1) / FUR_LAYERS) * FUR_LONG
    // Longer hairs hang down a little.
    for (let v = 0; v < position.count; v++) position.setXYZ(v, position.getX(v) + normal.getX(v) * far, position.getY(v) + normal.getY(v) * far - far * far * 0.1, position.getZ(v) + normal.getZ(v) * far)
    return out
  }), [geometry])
  useEffect(() => () => { for (const layer of layers) layer.dispose() }, [layers])
  const hairs = surface('fur')
  return layers.map((layer, i) => {
    const tip = (i + 1) / FUR_LAYERS
    return (
      <mesh key={i} geometry={layer}>
        <meshStandardMaterial color={new THREE.Color(color).multiplyScalar(0.5 + tip * 0.75)} alphaMap={hairs} alphaTest={0.25 + tip * 0.6} roughness={1} />
      </mesh>
    )
  })
}

/** White strokes on a clear canvas covering [-10, 10] face units. */
function faceTexture(draw: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const ctx = canvas.getContext('2d')!
  ctx.translate(128, 128)
  ctx.scale(12.8, 12.8)
  ctx.fillStyle = ctx.strokeStyle = '#ffffff'
  ctx.lineCap = 'round'
  draw(ctx)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

export function MascotRig({ look, animRef, mood, isCalling = false, isActive = false }: {
  look: MascotLook
  mood?: BotMood | undefined
  animRef: RefObject<AnimRequest>
  /** Hops to get your attention while it is not walking. */
  isCalling?: boolean
  /** The pointer is over it: it perks up and looks straight out. */
  isActive?: boolean
}) {
  const bodyRef = useRef<THREE.Group>(null)
  const faceRef = useRef<THREE.Group>(null)
  const eyesRef = useRef<THREE.Mesh>(null)
  const marksRef = useRef<THREE.Mesh>(null)
  const feetRef = useRef<THREE.Group>(null)
  // Each character moves on its own beat.
  const offset = useRef(Math.random() * 10)
  // 0 at rest, 1 when the pointer is over it; eased so it never snaps.
  const perk = useRef(0)

  const { d, face: [fx, fy, fs] } = BODIES[look.body] ?? BODIES.orb
  const body = useMemo(() => bodyGeometry(d), [d])
  const asleep = mood === 'paused'
  const face = useMemo(() => {
    const { eyes, marks } = asleep ? ASLEEP : FACES[look.face] ?? FACES.friendly!
    return {
      eyes: faceTexture((ctx) => {
        for (const eye of eyes) {
          if (eye.kind === 'open') {
            ctx.beginPath()
            ctx.ellipse(eye.x, eye.y, eye.rx, eye.ry, 0, 0, Math.PI * 2)
            ctx.fill()
          } else {
            ctx.lineWidth = 1.9
            ctx.stroke(new Path2D(eye.d))
          }
        }
      }),
      marks: faceTexture((ctx) => {
        ctx.lineWidth = 1.7
        for (const mark of marks) {
          if (mark.filled) ctx.fill(new Path2D(mark.d))
          else ctx.stroke(new Path2D(mark.d))
        }
      }),
    }
  }, [look.face, asleep])

  useEffect(() => () => body.geometry.dispose(), [body])
  useEffect(() => () => {
    face.eyes.dispose()
    face.marks.dispose()
  }, [face])

  useFrame(({ clock }, delta) => {
    const g = bodyRef.current
    const feet = feetRef.current
    if (!g || !feet) return
    perk.current += ((isActive ? 1 : 0) - perk.current) * Math.min(1, delta * 9)
    const t = clock.elapsedTime + offset.current
    const clip = animRef.current?.clip ?? 'idle'
    const pace = clip === 'run' ? 14 : 9
    const moving = clip === 'walk' || clip === 'run'
    const stride = moving ? Math.sin(t * pace) : 0
    const rest = isCalling ? Math.abs(Math.sin(t * 5)) * 0.22 : Math.sin(t * 2) * 0.015
    g.position.y = HOVER + (moving ? Math.abs(stride) * 0.12 : rest) + perk.current * 0.05
    // Asleep it leans a little; at work it bobs as it types.
    const typing = mood === 'working' && clip === 'sit' ? Math.max(0, Math.sin(t * 7)) * Math.max(0, Math.sin(t * 0.9)) : 0
    g.position.y += typing * 0.05
    g.rotation.z = stride * 0.08 + (asleep && !moving ? 0.12 : 0)
    // A slow breath: the body swells a little and settles, standing on its feet.
    const breath = moving ? 0 : asleep ? Math.sin(t * 1.2) * 0.04 : Math.sin(t * 1.7) * 0.018
    g.scale.set(1 + breath * 0.5 + perk.current * 0.04, 1 + breath + perk.current * 0.06, 1 + breath * 0.5 + perk.current * 0.04)
    feet.visible = clip !== 'sit'
    feet.children.forEach((foot, i) => {
      const swing = i === 0 ? stride : -stride
      foot.position.z = swing * 0.14
      foot.position.y = 0.09 + Math.max(0, swing) * 0.08
    })
    // Its eyes drift about the room, slowly and never in step with another mascot's, and come back to you when active.
    const face = faceRef.current
    if (face) {
      const drift = moving || asleep ? 0 : 1 - perk.current
      if (mood === 'working' && clip === 'sit') {
        // It reads its screen: along the line, then back.
        const line = (t * 0.7) % 1
        face.position.x = (line < 0.8 ? line / 0.8 : (1 - line) / 0.2) * 3 * drift - 1.5 * drift
        face.position.y = -0.8 * drift + perk.current * 0.6
      } else {
        face.position.x = (Math.sin(t * 0.41) * Math.sin(t * 0.93) * 2.2) * drift
        face.position.y = (Math.sin(t * 0.53 + 1.3) * 0.9) * drift + (asleep ? 0 : perk.current * 0.6)
      }
    }
    // Each face has its own small gesture every ten seconds or so: a short move, then a long rest.
    const marks = marksRef.current
    if (marks && !moving && !asleep) {
      const phase = ((t * 0.1) % 1)
      const env = phase < 0.14 ? Math.sin((phase / 0.14) * Math.PI) : 0
      const name = ({ focused: 'thoughtful', sleepy: 'calm', playful: 'wink' } as Record<string, string>)[look.face] ?? look.face
      marks.scale.set(1, 1, 1)
      marks.position.set(0, 0, 0)
      marks.rotation.z = 0
      if (eyesRef.current) eyesRef.current.rotation.z = 0
      if (name === 'friendly') marks.scale.set(1 + env * 0.16, 1 + env * 0.3, 1)
      else if (name === 'calm') { marks.scale.set(1 + env * 0.1, 1 + env * 0.25, 1); marks.position.y = -env * 0.5 }
      else if (name === 'curious') { marks.position.y = env * 0.8; if (eyesRef.current) eyesRef.current.rotation.z = env * 0.09 }
      else if (name === 'wink') marks.rotation.z = env * 0.12
      else if (name === 'surprised') marks.scale.set(1 + env * 0.4, 1 + env * 0.3, 1)
      else if (name === 'thoughtful' && face) { face.position.x += env * 1.4; face.position.y += env * 0.9 }
    }
    // A blink every few seconds; every third one comes twice.
    const cycle = t % 4.3
    const twice = Math.floor(t / 4.3) % 3 === 0 && cycle > 0.3 && cycle < 0.42
    if (eyesRef.current) eyesRef.current.scale.y = asleep ? 1 : cycle < 0.12 || twice ? 0.15 : 1 + perk.current * 0.08
  })

  const color = HUES[look.color]
  const texture = look.texture ?? 'glossy'
  const size = 20 * fs * 1.22
  return (
    <group>
      <group ref={bodyRef}>
        <group scale={UNIT}>
          <mesh geometry={body.geometry} castShadow receiveShadow>
            {texture === 'metal' && <meshPhysicalMaterial color={color} metalness={0.8} roughness={0.2} clearcoat={1} clearcoatRoughness={0.08} emissive={color} emissiveIntensity={0.22} />}
            {(texture === 'clay' || texture === 'plush') && <meshStandardMaterial color={color} roughness={1} />}
            {/* A glossy toy: a clear coat over a soft body, with a little sheen at the grazing edges. */}
            {(texture === 'glossy' || texture === 'spots' || texture === 'stripes') && <meshPhysicalMaterial key={texture} {...(texture === 'glossy' ? {} : { map: surface(texture) })} color={color} roughness={0.5} clearcoat={0.6} clearcoatRoughness={0.28} sheen={0.6} sheenRoughness={0.5} sheenColor="#ffffff" />}
          </mesh>
          {texture === 'plush' && <Fur geometry={body.geometry} color={color} />}
          <group position={[fx - 20, body.base - fy, DEPTH / 2 + BEVEL + (texture === 'plush' ? FUR_LONG + 0.4 : 0.15)]}>
            <group ref={faceRef}>
              <mesh ref={eyesRef}>
                <planeGeometry args={[size, size]} />
                <meshBasicMaterial map={face.eyes} transparent depthWrite={false} toneMapped={false} />
              </mesh>
              <mesh ref={marksRef}>
                <planeGeometry args={[size, size]} />
                <meshBasicMaterial map={face.marks} transparent depthWrite={false} toneMapped={false} />
              </mesh>
            </group>
          </group>
        </group>
      </group>
      <group ref={feetRef}>
        {[-0.18, 0.18].map((x) => (
          <mesh key={x} position={[x, 0.09, 0]} scale={[1, 0.7, 1.35]} castShadow>
            <sphereGeometry args={[0.12, 16, 12]} />
            <meshStandardMaterial color={color} roughness={0.7} />
          </mesh>
        ))}
      </group>
    </group>
  )
}
