'use client'

/**
 * Rigged human character (man.glb: face/eyes/hair, Idle/Walk/Run/Sitting
 * clips), ported from Hermes desktop (MIT, github.com/fathah/hermes-desktop,
 * office3d/objects/RiggedCharacter.tsx + core/glb.ts tintCharacterClone).
 * The caller drives the current clip through `animRef` — bots feed it from
 * the movement sim, the player from its walk controller.
 */
import { useGLTF } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef, type RefObject } from 'react'
import * as THREE from 'three'
import { clone as SkeletonClone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import type { RigAnim } from './sim'

export const HUMAN_MODEL_URL = '/office/man.glb'
const DEFAULT_AGENT_HEIGHT = 0.65
const SCALE_MULTIPLIER = 1.45
// Hermes core/constants.ts: the rig alone normalises to 0.65 × 1.45 ≈ 0.94m;
// AgentModel wraps it in AGENT_SCALE so every person stands ≈1.65m
// (PERSON_WORLD_HEIGHT). Without this wrapper the humans read as miniatures.
const AGENT_SCALE = 1.75

function findAnimationByName(names: string[], target: string): number | undefined {
  const wanted = target.toLowerCase()
  const idx = names.findIndex((n) => {
    const leaf = (n.split('|').pop() ?? n).toLowerCase()
    if (leaf === wanted) return true
    const tokens = leaf.split(/[^a-z0-9]+/).filter(Boolean)
    return tokens.includes(wanted)
  })
  return idx >= 0 ? idx : undefined
}

/** Clone materials per instance and lerp the shirt toward `tint` (skin/face keep their own colours). */
function tintCharacterClone(root: THREE.Object3D, tint: string | null, shirtNames: string[]): void {
  if (!tint) return
  const tintColor = new THREE.Color(tint)
  let hasShirtMaterial = false
  root.traverse((child) => {
    const mesh = child as THREE.Mesh
    if (!mesh.isMesh) return
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    if (mats.some((m) => shirtNames.includes((m as THREE.MeshStandardMaterial).name))) {
      hasShirtMaterial = true
    }
  })
  root.traverse((child) => {
    const mesh = child as THREE.Mesh
    if (!mesh.isMesh) return
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.frustumCulled = false
    const isArr = Array.isArray(mesh.material)
    const mats = isArr ? (mesh.material as THREE.Material[]) : [mesh.material]
    const tinted = mats.map((material) => {
      const src = material as THREE.MeshStandardMaterial
      const next = src.clone() as THREE.Material & { color?: THREE.Color }
      if (next.color && (!hasShirtMaterial || shirtNames.includes(src.name))) {
        next.color.lerp(tintColor, 0.6)
      }
      return next
    })
    mesh.material = isArr ? tinted : tinted[0]
  })
}

export interface AnimRequest {
  clip: RigAnim
}

export function HumanRig({
  url = HUMAN_MODEL_URL,
  tint = null,
  shirtMaterials = ['Shirt'],
  animRef,
}: {
  url?: string
  tint?: string | null
  shirtMaterials?: string[]
  animRef: RefObject<AnimRequest>
}) {
  const { scene, animations } = useGLTF(url, false, false)

  const clonedScene = useMemo(() => {
    const cloned = SkeletonClone(scene)
    cloned.updateMatrixWorld(true)
    tintCharacterClone(cloned, tint, shirtMaterials)
    cloned.traverse((child) => {
      if (child instanceof THREE.Mesh) child.frustumCulled = false
    })
    return cloned
    // shirtMaterials is a static per-model list; tint/url changes re-clone.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene, tint, url])

  const { autoScale, bboxMin, bboxCenter } = useMemo(() => {
    clonedScene.updateWorldMatrix(true, true)
    const bbox = new THREE.Box3().setFromObject(clonedScene)
    const size = new THREE.Vector3()
    bbox.getSize(size)
    const center = new THREE.Vector3()
    bbox.getCenter(center)
    const scaleValue = size.y > 0 ? DEFAULT_AGENT_HEIGHT / size.y : 1
    return { autoScale: scaleValue, bboxMin: bbox.min.clone(), bboxCenter: center }
  }, [clonedScene])

  const { mixer, clipMap } = useMemo(() => {
    const names = animations.map((c) => c.name)
    const map: Record<string, number | undefined> = {
      idle: findAnimationByName(names, 'idle'),
      walk: findAnimationByName(names, 'walk'),
      run: findAnimationByName(names, 'run') ?? findAnimationByName(names, 'sprint'),
      sit:
        findAnimationByName(names, 'sitting') ??
        findAnimationByName(names, 'sit') ??
        findAnimationByName(names, 'chair') ??
        findAnimationByName(names, 'seated'),
    }
    return { mixer: new THREE.AnimationMixer(clonedScene), clipMap: map }
  }, [animations, clonedScene])

  const currentClipIdxRef = useRef<number | null>(null)

  useEffect(() => {
    currentClipIdxRef.current = null
    return () => {
      mixer.stopAllAction()
      mixer.uncacheRoot(clonedScene)
    }
  }, [mixer, clonedScene])

  useFrame((_, delta) => {
    const clip = animRef.current?.clip ?? 'idle'
    let targetClipIdx: number | undefined
    if (clip === 'walk') targetClipIdx = clipMap.walk
    else if (clip === 'run') targetClipIdx = clipMap.run ?? clipMap.walk
    else if (clip === 'sit') targetClipIdx = clipMap.sit ?? clipMap.idle
    else targetClipIdx = clipMap.idle
    if (targetClipIdx === undefined) targetClipIdx = clipMap.idle

    if (targetClipIdx !== undefined && targetClipIdx !== currentClipIdxRef.current) {
      const prevIdx = currentClipIdxRef.current
      if (prevIdx !== null && animations[prevIdx]) {
        mixer.clipAction(animations[prevIdx], clonedScene).fadeOut(0.25)
      }
      const nextAction = mixer.clipAction(animations[targetClipIdx], clonedScene)
      if (clip === 'sit') {
        nextAction.setLoop(THREE.LoopOnce, 1)
        nextAction.clampWhenFinished = true
      } else {
        nextAction.setLoop(THREE.LoopRepeat, Number.POSITIVE_INFINITY)
        nextAction.clampWhenFinished = false
      }
      nextAction.reset().setEffectiveWeight(1).fadeIn(0.25).play()
      currentClipIdxRef.current = targetClipIdx
    }

    mixer.update(Math.min(delta, 1 / 30))
  })

  const s = autoScale * SCALE_MULTIPLIER * AGENT_SCALE
  return (
    <group>
      <primitive
        object={clonedScene}
        scale={s}
        position={[-bboxCenter.x * s, -bboxMin.y * s, -bboxCenter.z * s]}
      />
    </group>
  )
}

useGLTF.preload(HUMAN_MODEL_URL, false, false)
