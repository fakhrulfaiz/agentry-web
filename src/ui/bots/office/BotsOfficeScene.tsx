'use client'

import { OrbitControls } from '@react-three/drei'
import { Canvas } from '@react-three/fiber'
import { ROOM, DIVIDER_X, DOOR_Z_MIN, DOOR_Z_MAX, CEO_OFFICE, officeDesks } from './layout'
import { BotMarker, type OfficeBot } from './BotMarker'

function RoomShell() {
  const w = ROOM.maxX - ROOM.minX
  const d = ROOM.maxZ - ROOM.minZ
  const cx = (ROOM.minX + ROOM.maxX) / 2
  const cz = (ROOM.minZ + ROOM.maxZ) / 2
  return (
    <group>
      {/* floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[cx, 0, cz]} receiveShadow>
        <planeGeometry args={[w, d]} />
        <meshStandardMaterial color="#f3f4f7" />
      </mesh>
      {/* back wall */}
      <mesh position={[cx, 1.2, ROOM.minZ]}>
        <boxGeometry args={[w, 2.4, 0.2]} />
        <meshStandardMaterial color="#e7e9ee" />
      </mesh>
      {/* left wall */}
      <mesh position={[ROOM.minX, 1.2, cz]}>
        <boxGeometry args={[0.2, 2.4, d]} />
        <meshStandardMaterial color="#eceef3" />
      </mesh>
      {/* right wall */}
      <mesh position={[ROOM.maxX, 1.2, cz]}>
        <boxGeometry args={[0.2, 2.4, d]} />
        <meshStandardMaterial color="#eceef3" />
      </mesh>
      {/* divider with door gap */}
      <mesh position={[DIVIDER_X, 1.2, (ROOM.minZ + DOOR_Z_MIN) / 2]}>
        <boxGeometry args={[0.15, 2.4, DOOR_Z_MIN - ROOM.minZ]} />
        <meshStandardMaterial color="#dde1e8" />
      </mesh>
      <mesh position={[DIVIDER_X, 1.2, (DOOR_Z_MAX + ROOM.maxZ) / 2]}>
        <boxGeometry args={[0.15, 2.4, ROOM.maxZ - DOOR_Z_MAX]} />
        <meshStandardMaterial color="#dde1e8" />
      </mesh>
      {/* CEO corner outline */}
      <mesh position={[(CEO_OFFICE.minX + CEO_OFFICE.maxX) / 2, 0.03, CEO_OFFICE.minZ]}>
        <boxGeometry args={[CEO_OFFICE.maxX - CEO_OFFICE.minX, 0.06, 0.08]} />
        <meshStandardMaterial color="#b9c7e6" />
      </mesh>
      <mesh position={[CEO_OFFICE.maxX, 0.03, (CEO_OFFICE.minZ + CEO_OFFICE.maxZ) / 2]}>
        <boxGeometry args={[0.08, 0.06, CEO_OFFICE.maxZ - CEO_OFFICE.minZ]} />
        <meshStandardMaterial color="#b9c7e6" />
      </mesh>
    </group>
  )
}

function Desks({ count }: { count: number }) {
  const desks = officeDesks(count)
  return (
    <group>
      {desks.map((desk) => (
        <group key={desk.id} position={[desk.x, 0, desk.z]}>
          <mesh position={[0, 0.35, 0]} castShadow receiveShadow>
            <boxGeometry args={[1.2, 0.08, 0.7]} />
            <meshStandardMaterial color="#d8cfc4" />
          </mesh>
          <mesh position={[0.5, 0.17, 0.25]}>
            <boxGeometry args={[0.08, 0.34, 0.08]} />
            <meshStandardMaterial color="#c7beb2" />
          </mesh>
          <mesh position={[-0.5, 0.17, 0.25]}>
            <boxGeometry args={[0.08, 0.34, 0.08]} />
            <meshStandardMaterial color="#c7beb2" />
          </mesh>
          <mesh position={[0.5, 0.17, -0.25]}>
            <boxGeometry args={[0.08, 0.34, 0.08]} />
            <meshStandardMaterial color="#c7beb2" />
          </mesh>
          <mesh position={[-0.5, 0.17, -0.25]}>
            <boxGeometry args={[0.08, 0.34, 0.08]} />
            <meshStandardMaterial color="#c7beb2" />
          </mesh>
        </group>
      ))}
    </group>
  )
}

export default function BotsOfficeScene({ bots }: { bots: OfficeBot[] }) {
  const desks = officeDesks(Math.max(bots.length, 1))
  return (
    <Canvas shadows camera={{ position: [0, 11, 11], fov: 45 }} style={{ width: '100%', height: '100%' }}>
      <color attach="background" args={['#eef2f8']} />
      <ambientLight intensity={0.9} />
      <directionalLight position={[6, 10, 6]} intensity={1.1} castShadow />
      <RoomShell />
      <Desks count={Math.max(bots.length, 1)} />
      {bots.map((bot, index) => {
        const desk = desks[index] ?? desks[desks.length - 1]!
        return <BotMarker key={bot.id} bot={bot} position={[desk.x, 0.75, desk.z - 0.55]} facing={desk.facing} />
      })}
      <OrbitControls enablePan={false} minDistance={8} maxDistance={24} maxPolarAngle={Math.PI / 2.2} target={[0, 0, 0]} />
    </Canvas>
  )
}
