'use client'

/** Outside the walls: lawn, a street with lamps, and trees (models from Hermes desktop, MIT). */
import { useGLTF } from '@react-three/drei'
import { memo, useMemo } from 'react'
import * as THREE from 'three'
import { WORLD_H, WORLD_W } from './layout'

const TREE_URL = '/office/tree.glb'
const LAMP_URL = '/office/street-light.glb'
const HALF_W = WORLD_W / 2
const HALF_H = WORLD_H / 2

/** The model scaled to `height` and standing on the ground. */
function Model({ url, height, position, turn = 0 }: { url: string; height: number; position: [number, number]; turn?: number }) {
  const { scene } = useGLTF(url, false, false)
  const { object, scale, lift } = useMemo(() => {
    const object = scene.clone(true)
    const box = new THREE.Box3().setFromObject(object)
    const scale = height / Math.max(box.max.y - box.min.y, 0.001)
    object.traverse((child) => {
      if (child instanceof THREE.Mesh) child.castShadow = true
    })
    return { object, scale, lift: -box.min.y * scale }
  }, [scene, height])
  return <primitive object={object} position={[position[0], lift, position[1]]} rotation={[0, turn, 0]} scale={scale} />
}

const TREES: Array<[number, number, number]> = [
  ...[-22, -15, -8, -1, 6, 13, 21].map((x, i): [number, number, number] => [x, -HALF_H - 3.5 - (i % 3), 3.4 + (i % 2)]),
  ...[-13, -6, 1, 8, 15].flatMap((z, i): Array<[number, number, number]> => [
    [-HALF_W - 3.5 - (i % 2) * 1.5, z, 3 + (i % 3) * 0.5],
    [HALF_W + 3.5 + ((i + 1) % 2) * 1.5, z + 2, 3 + ((i + 1) % 3) * 0.5],
  ]),
  [-12, HALF_H + 10, 3.5],
  [-4, HALF_H + 11, 3],
  [14, HALF_H + 10, 3.8],
]

export const Outdoors = memo(function Outdoors() {
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.06, 0]} receiveShadow>
        <planeGeometry args={[120, 120]} />
        <meshStandardMaterial color="#a8c48a" roughness={1} />
      </mesh>
      {/* Pavement from the door, then the street and its centre line. */}
      {([
        [0, HALF_H + 1.6, 70, 3, '#cfd3da', -0.04],
        [0, HALF_H + 5.2, 120, 4.2, '#555b66', -0.04],
        ...Array.from({ length: 20 }, (_, i) => [-38 + i * 4, HALF_H + 5.2, 1.8, 0.16, '#f2f0e8', -0.03] as const),
      ] as const).map(([x, z, w, d, color, y], i) => (
        <mesh key={i} rotation={[-Math.PI / 2, 0, 0]} position={[x, y, z]} receiveShadow>
          <planeGeometry args={[w, d]} />
          <meshStandardMaterial color={color} roughness={0.95} />
        </mesh>
      ))}
      {TREES.map(([x, z, height], i) => <Model key={i} url={TREE_URL} height={height} position={[x, z]} turn={i} />)}
      {[-18, -9, 0, 12, 20].map((x) => <Model key={x} url={LAMP_URL} height={3.2} position={[x, HALF_H + 2.8]} />)}
    </group>
  )
})
