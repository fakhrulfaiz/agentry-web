'use client'

/** A rug under each department's desks, and a sign plate lying at the rug's front edge. */
import { memo, useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { HUES, type HueName } from '@/ui/brand/palette'
import { canvasTexture, drawAreaSign } from './decor-canvas'
import { DESK_CELL } from './desk-plan'
import type { DeskArea } from './desk-plan'
import { useIsDark } from '@/ui/shared/use-is-dark'
import { SCALE, toWorld, type WorldPalette } from './layout'

const ORDER: HueName[] = ['blue', 'teal', 'violet', 'orange', 'green', 'pink', 'amber', 'red']

function Sign({ name, hue, position }: { name: string; hue: string; position: [number, number, number] }) {
  const dark = useIsDark()
  const texture = useMemo(() => canvasTexture(512, 160, (ctx) => drawAreaSign(ctx, name, hue, dark)), [name, hue, dark])
  useEffect(() => () => texture.dispose(), [texture])
  return (
    <mesh position={position} rotation={[-1.2, 0, 0]}>
      <planeGeometry args={[3.5, 1.08]} />
      <meshBasicMaterial map={texture} toneMapped={false} />
    </mesh>
  )
}

export const DepartmentAreas = memo(function DepartmentAreas({ areas, palette }: { areas: readonly DeskArea[]; palette: WorldPalette }) {
  const colorOf = useMemo(() => {
    const order = new Map<string, number>()
    for (const area of areas) if (area.groupId !== '' && !order.has(area.groupId)) order.set(area.groupId, order.size)
    return (id: string) => (id === '' ? null : HUES[ORDER[order.get(id)! % ORDER.length]!])
  }, [areas])
  const seen = new Set<string>()
  return (
    <>
      {areas.map((area, i) => {
        const hue = colorOf(area.groupId)
        const [cx, , cz] = toWorld(area.x + area.w / 2, area.y + area.h / 2)
        const color = new THREE.Color(palette.floor).lerp(new THREE.Color(hue ?? palette.frame), hue ? (palette.glow > 1 ? 0.12 : 0.34) : palette.glow > 1 ? 0.1 : 0.2).getStyle()
        const first = !seen.has(area.groupId)
        seen.add(area.groupId)
        // Centred on the first desk's cell, so it sits clear of the aisles.
        const [sx, , sz] = toWorld(area.x + DESK_CELL / 2 - 8, area.y + area.h - 22)
        return (
          <group key={i}>
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[cx, 0.015, cz]} receiveShadow>
              <planeGeometry args={[area.w * SCALE, area.h * SCALE]} />
              <meshStandardMaterial color={color} roughness={0.95} />
            </mesh>
            {first && <Sign name={area.name} hue={hue ?? '#7c8794'} position={[sx, 0.12, sz]} />}
          </group>
        )
      })}
    </>
  )
})
