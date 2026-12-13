'use client'

/**
 * Background, fog and the lighting rig, after Hermes desktop (MIT, github.com/fathah/hermes-desktop,
 * office3d/objects/SceneEnvironment.tsx). The room floats on the page's own colour: no sky, no lawn.
 */
import { Environment, Lightformer } from '@react-three/drei'
import { memo, useEffect, useRef } from 'react'
import * as THREE from 'three'
import type { WorldPalette } from './layout'

export const SceneEnvironment = memo(function SceneEnvironment({
  palette,
  sun = [14, 36, 16],
  fog,
  shadowHalfExtent = 24,
  centerZ = 0,
}: {
  palette: WorldPalette
  sun?: [number, number, number]
  /** The page colour. */
  fog: string
  shadowHalfExtent?: number
  /** World z of the room's middle: the light looks at it. */
  centerZ?: number
}) {
  const lightRef = useRef<THREE.DirectionalLight>(null)
  useEffect(() => {
    const light = lightRef.current
    if (!light) return
    light.target.position.set(0, 0, centerZ)
    light.target.updateMatrixWorld()
  }, [shadowHalfExtent, centerZ])
  return (
    <>
      <color attach="background" args={[fog]} />
      <fog attach="fog" args={[fog, 200, 600]} />
      {/* One large ground in the page's colour that only shows the room's shadow. */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]} receiveShadow>
        <planeGeometry args={[400, 400]} />
        <shadowMaterial opacity={palette.glow > 1 ? 0.35 : 0.14} />
      </mesh>
      {/* Soft image-based lighting baked once from in-scene Lightformers: no external HDRI fetch (strict CSP). */}
      <Environment frames={1} resolution={256} background={false}>
        <Lightformer form="rect" intensity={palette.envIntensity} color={palette.keyColor} position={[0, 20, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[36, 36, 1]} />
        <Lightformer form="rect" intensity={palette.envIntensity * 0.6} color="#eaf0ff" position={[0, 8, 24]} rotation={[0, 0, 0]} scale={[36, 14, 1]} />
        <Lightformer form="rect" intensity={palette.envIntensity * 0.4} color="#ffffff" position={[-24, 9, 0]} rotation={[0, Math.PI / 2, 0]} scale={[36, 14, 1]} />
        <Lightformer form="rect" intensity={palette.envIntensity * 0.4} color="#ffffff" position={[24, 9, 0]} rotation={[0, -Math.PI / 2, 0]} scale={[36, 14, 1]} />
      </Environment>
      <hemisphereLight args={[palette.hemiSky, palette.hemiGround, palette.hemiIntensity]} />
      <ambientLight intensity={palette.ambient} />
      {/* Key light; `key` remounts it because three reads the shadow frustum only at creation. */}
      <directionalLight
        key={`key-light-office-${shadowHalfExtent}`}
        ref={lightRef}
        position={[sun[0], sun[1], sun[2] + centerZ]}
        intensity={palette.directional}
        color={palette.keyColor}
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
        shadow-camera-near={1}
        shadow-camera-far={120}
        shadow-camera-left={-shadowHalfExtent}
        shadow-camera-right={shadowHalfExtent}
        shadow-camera-top={shadowHalfExtent}
        shadow-camera-bottom={-shadowHalfExtent}
      />
    </>
  )
})
