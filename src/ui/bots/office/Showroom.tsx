'use client'

/** One display stand per published site, newest first; click (or E nearby) to open, copy or unpublish. */
import { useEffect, useMemo } from 'react'
import { isDragEnd } from './keys'
import { canvasTexture, drawSite } from './decor-canvas'
import { standPosition } from './decor-layout'
import { toWorld } from './layout'

export interface OfficeSite {
  id: string
  name: string
  host: string
  /** Published a short while ago: the stand lights up. */
  isNew: boolean
  onSelect(): void
}

const WIDTH = 1.5
const HEIGHT = 1

function Stand({ site, position }: { site: OfficeSite; position: [number, number, number] }) {
  const { name, host, isNew } = site
  const texture = useMemo(() => canvasTexture(384, 256, (ctx) => drawSite(ctx, name, host, isNew)), [name, host, isNew])
  useEffect(() => () => texture.dispose(), [texture])
  return (
    <group
      position={position}
      onClick={(e) => {
        if (isDragEnd(e)) return
        e.stopPropagation()
        site.onSelect()
      }}
      onPointerOver={(e) => {
        e.stopPropagation()
        document.body.style.cursor = 'pointer'
      }}
      onPointerOut={() => {
        document.body.style.cursor = 'auto'
      }}
    >
      <mesh position={[0, 0.45, 0]} castShadow>
        <cylinderGeometry args={[0.06, 0.06, 0.9, 10]} />
        <meshStandardMaterial color="#3a4150" />
      </mesh>
      <mesh position={[0, 0.03, 0]} receiveShadow>
        <cylinderGeometry args={[0.4, 0.45, 0.06, 24]} />
        <meshStandardMaterial color="#3a4150" />
      </mesh>
      {/* Leaned back so it reads from the usual high view. */}
      <group position={[0, 1.4, 0]} rotation={[-0.3, 0, 0]}>
        <mesh castShadow>
          <boxGeometry args={[WIDTH + 0.12, HEIGHT + 0.12, 0.08]} />
          <meshStandardMaterial color={isNew ? '#34d399' : '#2b303b'} emissive={isNew ? '#34d399' : '#000000'} emissiveIntensity={isNew ? 0.6 : 0} />
        </mesh>
        <mesh position={[0, 0, 0.05]}>
          <planeGeometry args={[WIDTH, HEIGHT]} />
          <meshBasicMaterial map={texture} toneMapped={false} />
        </mesh>
      </group>
    </group>
  )
}

export function Showroom({ sites, depth }: { sites: readonly OfficeSite[]; depth: number }) {
  return (
    <>
      {sites.map((site, i) => {
        const { x, y } = standPosition(i, depth)
        return <Stand key={site.id} site={site} position={toWorld(x, y)} />
      })}
    </>
  )
}
