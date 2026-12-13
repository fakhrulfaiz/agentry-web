'use client'

/**
 * GLB furniture rendering, ported from Hermes desktop (MIT,
 * github.com/fathah/hermes-desktop, office3d/objects/furniture.tsx).
 * Models live in public/office/ (see NOTICE.txt there). Bots are our own
 * shapes seated at these workstations; desks are clickable like Hermes'
 * interior-mode interactables.
 */
import { useGLTF } from '@react-three/drei'
import { memo, useMemo, useState } from 'react'
import * as THREE from 'three'
import { useIsDark } from '@/ui/shared/use-is-dark'
import { SCALE, toWorld, type FurniturePlacement, type FurnitureType, type Workstation } from './layout'

interface FurnitureDef {
  url: string
  scale: [number, number, number]
  tint: string | null
  footprint: [number, number]
  castShadow: boolean
  /** World-units lifted off the floor (e.g. a monitor resting on a desk). */
  yOffset?: number
  origin?: 'corner' | 'center'
  /** Unscaled GLB-local X/Z point that should land on the placement coordinate. */
  placementAnchor?: [number, number]
}

// Per-type GLB + transform metadata (Hermes values, models served same-origin).
const FURNITURE_DEFS: Record<FurnitureType, FurnitureDef> = {
  desk: {
    url: '/office/desk.glb',
    scale: [1.5, 1.5, 1.5],
    tint: '#8b5e32',
    footprint: [100, 55],
    castShadow: true,
  },
  // The CEO's executive desk (ceo_desk.glb). Keeps its own material (tint null).
  executiveDesk: {
    url: '/office/ceo_desk.glb',
    scale: [0.85, 0.85, 0.85],
    tint: null,
    footprint: [120, 65],
    castShadow: true,
    origin: 'center',
  },
  chair: {
    url: '/office/chairDesk.glb',
    scale: [1.2, 1.2, 1.2],
    tint: '#19398d',
    footprint: [24, 24],
    castShadow: true,
  },
  couch: {
    url: '/office/loungeSofa.glb',
    scale: [1.8, 1.8, 1.8],
    tint: '#6a8dd8',
    footprint: [100, 40],
    castShadow: true,
  },
  // Upholstered guest armchair (sofa_chair.glb), origin at footprint centre.
  sofaChair: {
    url: '/office/sofa_chair.glb',
    scale: [0.9, 0.9, 0.9],
    tint: '#4a5568',
    footprint: [40, 40],
    castShadow: true,
    origin: 'center',
  },
  beanbag: {
    url: '/office/loungeDesignChair.glb',
    scale: [1.5, 1.5, 1.5],
    tint: '#5a4870',
    footprint: [60, 60],
    castShadow: true,
    placementAnchor: [0.25, 0.05],
  },
  plant: {
    url: '/office/pottedPlant.glb',
    scale: [1.2, 1.8, 1.2],
    tint: null,
    footprint: [24, 24],
    castShadow: false,
  },
  // Decorative white planter (white_pot.glb), scaled to ~1 world-unit tall.
  whitePot: {
    url: '/office/white_pot.glb',
    scale: [0.3, 0.3, 0.3],
    tint: null,
    footprint: [30, 30],
    castShadow: true,
  },
  // Desk monitor (computerScreen.glb), lifted onto the desk surface.
  computer: {
    url: '/office/computerScreen.glb',
    scale: [1.1, 1.1, 1.1],
    tint: '#363c58',
    footprint: [30, 20],
    castShadow: true,
    yOffset: 0.61,
  },
  pantry: {
    url: '/office/pantry.glb',
    scale: [0.00013, 0.00013, 0.00013],
    tint: null,
    footprint: [120, 80],
    castShadow: true,
    yOffset: 0.007,
    placementAnchor: [-122984.47, -41638.51],
  },
}

/**
 * Clone a loaded GLB scene and rebuild every material as a lit PBR material
 * (many source GLBs ship KHR_materials_unlit, which ignores scene lighting).
 * `tint` lerps the base colour 80% toward it; `null` keeps original colours.
 */
function tintedClone(
  scene: THREE.Object3D,
  tint: string | null,
  castShadow: boolean,
): THREE.Object3D {
  const tintColor = tint ? new THREE.Color(tint) : null
  const template = scene.clone(true)
  template.traverse((child) => {
    const mesh = child as THREE.Mesh
    if (!mesh.isMesh) return
    mesh.castShadow = castShadow
    mesh.receiveShadow = true
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    const nextMats = mats.map((material) => {
      const src = material as THREE.Material & {
        color?: THREE.Color
        map?: THREE.Texture | null
        vertexColors?: boolean
      }
      const lit = new THREE.MeshStandardMaterial({
        color: src.color ? src.color.clone() : new THREE.Color('#ffffff'),
        map: src.map ?? null,
        vertexColors: src.vertexColors ?? false,
        transparent: src.transparent ?? false,
        opacity: src.opacity ?? 1,
        alphaTest: src.alphaTest ?? 0,
        side: src.side ?? THREE.FrontSide,
        roughness: 0.72,
        metalness: 0.0,
        envMapIntensity: 0.85,
      })
      if (tintColor) lit.color.lerp(tintColor, 0.8)
      return lit
    })
    mesh.material = Array.isArray(mesh.material) ? nextMats : nextMats[0]
  })
  return template
}

/**
 * Render one GLB furniture item placed by canvas (x, y) top-left and rotated
 * around its footprint centre.
 */
function GlbItem({
  type,
  x,
  y,
  facingDeg,
  tint,
  scaleMultiplier = 1,
  yOffset,
}: {
  type: FurnitureType
  x: number
  y: number
  facingDeg: number
  tint?: string | null
  /** Uniformly scales the model up (e.g. the larger executive desk). */
  scaleMultiplier?: number
  /** Override the default vertical lift off the floor. */
  yOffset?: number
}) {
  const def = FURNITURE_DEFS[type]
  // Draco (CDN) and Meshopt (WASM) decoders are disabled — our GLBs are
  // uncompressed and fetched same-origin.
  const { scene } = useGLTF(def.url, false, false)
  const dark = useIsDark()
  const resolvedTint = tint === undefined ? (type === 'desk' ? (dark ? '#8fa0cc' : '#f4f6fb') : def.tint) : tint
  const object = useMemo(
    () => tintedClone(scene, resolvedTint, def.castShadow),
    [scene, resolvedTint, def.castShadow],
  )
  const scale = useMemo(
    () =>
      [
        def.scale[0] * scaleMultiplier,
        def.scale[1] * scaleMultiplier,
        def.scale[2] * scaleMultiplier,
      ] as [number, number, number],
    [def.scale, scaleMultiplier],
  )
  const [wx, , wz] = toWorld(x, y)
  const rotY = (facingDeg * Math.PI) / 180
  const isCenter = def.origin === 'center'
  const placementAnchor = def.placementAnchor
  const pivotX = isCenter ? 0 : def.footprint[0] * SCALE * 0.5
  const pivotZ = isCenter ? 0 : def.footprint[1] * SCALE * 0.5
  const anchorX = placementAnchor ? placementAnchor[0] * scale[0] : 0
  const anchorZ = placementAnchor ? placementAnchor[1] * scale[2] : 0
  const resolvedYOffset = yOffset ?? def.yOffset ?? 0

  if (placementAnchor) {
    return (
      <group position={[wx, resolvedYOffset, wz]} rotation={[0, rotY, 0]}>
        <primitive object={object} position={[-anchorX, 0, -anchorZ]} scale={scale} />
      </group>
    )
  }

  return (
    <group position={[wx, resolvedYOffset, wz]}>
      <group position={[pivotX, 0, pivotZ]} rotation={[0, rotY, 0]}>
        <group position={[-pivotX, 0, -pivotZ]}>
          <primitive object={object} scale={scale} />
        </group>
      </group>
    </group>
  )
}

// Executive desk treatment: the executive desk (its own material) + dark
// chair, flanked by potted plants.
const EXEC_CHAIR_TINT = '#19398d'
const EXEC_CHAIR_SCALE = 1.22
// Plant offsets (canvas units from the desk's top-left).
const EXEC_PLANT_LEFT_DX = -95
const EXEC_PLANT_RIGHT_DX = 150
const EXEC_PLANT_DY = 8

function ExecutiveWorkstation({ station }: { station: Workstation }) {
  return (
    <group>
      <GlbItem type="executiveDesk" x={station.deskX} y={station.deskY} facingDeg={station.deskFacingDeg} />
      <GlbItem type="computer" x={station.deskX} y={station.deskY - 25} facingDeg={180} yOffset={0.78} />
      <GlbItem
        type="chair"
        x={station.chairX}
        y={station.chairY}
        facingDeg={station.chairFacingDeg}
        tint={EXEC_CHAIR_TINT}
        scaleMultiplier={EXEC_CHAIR_SCALE}
      />
      <GlbItem type="plant" x={station.deskX + EXEC_PLANT_LEFT_DX} y={station.deskY + EXEC_PLANT_DY} facingDeg={0} />
      <GlbItem type="plant" x={station.deskX + EXEC_PLANT_RIGHT_DX} y={station.deskY + EXEC_PLANT_DY} facingDeg={0} />
    </group>
  )
}

/** Render an arbitrary list of furniture placements (e.g. the rest room). */
export const FurniturePieces = memo(function FurniturePieces({ pieces }: { pieces: FurniturePlacement[] }) {
  return (
    <>
      {pieces.map((piece) => (
        <GlbItem
          key={piece.id}
          type={piece.type}
          x={piece.x}
          y={piece.y}
          facingDeg={piece.facingDeg}
          tint={piece.tint}
        />
      ))}
    </>
  )
})

/** Render every workstation (a desk + its chair) in the work area. Clicking a desk opens its bot (Hermes interior mode). */
export const Workstations = memo(function Workstations({
  workstations,
  onDeskActivate,
  onDeskHover,
}: {
  workstations: Workstation[]
  onDeskActivate?: (agentId: string) => void
  /** The bot whose desk is under the pointer, or null. */
  onDeskHover?: (agentId: string | null) => void
}) {
  const [hoveredId, setHoveredId] = useState<string | null>(null)
  return (
    <>
      {workstations.map((w) => {
        const [ix, , iz] = toWorld(
          w.isExecutive ? w.deskX : w.deskX + 50,
          w.isExecutive ? w.deskY : w.deskY - 15,
        )
        const hovered = hoveredId === w.id
        return (
          <group
            key={w.id}
            onClick={(e) => {
              if (!onDeskActivate) return
              e.stopPropagation()
              onDeskActivate(w.agentId)
            }}
            onPointerOver={(e) => {
              if (!onDeskActivate) return
              e.stopPropagation()
              setHoveredId(w.id)
              onDeskHover?.(w.agentId)
              document.body.style.cursor = 'pointer'
            }}
            onPointerOut={() => {
              setHoveredId((cur) => (cur === w.id ? null : cur))
              onDeskHover?.(null)
              document.body.style.cursor = 'auto'
            }}
          >
            {w.isExecutive ? (
              <ExecutiveWorkstation station={w} />
            ) : (
              <group>
                <GlbItem type="desk" x={w.deskX} y={w.deskY} facingDeg={w.deskFacingDeg} />
                <GlbItem type="computer" x={w.deskX + 20} y={w.deskY - 40} facingDeg={180} yOffset={0.58} />
                <GlbItem type="chair" x={w.chairX} y={w.chairY} facingDeg={w.chairFacingDeg} />
              </group>
            )}
            {hovered && (
              <mesh position={[ix, 0.02, iz]} rotation={[-Math.PI / 2, 0, 0]}>
                <ringGeometry args={[1.05, 1.3, 48]} />
                <meshBasicMaterial color="#4f8cff" transparent opacity={0.85} />
              </mesh>
            )}
          </group>
        )
      })}
    </>
  )
})

for (const def of Object.values(FURNITURE_DEFS)) {
  useGLTF.preload(def.url, false, false)
}
