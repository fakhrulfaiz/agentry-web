'use client'

/** The Kanban wall on the north wall and the Review tray on its little desk. A card on the wall opens its drawer; the rest of the wall opens the panel. */
import { memo, useEffect, useMemo } from 'react'
import { useIsDark } from '@/ui/shared/use-is-dark'
import { canvasTexture, drawSign } from './decor-canvas'
import { BOARD, TRAY } from './decor-layout'
import { drawWall, wallCardAt, WALL_H, WALL_W, type WallColumn } from './kanban-wall'
import { isDragEnd } from './keys'
import { toWorld, WORLD_H } from './layout'

const WALL_FACE = -WORLD_H / 2 + 0.14
const BOARD_Y = 2.2

function useCursor() {
  return {
    onPointerOver: (e: { stopPropagation(): void }) => {
      e.stopPropagation()
      document.body.style.cursor = 'pointer'
    },
    onPointerOut: () => {
      document.body.style.cursor = 'auto'
    },
  }
}

export const KanbanWall = memo(function KanbanWall({ columns, onOpenCard, onOpenPanel }: {
  columns: readonly WallColumn[]
  onOpenCard(cardId: string): void
  onOpenPanel(): void
}) {
  const dark = useIsDark()
  const cursor = useCursor()
  // Redrawn only when what it shows changes.
  const key = JSON.stringify([columns, dark])
  const texture = useMemo(() => canvasTexture(WALL_W, WALL_H, (ctx) => drawWall(ctx, columns, dark)), [key])
  useEffect(() => () => texture.dispose(), [texture])
  const [x] = toWorld(BOARD.x, 0)
  return (
    <group position={[x, BOARD_Y, WALL_FACE]}>
      <mesh>
        <planeGeometry args={[BOARD.width + 0.2, BOARD.height + 0.2]} />
        <meshStandardMaterial color={dark ? '#aab6d8' : '#26304a'} />
      </mesh>
      <mesh
        position={[0, 0, 0.02]}
        onClick={(e) => {
          if (isDragEnd(e)) return
          e.stopPropagation()
          const uv = e.uv
          const id = uv ? wallCardAt(columns, uv.x, 1 - uv.y) : null
          if (id !== null) onOpenCard(id)
          else onOpenPanel()
        }}
        {...cursor}
      >
        <planeGeometry args={[BOARD.width, BOARD.height]} />
        <meshBasicMaterial map={texture} toneMapped={false} />
      </mesh>
    </group>
  )
})

const MAX_SHEETS = 5

/** A small desk with a tray of sheets, one per card waiting for review, and a sign with the count. */
export const ReviewTray = memo(function ReviewTray({ count, onSelect }: { count: number; onSelect(): void }) {
  const dark = useIsDark()
  const cursor = useCursor()
  const texture = useMemo(() => canvasTexture(256, 128, (ctx) => drawSign(ctx, 'Review', String(count), count > 0, dark)), [count, dark])
  useEffect(() => () => texture.dispose(), [texture])
  const position = toWorld(TRAY.x, TRAY.y)
  const metal = dark ? '#aab6d8' : '#26304a'
  return (
    <group
      position={position}
      onClick={(e) => {
        if (isDragEnd(e)) return
        e.stopPropagation()
        onSelect()
      }}
      {...cursor}
    >
      <mesh position={[0, 0.72, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.3, 0.07, 0.85]} />
        <meshStandardMaterial color={dark ? '#8fa0cc' : '#f4f6fb'} />
      </mesh>
      {[-0.55, 0.55].flatMap((dx) => [-0.32, 0.32].map((dz) => (
        <mesh key={`${dx}${dz}`} position={[dx, 0.36, dz]} castShadow>
          <boxGeometry args={[0.06, 0.72, 0.06]} />
          <meshStandardMaterial color={metal} />
        </mesh>
      )))}
      <mesh position={[0, 0.78, 0]} receiveShadow>
        <boxGeometry args={[0.8, 0.05, 0.56]} />
        <meshStandardMaterial color={metal} />
      </mesh>
      {Array.from({ length: Math.min(count, MAX_SHEETS) }, (_, i) => (
        <mesh key={i} position={[(i % 2 ? 0.02 : -0.02), 0.83 + i * 0.025, (i % 3 - 1) * 0.015]} rotation={[0, (i - 2) * 0.05, 0]} castShadow>
          <boxGeometry args={[0.66, 0.02, 0.46]} />
          <meshStandardMaterial color="#ffffff" />
        </mesh>
      ))}
      {/* A sign on a post at the back, leaned so it reads from above. */}
      <mesh position={[0.45, 1.1, -0.35]}>
        <boxGeometry args={[0.05, 0.74, 0.05]} />
        <meshStandardMaterial color={metal} />
      </mesh>
      <mesh position={[0.1, 1.62, -0.35]} rotation={[-0.35, 0, 0]}>
        <planeGeometry args={[1.5, 0.75]} />
        <meshBasicMaterial map={texture} toneMapped={false} />
      </mesh>
    </group>
  )
})
