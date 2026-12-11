'use client'

/**
 * The office's own decoration: portraits of your bots, a live team board and a clock on the walls, a meeting
 * table, bookshelves, a coffee corner, rugs, floor lamps, plants and the entrance mat.
 */
import { memo, useEffect, useMemo, useState } from 'react'
import { canvasTexture, drawBoard, drawClock, drawPortrait, type TeamCounts } from './decor-canvas'
import { DECOR_PLANTS, MEETING_TABLE } from './decor-layout'
import { FurniturePieces } from './furniture'
import { WORLD_H, WORLD_W, toWorld } from './layout'
import type { MascotLook } from './MascotRig'

const NORTH = -WORLD_H / 2 + 0.13
const WEST = -WORLD_W / 2 + 0.13
const EAST = WORLD_W / 2 - 0.13
const BOOKS = ['#3b82f6', '#22a06b', '#f97316', '#8b5cf6', '#e5484d', '#d4930b', '#0e9f9a']

function Picture({ position, rotation = 0, size, texture }: {
  position: [number, number, number]
  rotation?: number
  size: [number, number]
  texture: ReturnType<typeof canvasTexture>
}) {
  useEffect(() => () => texture.dispose(), [texture])
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <mesh>
        <planeGeometry args={[size[0] + 0.14, size[1] + 0.14]} />
        <meshStandardMaterial color="#3a4150" />
      </mesh>
      <mesh position={[0, 0, 0.01]}>
        <planeGeometry args={size} />
        <meshBasicMaterial map={texture} toneMapped={false} />
      </mesh>
    </group>
  )
}

function Portrait({ name, look, position, rotation }: { name: string; look: MascotLook; position: [number, number, number]; rotation?: number }) {
  const { body, face, color } = look
  const texture = useMemo(() => canvasTexture(256, 320, (ctx) => drawPortrait(ctx, name, { body, face, color })), [name, body, face, color])
  return <Picture position={position} rotation={rotation ?? 0} size={[1.2, 1.5]} texture={texture} />
}

function Board({ counts }: { counts: TeamCounts }) {
  const { working, waiting, resting } = counts
  const texture = useMemo(() => canvasTexture(640, 400, (ctx) => drawBoard(ctx, { working, waiting, resting })), [working, waiting, resting])
  return <Picture position={[-4.67, 2.1, NORTH]} size={[3.2, 2]} texture={texture} />
}

function Clock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 20_000)
    return () => clearInterval(timer)
  }, [])
  const texture = useMemo(() => canvasTexture(256, 256, (ctx) => drawClock(ctx, now)), [now])
  useEffect(() => () => texture.dispose(), [texture])
  return (
    <mesh position={[4.67, 2.35, NORTH]}>
      <circleGeometry args={[0.85, 40]} />
      <meshBasicMaterial map={texture} toneMapped={false} />
    </mesh>
  )
}

function Bookshelf({ y }: { y: number }) {
  const [, , z] = toWorld(0, y)
  return (
    <group position={[WEST + 0.25, 0, z]}>
      <mesh position={[0, 0.9, 0]} castShadow>
        <boxGeometry args={[0.45, 1.8, 2]} />
        <meshStandardMaterial color="#8b5e32" roughness={0.7} />
      </mesh>
      {[0.35, 0.9, 1.45].flatMap((h, row) =>
        Array.from({ length: 9 }, (_, i) => (
          <mesh key={`${row}-${i}`} position={[0.2, h, -0.82 + i * 0.205]}>
            <boxGeometry args={[0.12, 0.34 + ((i * 7 + row) % 3) * 0.05, 0.15]} />
            <meshStandardMaterial color={BOOKS[(i + row * 3) % BOOKS.length]} />
          </mesh>
        )),
      )}
    </group>
  )
}

function MeetingTable() {
  const [x, , z] = toWorld(MEETING_TABLE.x, MEETING_TABLE.y)
  return (
    <group position={[x, 0, z]}>
      <Rug radius={3} color="#c3cfe8" height={0.02} />
      <mesh position={[0, 0.7, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[MEETING_TABLE.radius, MEETING_TABLE.radius, 0.1, 40]} />
        <meshStandardMaterial color="#9a6b3c" roughness={0.55} />
      </mesh>
      <mesh position={[0, 0.34, 0]} castShadow>
        <cylinderGeometry args={[0.14, 0.45, 0.68, 20]} />
        <meshStandardMaterial color="#3a4150" />
      </mesh>
      {Array.from({ length: 6 }, (_, i) => {
        const angle = (i / 6) * Math.PI * 2
        return (
          <mesh key={i} position={[Math.sin(angle) * 1.85, 0.24, Math.cos(angle) * 1.85]} castShadow>
            <cylinderGeometry args={[0.3, 0.24, 0.46, 20]} />
            <meshStandardMaterial color={i % 2 === 0 ? '#19398d' : '#6a8dd8'} roughness={0.8} />
          </mesh>
        )
      })}
    </group>
  )
}

function Rug({ radius, color, height }: { radius: number; color: string; height: number }) {
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, height, 0]} receiveShadow>
      <circleGeometry args={[radius, 48]} />
      <meshStandardMaterial color={color} roughness={0.95} />
    </mesh>
  )
}

/** A counter with a coffee machine and cups, and a water cooler, along the rest room's east wall. */
function CoffeeCorner() {
  const [, , z] = toWorld(0, 620)
  const [, , coolerZ] = toWorld(0, 1020)
  return (
    <>
      <group position={[EAST - 0.4, 0, z]}>
        <mesh position={[0, 0.45, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.75, 0.9, 2.6]} />
          <meshStandardMaterial color="#d9d2c4" />
        </mesh>
        <mesh position={[0, 1.2, -0.5]} castShadow>
          <boxGeometry args={[0.5, 0.6, 0.6]} />
          <meshStandardMaterial color="#2b303b" metalness={0.4} roughness={0.35} />
        </mesh>
        <mesh position={[-0.26, 1.3, -0.5]}>
          <boxGeometry args={[0.02, 0.1, 0.3]} />
          <meshBasicMaterial color="#34d399" toneMapped={false} />
        </mesh>
        {[0.25, 0.55, 0.85].map((offset, i) => (
          <mesh key={offset} position={[0, 1, offset]} castShadow>
            <cylinderGeometry args={[0.1, 0.08, 0.2, 16]} />
            <meshStandardMaterial color={BOOKS[i * 2]} />
          </mesh>
        ))}
      </group>
      <group position={[EAST - 0.35, 0, coolerZ]}>
        <mesh position={[0, 0.5, 0]} castShadow>
          <boxGeometry args={[0.55, 1, 0.55]} />
          <meshStandardMaterial color="#eef1f5" />
        </mesh>
        <mesh position={[0, 1.3, 0]}>
          <cylinderGeometry args={[0.24, 0.24, 0.6, 20]} />
          <meshStandardMaterial color="#7cc4f2" transparent opacity={0.75} roughness={0.1} />
        </mesh>
      </group>
    </>
  )
}

function FloorLamp({ x, y }: { x: number; y: number }) {
  const [wx, , wz] = toWorld(x, y)
  return (
    <group position={[wx, 0, wz]}>
      <mesh position={[0, 0.9, 0]}>
        <cylinderGeometry args={[0.04, 0.04, 1.8, 8]} />
        <meshStandardMaterial color="#3a4150" />
      </mesh>
      <mesh position={[0, 1.85, 0]} castShadow>
        <cylinderGeometry args={[0.22, 0.38, 0.4, 20, 1, true]} />
        <meshStandardMaterial color="#ffe7b0" emissive="#ffcf6b" emissiveIntensity={0.6} side={2} />
      </mesh>
    </group>
  )
}

function EntranceMat() {
  const [x, , z] = toWorld(1233, 1700)
  const texture = useMemo(
    () =>
      canvasTexture(512, 192, (ctx) => {
        ctx.fillStyle = '#19398d'
        ctx.fillRect(0, 0, 512, 192)
        ctx.fillStyle = '#ffffff'
        ctx.font = '700 80px Inter, Arial, sans-serif'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText('AGENTRY', 256, 100)
      }),
    [],
  )
  useEffect(() => () => texture.dispose(), [texture])
  return (
    <mesh position={[x, 0.03, z]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
      <planeGeometry args={[2.4, 0.9]} />
      <meshStandardMaterial map={texture} roughness={0.9} />
    </mesh>
  )
}

export const Decor = memo(function Decor({ team, counts, meetingTable }: {
  team: ReadonlyArray<{ id: string; name: string; look: MascotLook }>
  counts: TeamCounts
  meetingTable: boolean
}) {
  const [restX, , restZ] = toWorld(1435, 820)
  // Portrait spots: the two outer north pillars first, then the side walls.
  const walls: Array<{ position: [number, number, number]; rotation?: number }> = [
    { position: [-15, 2.1, NORTH] },
    { position: [-13, 2.1, NORTH] },
    { position: [13, 2.1, NORTH] },
    { position: [15, 2.1, NORTH] },
    ...[-3, -1, 1].map((z) => ({ position: [WEST, 2.2, z] as [number, number, number], rotation: Math.PI / 2 })),
    ...[-11, -9, 3, 5].map((z) => ({ position: [EAST, 2.2, z] as [number, number, number], rotation: -Math.PI / 2 })),
  ]
  return (
    <>
      {team.slice(0, walls.length).map((bot, i) => (
        <Portrait key={bot.id} name={bot.name} look={bot.look} {...walls[i]!} />
      ))}
      <Board counts={counts} />
      <Clock />
      {[300, 560, 820].map((y) => <Bookshelf key={y} y={y} />)}
      {meetingTable && <MeetingTable />}
      <group position={[restX, 0, restZ]}>
        <Rug radius={5} color="#e9d7c3" height={0.015} />
      </group>
      <CoffeeCorner />
      <FloorLamp x={1730} y={260} />
      <FloorLamp x={1730} y={1180} />
      <FurniturePieces pieces={DECOR_PLANTS} />
      <EntranceMat />
    </>
  )
})
