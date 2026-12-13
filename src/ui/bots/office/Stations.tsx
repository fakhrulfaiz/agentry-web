'use client'

/** The usable things around the office: a simple object each, with a sign carrying its name and one live line. */
import { useEffect, useMemo } from 'react'
import { isDragEnd } from './keys'
import { canvasTexture, drawSign } from './decor-canvas'
import { useIsDark } from '@/ui/shared/use-is-dark'
import { toWorld } from './layout'
import type { StationKind } from './station-spots'

export interface OfficeStation {
  id: StationKind
  name: string
  x: number
  y: number
  /** "2 waiting", "$0.40 today"; empty when there is nothing to say. */
  line: string
  alert: boolean
  onSelect(): void
}

function Box({ size, position, color }: { size: [number, number, number]; position: [number, number, number]; color: string }) {
  return (
    <mesh position={position} castShadow receiveShadow>
      <boxGeometry args={size} />
      <meshStandardMaterial color={color} roughness={0.7} />
    </mesh>
  )
}

function Body({ kind, alert }: { kind: StationKind; alert: boolean }) {
  switch (kind) {
    case 'skills':
      return null // the bookshelf is already there
    case 'files':
      return (
        <>
          <Box size={[0.8, 1.2, 0.55]} position={[0, 0.6, 0]} color="#8d96a6" />
          {[0.3, 0.7, 1.05].map((y) => <Box key={y} size={[0.3, 0.05, 0.04]} position={[0, y, 0.3]} color="#2b303b" />)}
        </>
      )
    case 'schedule':
      return (
        <>
          <Box size={[0.07, 1.1, 0.07]} position={[-0.55, 0.55, 0]} color="#3a4150" />
          <Box size={[0.07, 1.1, 0.07]} position={[0.55, 0.55, 0]} color="#3a4150" />
        </>
      )
    case 'inbox':
      return (
        <>
          <Box size={[0.1, 0.75, 0.1]} position={[0, 0.37, 0]} color="#6b4f3a" />
          <Box size={[0.65, 0.4, 0.45]} position={[0, 0.95, 0]} color="#19398d" />
          {/* The flag: up when something is waiting. */}
          <Box size={alert ? [0.06, 0.45, 0.18] : [0.06, 0.18, 0.45]} position={[0.36, alert ? 1.2 : 0.95, 0]} color="#dc2626" />
        </>
      )
    case 'spend':
      return (
        <>
          <Box size={[0.5, 0.9, 0.4]} position={[0, 0.45, 0]} color="#3a4150" />
          {[0, 1, 2].map((i) => (
            <mesh key={i} position={[0, 0.94 + i * 0.07, 0]} castShadow>
              <cylinderGeometry args={[0.16, 0.16, 0.05, 20]} />
              <meshStandardMaterial color="#f5b301" metalness={0.5} roughness={0.35} />
            </mesh>
          ))}
        </>
      )
    case 'replays':
      return (
        <>
          <Box size={[0.9, 0.35, 0.45]} position={[0, 0.18, 0]} color="#6b4f3a" />
          <Box size={[1.1, 0.7, 0.1]} position={[0, 0.72, 0]} color="#14171f" />
          <mesh position={[0, 0.72, 0.06]} rotation={[0, 0, -Math.PI / 2]}>
            <coneGeometry args={[0.16, 0.24, 3]} />
            <meshBasicMaterial color="#ffffff" />
          </mesh>
        </>
      )
    case 'apps':
      return (
        <>
          <Box size={[0.9, 1.1, 0.12]} position={[0, 0.55, 0]} color="#2b303b" />
          {['#ea4335', '#34a853', '#4285f4', '#a855f7'].map((color, i) => (
            <Box key={color} size={[0.3, 0.3, 0.06]} position={[i % 2 ? 0.19 : -0.19, i < 2 ? 0.8 : 0.4, 0.08]} color={color} />
          ))}
        </>
      )
  }
}

function Station({ station }: { station: OfficeStation }) {
  const { name, line, alert } = station
  const dark = useIsDark()
  const texture = useMemo(() => canvasTexture(256, 128, (ctx) => drawSign(ctx, name, line, alert, dark)), [name, line, alert, dark])
  useEffect(() => () => texture.dispose(), [texture])
  // The shelf sits against the west wall, so its sign hangs a little into the room.
  const offset = station.id === 'skills' ? 0.5 : 0
  return (
    <group
      position={toWorld(station.x, station.y)}
      onClick={(e) => {
        if (isDragEnd(e)) return
        e.stopPropagation()
        station.onSelect()
      }}
      onPointerOver={(e) => {
        e.stopPropagation()
        document.body.style.cursor = 'pointer'
      }}
      onPointerOut={() => {
        document.body.style.cursor = 'auto'
      }}
    >
      <Body kind={station.id} alert={alert} />
      {/* Leaned back so it reads from the usual high view. */}
      <mesh position={[offset, station.id === 'skills' ? 2.5 : 2.1, 0]} rotation={[-0.35, 0, 0]}>
        <planeGeometry args={[2.16, 1.08]} />
        <meshBasicMaterial map={texture} toneMapped={false} />
      </mesh>
    </group>
  )
}

export function Stations({ stations }: { stations: readonly OfficeStation[] }) {
  return <>{stations.map((station) => <Station key={station.id} station={station} />)}</>
}
