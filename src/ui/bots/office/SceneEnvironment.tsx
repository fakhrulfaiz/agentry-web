'use client'

/**
 * Sky, fog and the full lighting rig, ported from Hermes desktop (MIT,
 * github.com/fathah/hermes-desktop, office3d/objects/SceneEnvironment.tsx).
 * Aimed at the office interior (centre 0,0, shadow half-extent 24).
 */
import { Environment, Lightformer, Sky } from '@react-three/drei'
import { memo, useEffect, useRef } from 'react'
import * as THREE from 'three'
import type { WorldPalette } from './layout'

export const SceneEnvironment = memo(function SceneEnvironment({
  palette,
  sun = [14, 36, 16],
  fog = '#d6dde5',
  shadowHalfExtent = 24,
}: {
  palette: WorldPalette
  sun?: [number, number, number]
  fog?: string
  shadowHalfExtent?: number
}) {
  const lightRef = useRef<THREE.DirectionalLight>(null)
  useEffect(() => {
    const light = lightRef.current
    if (!light) return
    light.target.position.set(0, 0, 0)
    light.target.updateMatrixWorld()
    // shadowHalfExtent is a dep only because it remounts the light (key
    // change), which needs the target re-applied even when centre is equal.
  }, [shadowHalfExtent])
  return (
    <>
      {/* Procedural day-sky gradient. Sun direction matches the key light. */}
      <Sky distance={400} sunPosition={sun} turbidity={4} rayleigh={0.5} />
      <fog attach="fog" args={[fog, 70, 280]} />
      {/* Soft image-based lighting baked once from in-scene Lightformers — no
          external HDRI fetch, so it stays within the app's strict CSP. */}
      <Environment frames={1} resolution={256} background={false}>
        <Lightformer
          form="rect"
          intensity={palette.envIntensity}
          color={palette.keyColor}
          position={[0, 20, 0]}
          rotation={[Math.PI / 2, 0, 0]}
          scale={[36, 36, 1]}
        />
        <Lightformer
          form="rect"
          intensity={palette.envIntensity * 0.6}
          color="#eaf0ff"
          position={[0, 8, 24]}
          rotation={[0, 0, 0]}
          scale={[36, 14, 1]}
        />
        <Lightformer
          form="rect"
          intensity={palette.envIntensity * 0.4}
          color="#ffffff"
          position={[-24, 9, 0]}
          rotation={[0, Math.PI / 2, 0]}
          scale={[36, 14, 1]}
        />
        <Lightformer
          form="rect"
          intensity={palette.envIntensity * 0.4}
          color="#ffffff"
          position={[24, 9, 0]}
          rotation={[0, -Math.PI / 2, 0]}
          scale={[36, 14, 1]}
        />
      </Environment>
      <hemisphereLight args={[palette.hemiSky, palette.hemiGround, palette.hemiIntensity]} />
      <ambientLight intensity={palette.ambient} />
      {/* Key light. The shadow camera is sized to the office — the default ±5
          frustum only covered the scene centre. `key` forces a remount when
          the frustum changes: three only reads shadow.camera bounds at creation. */}
      <directionalLight
        key={`key-light-office-${shadowHalfExtent}`}
        ref={lightRef}
        position={sun}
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
