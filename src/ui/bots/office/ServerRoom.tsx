'use client'

/** One rack per sandbox, its lights showing the sandbox's state; click (or E nearby) to manage it. Its name shows on hover. */
import { Html } from '@react-three/drei'
import { useState } from 'react'
import { isDragEnd } from './keys'
import { toWorld } from './layout'
import { RACK_DEPTH, RACK_WIDTH, rackPosition } from './racks'

export interface OfficeRack {
  id: string
  name: string
  /** Colour of the rack's lights. */
  light: string
  onSelect(): void
}

const HEIGHT = 1.7

function Rack({ rack, x, y }: { rack: OfficeRack; x: number; y: number }) {
  const [wx, , wz] = toWorld(x, y)
  const [isHovered, setIsHovered] = useState(false)
  return (
    <group
      position={[wx, 0, wz]}
      onClick={(e) => {
        if (isDragEnd(e)) return
        e.stopPropagation()
        rack.onSelect()
      }}
      onPointerOver={(e) => {
        e.stopPropagation()
        setIsHovered(true)
        document.body.style.cursor = 'pointer'
      }}
      onPointerOut={() => {
        setIsHovered(false)
        document.body.style.cursor = 'auto'
      }}
    >
      <mesh position={[0, HEIGHT / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[RACK_WIDTH, HEIGHT, RACK_DEPTH]} />
        <meshStandardMaterial color="#2b3350" roughness={0.5} metalness={0.3} />
      </mesh>
      {[0.35, 0.7, 1.05, 1.4].map((h) => (
        <mesh key={h} position={[0, h, RACK_DEPTH / 2 + 0.005]}>
          <planeGeometry args={[RACK_WIDTH * 0.75, 0.07]} />
          <meshBasicMaterial color={rack.light} toneMapped={false} />
        </mesh>
      ))}
      {isHovered && (
        <Html center position={[0, HEIGHT + 0.3, 0]} style={{ pointerEvents: 'none' }}>
          <div style={{ fontSize: 11, fontFamily: 'Inter, sans-serif', color: 'var(--color-text-primary)', background: 'var(--color-background-surface)', border: '1px solid var(--color-border)', padding: '1px 7px', borderRadius: 6, whiteSpace: 'nowrap', maxWidth: 140, overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {rack.name}
          </div>
        </Html>
      )}
    </group>
  )
}

export function ServerRoom({ racks }: { racks: readonly OfficeRack[] }) {
  return (
    <>
      {racks.map((rack, i) => {
        const { x, y } = rackPosition(i)
        return <Rack key={rack.id} rack={rack} x={x} y={y} />
      })}
    </>
  )
}
