'use client'

/** One rack per sandbox, its lights showing the sandbox's state; click (or E nearby) to manage it. */
import { Html } from '@react-three/drei'
import { toWorld } from './layout'
import { RACK_DEPTH, RACK_WIDTH, rackPosition, SHOWN_RACKS } from './racks'

export interface OfficeRack {
  id: string
  name: string
  /** Colour of the rack's lights. */
  light: string
  onSelect(): void
}

const HEIGHT = 1.7

export function ServerRoom({ racks }: { racks: readonly OfficeRack[] }) {
  return (
    <>
      {racks.slice(0, SHOWN_RACKS).map((rack, i) => {
        const { x, y } = rackPosition(i)
        const [wx, , wz] = toWorld(x, y)
        return (
          <group
            key={rack.id}
            position={[wx, 0, wz]}
            onClick={(e) => {
              e.stopPropagation()
              rack.onSelect()
            }}
            onPointerOver={(e) => {
              e.stopPropagation()
              document.body.style.cursor = 'pointer'
            }}
            onPointerOut={() => {
              document.body.style.cursor = 'auto'
            }}
          >
            <mesh position={[0, HEIGHT / 2, 0]} castShadow receiveShadow>
              <boxGeometry args={[RACK_WIDTH, HEIGHT, RACK_DEPTH]} />
              <meshStandardMaterial color="#2b303b" roughness={0.5} metalness={0.3} />
            </mesh>
            {[0.35, 0.7, 1.05, 1.4].map((h) => (
              <mesh key={h} position={[0, h, RACK_DEPTH / 2 + 0.005]}>
                <planeGeometry args={[RACK_WIDTH * 0.75, 0.07]} />
                <meshBasicMaterial color={rack.light} toneMapped={false} />
              </mesh>
            ))}
            <Html center position={[0, HEIGHT + 0.3, 0]} style={{ pointerEvents: 'none' }}>
              <div style={{ fontSize: 10, fontFamily: 'Inter, sans-serif', color: '#fff', background: 'rgba(31,36,48,0.85)', padding: '1px 6px', borderRadius: 5, whiteSpace: 'nowrap', maxWidth: 110, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {rack.name}
              </div>
            </Html>
          </group>
        )
      })}
    </>
  )
}
